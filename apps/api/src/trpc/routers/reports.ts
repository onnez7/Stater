import {
  addMonthsIso,
  applyIofMinor,
  buildAccountantCsv,
  calculateNetWorthSummary,
  computeCategoryMonthPivot,
  computeSankeyFlow,
  computeScenarioProjection,
  computeSpendingHeatmap,
  computeTreemapBreakdown,
  computeYearInReview,
  convertMoneyMinor,
  normalizeSubscriptionMonthlyMinor,
} from '@upside/core';
import {
  budget,
  category,
  financialAccount,
  investmentPosition,
  member,
  organization,
  spaceSettings,
  subscription,
  transaction,
  userPreferences,
} from '@upside/db';
import {
  accountantExportInputSchema,
  reportsAdvancedInputSchema,
  scenarioSimulationInputSchema,
  type AccountClassification,
  type AccountType,
  type Currency,
  type SubscriptionCycle,
} from '@upside/validators';
import { and, asc, desc, eq, gte, inArray, isNull, lte, or } from 'drizzle-orm';
import { z } from 'zod';
import {
  getLatestRatesToBrl,
  getSpaceBaseCurrency,
  todayIsoDate,
} from '../../lib/finance-helpers';
import { createTRPCRouter, protectedProcedure, spaceProcedure } from '../init';

function buildMonthList(endYm: string, count: number): string[] {
  const anchor = `${endYm}-01`;
  const list: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    list.push(addMonthsIso(anchor, -i).slice(0, 7));
  }
  return list;
}

