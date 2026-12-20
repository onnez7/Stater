import { randomUUID } from 'node:crypto';
import { advanceRecurrenceDate } from '@upside/core';
import { financialAccount, scheduledBill, transaction, type Database } from '@upside/db';
import {
  billKindSchema,
  billStatusSchema,
  createBillSchema,
  markBillPaidSchema,
  updateBillSchema,
  type BillKind,
  type BillRecurrence,
  type BillStatus,
  type Currency,
} from '@upside/validators';
import { TRPCError } from '@trpc/server';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { todayIsoDate, upsertAccountSnapshot } from '../../lib/finance-helpers';
import { createTRPCRouter, spaceProcedure } from '../init';

export const billsRouter = createTRPCRouter({
  list: spaceProcedure
    .input(
      z
        .object({
          kind: billKindSchema.optional(),
          status: billStatusSchema.optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => {
      const conditions = [eq(scheduledBill.spaceId, ctx.spaceId), isNull(scheduledBill.deletedAt)];
      if (input?.kind) conditions.push(eq(scheduledBill.kind, input.kind));

      const rows = await ctx.db
        .select()
        .from(scheduledBill)
        .where(and(...conditions))
        .orderBy(asc(scheduledBill.dueDate), asc(scheduledBill.title));

      const today = todayIsoDate();
      const mapped = rows.map((row) => {
        const effectiveStatus: BillStatus =
          row.status === 'pending' && row.dueDate < today
            ? 'overdue'
            : (row.status as BillStatus);
        return {
          ...row,
          kind: row.kind as BillKind,
          currency: row.currency as Currency,
          recurrence: row.recurrence as BillRecurrence,
          status: effectiveStatus,
        };
      });

      if (input?.status) {
        return mapped.filter((r) => r.status === input.status);
      }
      return mapped;
    }),

  create: spaceProcedure.input(createBillSchema).mutation(async ({ ctx, input }) => {
    const absAmount = input.amountMinor < 0n ? -input.amountMinor : input.amountMinor;
    const [created] = await ctx.db
      .insert(scheduledBill)
      .values({
        id: randomUUID(),
        spaceId: ctx.spaceId,
        accountId: input.accountId ?? null,
        categoryId: input.categoryId ?? null,
        title: input.title,
        kind: input.kind,
        amountMinor: absAmount,
        currency: input.currency,
        dueDate: input.dueDate,
        recurrence: input.recurrence,
        status: 'pending',
        reminderDaysBefore: input.reminderDaysBefore,
        notes: input.notes ?? null,
      })
      .returning();

    return created!;
  }),

  update: spaceProcedure.input(updateBillSchema).mutation(async ({ ctx, input }) => {
    const [updated] = await ctx.db
      .update(scheduledBill)
      .set({
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.kind !== undefined ? { kind: input.kind } : {}),
        ...(input.amountMinor !== undefined
          ? { amountMinor: input.amountMinor < 0n ? -input.amountMinor : input.amountMinor }
          : {}),
        ...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
        ...(input.recurrence !== undefined ? { recurrence: input.recurrence } : {}),
        ...(input.accountId !== undefined ? { accountId: input.accountId } : {}),
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.reminderDaysBefore !== undefined
          ? { reminderDaysBefore: input.reminderDaysBefore }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(scheduledBill.id, input.id), eq(scheduledBill.spaceId, ctx.spaceId)))
      .returning();

    if (!updated) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Conta agendada nao encontrada.' });
    }
    return updated;
  }),

  delete: spaceProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(scheduledBill)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(scheduledBill.id, input.id), eq(scheduledBill.spaceId, ctx.spaceId)));
      return { ok: true };
    }),

  markPaid: spaceProcedure.input(markBillPaidSchema).mutation(async ({ ctx, input }) => {
    const [bill] = await ctx.db
      .select()
      .from(scheduledBill)
      .where(
        and(
          eq(scheduledBill.id, input.id),
          eq(scheduledBill.spaceId, ctx.spaceId),
          isNull(scheduledBill.deletedAt),
        ),
      )
      .limit(1);

    if (!bill) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Conta nao encontrada.' });
    }

    const paidDate = input.paidDate ?? todayIsoDate();
    const targetAccountId = input.accountId ?? bill.accountId;

    let createdTxId: string | null = null;
    let nextBillId: string | null = null;

    await ctx.db.transaction(async (tx) => {
      if (input.createTransaction && targetAccountId) {
        const [acc] = await tx
          .select()
          .from(financialAccount)
          .where(
            and(
              eq(financialAccount.id, targetAccountId),
              eq(financialAccount.spaceId, ctx.spaceId),
              isNull(financialAccount.deletedAt),
            ),
          )
          .limit(1);

        if (!acc) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'Conta financeira nao encontrada.' });
        }

        const signedAmount = bill.kind === 'payable' ? -bill.amountMinor : bill.amountMinor;
        createdTxId = randomUUID();

        await tx.insert(transaction).values({
          id: createdTxId,
          spaceId: ctx.spaceId,
          accountId: acc.id,
          categoryId: bill.categoryId,
          date: paidDate,
          description: bill.title,
          amountMinor: signedAmount,
          currency: acc.currency,
          kind: bill.kind === 'payable' ? 'expense' : 'income',
          status: 'posted',
          notes: bill.notes,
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

      await tx
        .update(scheduledBill)
        .set({
          status: 'paid',
          paidAt: new Date(),
          paidTransactionId: createdTxId,
          updatedAt: new Date(),
        })
        .where(eq(scheduledBill.id, bill.id));

      if (bill.recurrence !== 'once') {
        const nextDueDate = advanceRecurrenceDate(
          bill.dueDate,
          bill.recurrence as Exclude<BillRecurrence, 'once'>,
        );
        nextBillId = randomUUID();
        await tx.insert(scheduledBill).values({
          id: nextBillId,
          spaceId: ctx.spaceId,
          accountId: bill.accountId,
          categoryId: bill.categoryId,
          title: bill.title,
          kind: bill.kind,
          amountMinor: bill.amountMinor,
          currency: bill.currency,
          dueDate: nextDueDate,
          recurrence: bill.recurrence,
          status: 'pending',
          reminderDaysBefore: bill.reminderDaysBefore,
          notes: bill.notes,
        });
      }
    });

    return {
      ok: true,
      createdTransactionId: createdTxId,
      nextBillId,
    };
  }),
});
