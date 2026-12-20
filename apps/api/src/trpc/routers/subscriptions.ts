import { randomUUID } from 'node:crypto';
import {
  SERVICE_CATALOG,
  getServiceLogoUrl,
  matchCatalogServiceByText,
  searchServiceCatalog,
  type ServiceCatalogCategory,
} from '@upside/catalog';
import {
  addDaysIso,
  advanceSubscriptionRenewalDate,
  applyIofMinor,
  computeSubscriptionInsights,
  convertMoneyMinor,
  daysBetweenIso,
  detectRecurringSubscriptions,
  formatMoney,
  normalizeSubscriptionMonthlyMinor,
  normalizeSubscriptionYearlyMinor,
} from '@upside/core';
import {
  auditLog,
  category,
  financialAccount,
  notificationItem,
  subscription,
  subscriptionDismissedCandidate,
  subscriptionPriceHistory,
  transaction,
  type Database,
} from '@upside/db';
import {
  createSubscriptionSchema,
  dismissCandidateSchema,
  renewSubscriptionSchema,
  subscriptionStatusSchema,
  updateSubscriptionSchema,
  type Currency,
  type SubscriptionCycle,
  type SubscriptionStatus,
  type TransactionKind,
} from '@upside/validators';
import { TRPCError } from '@trpc/server';
import { and, asc, desc, eq, gte, isNull } from 'drizzle-orm';
import { z } from 'zod';
import {
  getLatestRatesToBrl,
  getSpaceBaseCurrency,
  todayIsoDate,
  upsertAccountSnapshot,
} from '../../lib/finance-helpers';
import { createTRPCRouter, spaceProcedure } from '../init';