export const reportsRouter = createTRPCRouter({
  advanced: spaceProcedure
    .input(reportsAdvancedInputSchema.optional())
    .query(async ({ ctx, input }) => {
      const monthsCount = input?.months ?? 6;
      const today = todayIsoDate();
      const targetYear = input?.year ?? Number(today.slice(0, 4));
      const months = buildMonthList(today.slice(0, 7), monthsCount);
      const startDate = `${months[0]}-01`;
      const heatmapStart = addMonthsIso(`${today.slice(0, 7)}-01`, -3);
      const queryFrom = startDate < heatmapStart ? startDate : heatmapStart;

      const spaceCurrency = await getSpaceBaseCurrency(ctx.db, ctx.spaceId);
      const { rates } = await getLatestRatesToBrl(ctx.db);

      const [cats, accs, txs, budgetRows] = await Promise.all([
        ctx.db
          .select()
          .from(category)
          .where(and(eq(category.spaceId, ctx.spaceId), isNull(category.deletedAt))),
        ctx.db
          .select()
          .from(financialAccount)
          .where(and(eq(financialAccount.spaceId, ctx.spaceId), isNull(financialAccount.deletedAt))),
        ctx.db
          .select()
          .from(transaction)
          .where(
            and(
              eq(transaction.spaceId, ctx.spaceId),
              isNull(transaction.deletedAt),
              gte(transaction.date, queryFrom),
              lte(transaction.date, today),
            ),
          )
          .orderBy(asc(transaction.date)),
        ctx.db.select().from(budget).where(eq(budget.spaceId, ctx.spaceId)),
      ]);

      const activeAccSet = new Set(accs.map((a) => a.id));
      const catMap = new Map(cats.map((c) => [c.id, c]));

      let incomeTotalMinor = 0n;
      let expenseTotalMinor = 0n;
      const byCategory = new Map<
        string,
        { categoryName: string; color: string; amountMinor: bigint }
      >();
      const dailyExpensesMinor = new Map<string, bigint>();
      const pivotTxs: Array<{
        date: string;
        categoryName: string;
        color?: string;
        amountMinor: bigint;
      }> = [];

      for (const tx of txs) {
        if (!activeAccSet.has(tx.accountId) || tx.kind === 'transfer') continue;
        const conv = convertMoneyMinor(tx.amountMinor, tx.currency as Currency, spaceCurrency, rates);

        if (tx.kind === 'income' || conv > 0n) {
          if (tx.date >= startDate) {
            incomeTotalMinor += conv > 0n ? conv : -conv;
          }
          continue;
        }

        const abs = conv < 0n ? -conv : conv;
        dailyExpensesMinor.set(tx.date, (dailyExpensesMinor.get(tx.date) ?? 0n) + abs);

        if (tx.date >= startDate) {
          expenseTotalMinor += abs;
          const cat = tx.categoryId ? catMap.get(tx.categoryId) : undefined;
          const catName = cat?.name ?? 'Sem categoria';
          const color = cat?.color ?? '#FF6A1A';

          const existing = byCategory.get(catName) ?? {
            categoryName: catName,
            color,
            amountMinor: 0n,
          };
          existing.amountMinor += abs;
          byCategory.set(catName, existing);

          pivotTxs.push({
            date: tx.date,
            categoryName: catName,
            color,
            amountMinor: -abs,
          });
        }
      }

      const categoryBreakdown = Array.from(byCategory.values());
      const sankey = computeSankeyFlow({
        incomeMinor: incomeTotalMinor,
        expensesByCategory: categoryBreakdown,
      });
      const pivot = computeCategoryMonthPivot({ months, transactions: pivotTxs });
      const treemap = computeTreemapBreakdown(categoryBreakdown);
      const heatmap = computeSpendingHeatmap({
        endDateIso: today,
        days: 90,
        dailyExpensesMinor,
      });

      const netSavingsMinor = incomeTotalMinor - expenseTotalMinor;
      const savingsRatePct =
        incomeTotalMinor > 0n
          ? Number(((Number(netSavingsMinor) / Number(incomeTotalMinor)) * 100).toFixed(1))
          : 0;

      // Annual budget planning across 12 months
      const yearMonths = Array.from(
        { length: 12 },
        (_, i) => `${targetYear}-${String(i + 1).padStart(2, '0')}`,
      );
      const recurringBudgets = new Map<string, (typeof budgetRows)[number]>();
      const overrideBudgets = new Map<string, (typeof budgetRows)[number]>();

      for (const b of budgetRows) {
        if (b.yearMonth === 'recurring') {
          recurringBudgets.set(b.categoryId, b);
        } else if (b.yearMonth.startsWith(`${targetYear}-`)) {
          overrideBudgets.set(`${b.categoryId}:${b.yearMonth}`, b);
        }
      }

      const planCategories = Array.from(
        new Set([...recurringBudgets.keys(), ...Array.from(overrideBudgets.values()).map((b) => b.categoryId)]),
      );

      let totalAnnualLimitMinor = 0n;
      const annualPlanRows = planCategories.map((catId) => {
        const cat = catMap.get(catId);
        let rowTotal = 0n;
        const monthlyLimitsMinor = yearMonths.map((ym) => {
          const item = overrideBudgets.get(`${catId}:${ym}`) ?? recurringBudgets.get(catId);
          const val = item
            ? convertMoneyMinor(item.limitMinor, item.currency as Currency, spaceCurrency, rates)
            : 0n;
          rowTotal += val;
          return val;
        });
        totalAnnualLimitMinor += rowTotal;
        return {
          categoryId: catId,
          categoryName: cat?.name ?? 'Categoria',
          color: cat?.color ?? '#FF6A1A',
          monthlyLimitsMinor,
          annualTotalMinor: rowTotal,
        };
      });

      return {
        spaceCurrency,
        months,
        incomeTotalMinor,
        expenseTotalMinor,
        netSavingsMinor,
        savingsRatePct,
        sankey,
        pivot,
        treemap,
        heatmap,
        annualBudgetPlan: {
          year: targetYear,
          months: yearMonths,
          rows: annualPlanRows,
          totalAnnualLimitMinor,
        },
      };
    }),

  compareSpaces: protectedProcedure
    .input(z.object({ months: z.number().int().min(1).max(12).default(3) }).optional())
    .query(async ({ ctx, input }) => {
      const monthsCount = input?.months ?? 3;
      const today = todayIsoDate();
      const startDate = `${buildMonthList(today.slice(0, 7), monthsCount)[0]}-01`;

      const [prefs] = await ctx.db
        .select()
        .from(userPreferences)
        .where(eq(userPreferences.userId, ctx.user.id))
        .limit(1);
      const consolidatedCurrency = (prefs?.baseCurrency ?? 'BRL') as Currency;
      const { rates } = await getLatestRatesToBrl(ctx.db);

      const spaceRows = await ctx.db
        .select({
          id: organization.id,
          name: organization.name,
          kind: spaceSettings.kind,
          baseCurrency: spaceSettings.baseCurrency,
          accentColor: spaceSettings.accentColor,
          cnpj: spaceSettings.cnpj,
        })
        .from(member)
        .innerJoin(organization, eq(member.organizationId, organization.id))
        .leftJoin(spaceSettings, eq(organization.id, spaceSettings.organizationId))
        .where(eq(member.userId, ctx.user.id))
        .orderBy(asc(organization.name));

      const spaceIds = spaceRows.map((s) => s.id);
      if (spaceIds.length === 0) {
        return {
          months: monthsCount,
          spaces: [],
          consolidated: {
            currency: consolidatedCurrency,
            spacesCount: 0,
            netWorthMinor: 0n,
            totalAssetsMinor: 0n,
            totalLiabilitiesMinor: 0n,
            periodIncomeMinor: 0n,
            periodExpenseMinor: 0n,
            monthlySubscriptionsMinor: 0n,
            investmentsTotalMinor: 0n,
          },
        };
      }

      const [accounts, txs, subs, positions] = await Promise.all([
        ctx.db
          .select()
          .from(financialAccount)
          .where(
            and(
              inArray(financialAccount.spaceId, spaceIds),
              isNull(financialAccount.deletedAt),
              isNull(financialAccount.archivedAt),
            ),
          ),
        ctx.db
          .select()
          .from(transaction)
          .where(
            and(
              inArray(transaction.spaceId, spaceIds),
              isNull(transaction.deletedAt),
              gte(transaction.date, startDate),
              lte(transaction.date, today),
            ),
          ),
        ctx.db
          .select()
          .from(subscription)
          .where(and(inArray(subscription.spaceId, spaceIds), isNull(subscription.deletedAt))),
        ctx.db
          .select()
          .from(investmentPosition)
          .where(and(inArray(investmentPosition.spaceId, spaceIds), isNull(investmentPosition.deletedAt))),
      ]);

      let consNetWorth = 0n;
      let consAssets = 0n;
      let consLiabilities = 0n;
      let consIncome = 0n;
      let consExpense = 0n;
      let consSubs = 0n;
      let consInvestments = 0n;

      const spaces = spaceRows.map((sp) => {
        const spCurr = (sp.baseCurrency ?? 'BRL') as Currency;
        const spAccs = accounts.filter((a) => a.spaceId === sp.id);
        const spAccSet = new Set(spAccs.map((a) => a.id));

        const nw = calculateNetWorthSummary(
          spAccs.map((a) => ({
            id: a.id,
            type: a.type as AccountType,
            classification: a.classification as AccountClassification,
            currency: a.currency as Currency,
            balanceMinor: a.balanceMinor,
            includeInNetWorth: a.includeInNetWorth,
          })),
          spCurr,
          rates,
        );

        let periodIncomeMinor = 0n;
        let periodExpenseMinor = 0n;
        for (const tx of txs) {
          if (tx.spaceId !== sp.id || !spAccSet.has(tx.accountId) || tx.kind === 'transfer') continue;
          const conv = convertMoneyMinor(tx.amountMinor, tx.currency as Currency, spCurr, rates);
          if (tx.kind === 'income' || conv > 0n) {
            periodIncomeMinor += conv > 0n ? conv : -conv;
          } else {
            periodExpenseMinor += conv < 0n ? -conv : conv;
          }
        }

        let monthlySubscriptionsMinor = 0n;
        for (const s of subs) {
          if (s.spaceId !== sp.id || (s.status !== 'active' && s.status !== 'trial')) continue;
          const eff = applyIofMinor(s.amountMinor, s.includeIof, s.iofRateBps);
          const conv = convertMoneyMinor(eff, s.currency as Currency, spCurr, rates);
          monthlySubscriptionsMinor += normalizeSubscriptionMonthlyMinor(
            conv,
            s.billingCycle as SubscriptionCycle,
          );
        }

        let investmentsTotalMinor = 0n;
        for (const pos of positions) {
          if (pos.spaceId !== sp.id) continue;
          const val =
            pos.currentValueMinor > 0n
              ? pos.currentValueMinor
              : BigInt(Math.round(pos.quantity * Number(pos.currentPriceMinor || pos.averagePriceMinor)));
          investmentsTotalMinor += convertMoneyMinor(val, pos.currency as Currency, spCurr, rates);
        }

        consNetWorth += convertMoneyMinor(nw.netWorthMinor, spCurr, consolidatedCurrency, rates);
        consAssets += convertMoneyMinor(nw.totalAssetsMinor, spCurr, consolidatedCurrency, rates);
        consLiabilities += convertMoneyMinor(
          nw.totalLiabilitiesMinor,
          spCurr,
          consolidatedCurrency,
          rates,
        );
        consIncome += convertMoneyMinor(periodIncomeMinor, spCurr, consolidatedCurrency, rates);
        consExpense += convertMoneyMinor(periodExpenseMinor, spCurr, consolidatedCurrency, rates);
        consSubs += convertMoneyMinor(
          monthlySubscriptionsMinor,
          spCurr,
          consolidatedCurrency,
          rates,
        );
        consInvestments += convertMoneyMinor(
          investmentsTotalMinor,
          spCurr,
          consolidatedCurrency,
          rates,
        );

        return {
          id: sp.id,
          name: sp.name,
          kind: (sp.kind ?? 'personal') as 'personal' | 'work' | 'business',
          cnpj: sp.cnpj ?? null,
          baseCurrency: spCurr,
          accentColor: sp.accentColor ?? '#FF6A1A',
          netWorthMinor: nw.netWorthMinor,
          totalAssetsMinor: nw.totalAssetsMinor,
          totalLiabilitiesMinor: nw.totalLiabilitiesMinor,
          periodIncomeMinor,
          periodExpenseMinor,
          monthlySubscriptionsMinor,
          investmentsTotalMinor,
        };
      });

      return {
        months: monthsCount,
        spaces,
        consolidated: {
          currency: consolidatedCurrency,
          spacesCount: spaces.length,
          netWorthMinor: consNetWorth,
          totalAssetsMinor: consAssets,
          totalLiabilitiesMinor: consLiabilities,
          periodIncomeMinor: consIncome,
          periodExpenseMinor: consExpense,
          monthlySubscriptionsMinor: consSubs,
          investmentsTotalMinor: consInvestments,
        },
      };
    }),

  simulateScenario: spaceProcedure
    .input(scenarioSimulationInputSchema.optional())
    .query(async ({ ctx, input }) => {
      const spaceCurrency = await getSpaceBaseCurrency(ctx.db, ctx.spaceId);
      const { rates } = await getLatestRatesToBrl(ctx.db);

      const subs = await ctx.db
        .select()
        .from(subscription)
        .where(
          and(
            eq(subscription.spaceId, ctx.spaceId),
            isNull(subscription.deletedAt),
            or(eq(subscription.status, 'active'), eq(subscription.status, 'trial')),
          ),
        )
        .orderBy(desc(subscription.amountMinor));

      const activeSubscriptions = subs.map((s) => {
        const eff = applyIofMinor(s.amountMinor, s.includeIof, s.iofRateBps);
        const conv = convertMoneyMinor(eff, s.currency as Currency, spaceCurrency, rates);
        const monthlyMinor = normalizeSubscriptionMonthlyMinor(
          conv,
          s.billingCycle as SubscriptionCycle,
        );
        return {
          id: s.id,
          name: s.name,
          brandColor: s.brandColor,
          monthlyMinor,
        };
      });

      const params = input ?? {
        initialAmountMinor: 0n,
        monthlyContributionMinor: 100_000n,
        cancelledSubscriptionMonthlyMinor: 0n,
        extraSavingsMinor: 0n,
        annualReturnPct: 10.5,
        months: 36,
      };

      const projection = computeScenarioProjection(params);

      return {
        spaceCurrency,
        projection,
        activeSubscriptions,
      };
    }),

  accountantExport: spaceProcedure
    .input(accountantExportInputSchema.optional())
    .query(async ({ ctx, input }) => {
      const today = todayIsoDate();
      const dateFrom = input?.dateFrom ?? `${today.slice(0, 7)}-01`;
      const dateTo = input?.dateTo ?? today;

      const spaceCurrency = await getSpaceBaseCurrency(ctx.db, ctx.spaceId);
      const { rates } = await getLatestRatesToBrl(ctx.db);

      const [spaceRow, accs, cats, txs] = await Promise.all([
        ctx.db
          .select({
            name: organization.name,
            cnpj: spaceSettings.cnpj,
          })
          .from(organization)
          .leftJoin(spaceSettings, eq(organization.id, spaceSettings.organizationId))
          .where(eq(organization.id, ctx.spaceId))
          .limit(1),
        ctx.db
          .select()
          .from(financialAccount)
          .where(
            and(
              eq(financialAccount.spaceId, ctx.spaceId),
              isNull(financialAccount.deletedAt),
              isNull(financialAccount.archivedAt),
            ),
          ),
        ctx.db.select().from(category).where(eq(category.spaceId, ctx.spaceId)),
        ctx.db
          .select()
          .from(transaction)
          .where(
            and(
              eq(transaction.spaceId, ctx.spaceId),
              isNull(transaction.deletedAt),
              gte(transaction.date, dateFrom),
              lte(transaction.date, dateTo),
            ),
          )
          .orderBy(asc(transaction.date)),
      ]);

      const nw = calculateNetWorthSummary(
        accs.map((a) => ({
          id: a.id,
          type: a.type as AccountType,
          classification: a.classification as AccountClassification,
          currency: a.currency as Currency,
          balanceMinor: a.balanceMinor,
          includeInNetWorth: a.includeInNetWorth,
        })),
        spaceCurrency,
        rates,
      );

      const accMap = new Map(accs.map((a) => [a.id, a.name]));
      const catMap = new Map(cats.map((c) => [c.id, c.name]));

      let incomeMinor = 0n;
      let expenseMinor = 0n;
      const catTotals = new Map<
        string,
        { categoryName: string; kind: string; amountMinor: bigint }
      >();

      const exportTxs = txs
        .filter((tx) => accMap.has(tx.accountId))
        .map((tx) => {
          const conv = convertMoneyMinor(tx.amountMinor, tx.currency as Currency, spaceCurrency, rates);
          const catName = tx.categoryId ? catMap.get(tx.categoryId) ?? 'Sem categoria' : 'Sem categoria';

          if (tx.kind !== 'transfer') {
            if (tx.kind === 'income' || conv > 0n) {
              const abs = conv > 0n ? conv : -conv;
              incomeMinor += abs;
              const k = `income:${catName}`;
              const prev = catTotals.get(k) ?? {
                categoryName: catName,
                kind: 'Receita',
                amountMinor: 0n,
              };
              prev.amountMinor += abs;
              catTotals.set(k, prev);
            } else {
              const abs = conv < 0n ? -conv : conv;
              expenseMinor += abs;
              const k = `expense:${catName}`;
              const prev = catTotals.get(k) ?? {
                categoryName: catName,
                kind: 'Despesa',
                amountMinor: 0n,
              };
              prev.amountMinor += abs;
              catTotals.set(k, prev);
            }
          }

          return {
            date: tx.date,
            description: tx.description,
            accountName: accMap.get(tx.accountId) ?? 'Conta',
            categoryName: catName,
            kind: tx.kind,
            amountMinor: tx.amountMinor,
            currency: tx.currency as Currency,
          };
        });

      const byCategory = Array.from(catTotals.values()).sort((a, b) =>
        Number(b.amountMinor - a.amountMinor),
      );
      const spaceName = spaceRow[0]?.name ?? 'Espaço';
      const cnpj = spaceRow[0]?.cnpj ?? null;

      const csvContent = buildAccountantCsv({
        spaceName,
        cnpj,
        currency: spaceCurrency,
        dateFrom,
        dateTo,
        incomeMinor,
        expenseMinor,
        netWorthMinor: nw.netWorthMinor,
        byCategory,
        transactions: exportTxs,
      });

      return {
        spaceName,
        cnpj,
        spaceCurrency,
        dateFrom,
        dateTo,
        dre: {
          incomeMinor,
          expenseMinor,
          netMinor: incomeMinor - expenseMinor,
          byCategory,
        },
        netWorthMinor: nw.netWorthMinor,
        transactionsCount: exportTxs.length,
        csvContent,
      };
    }),

  yearInReview: spaceProcedure
    .input(z.object({ year: z.number().int().min(2020).max(2040).optional() }).optional())
    .query(async ({ ctx, input }) => {
      const today = todayIsoDate();
      const year = input?.year ?? Number(today.slice(0, 4));
      const dateFrom = `${year}-01-01`;
      const dateTo = `${year}-12-31`;

      const spaceCurrency = await getSpaceBaseCurrency(ctx.db, ctx.spaceId);
      const { rates } = await getLatestRatesToBrl(ctx.db);

      const [accs, cats, txs, subs] = await Promise.all([
        ctx.db
          .select()
          .from(financialAccount)
          .where(
            and(
              eq(financialAccount.spaceId, ctx.spaceId),
              isNull(financialAccount.deletedAt),
              isNull(financialAccount.archivedAt),
            ),
          ),
        ctx.db
          .select()
          .from(category)
          .where(and(eq(category.spaceId, ctx.spaceId), isNull(category.deletedAt))),
        ctx.db
          .select()
          .from(transaction)
          .where(
            and(
              eq(transaction.spaceId, ctx.spaceId),
              isNull(transaction.deletedAt),
              gte(transaction.date, dateFrom),
              lte(transaction.date, dateTo),
            ),
          )
          .orderBy(asc(transaction.date)),
        ctx.db
          .select()
          .from(subscription)
          .where(
            and(
              eq(subscription.spaceId, ctx.spaceId),
              isNull(subscription.deletedAt),
              or(eq(subscription.status, 'active'), eq(subscription.status, 'trial')),
            ),
          ),
      ]);

      const activeAccSet = new Set(accs.map((a) => a.id));
      const catMap = new Map(cats.map((c) => [c.id, c]));

      const nw = calculateNetWorthSummary(
        accs.map((a) => ({
          id: a.id,
          type: a.type as AccountType,
          classification: a.classification as AccountClassification,
          currency: a.currency as Currency,
          balanceMinor: a.balanceMinor,
          includeInNetWorth: a.includeInNetWorth,
        })),
        spaceCurrency,
        rates,
      );

      let activeSubscriptionsAnnualMinor = 0n;
      for (const s of subs) {
        const eff = applyIofMinor(s.amountMinor, s.includeIof, s.iofRateBps);
        const conv = convertMoneyMinor(eff, s.currency as Currency, spaceCurrency, rates);
        activeSubscriptionsAnnualMinor +=
          normalizeSubscriptionMonthlyMinor(conv, s.billingCycle as SubscriptionCycle) * 12n;
      }

      const mappedTxs = txs
        .filter((tx) => activeAccSet.has(tx.accountId))
        .map((tx) => {
          const cat = tx.categoryId ? catMap.get(tx.categoryId) : undefined;
          const conv = convertMoneyMinor(
            tx.amountMinor,
            tx.currency as Currency,
            spaceCurrency,
            rates,
          );
          return {
            date: tx.date,
            description: tx.description,
            merchantName: tx.merchantName,
            categoryName: cat?.name ?? 'Sem categoria',
            categoryColor: cat?.iconColor ?? cat?.color ?? '#F26B21',
            categoryIcon: cat?.icon ?? 'IconTag',
            kind: tx.kind as 'income' | 'expense' | 'transfer',
            amountMinor: conv,
          };
        });

      return computeYearInReview({
        year,
        currency: spaceCurrency,
        transactions: mappedTxs,
        activeSubscriptionsAnnualMinor,
        activeSubscriptionsCount: subs.length,
        netWorthMinor: nw.netWorthMinor,
      });
    }),
});
