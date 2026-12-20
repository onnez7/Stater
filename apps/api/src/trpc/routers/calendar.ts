import {
  addDaysIso,
  applyIofMinor,
  computeStatementCycle,
  convertMoneyMinor,
  projectCashflow,
  type CashflowEvent,
} from '@upside/core';
import {
  cardStatement,
  creditCardProfile,
  financialAccount,
  scheduledBill,
  subscription,
  transaction,
} from '@upside/db';
import type { Currency } from '@upside/validators';
import { and, eq, gte, inArray, isNull, lte } from 'drizzle-orm';
import { z } from 'zod';
import {
  getLatestRatesToBrl,
  getSpaceBaseCurrency,
  todayIsoDate,
} from '../../lib/finance-helpers';
import { createTRPCRouter, spaceProcedure } from '../init';

const CASH_ACCOUNT_TYPES = new Set(['checking', 'savings', 'cash']);

export const calendarRouter = createTRPCRouter({
  month: spaceProcedure
    .input(z.object({ yearMonth: z.string().regex(/^\d{4}-\d{2}$/) }))
    .query(async ({ ctx, input }) => {
      const start = `${input.yearMonth}-01`;
      const end = `${input.yearMonth}-31`;
      const spaceCurrency = await getSpaceBaseCurrency(ctx.db, ctx.spaceId);
      const { rates } = await getLatestRatesToBrl(ctx.db);

      const [bills, txs, cards, profiles, savedStatements, activeSubs] = await Promise.all([
        ctx.db
          .select()
          .from(scheduledBill)
          .where(
            and(
              eq(scheduledBill.spaceId, ctx.spaceId),
              isNull(scheduledBill.deletedAt),
              gte(scheduledBill.dueDate, start),
              lte(scheduledBill.dueDate, end),
            ),
          ),
        ctx.db
          .select()
          .from(transaction)
          .where(
            and(
              eq(transaction.spaceId, ctx.spaceId),
              isNull(transaction.deletedAt),
              gte(transaction.date, start),
              lte(transaction.date, end),
            ),
          ),
        ctx.db
          .select()
          .from(financialAccount)
          .where(
            and(
              eq(financialAccount.spaceId, ctx.spaceId),
              eq(financialAccount.type, 'credit_card'),
              isNull(financialAccount.deletedAt),
            ),
          ),
        ctx.db
          .select()
          .from(creditCardProfile)
          .where(eq(creditCardProfile.spaceId, ctx.spaceId)),
        ctx.db
          .select()
          .from(cardStatement)
          .where(
            and(
              eq(cardStatement.spaceId, ctx.spaceId),
              eq(cardStatement.referenceMonth, input.yearMonth),
            ),
          ),
        ctx.db
          .select()
          .from(subscription)
          .where(
            and(
              eq(subscription.spaceId, ctx.spaceId),
              isNull(subscription.deletedAt),
              inArray(subscription.status, ['active', 'trial']),
              gte(subscription.nextRenewalDate, start),
              lte(subscription.nextRenewalDate, end),
            ),
          ),
      ]);

      const profileMap = new Map(profiles.map((p) => [p.accountId, p]));
      const savedStmtMap = new Map(savedStatements.map((s) => [s.accountId, s]));

      const allCardTxs = await ctx.db
        .select()
        .from(transaction)
        .where(and(eq(transaction.spaceId, ctx.spaceId), isNull(transaction.deletedAt)));

      const statementEvents = [];
      for (const card of cards) {
        const profile = profileMap.get(card.id);
        const closingDay = profile?.closingDay ?? 25;
        const dueDay = profile?.dueDay ?? 5;
        const saved = savedStmtMap.get(card.id);
        const clampedDue = Math.min(28, dueDay);
        const dueDate =
          saved?.dueDate ?? `${input.yearMonth}-${String(clampedDue).padStart(2, '0')}`;

        let owedMinor = 0n;
        for (const t of allCardTxs) {
          if (t.accountId !== card.id || t.kind === 'transfer') continue;
          const refMonth =
            t.statementMonth ?? computeStatementCycle(t.date, closingDay, dueDay).referenceMonth;
          if (refMonth === input.yearMonth && t.amountMinor < 0n) {
            owedMinor += -t.amountMinor;
          }
        }
        const paidMinor = saved?.paidMinor ?? 0n;
        const remaining = owedMinor > paidMinor ? owedMinor - paidMinor : 0n;

        if (owedMinor > 0n) {
          statementEvents.push({
            cardAccountId: card.id,
            cardName: card.name,
            dueDate,
            amountMinor: remaining,
            totalMinor: owedMinor,
            currency: card.currency as Currency,
            status: saved?.status === 'paid' || remaining === 0n ? 'paid' : 'pending',
          });
        }
      }

      let expectedInflowMinor = 0n;
      let expectedOutflowMinor = 0n;

      for (const b of bills) {
        if (b.status === 'cancelled' || b.status === 'paid') continue;
        const conv = convertMoneyMinor(
          b.amountMinor,
          b.currency as Currency,
          spaceCurrency,
          rates,
        );
        if (b.kind === 'receivable') expectedInflowMinor += conv;
        else expectedOutflowMinor += conv;
      }

      for (const st of statementEvents) {
        if (st.status === 'paid') continue;
        expectedOutflowMinor += convertMoneyMinor(
          st.amountMinor,
          st.currency,
          spaceCurrency,
          rates,
        );
      }

      for (const sub of activeSubs) {
        const effMinor = applyIofMinor(sub.amountMinor, sub.includeIof, sub.iofRateBps);
        expectedOutflowMinor += convertMoneyMinor(
          effMinor,
          sub.currency as Currency,
          spaceCurrency,
          rates,
        );
      }

      return {
        yearMonth: input.yearMonth,
        spaceCurrency,
        bills,
        statements: statementEvents,
        subscriptions: activeSubs,
        transactions: txs,
        expectedInflowMinor,
        expectedOutflowMinor,
      };
    }),

  cashflowProjection: spaceProcedure
    .input(z.object({ days: z.union([z.literal(30), z.literal(60), z.literal(90)]).default(30) }))
    .query(async ({ ctx, input }) => {
      const today = todayIsoDate();
      const endDate = addDaysIso(today, input.days);
      const spaceCurrency = await getSpaceBaseCurrency(ctx.db, ctx.spaceId);
      const { rates } = await getLatestRatesToBrl(ctx.db);

      const [accounts, pendingBills, cardProfiles, cardTxs, savedStatements, activeSubs] =
        await Promise.all([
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
            .from(scheduledBill)
            .where(
              and(
                eq(scheduledBill.spaceId, ctx.spaceId),
                isNull(scheduledBill.deletedAt),
                eq(scheduledBill.status, 'pending'),
                gte(scheduledBill.dueDate, today),
                lte(scheduledBill.dueDate, endDate),
              ),
            ),
          ctx.db
            .select()
            .from(creditCardProfile)
            .where(eq(creditCardProfile.spaceId, ctx.spaceId)),
          ctx.db
            .select()
            .from(transaction)
            .where(and(eq(transaction.spaceId, ctx.spaceId), isNull(transaction.deletedAt))),
          ctx.db
            .select()
            .from(cardStatement)
            .where(eq(cardStatement.spaceId, ctx.spaceId)),
          ctx.db
            .select()
            .from(subscription)
            .where(
              and(
                eq(subscription.spaceId, ctx.spaceId),
                isNull(subscription.deletedAt),
                inArray(subscription.status, ['active', 'trial']),
                gte(subscription.nextRenewalDate, today),
                lte(subscription.nextRenewalDate, endDate),
              ),
            ),
        ]);

      let startingCashMinor = 0n;
      for (const acc of accounts) {
        if (CASH_ACCOUNT_TYPES.has(acc.type)) {
          startingCashMinor += convertMoneyMinor(
            acc.balanceMinor,
            acc.currency as Currency,
            spaceCurrency,
            rates,
          );
        }
      }

      const events: CashflowEvent[] = [];
      for (const bill of pendingBills) {
        const conv = convertMoneyMinor(
          bill.amountMinor,
          bill.currency as Currency,
          spaceCurrency,
          rates,
        );
        events.push({
          date: bill.dueDate,
          title: bill.title,
          signedAmountMinor: bill.kind === 'receivable' ? conv : -conv,
          source: 'bill',
        });
      }

      const profileMap = new Map(cardProfiles.map((p) => [p.accountId, p]));
      const cardAccounts = accounts.filter((a) => a.type === 'credit_card');

      for (const card of cardAccounts) {
        const profile = profileMap.get(card.id);
        const closingDay = profile?.closingDay ?? 25;
        const dueDay = profile?.dueDay ?? 5;

        const byMonth = new Map<string, bigint>();
        for (const t of cardTxs) {
          if (t.accountId !== card.id || t.kind === 'transfer' || t.amountMinor >= 0n) continue;
          const refMonth =
            t.statementMonth ?? computeStatementCycle(t.date, closingDay, dueDay).referenceMonth;
          byMonth.set(refMonth, (byMonth.get(refMonth) ?? 0n) + -t.amountMinor);
        }

        for (const [refMonth, owedMinor] of byMonth) {
          const saved = savedStatements.find(
            (s) => s.accountId === card.id && s.referenceMonth === refMonth,
          );
          if (saved?.status === 'paid') continue;

          const paidMinor = saved?.paidMinor ?? 0n;
          const remaining = owedMinor > paidMinor ? owedMinor - paidMinor : 0n;
          if (remaining <= 0n) continue;

          const dueDate =
            saved?.dueDate ??
            `${refMonth}-${String(Math.min(28, dueDay)).padStart(2, '0')}`;

          if (dueDate >= today && dueDate <= endDate) {
            const conv = convertMoneyMinor(
              remaining,
              card.currency as Currency,
              spaceCurrency,
              rates,
            );
            events.push({
              date: dueDate,
              title: `Fatura ${card.name} (${refMonth})`,
              signedAmountMinor: -conv,
              source: 'statement',
            });
          }
        }
      }

      for (const sub of activeSubs) {
        const effMinor = applyIofMinor(sub.amountMinor, sub.includeIof, sub.iofRateBps);
        const conv = convertMoneyMinor(
          effMinor,
          sub.currency as Currency,
          spaceCurrency,
          rates,
        );
        events.push({
          date: sub.nextRenewalDate,
          title: `Assinatura ${sub.name}`,
          signedAmountMinor: -conv,
          source: 'subscription',
        });
      }

      const projection = projectCashflow({
        startDate: today,
        days: input.days,
        startingCashMinor,
        events,
      });

      return {
        spaceCurrency,
        ...projection,
        upcomingEvents: events.sort((a, b) => a.date.localeCompare(b.date)),
      };
    }),
});
