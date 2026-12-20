import { randomUUID } from 'node:crypto';
import { matchesRule } from '@upside/core';
import { rule, transaction, transactionTag } from '@upside/db';
import { createRuleSchema, ruleConditionSchema, updateRuleSchema, type TransactionKind } from '@upside/validators';
import { TRPCError } from '@trpc/server';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createTRPCRouter, spaceProcedure } from '../init';

export const rulesRouter = createTRPCRouter({
  list: spaceProcedure.query(async ({ ctx }) => {
    return ctx.db
      .select()
      .from(rule)
      .where(eq(rule.spaceId, ctx.spaceId))
      .orderBy(asc(rule.priority), asc(rule.createdAt));
  }),

  create: spaceProcedure.input(createRuleSchema).mutation(async ({ ctx, input }) => {
    const [created] = await ctx.db
      .insert(rule)
      .values({
        id: randomUUID(),
        spaceId: ctx.spaceId,
        name: input.name,
        priority: input.priority,
        enabled: input.enabled,
        conditions: input.conditions,
        actions: input.actions,
      })
      .returning();

    return created!;
  }),

  update: spaceProcedure.input(updateRuleSchema).mutation(async ({ ctx, input }) => {
    const [updated] = await ctx.db
      .update(rule)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(input.conditions !== undefined ? { conditions: input.conditions } : {}),
        ...(input.actions !== undefined ? { actions: input.actions } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(rule.id, input.id), eq(rule.spaceId, ctx.spaceId)))
      .returning();

    if (!updated) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Regra nao encontrada.' });
    }
    return updated;
  }),

  delete: spaceProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .delete(rule)
        .where(and(eq(rule.id, input.id), eq(rule.spaceId, ctx.spaceId)));
      return { ok: true };
    }),

  testPreview: spaceProcedure
    .input(z.object({ conditions: z.array(ruleConditionSchema).min(1) }))
    .query(async ({ ctx, input }) => {
      const recent = await ctx.db
        .select()
        .from(transaction)
        .where(and(eq(transaction.spaceId, ctx.spaceId), isNull(transaction.deletedAt)))
        .orderBy(desc(transaction.date), desc(transaction.createdAt))
        .limit(200);

      const syntheticRule = {
        id: 'preview',
        priority: 1,
        enabled: true,
        conditions: input.conditions,
        actions: {},
      };

      const matched = recent.filter((tx) =>
        matchesRule(
          {
            description: tx.description,
            merchantName: tx.merchantName,
            amountMinor: tx.amountMinor,
            accountId: tx.accountId,
            kind: tx.kind as TransactionKind,
          },
          syntheticRule,
        ),
      );

      return {
        matchCount: matched.length,
        sample: matched.slice(0, 10).map((tx) => ({
          id: tx.id,
          date: tx.date,
          description: tx.description,
          amountMinor: tx.amountMinor,
          currency: tx.currency,
        })),
      };
    }),

  applyToExisting: spaceProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const [foundRule] = await ctx.db
        .select()
        .from(rule)
        .where(and(eq(rule.id, input.id), eq(rule.spaceId, ctx.spaceId)))
        .limit(1);

      if (!foundRule) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Regra nao encontrada.' });
      }

      const candidates = await ctx.db
        .select()
        .from(transaction)
        .where(and(eq(transaction.spaceId, ctx.spaceId), isNull(transaction.deletedAt)));

      let updatedCount = 0;

      await ctx.db.transaction(async (tx) => {
        for (const item of candidates) {
          const hit = matchesRule(
            {
              description: item.description,
              merchantName: item.merchantName,
              amountMinor: item.amountMinor,
              accountId: item.accountId,
              kind: item.kind as TransactionKind,
            },
            {
              id: foundRule.id,
              priority: foundRule.priority,
              enabled: true,
              conditions: foundRule.conditions,
              actions: foundRule.actions,
            },
          );
          if (!hit) continue;

          await tx
            .update(transaction)
            .set({
              ...(foundRule.actions.categoryId !== undefined
                ? { categoryId: foundRule.actions.categoryId }
                : {}),
              ...(foundRule.actions.merchantName !== undefined
                ? { merchantName: foundRule.actions.merchantName }
                : {}),
              updatedAt: new Date(),
            })
            .where(eq(transaction.id, item.id));

          if (foundRule.actions.tagIds && foundRule.actions.tagIds.length > 0) {
            await tx
              .insert(transactionTag)
              .values(
                foundRule.actions.tagIds.map((tagId) => ({
                  transactionId: item.id,
                  tagId,
                })),
              )
              .onConflictDoNothing();
          }

          updatedCount += 1;
        }

        if (updatedCount > 0) {
          await tx
            .update(rule)
            .set({
              matchCount: sql`${rule.matchCount} + ${updatedCount}`,
              updatedAt: new Date(),
            })
            .where(eq(rule.id, foundRule.id));
        }
      });

      return { updatedCount };
    }),
});
