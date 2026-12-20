import {
  applyIofMinor,
  calculateNetWorthSummary,
  computeSafeToSpend,
  convertMoneyMinor,
  normalizeSubscriptionMonthlyMinor,
} from '@upside/core';
import {
  balanceSnapshot,
  budget,
  category,
  financialAccount as account,
  subscription,
  transaction,
} from '@upside/db';
import type {
  AccountClassification,
  AccountType,
  Currency,
  SubscriptionCycle,
  TransactionKind,
} from '@upside/validators';
import { and, asc, desc, eq, gte, isNull, lte, or } from 'drizzle-orm';
import {
  getLatestRatesToBrl,
  getSpaceBaseCurrency,
  todayIsoDate,
} from '../../lib/finance-helpers';
import { createTRPCRouter, spaceProcedure } from '../init';

export const overviewRouter = createTRPCRouter({
  summary: spaceProcedure.query(async ({ ctx }) => {
    const spaceCurrency = await getSpaceBaseCurrency(ctx.db, ctx.spaceId);
    const { rates, lastUpdated: fxLastUpdated } = await getLatestRatesToBrl(ctx.db);

    const accounts = await ctx.db
      .select()
      .from(account)
      .where(
        and(
          eq(account.spaceId, ctx.spaceId),
          isNull(account.deletedAt),
          isNull(account.archivedAt),
        ),
      );

    // Separa Dívidas/Cartões de Saldo negativo em conta (cheque especial) e detecta inconsistência Pluggy
    let liabilitiesDebtMinor = 0n;
    let overdraftMinor = 0n;
    const overdraftAccounts: Array<{ id: string; name: string; balanceMinor: bigint; currency: string }> = [];
    const inconsistentAccounts: Array<{
      id: string;
      name: string;
      balanceMinor: bigint;
      pluggyBalanceMinor: bigint;
      currency: string;
    }> = [];

    for (const a of accounts) {
      if (!a.includeInNetWorth) continue;
      if (
        a.source === 'pluggy' &&
        a.classification === 'asset' &&
        a.balanceMinor < 0n &&
        a.pluggyBalanceMinor !== null &&
        a.pluggyBalanceMinor >= 0n
      ) {
        inconsistentAccounts.push({
          id: a.id,
          name: a.name,
          balanceMinor: a.balanceMinor,
          pluggyBalanceMinor: a.pluggyBalanceMinor,
          currency: a.currency,
        });
        continue;
      }

      const conv = convertMoneyMinor(a.balanceMinor, a.currency as Currency, spaceCurrency, rates);
      if (a.classification === 'liability') {
        liabilitiesDebtMinor += conv < 0n ? -conv : conv;
      } else if (conv < 0n) {
        overdraftMinor += -conv;
        overdraftAccounts.push({
          id: a.id,
          name: a.name,
          balanceMinor: a.balanceMinor,
          currency: a.currency,
        });
      }
    }

    const netWorth = calculateNetWorthSummary(
      accounts.map((a) => ({
        id: a.id,
        type: a.type as AccountType,
        classification: a.classification as AccountClassification,
        currency: a.currency as Currency,
        // Contas Pluggy usam saldo oficial quando disponivel para nao distorcer Passivos
        balanceMinor:
          a.source === 'pluggy' && a.pluggyBalanceMinor !== null
            ? a.pluggyBalanceMinor
            : a.balanceMinor,
        includeInNetWorth: a.includeInNetWorth,
      })),
      spaceCurrency,
      rates,
    );

    const today = todayIsoDate();
    const monthStart = `${today.slice(0, 7)}-01`;
    const monthEnd = `${today.slice(0, 7)}-31`;

    const currentYm = today.slice(0, 7);
    const [monthTxs, recentTxs, spaceCategories, snapshots, activeSubs, activeBudgets] =
      await Promise.all([
        ctx.db
          .select()
          .from(transaction)
          .where(
            and(
              eq(transaction.spaceId, ctx.spaceId),
              isNull(transaction.deletedAt),
              gte(transaction.date, monthStart),
              lte(transaction.date, monthEnd),
            ),
          ),
        ctx.db
          .select()
          .from(transaction)
          .where(and(eq(transaction.spaceId, ctx.spaceId), isNull(transaction.deletedAt)))
          .orderBy(desc(transaction.date), desc(transaction.createdAt))
          .limit(8),
        ctx.db
          .select()
          .from(category)
          .where(and(eq(category.spaceId, ctx.spaceId), isNull(category.deletedAt))),
        ctx.db
          .select()
          .from(balanceSnapshot)
          .where(eq(balanceSnapshot.spaceId, ctx.spaceId))
          .orderBy(asc(balanceSnapshot.date)),
        ctx.db
          .select()
          .from(subscription)
          .where(
            and(
              eq(subscription.spaceId, ctx.spaceId),
              eq(subscription.status, 'active'),
              isNull(subscription.deletedAt),
            ),
          ),
        ctx.db
          .select()
          .from(budget)
          .where(
            and(
              eq(budget.spaceId, ctx.spaceId),
              or(eq(budget.yearMonth, 'recurring'), eq(budget.yearMonth, currentYm)),
            ),
          ),
      ]);

    const categoryMap = new Map(spaceCategories.map((c) => [c.id, c]));
    const accountMap = new Map(accounts.map((a) => [a.id, a]));

    let monthlyIncomeMinor = 0n;
    let monthlyExpenseMinor = 0n;
    const spendingByCat = new Map<
      string,
      {
        categoryId: string | null;
        name: string;
        color: string;
        icon: string;
        iconColor: string;
        amountMinor: bigint;
      }
    >();

    for (const tx of monthTxs) {
      if (tx.kind === 'transfer') continue;
      const converted = convertMoneyMinor(
        tx.amountMinor,
        tx.currency as Currency,
        spaceCurrency,
        rates,
      );

      if (tx.kind === 'income' || converted > 0n) {
        monthlyIncomeMinor += converted > 0n ? converted : -converted;
      } else {
        const absExpense = converted < 0n ? -converted : converted;
        monthlyExpenseMinor += absExpense;
        const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
        const key = cat?.id ?? '__uncategorized__';
        const existing = spendingByCat.get(key) ?? {
          categoryId: cat?.id ?? null,
          name: cat?.name ?? 'Sem categoria',
          color: cat?.color ?? '#6D7078',
          icon: cat?.icon ?? 'IconTag',
          iconColor: cat?.iconColor ?? cat?.color ?? '#6D7078',
          amountMinor: 0n,
        };
        existing.amountMinor += absExpense;
        spendingByCat.set(key, existing);
      }
    }

    // Garante que Assinaturas apareca em Gastos por categoria (mes) com Pago vs Previsto
    let subscriptionsExpectedMonthlyMinor = 0n;
    let subscriptionsPaidThisMonthMinor = 0n;
    for (const s of activeSubs) {
      const eff = applyIofMinor(s.amountMinor, s.includeIof, s.iofRateBps);
      const conv = convertMoneyMinor(eff, s.currency as Currency, spaceCurrency, rates);
      const monthly = normalizeSubscriptionMonthlyMinor(conv, s.billingCycle as SubscriptionCycle);
      subscriptionsExpectedMonthlyMinor += monthly;
      if (s.lastPaidCycle === currentYm) {
        subscriptionsPaidThisMonthMinor += monthly;
      }
    }

    const subsCategory = spaceCategories.find(
      (c) => c.name.toLowerCase() === 'assinaturas',
    );
    const subsCatKey = subsCategory?.id ?? '__subscriptions__';
    if (subscriptionsExpectedMonthlyMinor > 0n && !spendingByCat.has(subsCatKey)) {
      spendingByCat.set(subsCatKey, {
        categoryId: subsCategory?.id ?? null,
        name: 'Assinaturas',
        color: subsCategory?.color ?? '#D946EF',
        icon: subsCategory?.icon ?? 'IconRepeat',
        iconColor: subsCategory?.iconColor ?? '#D946EF',
        amountMinor: subscriptionsPaidThisMonthMinor,
      });
    }

    const nowDate = new Date();
    const lastDayOfMonth = new Date(nowDate.getUTCFullYear(), nowDate.getUTCMonth() + 1, 0).getUTCDate();
    const daysRemainingInMonth = Math.max(1, lastDayOfMonth - nowDate.getUTCDate() + 1);
    const subscriptionsRemainingMinor =
      subscriptionsExpectedMonthlyMinor > subscriptionsPaidThisMonthMinor
        ? subscriptionsExpectedMonthlyMinor - subscriptionsPaidThisMonthMinor
        : 0n;

    const safeToSpend = computeSafeToSpend({
      expectedIncomeMinor: monthlyIncomeMinor,
      fixedBillsRemainingMinor: 0n,
      subscriptionsRemainingMinor,
      installmentsAndCardDueMinor: liabilitiesDebtMinor,
      goalsContributionMinor: 0n,
      spentSoFarThisMonthMinor: monthlyExpenseMinor,
      daysRemainingInMonth,
    });

    const pendingReviewCount = monthTxs.filter(
      (t) => t.origin === 'pluggy' && t.reviewStatus === 'pending_review',
    ).length;
    const provisionalCount = monthTxs.filter((t) => t.reviewStatus === 'provisional').length;

    // Construcao da serie historica de patrimonio (ultimos 30 dias com snapshots + hoje)
    const includedAccountIds = new Set(
      accounts.filter((a) => a.includeInNetWorth).map((a) => a.id),
    );
    const snapshotDates = Array.from(
      new Set([...snapshots.map((s) => s.date), today]),
    )
      .sort()
      .slice(-30);

    const latestPerAccount = new Map<string, { balanceMinor: bigint; currency: Currency }>();
    let snapIdx = 0;
    const netWorthHistory: Array<{ date: string; netWorthMinor: bigint }> = [];

    for (const d of snapshotDates) {
      while (snapIdx < snapshots.length && snapshots[snapIdx]!.date <= d) {
        const s = snapshots[snapIdx]!;
        if (includedAccountIds.has(s.accountId)) {
          latestPerAccount.set(s.accountId, {
            balanceMinor: s.balanceMinor,
            currency: s.currency as Currency,
          });
        }
        snapIdx += 1;
      }

      if (d === today) {
        netWorthHistory.push({ date: d, netWorthMinor: netWorth.netWorthMinor });
      } else {
        let daySum = 0n;
        for (const val of latestPerAccount.values()) {
          daySum += convertMoneyMinor(val.balanceMinor, val.currency, spaceCurrency, rates);
        }
        netWorthHistory.push({ date: d, netWorthMinor: daySum });
      }
    }

    let monthlySubscriptionsMinor = 0n;
    for (const sub of activeSubs) {
      const eff = applyIofMinor(sub.amountMinor, sub.includeIof, sub.iofRateBps);
      const conv = convertMoneyMinor(eff, sub.currency as Currency, spaceCurrency, rates);
      monthlySubscriptionsMinor += normalizeSubscriptionMonthlyMinor(
        conv,
        sub.billingCycle as SubscriptionCycle,
      );
    }

    let investmentsTotalMinor = 0n;
    let cryptoTotalMinor = 0n;
    for (const acc of accounts) {
      if (acc.type === 'investment' || acc.type === 'crypto') {
        const conv = convertMoneyMinor(
          acc.balanceMinor,
          acc.currency as Currency,
          spaceCurrency,
          rates,
        );
        investmentsTotalMinor += conv;
        if (acc.type === 'crypto') cryptoTotalMinor += conv;
      }
    }

    let budgetsAlertCount = 0;
    for (const b of activeBudgets) {
      const spent = spendingByCat.get(b.categoryId)?.amountMinor ?? 0n;
      const limitConv = convertMoneyMinor(
        b.limitMinor,
        b.currency as Currency,
        spaceCurrency,
        rates,
      );
      if (limitConv > 0n && Number(spent) * 100 >= Number(limitConv) * b.alertThresholdPct) {
        budgetsAlertCount += 1;
      }
    }

    return {
      spaceCurrency,
      fxLastUpdated,
      netWorthMinor: netWorth.netWorthMinor,
      totalAssetsMinor: netWorth.totalAssetsMinor,
      totalLiabilitiesMinor: netWorth.totalLiabilitiesMinor,
      monthlyIncomeMinor,
      monthlyExpenseMinor,
      monthlyNetMinor: monthlyIncomeMinor - monthlyExpenseMinor,
      activeSubscriptionsCount: activeSubs.length,
      monthlySubscriptionsMinor,
      investmentsTotalMinor,
      cryptoTotalMinor,
      budgetsAlertCount,
      accountsCount: accounts.length,
      transactionsThisMonthCount: monthTxs.length,
      liabilitiesBreakdown: {
        liabilitiesDebtMinor,
        overdraftMinor,
        overdraftAccounts,
        inconsistentAccounts,
      },
      subscriptionsSummary: {
        expectedMonthlyMinor: subscriptionsExpectedMonthlyMinor,
        paidThisMonthMinor: subscriptionsPaidThisMonthMinor,
        activeCount: activeSubs.length,
      },
      safeToSpend,
      reviewCounts: {
        pendingReviewCount,
        provisionalCount,
      },
      spendingByCategory: Array.from(spendingByCat.values())
        .sort((a, b) => (a.amountMinor > b.amountMinor ? -1 : 1))
        .slice(0, 8),
      recentTransactions: recentTxs.map((t) => {
        const acc = accountMap.get(t.accountId);
        const cat = t.categoryId ? categoryMap.get(t.categoryId) : undefined;
        return {
          id: t.id,
          date: t.date,
          description: t.description,
          amountMinor: t.amountMinor,
          currency: t.currency as Currency,
          kind: t.kind as TransactionKind,
          accountName: acc?.name ?? 'Conta',
          accountLogoUrl: acc?.logoUrl ?? null,
          accountColor: acc?.color ?? '#F26B21',
          categoryName: cat?.name ?? null,
          categoryColor: cat?.color ?? null,
          categoryIcon: cat?.icon ?? null,
          categoryIconColor: cat?.iconColor ?? cat?.color ?? null,
        };
      }),
      netWorthHistory,
    };
  }),

  widgetSnapshot: spaceProcedure.query(async ({ ctx }) => {
    const spaceCurrency = await getSpaceBaseCurrency(ctx.db, ctx.spaceId);
    const { rates } = await getLatestRatesToBrl(ctx.db);
    const today = todayIsoDate();
    const monthStart = `${today.slice(0, 7)}-01`;
    const monthEnd = `${today.slice(0, 7)}-31`;

    const [accounts, monthTxs, activeSubs] = await Promise.all([
      ctx.db
        .select()
        .from(account)
        .where(
          and(
            eq(account.spaceId, ctx.spaceId),
            isNull(account.deletedAt),
            isNull(account.archivedAt),
          ),
        ),
      ctx.db
        .select()
        .from(transaction)
        .where(
          and(
            eq(transaction.spaceId, ctx.spaceId),
            isNull(transaction.deletedAt),
            gte(transaction.date, monthStart),
            lte(transaction.date, monthEnd),
          ),
        ),
      ctx.db
        .select()
        .from(subscription)
        .where(
          and(
            eq(subscription.spaceId, ctx.spaceId),
            isNull(subscription.deletedAt),
            or(eq(subscription.status, 'active'), eq(subscription.status, 'trial')),
          ),
        )
        .orderBy(asc(subscription.nextRenewalDate)),
    ]);

    const nw = calculateNetWorthSummary(
      accounts.map((a) => ({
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

    let monthlyExpenseMinor = 0n;
    for (const tx of monthTxs) {
      if (tx.kind === 'transfer' || tx.kind === 'income') continue;
      const conv = convertMoneyMinor(tx.amountMinor, tx.currency as Currency, spaceCurrency, rates);
      monthlyExpenseMinor += conv < 0n ? -conv : conv;
    }

    let monthlySubscriptionsMinor = 0n;
    const upcoming = activeSubs.slice(0, 3).map((s) => {
      const eff = applyIofMinor(s.amountMinor, s.includeIof, s.iofRateBps);
      const conv = convertMoneyMinor(eff, s.currency as Currency, spaceCurrency, rates);
      return {
        id: s.id,
        name: s.name,
        nextRenewalDate: s.nextRenewalDate,
        brandColor: s.brandColor,
        amountMinor: conv.toString(),
        currency: spaceCurrency,
      };
    });

    for (const s of activeSubs) {
      const eff = applyIofMinor(s.amountMinor, s.includeIof, s.iofRateBps);
      const conv = convertMoneyMinor(eff, s.currency as Currency, spaceCurrency, rates);
      monthlySubscriptionsMinor += normalizeSubscriptionMonthlyMinor(
        conv,
        s.billingCycle as SubscriptionCycle,
      );
    }

    return {
      currency: spaceCurrency,
      netWorthMinor: nw.netWorthMinor.toString(),
      monthlyExpenseMinor: monthlyExpenseMinor.toString(),
      monthlySubscriptionsMinor: monthlySubscriptionsMinor.toString(),
      activeSubscriptionsCount: activeSubs.length,
      upcomingSubscriptions: upcoming,
      updatedAt: new Date().toISOString(),
    };
  }),
});