export const subscriptionsRouter = createTRPCRouter({
  catalog: spaceProcedure
    .input(
      z
        .object({
          search: z.string().optional(),
          category: z.string().optional(),
        })
        .optional(),
    )
    .query(({ input }) => {
      return searchServiceCatalog(
        input?.search,
        input?.category as ServiceCatalogCategory | undefined,
      );
    }),

  list: spaceProcedure
    .input(z.object({ status: subscriptionStatusSchema.optional() }).optional())
    .query(async ({ ctx, input }) => {
      const spaceCurrency = await getSpaceBaseCurrency(ctx.db, ctx.spaceId);
      const { rates } = await getLatestRatesToBrl(ctx.db);
      const today = todayIsoDate();

      const conditions = [eq(subscription.spaceId, ctx.spaceId), isNull(subscription.deletedAt)];
      if (input?.status) conditions.push(eq(subscription.status, input.status));

      const [rows, accountsRows, categoriesRows, historyRows] = await Promise.all([
        ctx.db
          .select()
          .from(subscription)
          .where(and(...conditions))
          .orderBy(asc(subscription.nextRenewalDate), asc(subscription.name)),
        ctx.db
          .select()
          .from(financialAccount)
          .where(eq(financialAccount.spaceId, ctx.spaceId)),
        ctx.db.select().from(category).where(eq(category.spaceId, ctx.spaceId)),
        ctx.db
          .select()
          .from(subscriptionPriceHistory)
          .where(eq(subscriptionPriceHistory.spaceId, ctx.spaceId))
          .orderBy(desc(subscriptionPriceHistory.detectedAt)),
      ]);

      const accMap = new Map(accountsRows.map((a) => [a.id, a]));
      const catMap = new Map(categoriesRows.map((c) => [c.id, c]));
      const historyBySub = new Map<string, typeof historyRows>();
      for (const h of historyRows) {
        const list = historyBySub.get(h.subscriptionId) ?? [];
        list.push(h);
        historyBySub.set(h.subscriptionId, list);
      }

      return rows.map((row) => {
        const curr = row.currency as Currency;
        const cycle = row.billingCycle as SubscriptionCycle;
        const effectiveAmountMinor = applyIofMinor(
          row.amountMinor,
          row.includeIof,
          row.iofRateBps,
        );
        const spaceAmount = convertMoneyMinor(effectiveAmountMinor, curr, spaceCurrency, rates);

        return {
          ...row,
          currency: curr,
          billingCycle: cycle,
          status: row.status as SubscriptionStatus,
          effectiveAmountMinor,
          spaceCurrency,
          monthlyEquivalentSpaceMinor: normalizeSubscriptionMonthlyMinor(spaceAmount, cycle),
          yearlyEquivalentSpaceMinor: normalizeSubscriptionYearlyMinor(spaceAmount, cycle),
          daysUntilRenewal: daysBetweenIso(today, row.nextRenewalDate),
          accountName: row.accountId ? accMap.get(row.accountId)?.name ?? null : null,
          categoryName: row.categoryId ? catMap.get(row.categoryId)?.name ?? null : null,
          categoryColor: row.categoryId ? catMap.get(row.categoryId)?.color ?? null : null,
          priceHistory: historyBySub.get(row.id) ?? [],
        };
      });
    }),

  insights: spaceProcedure.query(async ({ ctx }) => {
    const spaceCurrency = await getSpaceBaseCurrency(ctx.db, ctx.spaceId);
    const { rates } = await getLatestRatesToBrl(ctx.db);
    const today = todayIsoDate();

    const [rows, categoriesRows] = await Promise.all([
      ctx.db
        .select()
        .from(subscription)
        .where(and(eq(subscription.spaceId, ctx.spaceId), isNull(subscription.deletedAt))),
      ctx.db.select().from(category).where(eq(category.spaceId, ctx.spaceId)),
    ]);

    const catMap = new Map(categoriesRows.map((c) => [c.id, c]));

    const computed = computeSubscriptionInsights({
      today,
      spaceCurrency,
      ratesToBrl: rates,
      subscriptions: rows.map((r) => {
        const cat = r.categoryId ? catMap.get(r.categoryId) : undefined;
        return {
          id: r.id,
          name: r.name,
          brandColor: r.brandColor,
          logoUrl: r.logoUrl,
          billingCycle: r.billingCycle as SubscriptionCycle,
          amountMinor: r.amountMinor,
          currency: r.currency as Currency,
          includeIof: r.includeIof,
          iofRateBps: r.iofRateBps,
          status: r.status as SubscriptionStatus,
          nextRenewalDate: r.nextRenewalDate,
          trialEndsAt: r.trialEndsAt,
          categoryName: cat?.name ?? null,
          categoryColor: cat?.color ?? null,
        };
      }),
    });

    return {
      spaceCurrency,
      ...computed,
    };
  }),

  create: spaceProcedure.input(createSubscriptionSchema).mutation(async ({ ctx, input }) => {
    const catalogMatch = input.catalogSlug
      ? SERVICE_CATALOG.find((s) => s.slug === input.catalogSlug)
      : undefined;

    const absAmount = input.amountMinor < 0n ? -input.amountMinor : input.amountMinor;
    const id = randomUUID();
    const logoUrl =
      input.logoUrl ?? (catalogMatch ? getServiceLogoUrl(catalogMatch.domain) : null);
    const brandColor = input.brandColor ?? catalogMatch?.brandColor ?? '#FF6A1A';

    const [created] = await ctx.db.transaction(async (tx) => {
      const inserted = await tx
        .insert(subscription)
        .values({
          id,
          spaceId: ctx.spaceId,
          accountId: input.accountId ?? null,
          categoryId: input.categoryId ?? null,
          catalogSlug: input.catalogSlug ?? catalogMatch?.slug ?? null,
          name: input.name,
          logoUrl,
          brandColor,
          billingCycle: input.billingCycle,
          amountMinor: absAmount,
          currency: input.currency,
          includeIof: input.includeIof,
          iofRateBps: input.iofRateBps,
          status: input.status,
          nextRenewalDate: input.nextRenewalDate,
          trialEndsAt: input.trialEndsAt ?? null,
          reminderEnabled: input.reminderEnabled,
          reminderDaysBefore: input.reminderDaysBefore,
          lastKnownAmountMinor: absAmount,
          notes: input.notes ?? null,
        })
        .returning();

      await tx.insert(auditLog).values({
        id: randomUUID(),
        spaceId: ctx.spaceId,
        userId: ctx.user.id,
        action: 'subscription.created',
        entityType: 'subscription',
        entityId: id,
        metadata: { name: input.name, amountMinor: absAmount.toString(), currency: input.currency },
      });

      return inserted;
    });

    return created!;
  }),

  update: spaceProcedure.input(updateSubscriptionSchema).mutation(async ({ ctx, input }) => {
    const [existing] = await ctx.db
      .select()
      .from(subscription)
      .where(
        and(
          eq(subscription.id, input.id),
          eq(subscription.spaceId, ctx.spaceId),
          isNull(subscription.deletedAt),
        ),
      )
      .limit(1);

    if (!existing) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Assinatura nao encontrada.' });
    }

    const nextAmount =
      input.amountMinor !== undefined
        ? input.amountMinor < 0n
          ? -input.amountMinor
          : input.amountMinor
        : existing.amountMinor;
    const priceChanged = nextAmount !== existing.amountMinor;

    const updated = await ctx.db.transaction(async (tx) => {
      const [row] = await tx
        .update(subscription)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl } : {}),
          ...(input.brandColor !== undefined ? { brandColor: input.brandColor } : {}),
          ...(input.billingCycle !== undefined ? { billingCycle: input.billingCycle } : {}),
          ...(input.amountMinor !== undefined ? { amountMinor: nextAmount } : {}),
          ...(input.currency !== undefined ? { currency: input.currency } : {}),
          ...(input.includeIof !== undefined ? { includeIof: input.includeIof } : {}),
          ...(input.iofRateBps !== undefined ? { iofRateBps: input.iofRateBps } : {}),
          ...(input.status !== undefined
            ? {
                status: input.status,
                cancelledAt: input.status === 'cancelled' ? new Date() : null,
              }
            : {}),
          ...(input.nextRenewalDate !== undefined
            ? { nextRenewalDate: input.nextRenewalDate }
            : {}),
          ...(input.trialEndsAt !== undefined ? { trialEndsAt: input.trialEndsAt } : {}),
          ...(input.accountId !== undefined ? { accountId: input.accountId } : {}),
          ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
          ...(input.reminderEnabled !== undefined
            ? { reminderEnabled: input.reminderEnabled }
            : {}),
          ...(input.reminderDaysBefore !== undefined
            ? { reminderDaysBefore: input.reminderDaysBefore }
            : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          ...(priceChanged
            ? {
                lastKnownAmountMinor: existing.amountMinor,
                priceChangedAt: new Date(),
              }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(subscription.id, existing.id))
        .returning();

      if (priceChanged) {
        const curr = (input.currency ?? existing.currency) as Currency;
        await tx.insert(subscriptionPriceHistory).values({
          id: randomUUID(),
          spaceId: ctx.spaceId,
          subscriptionId: existing.id,
          previousAmountMinor: existing.amountMinor,
          newAmountMinor: nextAmount,
          currency: curr,
          source: 'manual',
        });

        await tx.insert(notificationItem).values({
          id: randomUUID(),
          spaceId: ctx.spaceId,
          userId: ctx.user.id,
          type: 'info',
          title: `Alteração de preço: ${existing.name}`,
          body: `De ${formatMoney(existing.amountMinor, curr)} para ${formatMoney(nextAmount, curr)}`,
          entityType: 'subscription',
          entityId: existing.id,
        });
      }

      return row!;
    });

    return updated;
  }),

  markCancelled: spaceProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const [updated] = await ctx.db
        .update(subscription)
        .set({
          status: 'cancelled',
          cancelledAt: new Date(),
          updatedAt: new Date(),
        })
        .where(and(eq(subscription.id, input.id), eq(subscription.spaceId, ctx.spaceId)))
        .returning();

      if (!updated) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Assinatura nao encontrada.' });
      }
      return updated;
    }),

  renewNow: spaceProcedure
    .input(renewSubscriptionSchema)
    .mutation(async ({ ctx, input }) => {
      const [sub] = await ctx.db
        .select()
        .from(subscription)
        .where(
          and(
            eq(subscription.id, input.id),
            eq(subscription.spaceId, ctx.spaceId),
            isNull(subscription.deletedAt),
          ),
        )
        .limit(1);

      if (!sub) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Assinatura nao encontrada.' });
      }

      const paidDate = input.paidDate ?? todayIsoDate();
      const nextRenewalDate = advanceSubscriptionRenewalDate(
        sub.nextRenewalDate,
        sub.billingCycle as SubscriptionCycle,
      );
      let createdTransactionId: string | null = null;

      await ctx.db.transaction(async (tx) => {
        const [locked]=await tx.select().from(subscription).where(and(eq(subscription.id,sub.id),eq(subscription.spaceId,ctx.spaceId),isNull(subscription.deletedAt))).for('update');
        if(!locked || locked.nextRenewalDate!==(input.expectedRenewalDate??sub.nextRenewalDate) ||
          locked.nextRenewalDate!==sub.nextRenewalDate || locked.updatedAt.getTime()!==sub.updatedAt.getTime()){
          throw new TRPCError({code:'CONFLICT',message:'A assinatura mudou. Atualize a página e confira a próxima cobrança.'});
        }
        if (input.createTransaction && sub.accountId) {
          const [acc] = await tx
            .select()
            .from(financialAccount)
            .where(
              and(
                eq(financialAccount.id, sub.accountId),
                eq(financialAccount.spaceId, ctx.spaceId),
                isNull(financialAccount.deletedAt),
              ),
            )
            .limit(1).for('update');
          if (!acc || acc.currency!==sub.currency) throw new TRPCError({code:'CONFLICT',message:'Confira a conta e a moeda da assinatura.'});
          if (acc) {
            const effectiveMinor = applyIofMinor(
              sub.amountMinor,
              sub.includeIof,
              sub.iofRateBps,
            );
            const signedAmount = -effectiveMinor;
            createdTransactionId = randomUUID();

            await tx.insert(transaction).values({
              id: createdTransactionId,
              spaceId: ctx.spaceId,
              accountId: acc.id,
              categoryId: sub.categoryId,
              date: paidDate,
              description: sub.name,
              merchantName: sub.name,
              amountMinor: signedAmount,
              currency: sub.currency,
              kind: 'expense',
              status: 'posted',
              subscriptionId: sub.id,
            });

            const nextBalance = acc.balanceMinor + signedAmount;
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
        }

        await tx
          .update(subscription)
          .set({
            nextRenewalDate,
            lastPaidAt: new Date(paidDate+'T12:00:00Z'),
            lastPaidCycle: sub.nextRenewalDate.slice(0,7),
            lastPaidTransactionId: createdTransactionId,
            status: sub.status === 'trial' ? 'active' : sub.status,
            updatedAt: new Date(),
          })
          .where(eq(subscription.id, sub.id));
      });

      return { ok: true, nextRenewalDate, createdTransactionId };
    }),

  detectRecurring: spaceProcedure.query(async ({ ctx }) => {
    const today = todayIsoDate();
    const oneYearAgo = addDaysIso(today, -365);

    const [txs, subs, dismissed] = await Promise.all([
      ctx.db
        .select()
        .from(transaction)
        .where(
          and(
            eq(transaction.spaceId, ctx.spaceId),
            isNull(transaction.deletedAt),
            gte(transaction.date, oneYearAgo),
          ),
        ),
      ctx.db
        .select()
        .from(subscription)
        .where(and(eq(subscription.spaceId, ctx.spaceId), isNull(subscription.deletedAt))),
      ctx.db
        .select()
        .from(subscriptionDismissedCandidate)
        .where(eq(subscriptionDismissedCandidate.spaceId, ctx.spaceId)),
    ]);

    const detected = detectRecurringSubscriptions({
      today,
      dismissedFingerprints: new Set(dismissed.map((d) => d.fingerprint)),
      existingSubscriptions: subs.map((s) => ({
        id: s.id,
        name: s.name,
        amountMinor: s.amountMinor,
        currency: s.currency as Currency,
        status: s.status as SubscriptionStatus,
        billingCycle: s.billingCycle as SubscriptionCycle,
      })),
      transactions: txs.map((t) => ({
        id: t.id,
        accountId: t.accountId,
        date: t.date,
        description: t.description,
        merchantName: t.merchantName,
        amountMinor: t.amountMinor,
        currency: t.currency as Currency,
        kind: t.kind as TransactionKind,
        installmentPlanId: t.installmentPlanId,
      })),
    });

    return {
      candidates: detected.candidates.map((c) => {
        const match = matchCatalogServiceByText(c.sampleDescription);
        return {
          ...c,
          catalogMatch: match
            ? {
                slug: match.slug,
                name: match.name,
                brandColor: match.brandColor,
                logoUrl: match.logoUrl,
              }
            : null,
        };
      }),
      priceChanges: detected.priceChanges,
    };
  }),

  dismissCandidate: spaceProcedure
    .input(dismissCandidateSchema)
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .insert(subscriptionDismissedCandidate)
        .values({
          id: randomUUID(),
          spaceId: ctx.spaceId,
          fingerprint: input.fingerprint,
        })
        .onConflictDoNothing();
      return { ok: true };
    }),

  delete: spaceProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(subscription)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(subscription.id, input.id), eq(subscription.spaceId, ctx.spaceId)));
      return { ok: true };
    }),
});
