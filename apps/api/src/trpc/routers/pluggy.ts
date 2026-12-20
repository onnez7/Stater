import { randomBytes, randomUUID } from 'node:crypto';
import { decryptSecret, encryptSecret } from '@upside/core/crypto';
import {
  auditLog,
  bankConnection,
  bankConnectionAccountMap,
  financialAccount,
  financialRecovery,
  pluggyCredential,
  pluggyWebhookEvent,
  transaction,
} from '@upside/db';
import { PluggyClient } from '@upside/integrations';
import {
  connectPluggyItemSchema,
  savePluggyCredentialsSchema,
  savePluggyWebhookSecretSchema,
} from '@upside/validators';
import { TRPCError } from '@trpc/server';
import { sql, and, desc, eq, inArray, isNull, ne, or } from 'drizzle-orm';
import { z } from 'zod';
import { env } from '../../env';
import {
  getPublicWebhookBaseUrl,
  maskSecret,
  resolvePluggyCredentials,
} from '../../lib/pluggy-credentials';
import { recoveryProcedures } from './recovery';
import { possibleMirror } from '../../lib/pluggy-identity';
import { syncPluggyConnection } from '../../lib/pluggy-sync';
import { createTRPCRouter, spaceProcedure } from '../init';

function buildSpaceWebhookUrl(webhookKey: string) {
  const base = getPublicWebhookBaseUrl();
  const webhookUrl = `${base}/api/webhooks/pluggy/${webhookKey}`;
  return {
    webhookUrl,
    cleanWebhookUrl: webhookUrl,
    globalWebhookUrl: `${base}/api/webhooks/pluggy`,
    webhookUrlWithSecret: webhookUrl,
  };
}

const integrationOwner = spaceProcedure.use(async ({ ctx, next }) => {
  if (ctx.spaceRole !== 'owner')
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'Somente o proprietário pode gerenciar esta integração.',
    });
  return next();
});

