import { randomBytes, randomUUID } from 'node:crypto';
import { adminAuditLog, appInvite } from '@upside/db';
import { ResendClient, buildInviteEmailHtml } from '@upside/integrations';
import { createInviteSchema } from '@upside/validators';
import { TRPCError } from '@trpc/server';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { env } from '../../env';
import { getNonAdminUserCount, validateInviteCode } from '../../middleware/invite-guard';
import { adminProcedure, createTRPCRouter, publicProcedure } from '../init';

export const invitesRouter = createTRPCRouter({
  list: adminProcedure.query(async ({ ctx }) => {
    const items = await ctx.db
      .select()
      .from(appInvite)
      .orderBy(desc(appInvite.createdAt));

    return items.map((item) => ({
      ...item,
      inviteUrl: `${env.APP_URL}/sign-up?invite=${item.code}`,
    }));
  }),

  create: adminProcedure.input(createInviteSchema).mutation(async ({ ctx, input }) => {
    const currentUsers = await getNonAdminUserCount();
    if (currentUsers >= env.MAX_USERS) {
      throw new TRPCError({
        code: 'PRECONDITION_FAILED',
        message: `Limite máximo de ${env.MAX_USERS} usuários atingido. Remova ou suspenda um usuário antes de gerar novos convites.`,
      });
    }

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

    await ctx.db.insert(adminAuditLog).values({
      id: randomUUID(),
      adminUserId: ctx.user.id,
      action: 'invite.created',
      targetType: 'app_invite',
      targetId: id,
      metadata: { maxUses: input.maxUses, restrictedEmail: Boolean(input.email) },
    });

    const inviteUrl = `${env.APP_URL}/sign-up?invite=${code}`;
    let emailSent = false;
    if (input.email) {
      const resend = new ResendClient(env.RESEND_API_KEY, env.EMAIL_FROM, env.RESEND_API_URL);
      try {
        const sent = await resend.sendEmail({
          to: input.email,
          subject: `${ctx.user.name} convidou você para o Upside`,
          html: buildInviteEmailHtml({
            inviterName: ctx.user.name,
            inviteUrl,
            code,
          }),
        });
        emailSent = sent.delivered;
      } catch (err) {
        console.warn('[Upside-invites] Resend invite email failed:', err);
      }
    }

    return {
      ...created!,
      inviteUrl,
      emailSent,
    };
  }),

  revoke: adminProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(appInvite)
        .set({ revokedAt: new Date() })
        .where(eq(appInvite.id, input.id));

      await ctx.db.insert(adminAuditLog).values({
        id: randomUUID(),
        adminUserId: ctx.user.id,
        action: 'invite.revoked',
        targetType: 'app_invite',
        targetId: input.id,
      });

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
