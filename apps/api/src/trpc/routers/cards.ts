import { randomUUID } from 'node:crypto';
import {
  addMonthsIso,
  applyRulesToTransaction,
  buildInstallmentSchedule,
  computeStatementCycle,
} from '@upside/core';
import {
  auditLog,
  cardStatement,
  category,
  creditCardProfile,
  financialAccount,
  installmentPlan,
  rule,
  transaction,
  type Database,
} from '@upside/db';
import {
  createCardWithAccountSchema,
  createInstallmentPurchaseSchema,
  payStatementSchema,
  upsertCardProfileSchema,
  type CardBrand,
  type Currency,
} from '@upside/validators';
import { TRPCError } from '@trpc/server';
import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  ensureDefaultCategories,
  todayIsoDate,
  upsertAccountSnapshot,
} from '../../lib/finance-helpers';
import { createTRPCRouter, spaceProcedure } from '../init';

async function buildCardStatementsForAccount(
  db: Database,
  params: {
    spaceId: string;
    cardAccount: typeof financialAccount.$inferSelect;
    profile: typeof creditCardProfile.$inferSelect | undefined;
  },
) {
  const closingDay = params.profile?.closingDay ?? 25;
  const dueDay = params.profile?.dueDay ?? 5;
  const today = todayIsoDate();
  const currentCycle = computeStatementCycle(today, closingDay, dueDay);

  const [txs, existingStatements] = await Promise.all([
    db
      .select()
      .from(transaction)
      .where(
        and(
          eq(transaction.spaceId, params.spaceId),
          eq(transaction.accountId, params.cardAccount.id),
          isNull(transaction.deletedAt),
        ),
      )
      .orderBy(asc(transaction.date), asc(transaction.createdAt)),
    db
      .select()
      .from(cardStatement)
      .where(
        and(
          eq(cardStatement.spaceId, params.spaceId),
          eq(cardStatement.accountId, params.cardAccount.id),
        ),
      ),
  ]);

  const monthsSet = new Set<string>();
  for (let i = 0; i < 6; i += 1) {
    const sampleDate = addMonthsIso(`${currentCycle.periodStart.slice(0, 7)}-10`, i);
    monthsSet.add(computeStatementCycle(sampleDate, closingDay, dueDay).referenceMonth);
  }
  monthsSet.add(currentCycle.referenceMonth);

  const txByMonth = new Map<string, Array<typeof transaction.$inferSelect>>();
  for (const t of txs) {
    const refMonth =
      t.statementMonth ?? computeStatementCycle(t.date, closingDay, dueDay).referenceMonth;
    monthsSet.add(refMonth);
    const list = txByMonth.get(refMonth) ?? [];
    list.push(t);
    txByMonth.set(refMonth, list);
  }

  for (const st of existingStatements) {
    monthsSet.add(st.referenceMonth);
  }

  const stmtMap = new Map(existingStatements.map((s) => [s.referenceMonth, s]));
  const sortedMonths = Array.from(monthsSet).sort();

  const result = [];
  for (const refMonth of sortedMonths) {
    const saved = stmtMap.get(refMonth);
    // Reconstruct cycle dates anchored in referenceMonth
    const anchorDay = Math.max(1, Math.min(28, dueDay));
    const anchorDate = `${refMonth}-${String(anchorDay).padStart(2, '0')}`;
    const cycleGuess =
      dueDay <= closingDay
        ? computeStatementCycle(addMonthsIso(anchorDate, -1), closingDay, dueDay)
        : computeStatementCycle(`${refMonth}-01`, closingDay, dueDay);

    const periodStart = saved?.periodStart ?? cycleGuess.periodStart;
    const periodEnd = saved?.periodEnd ?? cycleGuess.periodEnd;
    const closingDate = saved?.closingDate ?? cycleGuess.closingDate;
    const dueDate = saved?.dueDate ?? cycleGuess.dueDate;

    const monthTxs = txByMonth.get(refMonth) ?? [];
    let chargesMinor = 0n;
    let creditsMinor = 0n;
    let transferPaymentsMinor = 0n;

    for (const item of monthTxs) {
      if (item.kind === 'transfer') {
        if (item.amountMinor > 0n) transferPaymentsMinor += item.amountMinor;
      } else if (item.amountMinor < 0n) {
        chargesMinor += -item.amountMinor;
      } else {
        creditsMinor += item.amountMinor;
      }
    }

    const totalDueMinor = chargesMinor > creditsMinor ? chargesMinor - creditsMinor : 0n;
    const paidMinor =
      saved && saved.paidMinor > transferPaymentsMinor ? saved.paidMinor : transferPaymentsMinor;

    let status: 'open' | 'closed' | 'paid' | 'overdue' = 'open';
    if (saved?.status === 'paid' || (totalDueMinor > 0n && paidMinor >= totalDueMinor)) {
      status = 'paid';
    } else if (today > dueDate && totalDueMinor > paidMinor) {
      status = 'overdue';
    } else if (today >= closingDate) {
      status = 'closed';
    }

    result.push({
      id: saved?.id ?? null,
      referenceMonth: refMonth,
      periodStart,
      periodEnd,
      closingDate,
      dueDate,
      status,
      chargesMinor,
      creditsMinor,
      totalDueMinor,
      paidMinor,
      remainingDueMinor: totalDueMinor > paidMinor ? totalDueMinor - paidMinor : 0n,
      isCurrent: refMonth === currentCycle.referenceMonth,
      transactions: monthTxs,
    });
  }

  return result;
}