export const pluggyRouter = createTRPCRouter({
  ...recoveryProcedures,
  getConfig: spaceProcedure.query(async ({ ctx }) => {
    const resolved = await resolvePluggyCredentials(ctx.db, ctx.spaceId);

    const [connections, webhookEvents] = await Promise.all([
      ctx.db
        .select()
        .from(bankConnection)
        .where(and(eq(bankConnection.spaceId, ctx.spaceId), ne(bankConnection.status, 'disconnected')))
        .orderBy(desc(bankConnection.createdAt)),
      ctx.db
        .select()
        .from(pluggyWebhookEvent)
        .where(eq(pluggyWebhookEvent.userId, ctx.user.id))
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
              pluggyBalanceMinor: financialAccount.pluggyBalanceMinor,
              color: financialAccount.color,
            })
            .from(bankConnectionAccountMap)
            .innerJoin(
              financialAccount,
              eq(bankConnectionAccountMap.financialAccountId, financialAccount.id),
            )
            .where(
              and(
                eq(financialAccount.spaceId, ctx.spaceId),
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
    const hasWebhookSigningSecret = resolved.webhookSigningSecrets.length > 0;
    const urls = buildSpaceWebhookUrl(resolved.webhookKey);

    return {
      configured,
      canManage: ctx.spaceRole === 'owner',
      credentialsSource: resolved.credentialsSource,
      webhookSigningSource: resolved.webhookSigningSource,
      hasWebhookSigningSecret,
      clientIdMasked: maskSecret(resolved.clientId),
      includeInvestments: env.PLUGGY_INCLUDE_INVESTMENTS,
      lastTestedAt: resolved.credRow?.lastTestedAt ?? null,
      rotatedAt: resolved.credRow?.rotatedAt ?? null,
      globalWebhookUrl: urls.globalWebhookUrl,
      cleanWebhookUrl: ctx.spaceRole === 'owner' ? urls.cleanWebhookUrl : '',
      webhookUrl: ctx.spaceRole === 'owner' ? urls.webhookUrl : '',
      webhookUrlWithSecret: ctx.spaceRole === 'owner' ? urls.webhookUrlWithSecret : '',
      webhookEvents:
        ctx.spaceRole === 'owner'
          ? webhookEvents.filter(
              (ev) => ev.itemId && connections.some((c) => c.externalItemId === ev.itemId),
            )
          : [],
      connections: connections.map((c) => ({
        ...c,
        lastError: c.status === 'needs_review' ? c.lastError : null,
        accounts: accountsByConn.get(c.id) ?? [],
      })),
    };
  }),

  saveCredentials: integrationOwner
    .input(savePluggyCredentialsSchema)
    .mutation(async ({ ctx, input }) => {
      const [existing] = await ctx.db
        .select()
        .from(pluggyCredential)
        .where(eq(pluggyCredential.spaceId, ctx.spaceId))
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
          message: 'Informe Client ID e Client Secret da Pluggy para este espaço.',
        });
      }

      if (
        typeof input.webhookSigningSecret === 'string' &&
        input.webhookSigningSecret.trim().length > 0 &&
        !input.webhookSigningSecret.trim().startsWith('whsec_')
      ) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Signing Secret inválido. Ele deve começar com "whsec_".',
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
                : 'Credenciais Pluggy inválidas.',
          });
        }
      }

      const encryptedClientId = encryptSecret(clientId, env.APP_ENCRYPTION_KEY);
      const encryptedClientSecret = encryptSecret(clientSecret, env.APP_ENCRYPTION_KEY);
      const webhookKey = existing?.webhookKey ?? randomBytes(16).toString('hex');

      let nextEncryptedSigningSecret = existing?.encryptedWebhookSigningSecret ?? null;
      let prevEncryptedSigningSecret = existing?.encryptedPreviousWebhookSigningSecret ?? null;
      let rotatedAt = existing?.rotatedAt ?? null;

      if (input.webhookSigningSecret === null || input.webhookSigningSecret === '') {
        nextEncryptedSigningSecret = null;
      } else if (typeof input.webhookSigningSecret === 'string') {
        if (existing?.encryptedWebhookSigningSecret) {
          prevEncryptedSigningSecret = existing.encryptedWebhookSigningSecret;
          rotatedAt = new Date();
        }
        nextEncryptedSigningSecret = encryptSecret(
          input.webhookSigningSecret.trim(),
          env.APP_ENCRYPTION_KEY,
        );
      }

      await ctx.db
        .insert(pluggyCredential)
        .values({
          spaceId: ctx.spaceId,
          updatedByUserId: ctx.user.id,
          encryptedClientId,
          encryptedClientSecret,
          encryptedWebhookSigningSecret: nextEncryptedSigningSecret,
          encryptedPreviousWebhookSigningSecret: prevEncryptedSigningSecret,
          webhookKey,
          status: 'configured',
          lastTestedAt: input.testConnection ? new Date() : null,
          rotatedAt,
        })
        .onConflictDoUpdate({
          target: pluggyCredential.spaceId,
          set: {
            updatedByUserId: ctx.user.id,
            encryptedClientId,
            encryptedClientSecret,
            encryptedWebhookSigningSecret: nextEncryptedSigningSecret,
            encryptedPreviousWebhookSigningSecret: prevEncryptedSigningSecret,
            status: 'configured',
            lastTestedAt: input.testConnection ? new Date() : (existing?.lastTestedAt ?? null),
            rotatedAt,
            updatedAt: new Date(),
          },
        });

      const resolved = await resolvePluggyCredentials(ctx.db, ctx.spaceId);
      const urls = buildSpaceWebhookUrl(resolved.webhookKey);

      return {
        configured: true,
        hasWebhookSigningSecret: resolved.webhookSigningSecrets.length > 0,
        cleanWebhookUrl: urls.cleanWebhookUrl,
        webhookUrl: urls.webhookUrl,
      };
    }),

  saveWebhookSecret: integrationOwner
    .input(savePluggyWebhookSecretSchema)
    .mutation(async ({ ctx, input }) => {
      const resolved = await resolvePluggyCredentials(ctx.db, ctx.spaceId);
      if (!resolved.clientId || !resolved.clientSecret) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Salve Client ID e Client Secret da Pluggy deste espaço primeiro.',
        });
      }

      const trimmed = input.webhookSigningSecret?.trim() ?? '';
      if (trimmed.length > 0 && !trimmed.startsWith('whsec_')) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Signing Secret inválido. Ele deve começar com "whsec_".',
        });
      }

      const nextEncrypted = trimmed.length > 0 ? encryptSecret(trimmed, env.APP_ENCRYPTION_KEY) : null;

      if (resolved.credRow) {
        await ctx.db
          .update(pluggyCredential)
          .set({
            encryptedPreviousWebhookSigningSecret:
              nextEncrypted && resolved.credRow.encryptedWebhookSigningSecret
                ? resolved.credRow.encryptedWebhookSigningSecret
                : resolved.credRow.encryptedPreviousWebhookSigningSecret,
            encryptedWebhookSigningSecret: nextEncrypted,
            rotatedAt: nextEncrypted ? new Date() : resolved.credRow.rotatedAt,
            updatedByUserId: ctx.user.id,
            updatedAt: new Date(),
          })
          .where(eq(pluggyCredential.spaceId, ctx.spaceId));
      } else {
        await ctx.db.insert(pluggyCredential).values({
          spaceId: ctx.spaceId,
          updatedByUserId: ctx.user.id,
          encryptedClientId: encryptSecret(resolved.clientId, env.APP_ENCRYPTION_KEY),
          encryptedClientSecret: encryptSecret(resolved.clientSecret, env.APP_ENCRYPTION_KEY),
          encryptedWebhookSigningSecret: nextEncrypted,
          webhookKey: resolved.webhookKey,
          status: 'configured',
        });
      }

      return {
        ok: true,
        hasWebhookSigningSecret: Boolean(nextEncrypted),
      };
    }),

  removeIntegration: integrationOwner.mutation(async ({ ctx }) => {
    await ctx.db.delete(pluggyCredential).where(eq(pluggyCredential.spaceId, ctx.spaceId));
    return { ok: true };
  }),

  createConnectToken: integrationOwner
    .input(z.object({ itemId: z.string().optional() }).optional())
    .mutation(async ({ ctx, input }) => {
      const resolved = await resolvePluggyCredentials(ctx.db, ctx.spaceId);
      if (!resolved.clientId || !resolved.clientSecret) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Configure Client ID e Client Secret da Pluggy para este espaço.',
        });
      }

      const client = new PluggyClient(env.PLUGGY_API_URL);
      await client.authenticate(resolved.clientId, resolved.clientSecret);
      const urls = buildSpaceWebhookUrl(resolved.webhookKey);

      return client.createConnectToken({
        itemId: input?.itemId,
        avoidDuplicates: true,
        webhookUrl: urls.webhookUrl,
        clientUserId: `${ctx.user.id}:${ctx.spaceId}`,
      });
    }),

  discoverItems: integrationOwner.mutation(async ({ ctx }) => {
    const resolved = await resolvePluggyCredentials(ctx.db, ctx.spaceId);
    if (!resolved.clientId || !resolved.clientSecret) {
      throw new TRPCError({
        code: 'PRECONDITION_FAILED',
        message: 'Configure Client ID e Client Secret da Pluggy deste espaço primeiro.',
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

      if (existing?.status === 'disconnected') continue;
      let connectionId = existing?.id ?? randomUUID();
      if (!existing) {
        await ctx.db
          .insert(bankConnection)
          .values({
            id: connectionId,
            spaceId: ctx.spaceId,
            userId: ctx.user.id,
            provider: 'pluggy',
            externalItemId: item.id,
            institutionName: item.connector?.name ?? 'Instituição Pluggy',
            institutionLogo: item.connector?.imageUrl ?? null,
            status: item.status === 'LOGIN_ERROR' ? 'login_error' : 'connected',
          })
          .onConflictDoNothing();
        const [actual] = await ctx.db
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
        if (!actual || actual.status === 'disconnected') continue;
        connectionId = actual.id;
      }

      try {
        const res = await syncPluggyConnection(ctx.db, { connectionId, force: true });
        if (!res.reviewRequired) synced += 1;
        accountsSynced += res.accountsSynced;
        transactionsImported += res.transactionsImported;
      } catch {
        // Keep iterating remaining items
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
          if (res.reviewRequired) {
            errors.push(conn.institutionName + ' aguarda revisão de possível duplicata.');
            continue;
          }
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

  deduplicateSpace: spaceProcedure
    .input(
      z.object({
        dryRun: z.literal(true).default(true),
        deleteOnPluggy: z.literal(false).default(false),
      }),
    )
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
        )
        .orderBy(desc(bankConnection.lastSyncedAt), desc(bankConnection.createdAt));

      const accounts = await ctx.db
        .select()
        .from(financialAccount)
        .where(
          and(
            eq(financialAccount.spaceId, ctx.spaceId),
            eq(financialAccount.source, 'pluggy'),
            isNull(financialAccount.deletedAt),
          ),
        )
        .orderBy(desc(financialAccount.updatedAt));

      // Only report candidates. Never delete a remote item or merge by institution.
      const candidates = accounts.flatMap((a, index) =>
        accounts
          .slice(index + 1)
          .filter((b) => possibleMirror(a, b))
          .map((b) => ({
            first: a.name,
            second: b.name,
            currency: a.currency,
            firstSuffix: a.id.slice(-6),
            secondSuffix: b.id.slice(-6),
            amount: b.balanceMinor,
            reason:
              a.accountNumber && b.accountNumber
                ? 'Identificação semelhante'
                : 'Identificação incompleta',
          })),
      );
      const pending = connections.filter((c) => c.status === 'needs_review');
      return { dryRun: true, candidates, pending: pending.length };
    }),

  keepSeparate: spaceProcedure
    .input(z.object({ connectionId: z.string(), key: z.string().regex(/^[a-f0-9]{64}$/) }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.spaceRole !== 'owner') throw new TRPCError({ code: 'FORBIDDEN' });
      const [connection] = await ctx.db
        .select()
        .from(bankConnection)
        .where(
          and(
            eq(bankConnection.spaceId, ctx.spaceId),
            eq(bankConnection.id, input.connectionId),
            eq(bankConnection.status, 'needs_review'),
            eq(bankConnection.lastError, input.key),
          ),
        );
      if (!connection) throw new TRPCError({ code: 'CONFLICT' });
      await ctx.db.insert(auditLog).values({
        id: randomUUID(),
        spaceId: ctx.spaceId,
        userId: ctx.user.id,
        entityType: 'bank_connection',
        entityId: connection.id,
        action: 'pluggy.distinct',
        metadata: { key: input.key },
      });
      return syncPluggyConnection(ctx.db, { connectionId: connection.id, force: true });
    }),

  registerWebhook: integrationOwner.mutation(async ({ ctx }) => {
    const resolved = await resolvePluggyCredentials(ctx.db, ctx.spaceId);
    if (!resolved.clientId || !resolved.clientSecret) {
      throw new TRPCError({
        code: 'PRECONDITION_FAILED',
        message: 'Configure Client ID e Client Secret da Pluggy deste espaço primeiro.',
      });
    }

    const urls = buildSpaceWebhookUrl(resolved.webhookKey);
    const targetUrl = urls.webhookUrl;

    try {
      const client = new PluggyClient(env.PLUGGY_API_URL);
      await client.authenticate(resolved.clientId, resolved.clientSecret);
      const existing = await client.listWebhooks();
      const match = existing.find((w) => !w.disabledAt && w.url === targetUrl);
      if (match) {
        return {
          ok: true,
          alreadyExists: true,
          manualRequired: false,
          webhookUrl: match.url,
          message: 'Webhook já estava registrado na Pluggy para este espaço.',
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
          'No plano gratuito da Pluggy, cole a URL acima manualmente em Applications → Configure → Webhooks e salve o Signing Secret (whsec_...).',
      };
    }
  }),

  attachItem: integrationOwner.input(connectPluggyItemSchema).mutation(async ({ ctx, input }) => {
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

    let connectionId = existing?.id ?? randomUUID();

    if (!existing) {
      await ctx.db
        .insert(bankConnection)
        .values({
          id: connectionId,
          spaceId: ctx.spaceId,
          userId: ctx.user.id,
          provider: 'pluggy',
          externalItemId: input.itemId,
          institutionName: input.institutionName ?? 'Instituição Pluggy',
          status: 'connected',
        })
        .onConflictDoNothing();
      const [actual] = await ctx.db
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
      if (!actual) throw new TRPCError({ code: 'CONFLICT' });
      connectionId = actual.id;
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
        .where(and(eq(bankConnection.id, input.connectionId), eq(bankConnection.spaceId, ctx.spaceId)))
        .limit(1);

      if (!conn) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Conexão não encontrada.' });
      }

      return syncPluggyConnection(ctx.db, {
        connectionId: conn.id,
        force: input.force,
        refreshAtPluggy: input.refreshAtPluggy,
      });
    }),

  disconnect: integrationOwner
    .input(
      z.object({
        connectionId: z.string().min(1),
        deleteData: z.boolean().default(false),
        deleteOnPluggy: z.literal(false).default(false),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [conn] = await ctx.db
        .select()
        .from(bankConnection)
        .where(and(eq(bankConnection.id, input.connectionId), eq(bankConnection.spaceId, ctx.spaceId)))
        .limit(1);

      if (!conn) {
        return { ok: true, deletedAccountsCount: 0 };
      }

      if (!input.deleteData) {
        await ctx.db
          .update(bankConnection)
          .set({ status: 'disconnected', updatedAt: new Date() })
          .where(and(eq(bankConnection.id, conn.id), eq(bankConnection.spaceId, ctx.spaceId)));
        return { ok: true, deletedAccountsCount: 0 };
      }

      const maps = await ctx.db
        .select({ financialAccountId: bankConnectionAccountMap.financialAccountId })
        .from(bankConnectionAccountMap)
        .where(eq(bankConnectionAccountMap.connectionId, conn.id));

      const mappedAccountIds = Array.from(new Set(maps.map((m) => m.financialAccountId)));

      await ctx.db.transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.current_space_id', ${ctx.spaceId}, true), pg_advisory_xact_lock(hashtextextended(${ctx.spaceId}, 22))`);
        const [protectedBatch] = await tx.select({id:financialRecovery.id}).from(financialRecovery)
          .where(and(eq(financialRecovery.spaceId,ctx.spaceId),eq(financialRecovery.action,'merge'),isNull(financialRecovery.undoneAt))).limit(1);
        if(protectedBatch) throw new TRPCError({code:'CONFLICT',message:'Há histórico recuperável. Desconecte mantendo os dados.'});
        const now = new Date();
        if (mappedAccountIds.length > 0) {
          const [shared] = await tx
            .select()
            .from(bankConnectionAccountMap)
            .where(
              and(
                inArray(bankConnectionAccountMap.financialAccountId, mappedAccountIds),
                ne(bankConnectionAccountMap.connectionId, conn.id),
              ),
            )
            .limit(1);
          const [other] = await tx
            .select({ id: transaction.id })
            .from(transaction)
            .where(
              and(
                eq(transaction.spaceId, ctx.spaceId),
                inArray(transaction.accountId, mappedAccountIds),
                isNull(transaction.deletedAt),
                or(isNull(transaction.connectionId), ne(transaction.connectionId, conn.id)),
              ),
            )
            .limit(1);
          if (shared || other)
            throw new TRPCError({
              code: 'CONFLICT',
              message: 'Há outros vínculos nesta conta. Desconecte mantendo os dados.',
            });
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
