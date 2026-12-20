import { randomUUID } from 'node:crypto';
import { tag } from '@upside/db';
import { createTagSchema } from '@upside/validators';
import { and, asc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { createTRPCRouter, spaceProcedure } from '../init';

export const tagsRouter = createTRPCRouter({
  list: spaceProcedure.query(async ({ ctx }) => {
    return ctx.db
      .select()
      .from(tag)
      .where(eq(tag.spaceId, ctx.spaceId))
      .orderBy(asc(tag.name));
  }),

  create: spaceProcedure.input(createTagSchema).mutation(async ({ ctx, input }) => {
    const [existing] = await ctx.db
      .select()
      .from(tag)
      .where(and(eq(tag.spaceId, ctx.spaceId), eq(tag.name, input.name)))
      .limit(1);

    if (existing) return existing;

    const [created] = await ctx.db
      .insert(tag)
      .values({
        id: randomUUID(),
        spaceId: ctx.spaceId,
        name: input.name,
        color: input.color,
      })
      .returning();

    return created!;
  }),

  delete: spaceProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .delete(tag)
        .where(and(eq(tag.id, input.id), eq(tag.spaceId, ctx.spaceId)));

      return { ok: true };
    }),
});