export const cardsRouter = createTRPCRouter({
  list: spaceProcedure.query(async ({ ctx }) => {
    const [cardAccounts, profiles, allCardTxs] = await Promise.all([
      ctx.db
        .select()
        .from(financialAccount)
        .where(
          and(
            eq(financialAccount.spaceId, ctx.spaceId),
            eq(financialAccount.type, 'credit_card'),
            isNull(financialAccount.deletedAt),
            isNull(financialAccount.archivedAt),
          ),
        )
        .orderBy(asc(financialAccount.name)),
      ctx.db
        .select()
        .from(creditCardProfile)
        .where(eq(creditCardProfile.spaceId, ctx.spaceId)),
      ctx.db
        .select()
        .from(transaction)
        .where(and(eq(transaction.spaceId, ctx.spaceId), isNull(transaction.deletedAt))),
    ]);

    const profileMap = new Map(profiles.map((p) => [p.accountId, p]));
    const today = todayIsoDate();

    const cards = [];
    for (const acc of cardAccounts) {
      const profile = profileMap.get(acc.id);
      const closingDay = profile?.closingDay ?? 25;
      const dueDay = profile?.dueDay ?? 5;
      const creditLimitMinor = profile?.creditLimitMinor ?? 0n;

      const cardTxs = allCardTxs.filter((t) => t.accountId === acc.id);
      const postedOwedMinor = acc.balanceMinor < 0n ? -acc.balanceMinor : 0n;
      let futurePendingOwedMinor = 0n;
      for (const t of cardTxs) {
        if (t.status === 'pending' && t.amountMinor < 0n) {
          futurePendingOwedMinor += -t.amountMinor;
        }
      }

      const usedLimitMinor = postedOwedMinor + futurePendingOwedMinor;
      const availableLimitMinor =
        creditLimitMinor > usedLimitMinor ? creditLimitMinor - usedLimitMinor : 0n;

      const statements = await buildCardStatementsForAccount(ctx.db, {
        spaceId: ctx.spaceId,
        cardAccount: acc,
        profile,
      });

      const currentCycle = computeStatementCycle(today, closingDay, dueDay);
      const currentStatement =
        statements.find((s) => s.referenceMonth === currentCycle.referenceMonth) ?? null;

      cards.push({
        id: acc.id,
        name: acc.name,
        institution: acc.institution,
        currency: acc.currency as Currency,
        color: acc.color,
        balanceMinor: acc.balanceMinor,
        closingDay,
        dueDay,
        creditLimitMinor,
        spendingLimitMinor: profile?.spendingLimitMinor ?? null,
        usedLimitMinor,
        availableLimitMinor,
        brand: (profile?.brand ?? 'mastercard') as CardBrand,
        lastFourDigits: profile?.lastFourDigits ?? null,
        defaultPaymentAccountId: profile?.defaultPaymentAccountId ?? null,
        currentStatement,
      });
    }

    return cards;
  }),

  createCard: spaceProcedure
    .input(createCardWithAccountSchema)
    .mutation(async ({ ctx, input }) => {
      const accountId = randomUUID();

      await ctx.db.transaction(async (tx) => {
        await tx.insert(financialAccount).values({
          id: accountId,
          spaceId: ctx.spaceId,
          name: input.name,
          type: 'credit_card',
          classification: 'liability',
          currency: input.currency,
          balanceMinor: 0n,
          institution: input.institution ?? null,
          color: input.color,
          source: 'manual',
          includeInNetWorth: true,
        });

        await tx.insert(creditCardProfile).values({
          accountId,
          spaceId: ctx.spaceId,
          closingDay: input.closingDay,
          dueDay: input.dueDay,
          creditLimitMinor: input.creditLimitMinor,
          spendingLimitMinor: input.spendingLimitMinor ?? null,
          brand: input.brand,
          lastFourDigits: input.lastFourDigits ?? null,
          defaultPaymentAccountId: input.defaultPaymentAccountId ?? null,
        });

        await upsertAccountSnapshot(tx as unknown as Database, {
          spaceId: ctx.spaceId,
          accountId,
          balanceMinor: 0n,
          currency: input.currency,
        });
      });

      return { id: accountId };
    }),

  upsertProfile: spaceProcedure
    .input(upsertCardProfileSchema)
    .mutation(async ({ ctx, input }) => {
      const [acc] = await ctx.db
        .select()
        .from(financialAccount)
        .where(
          and(
            eq(financialAccount.id, input.accountId),
            eq(financialAccount.spaceId, ctx.spaceId),
            isNull(financialAccount.deletedAt),
          ),
        )
        .limit(1);

      if (!acc) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Cartao nao encontrado.' });
      }

      const [saved] = await ctx.db
        .insert(creditCardProfile)
        .values({
          accountId: acc.id,
          spaceId: ctx.spaceId,
          closingDay: input.closingDay,
          dueDay: input.dueDay,
          creditLimitMinor: input.creditLimitMinor,
          spendingLimitMinor: input.spendingLimitMinor ?? null,
          brand: input.brand,
          lastFourDigits: input.lastFourDigits ?? null,
          defaultPaymentAccountId: input.defaultPaymentAccountId ?? null,
        })
        .onConflictDoUpdate({
          target: creditCardProfile.accountId,
          set: {
            closingDay: input.closingDay,
            dueDay: input.dueDay,
            creditLimitMinor: input.creditLimitMinor,
            ...(input.spendingLimitMinor !== undefined
              ? { spendingLimitMinor: input.spendingLimitMinor }
              : {}),
            brand: input.brand,
            lastFourDigits: input.lastFourDigits ?? null,
            defaultPaymentAccountId: input.defaultPaymentAccountId ?? null,
            updatedAt: new Date(),
          },
        })
        .returning();

      return saved!;
    }),

  statements: spaceProcedure
    .input(z.object({ cardAccountId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const [acc] = await ctx.db
        .select()
        .from(financialAccount)
        .where(
          and(
            eq(financialAccount.id, input.cardAccountId),
            eq(financialAccount.spaceId, ctx.spaceId),
            isNull(financialAccount.deletedAt),
          ),
        )
        .limit(1);

      if (!acc) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Cartao nao encontrado.' });
      }

      const [profile] = await ctx.db
        .select()
        .from(creditCardProfile)
        .where(eq(creditCardProfile.accountId, acc.id))
        .limit(1);

      return buildCardStatementsForAccount(ctx.db, {
        spaceId: ctx.spaceId,
        cardAccount: acc,
        profile,
      });
    }),

  createInstallmentPurchase: spaceProcedure
    .input(createInstallmentPurchaseSchema)
    .mutation(async ({ ctx, input }) => {
      const [acc] = await ctx.db
        .select()
        .from(financialAccount)
        .where(
          and(
            eq(financialAccount.id, input.accountId),
            eq(financialAccount.spaceId, ctx.spaceId),
            isNull(financialAccount.deletedAt),
          ),
        )
        .limit(1);

      if (!acc) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Cartao nao encontrado.' });
      }

      const [profile] = await ctx.db
        .select()
        .from(creditCardProfile)
        .where(eq(creditCardProfile.accountId, acc.id))
        .limit(1);

      const closingDay = profile?.closingDay ?? 25;
      const dueDay = profile?.dueDay ?? 5;
      const today = todayIsoDate();

      const slices = buildInstallmentSchedule({
        totalAmountMinor: input.totalAmountMinor,
        installmentCount: input.installmentCount,
        firstDate: input.firstDate,
        closingDay,
        dueDay,
      });

      let resolvedCategoryId = input.categoryId ?? null;
      let resolvedMerchant = input.merchantName ?? null;
      if (!resolvedCategoryId) {
        const activeRules = await ctx.db
          .select()
          .from(rule)
          .where(and(eq(rule.spaceId, ctx.spaceId), eq(rule.enabled, true)))
          .orderBy(asc(rule.priority));

        const match = applyRulesToTransaction(
          {
            description: input.description,
            merchantName: resolvedMerchant,
            amountMinor: slices[0]!.amountMinor,
            accountId: acc.id,
            kind: 'expense',
          },
          activeRules,
        );
        if (match.categoryId !== undefined) resolvedCategoryId = match.categoryId;
        if (match.merchantName !== undefined && !resolvedMerchant) {
          resolvedMerchant = match.merchantName;
        }
      }

      const planId = randomUUID();
      let postedDelta = 0n;

      await ctx.db.transaction(async (tx) => {
        await tx.insert(installmentPlan).values({
          id: planId,
          spaceId: ctx.spaceId,
          accountId: acc.id,
          categoryId: resolvedCategoryId,
          description: input.description,
          totalAmountMinor:
            input.totalAmountMinor < 0n ? -input.totalAmountMinor : input.totalAmountMinor,
          installmentCount: input.installmentCount,
          firstDate: input.firstDate,
          currency: acc.currency,
        });

        for (const slice of slices) {
          const isPosted = slice.date <= today;
          if (isPosted) {
            postedDelta += slice.amountMinor;
          }

          const label =
            input.installmentCount > 1
              ? `${input.description} (${slice.installmentNumber}/${slice.installmentTotal})`
              : input.description;

          await tx.insert(transaction).values({
            id: randomUUID(),
            spaceId: ctx.spaceId,
            accountId: acc.id,
            categoryId: resolvedCategoryId,
            date: slice.date,
            description: label,
            merchantName: resolvedMerchant,
            amountMinor: slice.amountMinor,
            currency: acc.currency,
            kind: 'expense',
            status: isPosted ? 'posted' : 'pending',
            installmentPlanId: planId,
            installmentNumber: slice.installmentNumber,
            installmentTotal: slice.installmentTotal,
            statementMonth: slice.statementMonth,
            notes: input.notes ?? null,
          });
        }

        if (postedDelta !== 0n) {
          const nextBalance = acc.balanceMinor + postedDelta;
          await tx
            .update(financialAccount)
            .set({ balanceMinor: nextBalance, updatedAt: new Date() })
            .where(eq(financialAccount.id, acc.id));

          await upsertAccountSnapshot(tx as unknown as Database, {
            spaceId: ctx.spaceId,
            accountId: acc.id,
            balanceMinor: nextBalance,
            currency: acc.currency,
          });
        }
      });

      return {
        planId,
        slicesCount: slices.length,
      };
    }),

  payStatement: spaceProcedure
    .input(payStatementSchema)
    .mutation(async ({ ctx, input }) => {
      const [cardAcc, fromAcc, profile] = await Promise.all([
        ctx.db
          .select()
          .from(financialAccount)
          .where(
            and(
              eq(financialAccount.id, input.cardAccountId),
              eq(financialAccount.spaceId, ctx.spaceId),
              isNull(financialAccount.deletedAt),
            ),
          )
          .limit(1)
          .then((r) => r[0]),
        ctx.db
          .select()
          .from(financialAccount)
          .where(
            and(
              eq(financialAccount.id, input.fromAccountId),
              eq(financialAccount.spaceId, ctx.spaceId),
              isNull(financialAccount.deletedAt),
            ),
          )
          .limit(1)
          .then((r) => r[0]),
        ctx.db
          .select()
          .from(creditCardProfile)
          .where(eq(creditCardProfile.accountId, input.cardAccountId))
          .limit(1)
          .then((r) => r[0]),
      ]);

      if (!cardAcc || !fromAcc) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Cartao ou conta pagadora nao encontrada.' });
      }

      const statements = await buildCardStatementsForAccount(ctx.db, {
        spaceId: ctx.spaceId,
        cardAccount: cardAcc,
        profile,
      });

      const target = statements.find((s) => s.referenceMonth === input.referenceMonth);
      const amountToPay =
        input.amountMinor !== undefined
          ? input.amountMinor < 0n
            ? -input.amountMinor
            : input.amountMinor
          : target?.remainingDueMinor ?? 0n;

      if (amountToPay <= 0n) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Valor de pagamento deve ser maior que zero.',
        });
      }

      await ensureDefaultCategories(ctx.db, ctx.spaceId);
      const [transferCat] = await ctx.db
        .select()
        .from(category)
        .where(
          and(
            eq(category.spaceId, ctx.spaceId),
            eq(category.kind, 'transfer'),
            isNull(category.deletedAt),
          ),
        )
        .limit(1);

      const paidDate = input.paidDate ?? todayIsoDate();
      const transferGroupId = randomUUID();
      const closingDay = profile?.closingDay ?? 25;
      const dueDay = profile?.dueDay ?? 5;
      const fallbackCycle = computeStatementCycle(`${input.referenceMonth}-01`, closingDay, dueDay);

      await ctx.db.transaction(async (tx) => {
        await tx.insert(transaction).values([
          {
            id: randomUUID(),
            spaceId: ctx.spaceId,
            accountId: fromAcc.id,
            categoryId: transferCat?.id ?? null,
            date: paidDate,
            description: `Pagamento fatura ${cardAcc.name} (${input.referenceMonth})`,
            amountMinor: -amountToPay,
            currency: fromAcc.currency,
            kind: 'transfer',
            status: 'posted',
            transferGroupId,
          },
          {
            id: randomUUID(),
            spaceId: ctx.spaceId,
            accountId: cardAcc.id,
            categoryId: transferCat?.id ?? null,
            date: paidDate,
            description: `Fatura paga ← ${fromAcc.name}`,
            amountMinor: amountToPay,
            currency: cardAcc.currency,
            kind: 'transfer',
            status: 'posted',
            transferGroupId,
            statementMonth: input.referenceMonth,
          },
        ]);

        const nextFromBal = fromAcc.balanceMinor - amountToPay;
        const nextCardBal = cardAcc.balanceMinor + amountToPay;

        await tx
          .update(financialAccount)
          .set({ balanceMinor: nextFromBal, updatedAt: new Date() })
          .where(eq(financialAccount.id, fromAcc.id));
        await tx
          .update(financialAccount)
          .set({ balanceMinor: nextCardBal, updatedAt: new Date() })
          .where(eq(financialAccount.id, cardAcc.id));

        await upsertAccountSnapshot(tx as unknown as Database, {
          spaceId: ctx.spaceId,
          accountId: fromAcc.id,
          balanceMinor: nextFromBal,
          currency: fromAcc.currency,
        });
        await upsertAccountSnapshot(tx as unknown as Database, {
          spaceId: ctx.spaceId,
          accountId: cardAcc.id,
          balanceMinor: nextCardBal,
          currency: cardAcc.currency,
        });

        const totalPaidAfter = (target?.paidMinor ?? 0n) + amountToPay;
        const isFullyPaid = target ? totalPaidAfter >= target.totalDueMinor : true;

        await tx
          .insert(cardStatement)
          .values({
            id: randomUUID(),
            spaceId: ctx.spaceId,
            accountId: cardAcc.id,
            referenceMonth: input.referenceMonth,
            periodStart: target?.periodStart ?? fallbackCycle.periodStart,
            periodEnd: target?.periodEnd ?? fallbackCycle.periodEnd,
            closingDate: target?.closingDate ?? fallbackCycle.closingDate,
            dueDate: target?.dueDate ?? fallbackCycle.dueDate,
            status: isFullyPaid ? 'paid' : target?.status ?? 'open',
            paidMinor: totalPaidAfter,
            paidAt: new Date(),
            paymentTransferGroupId: transferGroupId,
          })
          .onConflictDoUpdate({
            target: [cardStatement.accountId, cardStatement.referenceMonth],
            set: {
              status: isFullyPaid ? 'paid' : target?.status ?? 'open',
              paidMinor: sql`${cardStatement.paidMinor} + ${amountToPay}`,
              paidAt: new Date(),
              paymentTransferGroupId: transferGroupId,
              updatedAt: new Date(),
            },
          });

        await tx.insert(auditLog).values({
          id: randomUUID(),
          spaceId: ctx.spaceId,
          userId: ctx.user.id,
          action: 'card.statement_paid',
          entityType: 'card_statement',
          entityId: input.referenceMonth,
          metadata: { cardAccountId: cardAcc.id, amountMinor: amountToPay.toString() },
        });
      });

      return { ok: true, transferGroupId };
    }),
});
