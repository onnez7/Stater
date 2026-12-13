import { randomUUID } from 'node:crypto';
import { notificationItem, pushToken } from '@stater/db';
import { registerPushTokenSchema } from '@stater/validators';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { createTRPCRouter, protectedProcedure, spaceProcedure } from '../init';

export const notificationsRouter = createTRPCRouter({
  list: spaceProcedure.query(async ({ ctx }) => {
    const items = await ctx.db
      .select()
      .from(notificationItem)
      .where(
        and(
          eq(notificationItem.spaceId, ctx.spaceId),
          eq(notificationItem.userId, ctx.user.id),
        ),
      )
      .orderBy(desc(notificationItem.createdAt))
      .limit(30);

    const unreadCount = items.filter((i) => !i.readAt).length;
    return { items, unreadCount };
  }),

  markRead: spaceProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(notificationItem)
        .set({ readAt: new Date() })
        .where(
          and(eq(notificationItem.id, input.id), eq(notificationItem.userId, ctx.user.id)),
        );
      return { ok: true };
    }),

  markAllRead: spaceProcedure.mutation(async ({ ctx }) => {
    await ctx.db
      .update(notificationItem)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(notificationItem.spaceId, ctx.spaceId),
          eq(notificationItem.userId, ctx.user.id),
          isNull(notificationItem.readAt),
        ),
      );
    return { ok: true };
  }),

  registerPushToken: protectedProcedure
    .input(registerPushTokenSchema)
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .insert(pushToken)
        .values({
          id: randomUUID(),
          userId: ctx.user.id,
          token: input.token,
          platform: input.platform,
          deviceName: input.deviceName ?? null,
          lastUsedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: pushToken.token,
          set: {
            userId: ctx.user.id,
            platform: input.platform,
            deviceName: input.deviceName ?? null,
            lastUsedAt: new Date(),
          },
        });
      return { ok: true };
    }),
});
