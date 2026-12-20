import { randomInt, randomUUID } from 'node:crypto';
import { whatsappLink, whatsappLinkCode, whatsappMessageLog } from '@upside/db';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { createTRPCRouter, spaceProcedure } from '../init';

export const whatsappRouter = createTRPCRouter({
  getStatus: spaceProcedure.query(async ({ ctx }) => {
    const [link] = await ctx.db
      .select()
      .from(whatsappLink)
      .where(eq(whatsappLink.userId, ctx.user.id))
      .limit(1);

    const [activeCode] = await ctx.db
      .select()
      .from(whatsappLinkCode)
      .where(
        and(
          eq(whatsappLinkCode.userId, ctx.user.id),
          isNull(whatsappLinkCode.usedAt),
          gt(whatsappLinkCode.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(whatsappLinkCode.createdAt))
      .limit(1);

    const recentLogs = link
      ? await ctx.db
          .select()
          .from(whatsappMessageLog)
          .where(eq(whatsappMessageLog.userId, ctx.user.id))
          .orderBy(desc(whatsappMessageLog.createdAt))
          .limit(15)
      : [];

    return {
      linked: Boolean(link?.verifiedAt && !link.optOutAt),
      link: link ?? null,
      activeCode: activeCode
        ? { code: activeCode.code, expiresAt: activeCode.expiresAt }
        : null,
      recentLogs,
    };
  }),

  generateLinkCode: spaceProcedure
    .input(z.object({ acceptLgpdConsent: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      if (!input.acceptLgpdConsent) {
        throw new Error('É necessário aceitar o consentimento LGPD para vincular o WhatsApp.');
      }

      const code = String(randomInt(100000, 999999));
      const expiresAt = new Date(Date.now() + 15 * 60_000); // 15 minutos

      await ctx.db.insert(whatsappLinkCode).values({
        id: randomUUID(),
        userId: ctx.user.id,
        spaceId: ctx.spaceId,
        code,
        expiresAt,
      });

      return { code, expiresAt };
    }),

  updatePreferences: spaceProcedure
    .input(
      z.object({
        proactiveEnabled: z.boolean().optional(),
        autoMergeEnabled: z.boolean().optional(),
        defaultSpaceId: z.string().min(1).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(whatsappLink)
        .set({
          ...(input.proactiveEnabled !== undefined
            ? { proactiveEnabled: input.proactiveEnabled }
            : {}),
          ...(input.autoMergeEnabled !== undefined
            ? { autoMergeEnabled: input.autoMergeEnabled }
            : {}),
          ...(input.defaultSpaceId !== undefined
            ? { defaultSpaceId: input.defaultSpaceId }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(whatsappLink.userId, ctx.user.id));

      return { ok: true };
    }),

  unlink: spaceProcedure.mutation(async ({ ctx }) => {
    await ctx.db.delete(whatsappLink).where(eq(whatsappLink.userId, ctx.user.id));
    return { ok: true };
  }),
});
