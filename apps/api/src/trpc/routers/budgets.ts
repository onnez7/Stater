import { randomUUID } from 'node:crypto';
import {
  addMonthsIso,
  computeBudgetSummary,
  computeGoalProjection,
  convertMoneyMinor,
} from '@upside/core';
import {
  budget,
  category,
  financialAccount,
  savingsGoal,
  transaction,
} from '@upside/db';
import {
  contributeGoalSchema,
  createGoalSchema,
  updateGoalSchema,
  upsertBudgetSchema,
  type BudgetBucket,
  type Currency,
  type GoalStatus,
} from '@upside/validators';
import { TRPCError } from '@trpc/server';
import { and, asc, eq, gte, inArray, isNull, lte, or } from 'drizzle-orm';
import { z } from 'zod';
import {
  getLatestRatesToBrl,
  getSpaceBaseCurrency,
  todayIsoDate,
} from '../../lib/finance-helpers';
import { createTRPCRouter, spaceProcedure } from '../init';

export const budgetsRouter = createTRPCRouter({
  summary: spaceProcedure
    .input(z.object({ yearMonth: z.string().regex(/^\d{4}-\d{2}$/).optional() }).optional())
    .query(async ({ ctx, input }) => {
      const spaceCurrency = await getSpaceBaseCurrency(ctx.db, ctx.spaceId);
      const { rates } = await getLatestRatesToBrl(ctx.db);
      const yearMonth = input?.yearMonth ?? todayIsoDate().slice(0, 7);
      const prevYearMonth = addMonthsIso(`${yearMonth}-01`, -1).slice(0, 7);

      const prevStart = `${prevYearMonth}-01`;
      const curEnd = `${yearMonth}-31`;

      const [budgetRows, catRows, activeAccs, txs] = await Promise.all([
        ctx.db
          .select()
          .from(budget)
          .where(
            and(
              eq(budget.spaceId, ctx.spaceId),
              or(eq(budget.yearMonth, 'recurring'), eq(budget.yearMonth, yearMonth)),
            ),
          ),
        ctx.db
          .select()
          .from(category)
          .where(and(eq(category.spaceId, ctx.spaceId), isNull(category.deletedAt))),
        ctx.db
          .select({ id: financialAccount.id })
          .from(financialAccount)
          .where(and(eq(financialAccount.spaceId, ctx.spaceId), isNull(financialAccount.deletedAt))),
        ctx.db
          .select()
          .from(transaction)
          .where(
            and(
              eq(transaction.spaceId, ctx.spaceId),
              isNull(transaction.deletedAt),
              gte(transaction.date, prevStart),
              lte(transaction.date, curEnd),
            ),
          ),
      ]);

      const activeAccSet = new Set(activeAccs.map((a) => a.id));
      const catMap = new Map(catRows.map((c) => [c.id, c]));

      // Prefer month-specific override over recurring budget for the same category
      const selectedBudgets = new Map<string, typeof budgetRows[number]>();
      for (const b of budgetRows) {
        const existing = selectedBudgets.get(b.categoryId);
        if (!existing || b.yearMonth === yearMonth) {
          selectedBudgets.set(b.categoryId, b);
        }
      }

      const curExpByCat = new Map<string, bigint>();
      const prevExpByCat = new Map<string, bigint>();
      let monthlyIncomeMinor = 0n;

      for (const tx of txs) {
        if (!activeAccSet.has(tx.accountId) || tx.kind === 'transfer') continue;
        const conv = convertMoneyMinor(
          tx.amountMinor,
          tx.currency as Currency,
          spaceCurrency,
          rates,
        );
        const ym = tx.date.slice(0, 7);

        if (tx.kind === 'income' || conv > 0n) {
          if (ym === yearMonth) {
            monthlyIncomeMinor += conv > 0n ? conv : -conv;
          }
          continue;
        }

        if (!tx.categoryId) continue;
        const abs = conv < 0n ? -conv : conv;
        if (ym === yearMonth) {
          curExpByCat.set(tx.categoryId, (curExpByCat.get(tx.categoryId) ?? 0n) + abs);
        } else if (ym === prevYearMonth) {
          prevExpByCat.set(tx.categoryId, (prevExpByCat.get(tx.categoryId) ?? 0n) + abs);
        }
      }

      const computed = computeBudgetSummary({
        monthlyIncomeMinor,
        expensesByCategory: curExpByCat,
        prevMonthExpensesByCategory: prevExpByCat,
        budgets: Array.from(selectedBudgets.values()).map((b) => {
          const cat = catMap.get(b.categoryId);
          return {
            id: b.id,
            categoryId: b.categoryId,
            categoryName: cat?.name ?? 'Categoria',
            categoryColor: cat?.color ?? '#FF6A1A',
            limitMinor: convertMoneyMinor(
              b.limitMinor,
              b.currency as Currency,
              spaceCurrency,
              rates,
            ),
            rolloverEnabled: b.rolloverEnabled,
            bucket: b.bucket as BudgetBucket,
            alertThresholdPct: b.alertThresholdPct,
          };
        }),
      });

      return {
        yearMonth,
        spaceCurrency,
        ...computed,
      };
    }),

  upsert: spaceProcedure
    .input(upsertBudgetSchema)
    .mutation(async ({ ctx, input }) => {
      const id = randomUUID();
      const [saved] = await ctx.db
        .insert(budget)
        .values({
          id,
          spaceId: ctx.spaceId,
          categoryId: input.categoryId,
          yearMonth: input.yearMonth,
          limitMinor: input.limitMinor,
          currency: input.currency,
          rolloverEnabled: input.rolloverEnabled,
          bucket: input.bucket,
          alertThresholdPct: input.alertThresholdPct,
        })
        .onConflictDoUpdate({
          target: [budget.spaceId, budget.categoryId, budget.yearMonth],
          set: {
            limitMinor: input.limitMinor,
            currency: input.currency,
            rolloverEnabled: input.rolloverEnabled,
            bucket: input.bucket,
            alertThresholdPct: input.alertThresholdPct,
            updatedAt: new Date(),
          },
        })
        .returning();

      return saved!;
    }),

  delete: spaceProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .delete(budget)
        .where(and(eq(budget.id, input.id), eq(budget.spaceId, ctx.spaceId)));
      return { ok: true };
    }),

  listGoals: spaceProcedure.query(async ({ ctx }) => {
    const today = todayIsoDate();
    const [goals, accounts] = await Promise.all([
      ctx.db
        .select()
        .from(savingsGoal)
        .where(and(eq(savingsGoal.spaceId, ctx.spaceId), isNull(savingsGoal.deletedAt)))
        .orderBy(asc(savingsGoal.status), asc(savingsGoal.name)),
      ctx.db
        .select()
        .from(financialAccount)
        .where(and(eq(financialAccount.spaceId, ctx.spaceId), isNull(financialAccount.deletedAt))),
    ]);

    const accMap = new Map(accounts.map((a) => [a.id, a]));

    return goals.map((g) => {
      const linked = g.accountId ? accMap.get(g.accountId) : undefined;
      const effectiveCurrentMinor = linked ? linked.balanceMinor : g.currentAmountMinor;
      const proj = computeGoalProjection({
        currentAmountMinor: effectiveCurrentMinor,
        targetAmountMinor: g.targetAmountMinor,
        targetDate: g.targetDate,
        monthlyContributionMinor: g.monthlyContributionMinor,
        today,
      });

      return {
        ...g,
        currency: g.currency as Currency,
        status: g.status as GoalStatus,
        linkedAccountName: linked?.name ?? null,
        effectiveCurrentMinor,
        ...proj,
      };
    });
  }),

  createGoal: spaceProcedure
    .input(createGoalSchema)
    .mutation(async ({ ctx, input }) => {
      const id = randomUUID();
      const [created] = await ctx.db
        .insert(savingsGoal)
        .values({
          id,
          spaceId: ctx.spaceId,
          accountId: input.accountId ?? null,
          name: input.name,
          icon: input.icon,
          color: input.color,
          currency: input.currency,
          targetAmountMinor: input.targetAmountMinor,
          currentAmountMinor: input.currentAmountMinor,
          targetDate: input.targetDate ?? null,
          monthlyContributionMinor: input.monthlyContributionMinor ?? null,
          status:
            input.currentAmountMinor >= input.targetAmountMinor ? 'completed' : 'active',
          notes: input.notes ?? null,
        })
        .returning();
      return created!;
    }),

  updateGoal: spaceProcedure
    .input(updateGoalSchema)
    .mutation(async ({ ctx, input }) => {
      const [existing] = await ctx.db
        .select()
        .from(savingsGoal)
        .where(
          and(
            eq(savingsGoal.id, input.id),
            eq(savingsGoal.spaceId, ctx.spaceId),
            isNull(savingsGoal.deletedAt),
          ),
        )
        .limit(1);

      if (!existing) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Meta nao encontrada.' });
      }

      const [updated] = await ctx.db
        .update(savingsGoal)
        .set({
          ...(input.accountId !== undefined ? { accountId: input.accountId } : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.color !== undefined ? { color: input.color } : {}),
          ...(input.targetAmountMinor !== undefined
            ? { targetAmountMinor: input.targetAmountMinor }
            : {}),
          ...(input.currentAmountMinor !== undefined
            ? { currentAmountMinor: input.currentAmountMinor }
            : {}),
          ...(input.targetDate !== undefined ? { targetDate: input.targetDate } : {}),
          ...(input.monthlyContributionMinor !== undefined
            ? { monthlyContributionMinor: input.monthlyContributionMinor }
            : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          updatedAt: new Date(),
        })
        .where(eq(savingsGoal.id, existing.id))
        .returning();
      return updated!;
    }),

  contributeGoal: spaceProcedure
    .input(contributeGoalSchema)
    .mutation(async ({ ctx, input }) => {
      const [existing] = await ctx.db
        .select()
        .from(savingsGoal)
        .where(
          and(
            eq(savingsGoal.id, input.id),
            eq(savingsGoal.spaceId, ctx.spaceId),
            isNull(savingsGoal.deletedAt),
          ),
        )
        .limit(1);

      if (!existing) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Meta nao encontrada.' });
      }

      const nextCurrent = existing.currentAmountMinor + input.amountMinor;
      const nextStatus: GoalStatus =
        nextCurrent >= existing.targetAmountMinor ? 'completed' : (existing.status as GoalStatus);

      const [updated] = await ctx.db
        .update(savingsGoal)
        .set({
          currentAmountMinor: nextCurrent,
          status: nextStatus,
          updatedAt: new Date(),
        })
        .where(eq(savingsGoal.id, existing.id))
        .returning();
      return updated!;
    }),

  deleteGoal: spaceProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(savingsGoal)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(savingsGoal.id, input.id), eq(savingsGoal.spaceId, ctx.spaceId)));
      return { ok: true };
    }),
});
