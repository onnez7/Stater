import { randomBytes, randomUUID } from 'node:crypto';
import { appInvite, auditLog } from '@stater/db';
import { ResendClient, buildInviteEmailHtml } from '@stater/integrations';
import { createInviteSchema } from '@stater/validators';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { env } from '../../env';
import { validateInviteCode } from '../../middleware/invite-guard';
import { createTRPCRouter, protectedProcedure, publicProcedure } from '../init';

export const invitesRouter = createTRPCRouter({
  list: protectedProcedure.query(async ({ ctx }) => {
    const items = await ctx.db
      .select()
      .from(appInvite)
      .where(eq(appInvite.createdByUserId, ctx.user.id))
      .orderBy(desc(appInvite.createdAt));

    return items.map((item) => ({
      ...item,
      inviteUrl: `${env.APP_URL}/sign-up?invite=${item.code}`,
    }));
  }),

  create: protectedProcedure.input(createInviteSchema).mutation(async ({ ctx, input }) => {
    const code = randomBytes(6).toString('hex').toUpperCase();
    const expiresAt = new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000);
    const id = randomUUID();

    const [created] = await ctx.db
      .insert(appInvite)
      .values({
        id,
        code,
        createdByUserId: ctx.user.id,
        email: input.email ?? null,
        maxUses: input.maxUses,
        expiresAt,
      })
      .returning();

    await ctx.db.insert(auditLog).values({
      id: randomUUID(),
      spaceId: ctx.activeSpaceId,
      userId: ctx.user.id,
      action: 'invite.created',
      entityType: 'app_invite',
      entityId: id,
      metadata: { maxUses: input.maxUses, restrictedEmail: Boolean(input.email) },
    });

    const inviteUrl = `${env.APP_URL}/sign-up?invite=${code}`;
    let emailSent = false;
    if (input.email) {
      const resend = new ResendClient(env.RESEND_API_KEY, env.EMAIL_FROM, env.RESEND_API_URL);
      try {
        const sent = await resend.sendEmail({
          to: input.email,
          subject: `${ctx.user.name} convidou você para o Stater`,
          html: buildInviteEmailHtml({
            inviterName: ctx.user.name,
            inviteUrl,
            code,
          }),
        });
        emailSent = sent.delivered;
      } catch (err) {
        console.warn('[stater-invites] Resend invite email failed:', err);
      }
    }

    return {
      ...created!,
      inviteUrl,
      emailSent,
    };
  }),

  revoke: protectedProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(appInvite)
        .set({ revokedAt: new Date() })
        .where(and(eq(appInvite.id, input.id), eq(appInvite.createdByUserId, ctx.user.id)));

      return { ok: true };
    }),

  validate: publicProcedure
    .input(
      z.object({
        code: z.string().min(1),
        email: z.string().optional(),
      }),
    )
    .query(async ({ input }) => {
      return validateInviteCode(input.code, input.email);
    }),
});
