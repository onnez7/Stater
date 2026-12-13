import { randomBytes, randomUUID } from 'node:crypto';
import { decryptSecret, encryptSecret } from '@stater/core/crypto';
import {
  bankConnection,
  bankConnectionAccountMap,
  financialAccount,
  pluggyCredential,
  pluggyWebhookEvent,
  transaction,
} from '@stater/db';
import { PluggyClient } from '@stater/integrations';
import {
  connectPluggyItemSchema,
  savePluggyCredentialsSchema,
  savePluggyWebhookSecretSchema,
} from '@stater/validators';
import { TRPCError } from '@trpc/server';
import { and, desc, eq, inArray, isNull, ne, or } from 'drizzle-orm';
import { z } from 'zod';
import { env } from '../../env';
import {
  getPublicWebhookBaseUrl,
  resolvePluggyCredentials,
} from '../../lib/pluggy-credentials';
import { syncPluggyConnection } from '../../lib/pluggy-sync';
import { createTRPCRouter, spaceProcedure } from '../init';

function buildWebhookUrls(
  userId: string,
  webhookSecretToken: string,
  webhookSigningSource: 'ui' | 'env' | 'none',
) {
  const base = getPublicWebhookBaseUrl();
  const globalWebhookUrl = `${base}/api/webhooks/pluggy`;
  const cleanWebhookUrl = `${base}/api/webhooks/pluggy/${userId}`;
  const webhookUrlWithSecret = `${cleanWebhookUrl}?secret=${webhookSecretToken}`;
  const webhookUrl =
    webhookSigningSource === 'env'
      ? globalWebhookUrl
      : webhookSigningSource === 'ui'
        ? cleanWebhookUrl
        : webhookUrlWithSecret;

  return {
    globalWebhookUrl,
    cleanWebhookUrl,
    webhookUrlWithSecret,
    webhookUrl,
  };
}

