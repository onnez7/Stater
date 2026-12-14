import { randomUUID } from 'node:crypto';
import { category } from '@stater/db';
import { createCategorySchema, updateCategorySchema } from '@stater/validators';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { ensureDefaultCategories } from '../../lib/finance-helpers';
import { createTRPCRouter, spaceProcedure } from '../init';

export const categoriesRouter = createTRPCRouter({
  list: spaceProcedure.query(async ({ ctx }) => {
    await ensureDefaultCategories(ctx.db, ctx.spaceId);

    return ctx.db
      .select()
      .from(category)
      .where(and(eq(category.spaceId, ctx.spaceId), isNull(category.deletedAt)))
      .orderBy(asc(category.kind), asc(category.name));
  }),

  create: spaceProcedure.input(createCategorySchema).mutation(async ({ ctx, input }) => {
    const [created] = await ctx.db
      .insert(category)
      .values({
        id: randomUUID(),
        spaceId: ctx.spaceId,
        name: input.name,
        kind: input.kind,
        parentId: input.parentId ?? null,
        icon: input.icon,
        iconColor: input.iconColor ?? input.color,
        color: input.color,
        isSystem: false,
      })
      .returning();

    return created!;
  }),

  update: spaceProcedure.input(updateCategorySchema).mutation(async ({ ctx, input }) => {
    const [updated] = await ctx.db
      .update(category)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.icon !== undefined ? { icon: input.icon } : {}),
        ...(input.iconColor !== undefined ? { iconColor: input.iconColor } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
      })
      .where(and(eq(category.id, input.id), eq(category.spaceId, ctx.spaceId)))
      .returning();

    return updated ?? null;
  }),

  delete: spaceProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(category)
        .set({ deletedAt: new Date() })
        .where(and(eq(category.id, input.id), eq(category.spaceId, ctx.spaceId)));

      return { ok: true };
    }),
});
