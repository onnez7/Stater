import { randomBytes, randomUUID } from 'node:crypto';
import { decryptSecret, encryptSecret } from '@stater/core/crypto';
import { bankConnection, pluggyCredential } from '@stater/db';
import { PluggyClient } from '@stater/integrations';
import {
  connectPluggyItemSchema,
  savePluggyCredentialsSchema,
  savePluggyWebhookSecretSchema,
} from '@stater/validators';
import { TRPCError } from '@trpc/server';
import { and, desc, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { env } from '../../env';
import { syncPluggyConnection } from '../../lib/pluggy-sync';
import { createTRPCRouter, spaceProcedure } from '../init';

function buildWebhookUrls(userId: string, webhookSecret: string) {
  const cleanWebhookUrl = `${env.BETTER_AUTH_URL.replace(/\/$/, '')}/api/webhooks/pluggy/${userId}`;
  const webhookUrlWithSecret = `${cleanWebhookUrl}?secret=${webhookSecret}`;
  return { cleanWebhookUrl, webhookUrlWithSecret };
}

async function getAuthenticatedPluggyClient(
  cred: typeof pluggyCredential.$inferSelect,
): Promise<PluggyClient> {
  const clientId = decryptSecret(cred.encryptedClientId, env.APP_ENCRYPTION_KEY);
  const clientSecret = decryptSecret(cred.encryptedClientSecret, env.APP_ENCRYPTION_KEY);
  const client = new PluggyClient(env.PLUGGY_API_URL);
  await client.authenticate(clientId, clientSecret);
  return client;
}

export const pluggyRouter = createTRPCRouter({
  getConfig: spaceProcedure.query(async ({ ctx }) => {
    const [cred] = await ctx.db
      .select({
        userId: pluggyCredential.userId,
        webhookSecret: pluggyCredential.webhookSecret,
        encryptedWebhookSigningSecret: pluggyCredential.encryptedWebhookSigningSecret,
        lastTestedAt: pluggyCredential.lastTestedAt,
        updatedAt: pluggyCredential.updatedAt,
      })
      .from(pluggyCredential)
      .where(eq(pluggyCredential.userId, ctx.user.id))
      .limit(1);

    const connections = await ctx.db
      .select()
      .from(bankConnection)
      .where(eq(bankConnection.spaceId, ctx.spaceId))
      .orderBy(desc(bankConnection.createdAt));

    const hasWebhookSigningSecret = Boolean(cred?.encryptedWebhookSigningSecret);
    const urls = cred ? buildWebhookUrls(ctx.user.id, cred.webhookSecret) : null;

    return {
      configured: Boolean(cred),
      hasWebhookSigningSecret,
      lastTestedAt: cred?.lastTestedAt ?? null,
      cleanWebhookUrl: urls?.cleanWebhookUrl ?? null,
      webhookUrl: urls
        ? hasWebhookSigningSecret
          ? urls.cleanWebhookUrl
          : urls.webhookUrlWithSecret
        : null,
      webhookUrlWithSecret: urls?.webhookUrlWithSecret ?? null,
      connections,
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

      const urls = buildWebhookUrls(ctx.user.id, webhookSecret);
      const hasWebhookSigningSecret = Boolean(nextEncryptedSigningSecret);

      return {
        configured: true,
        hasWebhookSigningSecret,
        cleanWebhookUrl: urls.cleanWebhookUrl,
        webhookUrl: hasWebhookSigningSecret ? urls.cleanWebhookUrl : urls.webhookUrlWithSecret,
      };
    }),

  saveWebhookSecret: spaceProcedure
    .input(savePluggyWebhookSecretSchema)
    .mutation(async ({ ctx, input }) => {
      const [existing] = await ctx.db
        .select()
        .from(pluggyCredential)
        .where(eq(pluggyCredential.userId, ctx.user.id))
        .limit(1);

      if (!existing) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Salve seu Client ID e Client Secret da Pluggy primeiro.',
        });
      }

      const trimmed = input.webhookSigningSecret?.trim() ?? '';
      const nextEncrypted =
        trimmed.length > 0 ? encryptSecret(trimmed, env.APP_ENCRYPTION_KEY) : null;

      await ctx.db
        .update(pluggyCredential)
        .set({
          encryptedWebhookSigningSecret: nextEncrypted,
          defaultSpaceId: ctx.spaceId,
          updatedAt: new Date(),
        })
        .where(eq(pluggyCredential.userId, ctx.user.id));

      return {
        ok: true,
        hasWebhookSigningSecret: Boolean(nextEncrypted),
      };
    }),

  createConnectToken: spaceProcedure
    .input(z.object({ itemId: z.string().optional() }).optional())
    .mutation(async ({ ctx, input }) => {
      const [cred] = await ctx.db
        .select()
        .from(pluggyCredential)
        .where(eq(pluggyCredential.userId, ctx.user.id))
        .limit(1);

      if (!cred) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: 'Salve seu Client ID e Client Secret da Pluggy primeiro.',
        });
      }

      const client = await getAuthenticatedPluggyClient(cred);
      const { webhookUrlWithSecret } = buildWebhookUrls(ctx.user.id, cred.webhookSecret);

      return client.createConnectToken({
        itemId: input?.itemId,
        webhookUrl: webhookUrlWithSecret,
        clientUserId: `${ctx.user.id}:${ctx.spaceId}`,
      });
    }),

  discoverItems: spaceProcedure.mutation(async ({ ctx }) => {
    const [cred] = await ctx.db
      .select()
      .from(pluggyCredential)
      .where(eq(pluggyCredential.userId, ctx.user.id))
      .limit(1);

    if (!cred) {
      throw new TRPCError({
        code: 'PRECONDITION_FAILED',
        message: 'Salve seu Client ID e Client Secret da Pluggy primeiro.',
      });
    }

    const client = await getAuthenticatedPluggyClient(cred);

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

  syncAll: spaceProcedure.mutation(async ({ ctx }) => {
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
        const res = await syncPluggyConnection(ctx.db, { connectionId: conn.id, force: true });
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
    const [cred] = await ctx.db
      .select()
      .from(pluggyCredential)
      .where(eq(pluggyCredential.userId, ctx.user.id))
      .limit(1);

    if (!cred) {
      throw new TRPCError({
        code: 'PRECONDITION_FAILED',
        message: 'Salve seu Client ID e Client Secret da Pluggy primeiro.',
      });
    }

    const { cleanWebhookUrl, webhookUrlWithSecret } = buildWebhookUrls(
      ctx.user.id,
      cred.webhookSecret,
    );
    const targetUrl = cred.encryptedWebhookSigningSecret ? cleanWebhookUrl : webhookUrlWithSecret;

    try {
      const client = await getAuthenticatedPluggyClient(cred);
      const existing = await client.listWebhooks();
      const match = existing.find(
        (w) => !w.disabledAt && (w.url === cleanWebhookUrl || w.url === webhookUrlWithSecret),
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
      }

      const syncResult = await syncPluggyConnection(ctx.db, {
        connectionId,
        force: true,
      });

      return { connectionId, ...syncResult };
    }),

  syncConnection: spaceProcedure
    .input(z.object({ connectionId: z.string().min(1), force: z.boolean().default(true) }))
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
      });
    }),

  disconnect: spaceProcedure
    .input(z.object({ connectionId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .delete(bankConnection)
        .where(
          and(eq(bankConnection.id, input.connectionId), eq(bankConnection.spaceId, ctx.spaceId)),
        );
      return { ok: true };
    }),
});