export const pluggyRouter = createTRPCRouter({
  getConfig: spaceProcedure.query(async ({ ctx }) => {
    const resolved = await resolvePluggyCredentials(ctx.db, ctx.user.id);

    const [connections, webhookEvents] = await Promise.all([
      ctx.db
        .select()
        .from(bankConnection)
        .where(
          and(eq(bankConnection.spaceId, ctx.spaceId), ne(bankConnection.status, 'disconnected')),
        )
        .orderBy(desc(bankConnection.createdAt)),
      ctx.db
        .select()
        .from(pluggyWebhookEvent)
        .orderBy(desc(pluggyWebhookEvent.receivedAt))
        .limit(15),
    ]);

    const connIds = connections.map((c) => c.id);
    const accountMaps =
      connIds.length > 0
        ? await ctx.db
            .select({
              connectionId: bankConnectionAccountMap.connectionId,
              id: financialAccount.id,
              name: financialAccount.name,
              type: financialAccount.type,
              currency: financialAccount.currency,
              balanceMinor: financialAccount.balanceMinor,
              color: financialAccount.color,
            })
            .from(bankConnectionAccountMap)
            .innerJoin(
              financialAccount,
              eq(bankConnectionAccountMap.financialAccountId, financialAccount.id),
            )
            .where(
              and(
                inArray(bankConnectionAccountMap.connectionId, connIds),
                isNull(financialAccount.deletedAt),
              ),
            )
        : [];

    const accountsByConn = new Map<string, typeof accountMaps>();
    for (const acc of accountMaps) {
      const list = accountsByConn.get(acc.connectionId) ?? [];
      list.push(acc);
      accountsByConn.set(acc.connectionId, list);
    }

    const configured = Boolean(resolved.clientId && resolved.clientSecret);
    const hasWebhookSigningSecret = resolved.webhookSigningSource !== 'none';
    const urls = buildWebhookUrls(
      ctx.user.id,
      resolved.webhookSecretToken,
      resolved.webhookSigningSource,
    );

    return {
      configured,
      credentialsSource: resolved.credentialsSource,
      webhookSigningSource: resolved.webhookSigningSource,
      hasWebhookSigningSecret,
      includeInvestments: env.PLUGGY_INCLUDE_INVESTMENTS,
      lastTestedAt: resolved.credRow?.lastTestedAt ?? null,
      globalWebhookUrl: urls.globalWebhookUrl,
      cleanWebhookUrl: urls.cleanWebhookUrl,
      webhookUrl: urls.webhookUrl,
      webhookUrlWithSecret: urls.webhookUrlWithSecret,
      webhookEvents,
      connections: connections.map((c) => ({
        ...c,
        accounts: accountsByConn.get(c.id) ?? [],
      })),
    };
  }),

  saveCredentials: spaceProcedure
    .input(savePluggyCredentialsSchema)
    .mutation(async ({ ctx, input }) => {
      const [existing] = await ctx.db
        .select()
        .from(pluggyCredential)
        .where(eq(pluggyCredential.userId, ctx.user.id))
        .limit(1);

      const clientId =
        input.clientId ??
        (existing ? decryptSecret(existing.encryptedClientId, env.APP_ENCRYPTION_KEY) : undefined);
      const clientSecret =
        input.clientSecret ??
        (existing ? decryptSecret(existing.encryptedClientSecret, env.APP_ENCRYPTION_KEY) : undefined);

      if (!clientId || !clientSecret) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Informe Client ID e Client Secret da Pluggy.',
        });
      }

      if (input.testConnection) {
        const client = new PluggyClient(env.PLUGGY_API_URL);
        try {
          await client.authenticate(clientId, clientSecret);
        } catch (err) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message:
              err instanceof Error
                ? `Falha ao autenticar na Pluggy: ${err.message}`
                : 'Credenciais Pluggy invalidas.',
          });
        }
      }

      const encryptedClientId = encryptSecret(clientId, env.APP_ENCRYPTION_KEY);
      const encryptedClientSecret = encryptSecret(clientSecret, env.APP_ENCRYPTION_KEY);
      const webhookSecret = existing?.webhookSecret ?? randomBytes(16).toString('hex');

      let nextEncryptedSigningSecret = existing?.encryptedWebhookSigningSecret ?? null;
      if (input.webhookSigningSecret === null || input.webhookSigningSecret === '') {
        nextEncryptedSigningSecret = null;
      } else if (typeof input.webhookSigningSecret === 'string') {
        nextEncryptedSigningSecret = encryptSecret(
          input.webhookSigningSecret,
          env.APP_ENCRYPTION_KEY,
        );
      }

      await ctx.db
        .insert(pluggyCredential)
        .values({
          userId: ctx.user.id,
          encryptedClientId,
          encryptedClientSecret,
          encryptedWebhookSigningSecret: nextEncryptedSigningSecret,
          defaultSpaceId: ctx.spaceId,
          webhookSecret,
          lastTestedAt: input.testConnection ? new Date() : null,
        })
        .onConflictDoUpdate({
          target: pluggyCredential.userId,
          set: {
            encryptedClientId,
            encryptedClientSecret,
            encryptedWebhookSigningSecret: nextEncryptedSigningSecret,
            defaultSpaceId: ctx.spaceId,
            lastTestedAt: input.testConnection ? new Date() : existing?.lastTestedAt ?? null,
            updatedAt: new Date(),
          },
        });

      const resolved = await resolvePluggyCredentials(ctx.db, ctx.user.id);
      const urls = buildWebhookUrls(
        ctx.user.id,
        resolved.webhookSecretToken,
        resolved.webhookSigningSource,
      );

      return {
        configured: true,
        hasWebhookSigningSecret: resolved.webhookSigningSource !== 'none',
        cleanWebhookUrl: urls.cleanWebhookUrl,
        webhookUrl: urls.webhookUrl,
      };
    }),

  saveWebhookSecret: spaceProcedure
    .input(savePluggyWebhookSecretSchema)
    .mutation(async ({ ctx, input }) => {
      const resolved = await resolvePluggyCredentials(ctx.db, ctx.user.id);
      if (!resolved.clientId || !resolved.clientSecret) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Salve seu Client ID e Client Secret da Pluggy primeiro.',
        });
      }

      const trimmed = input.webhookSigningSecret?.trim() ?? '';
      const nextEncrypted =
        trimmed.length > 0 ? encryptSecret(trimmed, env.APP_ENCRYPTION_KEY) : null;

      if (resolved.credRow) {
        await ctx.db
          .update(pluggyCredential)
          .set({
            encryptedWebhookSigningSecret: nextEncrypted,
            defaultSpaceId: ctx.spaceId,
            updatedAt: new Date(),
          })
          .where(eq(pluggyCredential.userId, ctx.user.id));
      } else {
        await ctx.db.insert(pluggyCredential).values({
          userId: ctx.user.id,
          encryptedClientId: encryptSecret(resolved.clientId, env.APP_ENCRYPTION_KEY),
          encryptedClientSecret: encryptSecret(resolved.clientSecret, env.APP_ENCRYPTION_KEY),
          encryptedWebhookSigningSecret: nextEncrypted,
          defaultSpaceId: ctx.spaceId,
          webhookSecret: resolved.webhookSecretToken,
        });
      }

      return {
        ok: true,
        hasWebhookSigningSecret:
          Boolean(nextEncrypted) || Boolean(env.PLUGGY_WEBHOOK_SECRET?.trim()),
      };
    }),

  createConnectToken: spaceProcedure
    .input(z.object({ itemId: z.string().optional() }).optional())
    .mutation(async ({ ctx, input }) => {
      const resolved = await resolvePluggyCredentials(ctx.db, ctx.user.id);
      if (!resolved.clientId || !resolved.clientSecret) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Configure Client ID e Client Secret da Pluggy (.env ou nesta página).',
        });
      }

      const client = new PluggyClient(env.PLUGGY_API_URL);
      await client.authenticate(resolved.clientId, resolved.clientSecret);
      const urls = buildWebhookUrls(
        ctx.user.id,
        resolved.webhookSecretToken,
        resolved.webhookSigningSource,
      );

      return client.createConnectToken({
        itemId: input?.itemId,
        webhookUrl: urls.webhookUrl,
        clientUserId: `${ctx.user.id}:${ctx.spaceId}`,
      });
    }),

  discoverItems: spaceProcedure.mutation(async ({ ctx }) => {
    const resolved = await resolvePluggyCredentials(ctx.db, ctx.user.id);
    if (!resolved.clientId || !resolved.clientSecret) {
      throw new TRPCError({
        code: 'PRECONDITION_FAILED',
        message: 'Configure Client ID e Client Secret da Pluggy primeiro.',
      });
    }

    const client = new PluggyClient(env.PLUGGY_API_URL);
    await client.authenticate(resolved.clientId, resolved.clientSecret);

    const discoveredItems = [];
    let page = 1;
    let totalPages = 1;
    do {
      const res = await client.listItems({ page, pageSize: 50 });
      if (res.listItemsBlocked) {
        return {
          supported: false,
          reason: 'LIST_ITEMS_NOT_ENABLED' as const,
          discovered: 0,
          synced: 0,
          accountsSynced: 0,
          transactionsImported: 0,
        };
      }
      discoveredItems.push(...res.results);
      totalPages = res.totalPages;
      page += 1;
    } while (page <= totalPages && page <= 5);

    let synced = 0;
    let accountsSynced = 0;
    let transactionsImported = 0;

    for (const item of discoveredItems) {
      const [existing] = await ctx.db
        .select()
        .from(bankConnection)
        .where(
          and(
            eq(bankConnection.spaceId, ctx.spaceId),
            eq(bankConnection.provider, 'pluggy'),
            eq(bankConnection.externalItemId, item.id),
          ),
        )
        .limit(1);

      const connectionId = existing?.id ?? randomUUID();
      if (!existing) {
        await ctx.db.insert(bankConnection).values({
          id: connectionId,
          spaceId: ctx.spaceId,
          userId: ctx.user.id,
          provider: 'pluggy',
          externalItemId: item.id,
          institutionName: item.connector?.name ?? 'Instituição Pluggy',
          institutionLogo: item.connector?.imageUrl ?? null,
          status: item.status === 'LOGIN_ERROR' ? 'login_error' : 'connected',
        });
      }

      try {
        const res = await syncPluggyConnection(ctx.db, { connectionId, force: true });
        synced += 1;
        accountsSynced += res.accountsSynced;
        transactionsImported += res.transactionsImported;
      } catch {
        // Keep iterating remaining items if one bank requires re-auth
      }
    }

    return {
      supported: true,
      reason: null,
      discovered: discoveredItems.length,
      synced,
      accountsSynced,
      transactionsImported,
    };
  }),

  syncAll: spaceProcedure
    .input(z.object({ refreshAtPluggy: z.boolean().default(false) }).optional())
    .mutation(async ({ ctx, input }) => {
      const connections = await ctx.db
        .select()
        .from(bankConnection)
        .where(
          and(
            eq(bankConnection.spaceId, ctx.spaceId),
            eq(bankConnection.provider, 'pluggy'),
            ne(bankConnection.status, 'disconnected'),
          ),
        );

      let synced = 0;
      let accountsSynced = 0;
      let transactionsImported = 0;
      const errors: string[] = [];

      for (const conn of connections) {
        try {
          const res = await syncPluggyConnection(ctx.db, {
            connectionId: conn.id,
            force: true,
            refreshAtPluggy: input?.refreshAtPluggy ?? false,
          });
          synced += 1;
          accountsSynced += res.accountsSynced;
          transactionsImported += res.transactionsImported;
        } catch (err) {
          errors.push(
            `${conn.institutionName}: ${err instanceof Error ? err.message : 'erro de sincronização'}`,
          );
        }
      }

      return { synced, accountsSynced, transactionsImported, errors };
    }),

  registerWebhook: spaceProcedure.mutation(async ({ ctx }) => {
    const resolved = await resolvePluggyCredentials(ctx.db, ctx.user.id);
    if (!resolved.clientId || !resolved.clientSecret) {
      throw new TRPCError({
        code: 'PRECONDITION_FAILED',
        message: 'Configure Client ID e Client Secret da Pluggy primeiro.',
      });
    }

    const urls = buildWebhookUrls(
      ctx.user.id,
      resolved.webhookSecretToken,
      resolved.webhookSigningSource,
    );
    const targetUrl = urls.webhookUrl;

    try {
      const client = new PluggyClient(env.PLUGGY_API_URL);
      await client.authenticate(resolved.clientId, resolved.clientSecret);
      const existing = await client.listWebhooks();
      const match = existing.find(
        (w) =>
          !w.disabledAt &&
          (w.url === urls.globalWebhookUrl ||
            w.url === urls.cleanWebhookUrl ||
            w.url === urls.webhookUrlWithSecret),
      );
      if (match) {
        return {
          ok: true,
          alreadyExists: true,
          manualRequired: false,
          webhookUrl: match.url,
          message: 'Webhook já estava registrado na Pluggy.',
        };
      }

      const created = await client.createWebhook({ url: targetUrl, event: 'all' });
      return {
        ok: true,
        alreadyExists: false,
        manualRequired: false,
        webhookUrl: created.url,
        message: 'Webhook registrado automaticamente na Pluggy.',
      };
    } catch {
      return {
        ok: false,
        alreadyExists: false,
        manualRequired: true,
        webhookUrl: targetUrl,
        message:
          'No plano gratuito da Pluggy, cole a URL acima manualmente em Applications → Configure → Webhooks.',
      };
    }
  }),

  attachItem: spaceProcedure
    .input(connectPluggyItemSchema)
    .mutation(async ({ ctx, input }) => {
      const [existing] = await ctx.db
        .select()
        .from(bankConnection)
        .where(
          and(
            eq(bankConnection.spaceId, ctx.spaceId),
            eq(bankConnection.provider, 'pluggy'),
            eq(bankConnection.externalItemId, input.itemId),
          ),
        )
        .limit(1);

      const connectionId = existing?.id ?? randomUUID();

      if (!existing) {
        await ctx.db.insert(bankConnection).values({
          id: connectionId,
          spaceId: ctx.spaceId,
          userId: ctx.user.id,
          provider: 'pluggy',
          externalItemId: input.itemId,
          institutionName: input.institutionName ?? 'Instituição Pluggy',
          status: 'connected',
        });
      } else if (existing.status === 'disconnected') {
        await ctx.db
          .update(bankConnection)
          .set({ status: 'connected', updatedAt: new Date() })
          .where(eq(bankConnection.id, existing.id));
      }

      const syncResult = await syncPluggyConnection(ctx.db, {
        connectionId,
        force: true,
      });

      return { connectionId, ...syncResult };
    }),

  syncConnection: spaceProcedure
    .input(
      z.object({
        connectionId: z.string().min(1),
        force: z.boolean().default(true),
        refreshAtPluggy: z.boolean().default(false),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [conn] = await ctx.db
        .select()
        .from(bankConnection)
        .where(
          and(eq(bankConnection.id, input.connectionId), eq(bankConnection.spaceId, ctx.spaceId)),
        )
        .limit(1);

      if (!conn) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Conexao nao encontrada.' });
      }

      return syncPluggyConnection(ctx.db, {
        connectionId: conn.id,
        force: input.force,
        refreshAtPluggy: input.refreshAtPluggy,
      });
    }),

  disconnect: spaceProcedure
    .input(
      z.object({
        connectionId: z.string().min(1),
        deleteData: z.boolean().default(false),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [conn] = await ctx.db
        .select()
        .from(bankConnection)
        .where(
          and(eq(bankConnection.id, input.connectionId), eq(bankConnection.spaceId, ctx.spaceId)),
        )
        .limit(1);

      if (!conn) {
        return { ok: true, deletedAccountsCount: 0 };
      }

      if (!input.deleteData) {
        await ctx.db
          .delete(bankConnection)
          .where(and(eq(bankConnection.id, conn.id), eq(bankConnection.spaceId, ctx.spaceId)));
        return { ok: true, deletedAccountsCount: 0 };
      }

      const maps = await ctx.db
        .select({ financialAccountId: bankConnectionAccountMap.financialAccountId })
        .from(bankConnectionAccountMap)
        .where(eq(bankConnectionAccountMap.connectionId, conn.id));

      const mappedAccountIds = Array.from(new Set(maps.map((m) => m.financialAccountId)));

      await ctx.db.transaction(async (tx) => {
        const now = new Date();
        if (mappedAccountIds.length > 0) {
          await tx
            .update(transaction)
            .set({ deletedAt: now, updatedAt: now })
            .where(
              and(
                eq(transaction.spaceId, ctx.spaceId),
                isNull(transaction.deletedAt),
                or(
                  eq(transaction.connectionId, conn.id),
                  inArray(transaction.accountId, mappedAccountIds),
                )!,
              ),
            );

          await tx
            .update(financialAccount)
            .set({ deletedAt: now, updatedAt: now })
            .where(
              and(
                eq(financialAccount.spaceId, ctx.spaceId),
                inArray(financialAccount.id, mappedAccountIds),
              ),
            );
        } else {
          await tx
            .update(transaction)
            .set({ deletedAt: now, updatedAt: now })
            .where(
              and(
                eq(transaction.spaceId, ctx.spaceId),
                eq(transaction.connectionId, conn.id),
                isNull(transaction.deletedAt),
              ),
            );
        }

        await tx
          .delete(bankConnection)
          .where(and(eq(bankConnection.id, conn.id), eq(bankConnection.spaceId, ctx.spaceId)));
      });

      return { ok: true, deletedAccountsCount: mappedAccountIds.length };
    }),
});
