import { randomUUID } from 'node:crypto';
import { auditLog, member, organization, spaceSettings, userPreferences } from '@stater/db';
import { updateDashboardLayoutSchema, userPreferencesSchema } from '@stater/validators';
import { eq } from 'drizzle-orm';
import { env } from '../../env';
import { createTRPCRouter, protectedProcedure, publicProcedure } from '../init';

export const meRouter = createTRPCRouter({
  authProviders: publicProcedure.query(() => ({
    google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
    apple: Boolean(env.APPLE_CLIENT_ID && env.APPLE_CLIENT_SECRET),
    inviteOnly: env.INVITE_ONLY,
  })),

  get: protectedProcedure.query(async ({ ctx }) => {
    let [prefs] = await ctx.db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, ctx.user.id))
      .limit(1);

    if (!prefs) {
      [prefs] = await ctx.db
        .insert(userPreferences)
        .values({
          userId: ctx.user.id,
          theme: 'dark',
          locale: 'pt-BR',
          privacyMode: false,
          baseCurrency: 'BRL',
          aiProviderMode: 'local',
        })
        .returning();
    }

    const memberships = await ctx.db
      .select({
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
        role: member.role,
        kind: spaceSettings.kind,
        baseCurrency: spaceSettings.baseCurrency,
        accentColor: spaceSettings.accentColor,
        cnpj: spaceSettings.cnpj,
      })
      .from(member)
      .innerJoin(organization, eq(member.organizationId, organization.id))
      .leftJoin(spaceSettings, eq(organization.id, spaceSettings.organizationId))
      .where(eq(member.userId, ctx.user.id));

    const activeSpace =
      memberships.find((s) => s.id === ctx.activeSpaceId) ?? memberships[0] ?? null;

    return {
      user: ctx.user,
      preferences: prefs!,
      activeSpace,
      spacesCount: memberships.length,
    };
  }),

  updatePreferences: protectedProcedure
    .input(userPreferencesSchema)
    .mutation(async ({ ctx, input }) => {
      const [updated] = await ctx.db
        .insert(userPreferences)
        .values({
          userId: ctx.user.id,
          theme: input.theme ?? 'dark',
          locale: input.locale ?? 'pt-BR',
          privacyMode: input.privacyMode ?? false,
          baseCurrency: input.baseCurrency ?? 'BRL',
          aiProviderMode: input.aiProviderMode ?? 'local',
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: userPreferences.userId,
          set: {
            ...(input.theme !== undefined ? { theme: input.theme } : {}),
            ...(input.locale !== undefined ? { locale: input.locale } : {}),
            ...(input.privacyMode !== undefined ? { privacyMode: input.privacyMode } : {}),
            ...(input.baseCurrency !== undefined ? { baseCurrency: input.baseCurrency } : {}),
            ...(input.aiProviderMode !== undefined
              ? { aiProviderMode: input.aiProviderMode }
              : {}),
            updatedAt: new Date(),
          },
        })
        .returning();

      return updated!;
    }),

  updateDashboardLayout: protectedProcedure
    .input(updateDashboardLayoutSchema)
    .mutation(async ({ ctx, input }) => {
      const sorted = [...input.widgets].sort((a, b) => a.order - b.order);
      const [updated] = await ctx.db
        .insert(userPreferences)
        .values({
          userId: ctx.user.id,
          theme: 'dark',
          locale: 'pt-BR',
          privacyMode: false,
          baseCurrency: 'BRL',
          aiProviderMode: 'local',
          dashboardLayout: sorted,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: userPreferences.userId,
          set: {
            dashboardLayout: sorted,
            updatedAt: new Date(),
          },
        })
        .returning();

      return updated!.dashboardLayout ?? sorted;
    }),

  exportData: protectedProcedure.query(async ({ ctx }) => {
    const [prefs] = await ctx.db
      .select()
      .from(userPreferences)
      .where(eq(userPreferences.userId, ctx.user.id))
      .limit(1);

    const spaces = await ctx.db
      .select({
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
        role: member.role,
        kind: spaceSettings.kind,
        baseCurrency: spaceSettings.baseCurrency,
        accentColor: spaceSettings.accentColor,
        cnpj: spaceSettings.cnpj,
      })
      .from(member)
      .innerJoin(organization, eq(member.organizationId, organization.id))
      .leftJoin(spaceSettings, eq(organization.id, spaceSettings.organizationId))
      .where(eq(member.userId, ctx.user.id));

    const logs = await ctx.db
      .select()
      .from(auditLog)
      .where(eq(auditLog.userId, ctx.user.id))
      .limit(200);

    await ctx.db.insert(auditLog).values({
      id: randomUUID(),
      spaceId: ctx.activeSpaceId,
      userId: ctx.user.id,
      action: 'user.data_exported',
      entityType: 'user',
      entityId: ctx.user.id,
    });

    return {
      exportedAt: new Date().toISOString(),
      user: {
        id: ctx.user.id,
        name: ctx.user.name,
        email: ctx.user.email,
        createdAt: ctx.user.createdAt,
      },
      preferences: prefs ?? null,
      spaces,
      recentAuditLogs: logs,
    };
  }),
});
