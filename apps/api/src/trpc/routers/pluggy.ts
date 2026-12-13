import { randomBytes, randomUUID } from 'node:crypto';
import { encryptSecret } from '@stater/core/crypto';
import { decryptSecret } from '@stater/core/crypto';
import { bankConnection, pluggyCredential } from '@stater/db';
import { PluggyClient } from '@stater/integrations';
import { connectPluggyItemSchema, savePluggyCredentialsSchema } from '@stater/validators';
import { TRPCError } from '@trpc/server';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { env } from '../../env';
import { syncPluggyConnection } from '../../lib/pluggy-sync';
import { createTRPCRouter, spaceProcedure } from '../init';

export const pluggyRouter = createTRPCRouter({
  getConfig: spaceProcedure.query(async ({ ctx }) => {
    const [cred] = await ctx.db
      .select({
        userId: pluggyCredential.userId,
        webhookSecret: pluggyCredential.webhookSecret,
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

    const webhookUrl = cred
      ? `${env.BETTER_AUTH_URL.replace(/\/$/, '')}/api/webhooks/pluggy/${ctx.user.id}?secret=${cred.webhookSecret}`
      : null;

    return {
      configured: Boolean(cred),
      lastTestedAt: cred?.lastTestedAt ?? null,
      webhookUrl,
      connections,
    };
  }),

  saveCredentials: spaceProcedure
    .input(savePluggyCredentialsSchema)
    .mutation(async ({ ctx, input }) => {
      if (input.testConnection) {
        const client = new PluggyClient();
        try {
          await client.authenticate(input.clientId, input.clientSecret);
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

      const encryptedClientId = encryptSecret(input.clientId, env.APP_ENCRYPTION_KEY);
      const encryptedClientSecret = encryptSecret(input.clientSecret, env.APP_ENCRYPTION_KEY);

      const [existing] = await ctx.db
        .select()
        .from(pluggyCredential)
        .where(eq(pluggyCredential.userId, ctx.user.id))
        .limit(1);

      const webhookSecret = existing?.webhookSecret ?? randomBytes(16).toString('hex');

      await ctx.db
        .insert(pluggyCredential)
        .values({
          userId: ctx.user.id,
          encryptedClientId,
          encryptedClientSecret,
          webhookSecret,
          lastTestedAt: input.testConnection ? new Date() : null,
        })
        .onConflictDoUpdate({
          target: pluggyCredential.userId,
          set: {
            encryptedClientId,
            encryptedClientSecret,
            lastTestedAt: input.testConnection ? new Date() : existing?.lastTestedAt ?? null,
            updatedAt: new Date(),
          },
        });

      return {
        configured: true,
        webhookUrl: `${env.BETTER_AUTH_URL.replace(/\/$/, '')}/api/webhooks/pluggy/${ctx.user.id}?secret=${webhookSecret}`,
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

      const clientId = decryptSecret(cred.encryptedClientId, env.APP_ENCRYPTION_KEY);
      const clientSecret = decryptSecret(cred.encryptedClientSecret, env.APP_ENCRYPTION_KEY);

      const client = new PluggyClient();
      await client.authenticate(clientId, clientSecret);

      const webhookUrl = `${env.BETTER_AUTH_URL.replace(/\/$/, '')}/api/webhooks/pluggy/${ctx.user.id}?secret=${cred.webhookSecret}`;

      return client.createConnectToken({
        itemId: input?.itemId,
        webhookUrl,
        clientUserId: ctx.user.id,
      });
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
