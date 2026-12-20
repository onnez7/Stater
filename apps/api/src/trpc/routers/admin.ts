import { randomUUID } from 'node:crypto';
import { encryptSecret } from '@upside/core/crypto';
import {
  adminAuditLog,
  appInvite,
  globalIntegrationConfig,
  pluggyWebhookEvent,
  session,
  user,
} from '@upside/db';
import { TRPCError } from '@trpc/server';
import { and, count, desc, eq, gt, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import { env } from '../../env';
import { getAiRouterHealth } from '../../lib/ai-router';
import { maskSecret } from '../../lib/pluggy-credentials';
import { adminProcedure, createTRPCRouter } from '../init';

const integrationKeySchema = z.enum([
  'ai_openai',
  'ai_gemini',
  'ai_ollama',
  'ai_whisper',
  'whatsapp_meta',
  'resend',
  'ai_policy',
  'system_flags',
]);

const aiPolicyModeSchema = z.enum(['local_first', 'cloud_only', 'local_only']);

export const adminRouter = createTRPCRouter({
  overview: adminProcedure.query(async ({ ctx }) => {
    const [nonAdminCountRow] = await ctx.db
      .select({ total: count() })
      .from(user)
      .where(ne(user.role, 'admin'));

    const [adminCountRow] = await ctx.db
      .select({ total: count() })
      .from(user)
      .where(eq(user.role, 'admin'));

    const [activeInvitesRow] = await ctx.db
      .select({ total: count() })
      .from(appInvite)
      .where(and(isNull(appInvite.revokedAt), gt(appInvite.expiresAt, new Date())));

    const [lastWebhook] = await ctx.db
      .select()
      .from(pluggyWebhookEvent)
      .orderBy(desc(pluggyWebhookEvent.receivedAt))
      .limit(1);

    const aiHealth = getAiRouterHealth();

    return {
      usersCount: Number(nonAdminCountRow?.total ?? 0),
      maxUsers: env.MAX_USERS,
      adminsCount: Number(adminCountRow?.total ?? 0),
      activeInvitesCount: Number(activeInvitesRow?.total ?? 0),
      systemHealth: {
        database: 'ok',
        ollama: aiHealth.localCircuitOpen ? 'degraded' : 'ok',
        localCircuitOpenUntil: aiHealth.localCircuitOpenUntil,
        lastWebhookAt: lastWebhook?.receivedAt ?? null,
        lastWebhookEvent: lastWebhook?.event ?? null,
      },
    };
  }),

  listUsers: adminProcedure.query(async ({ ctx }) => {
    const users = await ctx.db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        suspended: user.suspended,
        twoFactorEnabled: user.twoFactorEnabled,
        emailVerified: user.emailVerified,
        createdAt: user.createdAt,
      })
      .from(user)
      .orderBy(desc(user.createdAt));

    return {
      users,
      maxUsers: env.MAX_USERS,
      nonAdminCount: users.filter((u) => u.role !== 'admin').length,
    };
  }),

  toggleSuspend: adminProcedure
    .input(z.object({ userId: z.string().min(1), suspended: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      if (input.userId === ctx.user.id) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Você não pode suspender a própria conta.',
        });
      }

      const [target] = await ctx.db
        .select({ id: user.id, role: user.role })
        .from(user)
        .where(eq(user.id, input.userId))
        .limit(1);

      if (!target) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Usuário não encontrado.' });
      }

      if (target.role === 'admin' && input.suspended) {
        const [admins] = await ctx.db
          .select({ total: count() })
          .from(user)
          .where(and(eq(user.role, 'admin'), eq(user.suspended, false)));
        if (Number(admins?.total ?? 0) <= 1) {
          throw new TRPCError({
            code: 'PRECONDITION_FAILED',
            message: 'Não é permitido suspender o último administrador ativo.',
          });
        }
      }

      await ctx.db
        .update(user)
        .set({ suspended: input.suspended, updatedAt: new Date() })
        .where(eq(user.id, input.userId));

      if (input.suspended) {
        await ctx.db.delete(session).where(eq(session.userId, input.userId));
      }

      await ctx.db.insert(adminAuditLog).values({
        id: randomUUID(),
        adminUserId: ctx.user.id,
        action: input.suspended ? 'user.suspended' : 'user.unsuspended',
        targetType: 'user',
        targetId: input.userId,
      });

      return { ok: true };
    }),

  setRole: adminProcedure
    .input(z.object({ userId: z.string().min(1), role: z.enum(['user', 'admin']) }))
    .mutation(async ({ ctx, input }) => {
      if (input.role === 'user') {
        const [admins] = await ctx.db
          .select({ total: count() })
          .from(user)
          .where(eq(user.role, 'admin'));
        if (Number(admins?.total ?? 0) <= 1) {
          const [target] = await ctx.db
            .select({ role: user.role })
            .from(user)
            .where(eq(user.id, input.userId))
            .limit(1);
          if (target?.role === 'admin') {
            throw new TRPCError({
              code: 'PRECONDITION_FAILED',
              message: 'Nunca é permitido rebaixar o último administrador.',
            });
          }
        }
      }

      await ctx.db
        .update(user)
        .set({ role: input.role, updatedAt: new Date() })
        .where(eq(user.id, input.userId));

      await ctx.db.insert(adminAuditLog).values({
        id: randomUUID(),
        adminUserId: ctx.user.id,
        action: 'user.role_changed',
        targetType: 'user',
        targetId: input.userId,
        metadata: { role: input.role },
      });

      return { ok: true };
    }),

  revokeUserSessions: adminProcedure
    .input(z.object({ userId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.delete(session).where(eq(session.userId, input.userId));
      await ctx.db.insert(adminAuditLog).values({
        id: randomUUID(),
        adminUserId: ctx.user.id,
        action: 'user.sessions_revoked',
        targetType: 'user',
        targetId: input.userId,
      });
      return { ok: true };
    }),

  getIntegrations: adminProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db.select().from(globalIntegrationConfig);
    return rows.map((row) => ({
      key: row.key,
      configured: Boolean(row.encryptedPayload || row.publicConfig),
      enabled: row.enabled,
      maskedHint: row.maskedHint,
      publicConfig: row.publicConfig ?? {},
      updatedAt: row.updatedAt,
    }));
  }),

  saveIntegration: adminProcedure
    .input(
      z.object({
        key: integrationKeySchema,
        enabled: z.boolean().default(true),
        secretPayload: z.record(z.string(), z.string()).optional(),
        publicConfig: z.record(z.string(), z.unknown()).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      let encryptedPayload: string | undefined;
      let maskedHint: string | null | undefined;

      if (input.secretPayload && Object.keys(input.secretPayload).length > 0) {
        encryptedPayload = encryptSecret(
          JSON.stringify(input.secretPayload),
          env.APP_ENCRYPTION_KEY,
        );
        const firstVal = Object.values(input.secretPayload).find((v) => v.trim().length > 0);
        maskedHint = maskSecret(firstVal);
      }

      const [existing] = await ctx.db
        .select()
        .from(globalIntegrationConfig)
        .where(eq(globalIntegrationConfig.key, input.key))
        .limit(1);

      if (existing) {
        await ctx.db
          .update(globalIntegrationConfig)
          .set({
            enabled: input.enabled,
            ...(encryptedPayload !== undefined ? { encryptedPayload } : {}),
            ...(maskedHint !== undefined ? { maskedHint } : {}),
            ...(input.publicConfig !== undefined ? { publicConfig: input.publicConfig } : {}),
            updatedByUserId: ctx.user.id,
            updatedAt: new Date(),
          })
          .where(eq(globalIntegrationConfig.key, input.key));
      } else {
        await ctx.db.insert(globalIntegrationConfig).values({
          key: input.key,
          enabled: input.enabled,
          encryptedPayload: encryptedPayload ?? null,
          maskedHint: maskedHint ?? null,
          publicConfig: input.publicConfig ?? null,
          updatedByUserId: ctx.user.id,
        });
      }

      await ctx.db.insert(adminAuditLog).values({
        id: randomUUID(),
        adminUserId: ctx.user.id,
        action: 'integration.updated',
        targetType: 'global_integration_config',
        targetId: input.key,
        metadata: { enabled: input.enabled, rotatedSecret: Boolean(encryptedPayload) },
      });

      return { ok: true, maskedHint: maskedHint ?? existing?.maskedHint ?? null };
    }),

  getAiPolicy: adminProcedure.query(async ({ ctx }) => {
    const [policyRow] = await ctx.db
      .select()
      .from(globalIntegrationConfig)
      .where(eq(globalIntegrationConfig.key, 'ai_policy'))
      .limit(1);

    const [flagsRow] = await ctx.db
      .select()
      .from(globalIntegrationConfig)
      .where(eq(globalIntegrationConfig.key, 'system_flags'))
      .limit(1);

    const cfg = (policyRow?.publicConfig ?? {}) as Record<string, unknown>;
    const flags = (flagsRow?.publicConfig ?? {}) as Record<string, unknown>;

    return {
      chat: (cfg.chat as string) ?? 'local_first',
      categorize: (cfg.categorize as string) ?? 'local_first',
      vision: (cfg.vision as string) ?? 'local_first',
      transcribe: (cfg.transcribe as string) ?? 'local_first',
      neverSendMediaToCloud: Boolean(cfg.neverSendMediaToCloud ?? false),
      dailyUserCostCapUsdCents: Number(cfg.dailyUserCostCapUsdCents ?? 50),
      mcpEnabled: Boolean(flags.mcpEnabled ?? false),
    };
  }),

  saveAiPolicy: adminProcedure
    .input(
      z.object({
        chat: aiPolicyModeSchema.default('local_first'),
        categorize: aiPolicyModeSchema.default('local_first'),
        vision: aiPolicyModeSchema.default('local_first'),
        transcribe: aiPolicyModeSchema.default('local_first'),
        neverSendMediaToCloud: z.boolean().default(false),
        dailyUserCostCapUsdCents: z.number().int().min(1).max(10_000).default(50),
        mcpEnabled: z.boolean().default(false),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const policyConfig = {
        chat: input.chat,
        categorize: input.categorize,
        vision: input.vision,
        transcribe: input.transcribe,
        neverSendMediaToCloud: input.neverSendMediaToCloud,
        dailyUserCostCapUsdCents: input.dailyUserCostCapUsdCents,
      };

      await ctx.db
        .insert(globalIntegrationConfig)
        .values({
          key: 'ai_policy',
          enabled: true,
          publicConfig: policyConfig,
          updatedByUserId: ctx.user.id,
        })
        .onConflictDoUpdate({
          target: globalIntegrationConfig.key,
          set: {
            publicConfig: policyConfig,
            updatedByUserId: ctx.user.id,
            updatedAt: new Date(),
          },
        });

      await ctx.db
        .insert(globalIntegrationConfig)
        .values({
          key: 'system_flags',
          enabled: true,
          publicConfig: { mcpEnabled: input.mcpEnabled },
          updatedByUserId: ctx.user.id,
        })
        .onConflictDoUpdate({
          target: globalIntegrationConfig.key,
          set: {
            publicConfig: { mcpEnabled: input.mcpEnabled },
            updatedByUserId: ctx.user.id,
            updatedAt: new Date(),
          },
        });

      await ctx.db.insert(adminAuditLog).values({
        id: randomUUID(),
        adminUserId: ctx.user.id,
        action: 'ai_policy.updated',
        targetType: 'global_integration_config',
        targetId: 'ai_policy',
        metadata: { ...policyConfig, mcpEnabled: input.mcpEnabled },
      });

      return { ok: true };
    }),

  auditLogs: adminProcedure.query(async ({ ctx }) => {
    return ctx.db
      .select()
      .from(adminAuditLog)
      .orderBy(desc(adminAuditLog.createdAt))
      .limit(100);
  }),

  completePasswordChange: adminProcedure.mutation(async ({ ctx }) => {
    await ctx.db
      .update(user)
      .set({ mustChangePassword: false, updatedAt: new Date() })
      .where(eq(user.id, ctx.user.id));

    await ctx.db.insert(adminAuditLog).values({
      id: randomUUID(),
      adminUserId: ctx.user.id,
      action: 'admin.password_rotated',
      targetType: 'user',
      targetId: ctx.user.id,
    });

    return { ok: true };
  }),
});
