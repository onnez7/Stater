import { randomUUID } from 'node:crypto';
import { matchInstitutionByText } from '@upside/catalog';
import { convertMoneyMinor } from '@upside/core';
import {
  auditLog,
  bankConnectionAccountMap,
  creditCardProfile,
  financialAccount as account,
  transaction,
} from '@upside/db';
import {
  adjustBalanceSchema,
  createAccountSchema,
  updateAccountSchema,
  type AccountClassification,
  type AccountType,
  type Currency,
} from '@upside/validators';
import { TRPCError } from '@trpc/server';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import {
  getLatestRatesToBrl,
  getSpaceBaseCurrency,
  todayIsoDate,
  upsertAccountSnapshot,
} from '../../lib/finance-helpers';
import { createTRPCRouter, spaceProcedure } from '../init';

const LIABILITY_TYPES = new Set<AccountType>(['credit_card', 'loan', 'other_liability']);

function inferClassification(type: AccountType): AccountClassification {
  return LIABILITY_TYPES.has(type) ? 'liability' : 'asset';
}

export const accountsRouter = createTRPCRouter({
  list: spaceProcedure
    .input(z.object({ includeArchived: z.boolean().default(false) }).optional())
    .query(async ({ ctx, input }) => {
      const spaceCurrency = await getSpaceBaseCurrency(ctx.db, ctx.spaceId);
      const { rates } = await getLatestRatesToBrl(ctx.db);

      const conditions = [eq(account.spaceId, ctx.spaceId), isNull(account.deletedAt)];
      if (!input?.includeArchived) {
        conditions.push(isNull(account.archivedAt));
      }

      const [rows, profiles] = await Promise.all([
        ctx.db
          .select()
          .from(account)
          .where(and(...conditions))
          .orderBy(asc(account.classification), asc(account.name)),
        ctx.db
          .select()
          .from(creditCardProfile)
          .where(eq(creditCardProfile.spaceId, ctx.spaceId)),
      ]);

      const profileMap = new Map(profiles.map((p) => [p.accountId, p]));

      return rows.map((row) => {
        const profile = profileMap.get(row.id);
        const creditLimitMinor = profile?.creditLimitMinor ?? null;
        const usedMinor = row.balanceMinor < 0n ? -row.balanceMinor : 0n;
        const availableLimitMinor =
          creditLimitMinor !== null
            ? creditLimitMinor > usedMinor
              ? creditLimitMinor - usedMinor
              : 0n
            : null;

        return {
          ...row,
          type: row.type as AccountType,
          classification: row.classification as AccountClassification,
          currency: row.currency as Currency,
          balanceInSpaceCurrencyMinor: convertMoneyMinor(
            row.balanceMinor,
            row.currency as Currency,
            spaceCurrency,
            rates,
          ),
          spaceCurrency,
          creditLimitMinor,
          spendingLimitMinor: profile?.spendingLimitMinor ?? null,
          availableLimitMinor,
          closingDay: profile?.closingDay ?? null,
          dueDay: profile?.dueDay ?? null,
        };
      });
    }),

  create: spaceProcedure.input(createAccountSchema).mutation(async ({ ctx, input }) => {
    const id = randomUUID();
    const classification = input.classification ?? inferClassification(input.type);
    const catalogMatch = matchInstitutionByText(input.institution || input.name);

    const created = await ctx.db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(account)
        .values({
          id,
          spaceId: ctx.spaceId,
          name: input.name,
          type: input.type,
          classification,
          currency: input.currency,
          balanceMinor: input.balanceMinor,
          institution: input.institution ?? catalogMatch?.name ?? null,
          logoUrl: input.logoUrl ?? catalogMatch?.logoUrl ?? null,
          color: input.color,
          source: 'manual',
          includeInNetWorth: input.includeInNetWorth,
        })
        .returning();

      await upsertAccountSnapshot(tx as unknown as typeof ctx.db, {
        spaceId: ctx.spaceId,
        accountId: id,
        balanceMinor: input.balanceMinor,
        currency: input.currency,
      });

      await tx.insert(auditLog).values({
        id: randomUUID(),
        spaceId: ctx.spaceId,
        userId: ctx.user.id,
        action: 'account.created',
        entityType: 'account',
        entityId: id,
        metadata: { name: input.name, type: input.type, currency: input.currency },
      });

      return inserted!;
    });

    return created;
  }),

  update: spaceProcedure.input(updateAccountSchema).mutation(async ({ ctx, input }) => {
    const [existing] = await ctx.db
      .select()
      .from(account)
      .where(
        and(eq(account.id, input.id), eq(account.spaceId, ctx.spaceId), isNull(account.deletedAt)),
      )
      .limit(1);

    if (!existing) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Conta nao encontrada.' });
    }

    const [updated] = await ctx.db
      .update(account)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.classification !== undefined ? { classification: input.classification } : {}),
        ...(input.institution !== undefined ? { institution: input.institution } : {}),
        ...(input.logoUrl !== undefined ? { logoUrl: input.logoUrl || null } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...(input.includeInNetWorth !== undefined
          ? { includeInNetWorth: input.includeInNetWorth }
          : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(account.id, input.id), eq(account.spaceId, ctx.spaceId)))
      .returning();

    return updated!;
  }),

  adjustBalance: spaceProcedure.input(adjustBalanceSchema).mutation(async ({ ctx, input }) => {
    const [existing] = await ctx.db
      .select()
      .from(account)
      .where(
        and(
          eq(account.id, input.accountId),
          eq(account.spaceId, ctx.spaceId),
          isNull(account.deletedAt),
        ),
      )
      .limit(1);

    if (!existing) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Conta nao encontrada.' });
    }

    const diff = input.newBalanceMinor - existing.balanceMinor;

    await ctx.db.transaction(async (tx) => {
      await tx
        .update(account)
        .set({ balanceMinor: input.newBalanceMinor, updatedAt: new Date() })
        .where(eq(account.id, existing.id));

      await upsertAccountSnapshot(tx as unknown as typeof ctx.db, {
        spaceId: ctx.spaceId,
        accountId: existing.id,
        balanceMinor: input.newBalanceMinor,
        currency: existing.currency,
      });

      if (input.createAdjustmentTransaction && diff !== 0n) {
        await tx.insert(transaction).values({
          id: randomUUID(),
          spaceId: ctx.spaceId,
          accountId: existing.id,
          date: todayIsoDate(),
          description: input.note?.trim() || 'Ajuste de saldo',
          amountMinor: diff,
          currency: existing.currency,
          kind: diff >= 0n ? 'income' : 'expense',
          status: 'posted',
        });
      }
    });

    return { ok: true, balanceMinor: input.newBalanceMinor };
  }),

  archive: spaceProcedure
    .input(z.object({ id: z.string().min(1), archived: z.boolean().default(true) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(account)
        .set({ archivedAt: input.archived ? new Date() : null, updatedAt: new Date() })
        .where(and(eq(account.id, input.id), eq(account.spaceId, ctx.spaceId)));
      return { ok: true };
    }),

  delete: spaceProcedure
    .input(
      z.object({
        id: z.string().min(1),
        deleteTransactions: z.boolean().default(true),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const now = new Date();
      await ctx.db.transaction(async (tx) => {
        await tx
          .update(account)
          .set({ deletedAt: now, updatedAt: now })
          .where(and(eq(account.id, input.id), eq(account.spaceId, ctx.spaceId)));

        if (input.deleteTransactions) {
          await tx
            .update(transaction)
            .set({ deletedAt: now, updatedAt: now })
            .where(
              and(
                eq(transaction.accountId, input.id),
                eq(transaction.spaceId, ctx.spaceId),
                isNull(transaction.deletedAt),
              ),
            );
        }

        await tx
          .delete(bankConnectionAccountMap)
          .where(eq(bankConnectionAccountMap.financialAccountId, input.id));
      });
      return { ok: true };
    }),
});
