import { randomUUID } from 'node:crypto';
import {
  applyRulesToTransaction,
  convertMoneyMinor,
  normalizeCsvTransactions,
  parseOfxTransactions,
  type ParsedImportRow,
} from '@upside/core';
import {
  financialAccount as account,
  category,
  rule,
  tag,
  transaction,
  transactionSplit,
  transactionTag,
} from '@upside/db';
import {
  bulkUpdateTransactionsSchema,
  commitImportSchema,
  createTransactionSchema,
  createTransferSchema,
  listTransactionsFilterSchema,
  previewImportSchema,
  updateTransactionSchema,
  type Currency,
  type TransactionKind,
} from '@upside/validators';
import { TRPCError } from '@trpc/server';
import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import {
  ensureDefaultCategories,
  getLatestRatesToBrl,
  upsertAccountSnapshot,
} from '../../lib/finance-helpers';
import { createTRPCRouter, spaceProcedure } from '../init';

function normalizeSignedAmount(amountMinor: bigint, kind: TransactionKind): bigint {
  if (kind === 'expense') {
    return amountMinor > 0n ? -amountMinor : amountMinor;
  }
  if (kind === 'income') {
    return amountMinor < 0n ? -amountMinor : amountMinor;
  }
  return amountMinor;
}

export const transactionsRouter = createTRPCRouter({
  list: spaceProcedure
    .input(listTransactionsFilterSchema.optional())
    .query(async ({ ctx, input }) => {
      const filters = listTransactionsFilterSchema.parse(input ?? {});

      const activeAccounts = await ctx.db
        .select({ id: account.id })
        .from(account)
        .where(and(eq(account.spaceId, ctx.spaceId), isNull(account.deletedAt)));
      const activeAccountIds = activeAccounts.map((a) => a.id);
      if (activeAccountIds.length === 0) {
        return { items: [], totalCount: 0 };
      }

      const conditions = [
        eq(transaction.spaceId, ctx.spaceId),
        isNull(transaction.deletedAt),
        inArray(transaction.accountId, activeAccountIds),
      ];

      if (filters.accountId) conditions.push(eq(transaction.accountId, filters.accountId));
      if (filters.categoryId) conditions.push(eq(transaction.categoryId, filters.categoryId));
      if (filters.kind) conditions.push(eq(transaction.kind, filters.kind));
      if (filters.dateFrom) conditions.push(gte(transaction.date, filters.dateFrom));
      if (filters.dateTo) conditions.push(lte(transaction.date, filters.dateTo));
      if (filters.search) {
        const pattern = `%${filters.search}%`;
        conditions.push(
          or(ilike(transaction.description, pattern), ilike(transaction.merchantName, pattern))!,
        );
      }

      if (filters.tagId) {
        const taggedRows = await ctx.db
          .select({ transactionId: transactionTag.transactionId })
          .from(transactionTag)
          .where(eq(transactionTag.tagId, filters.tagId));
        const taggedIds = taggedRows.map((r) => r.transactionId);
        if (taggedIds.length === 0) {
          return { items: [], totalCount: 0 };
        }
        conditions.push(inArray(transaction.id, taggedIds));
      }

      const rows = await ctx.db
        .select()
        .from(transaction)
        .where(and(...conditions))
        .orderBy(desc(transaction.date), desc(transaction.createdAt))
        .limit(filters.limit)
        .offset(filters.offset);

      const [countRow] = await ctx.db
        .select({ count: sql<number>`count(*)::int` })
        .from(transaction)
        .where(and(...conditions));

      if (rows.length === 0) {
        return { items: [], totalCount: countRow?.count ?? 0 };
      }

      const txIds = rows.map((r) => r.id);
      const [accountsRows, categoriesRows, txTagRows, splitsRows] = await Promise.all([
        ctx.db.select().from(account).where(eq(account.spaceId, ctx.spaceId)),
        ctx.db.select().from(category).where(eq(category.spaceId, ctx.spaceId)),
        ctx.db
          .select({
            transactionId: transactionTag.transactionId,
            tagId: tag.id,
            name: tag.name,
            color: tag.color,
          })
          .from(transactionTag)
          .innerJoin(tag, eq(transactionTag.tagId, tag.id))
          .where(inArray(transactionTag.transactionId, txIds)),
        ctx.db
          .select()
          .from(transactionSplit)
          .where(inArray(transactionSplit.transactionId, txIds)),
      ]);

      const accountMap = new Map(accountsRows.map((a) => [a.id, a]));
      const categoryMap = new Map(categoriesRows.map((c) => [c.id, c]));

      const tagsByTx = new Map<string, Array<{ id: string; name: string; color: string }>>();
      for (const tr of txTagRows) {
        const list = tagsByTx.get(tr.transactionId) ?? [];
        list.push({ id: tr.tagId, name: tr.name, color: tr.color });
        tagsByTx.set(tr.transactionId, list);
      }

      const splitsByTx = new Map<string, typeof splitsRows>();
      for (const sp of splitsRows) {
        const list = splitsByTx.get(sp.transactionId) ?? [];
        list.push(sp);
        splitsByTx.set(sp.transactionId, list);
      }

      return {
        totalCount: countRow?.count ?? rows.length,
        items: rows.map((row) => {
          const acc = accountMap.get(row.accountId);
          const cat = row.categoryId ? categoryMap.get(row.categoryId) : undefined;
          return {
            ...row,
            kind: row.kind as TransactionKind,
            currency: row.currency as Currency,
            accountName: acc?.name ?? 'Conta',
            accountColor: acc?.color ?? '#F26B21',
            accountLogoUrl: acc?.logoUrl ?? null,
            categoryName: cat?.name ?? null,
            categoryColor: cat?.color ?? null,
            categoryIcon: cat?.icon ?? null,
            categoryIconColor: cat?.iconColor ?? cat?.color ?? null,
            tags: tagsByTx.get(row.id) ?? [],
            splits: splitsByTx.get(row.id) ?? [],
          };
        }),
      };
    }),

  create: spaceProcedure.input(createTransactionSchema).mutation(async ({ ctx, input }) => {
    const [acc] = await ctx.db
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

    if (!acc) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Conta nao encontrada.' });
    }

    const signedAmount = normalizeSignedAmount(input.amountMinor, input.kind);

    let resolvedCategoryId = input.categoryId ?? null;
    let resolvedMerchant = input.merchantName ?? null;
    let resolvedTagIds = input.tagIds ?? [];
    let matchedRuleId: string | null = null;

    if (!resolvedCategoryId && input.kind !== 'transfer') {
      const activeRules = await ctx.db
        .select()
        .from(rule)
        .where(and(eq(rule.spaceId, ctx.spaceId), eq(rule.enabled, true)))
        .orderBy(asc(rule.priority));

      const match = applyRulesToTransaction(
        {
          description: input.description,
          merchantName: resolvedMerchant,
          amountMinor: signedAmount,
          accountId: acc.id,
          kind: input.kind,
        },
        activeRules,
      );

      if (match.matchedRuleId) {
        matchedRuleId = match.matchedRuleId;
        if (match.categoryId !== undefined) resolvedCategoryId = match.categoryId;
        if (match.merchantName !== undefined && !resolvedMerchant) {
          resolvedMerchant = match.merchantName;
        }
        if (match.tagIds.length > 0) {
          resolvedTagIds = Array.from(new Set([...resolvedTagIds, ...match.tagIds]));
        }
      }
    }

    const txId = randomUUID();
    const newBalance = acc.balanceMinor + signedAmount;

    const created = await ctx.db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(transaction)
        .values({
          id: txId,
          spaceId: ctx.spaceId,
          accountId: acc.id,
          categoryId: resolvedCategoryId,
          date: input.date,
          description: input.description,
          merchantName: resolvedMerchant,
          amountMinor: signedAmount,
          currency: acc.currency,
          kind: input.kind,
          status: input.status,
          notes: input.notes ?? null,
        })
        .returning();

      if (resolvedTagIds.length > 0) {
        await tx
          .insert(transactionTag)
          .values(resolvedTagIds.map((tagId) => ({ transactionId: txId, tagId })))
          .onConflictDoNothing();
      }

      if (input.splits && input.splits.length > 0) {
        await tx.insert(transactionSplit).values(
          input.splits.map((sp) => ({
            id: randomUUID(),
            spaceId: ctx.spaceId,
            transactionId: txId,
            categoryId: sp.categoryId,
            amountMinor: sp.amountMinor,
            notes: sp.notes ?? null,
          })),
        );
      }

      await tx
        .update(account)
        .set({ balanceMinor: newBalance, updatedAt: new Date() })
        .where(eq(account.id, acc.id));

      await upsertAccountSnapshot(tx as unknown as typeof ctx.db, {
        spaceId: ctx.spaceId,
        accountId: acc.id,
        balanceMinor: newBalance,
        currency: acc.currency,
      });

      if (matchedRuleId) {
        await tx
          .update(rule)
          .set({ matchCount: sql`${rule.matchCount} + 1` })
          .where(eq(rule.id, matchedRuleId));
      }

      return inserted!;
    });

    return created;
  }),

  update: spaceProcedure.input(updateTransactionSchema).mutation(async ({ ctx, input }) => {
    const [existing] = await ctx.db
      .select()
      .from(transaction)
      .where(
        and(
          eq(transaction.id, input.id),
          eq(transaction.spaceId, ctx.spaceId),
          isNull(transaction.deletedAt),
        ),
      )
      .limit(1);

    if (!existing) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Transacao nao encontrada.' });
    }

    const nextKind = (input.kind ?? existing.kind) as TransactionKind;
    const nextAmount =
      input.amountMinor !== undefined
        ? normalizeSignedAmount(input.amountMinor, nextKind)
        : existing.amountMinor;
    const nextAccountId = input.accountId ?? existing.accountId;

    const updated = await ctx.db.transaction(async (tx) => {
      let nextCurrency = existing.currency;

      if (nextAccountId !== existing.accountId) {
        const [newAcc] = await tx
          .select()
          .from(account)
          .where(and(eq(account.id, nextAccountId), eq(account.spaceId, ctx.spaceId)))
          .limit(1);

        if (!newAcc) {
          throw new TRPCError({ code: 'NOT_FOUND', message: 'Conta de destino nao encontrada.' });
        }

        nextCurrency = newAcc.currency;

        const [oldAcc] = await tx
          .select()
          .from(account)
          .where(eq(account.id, existing.accountId))
          .limit(1);

        if (oldAcc) {
          const oldBal = oldAcc.balanceMinor - existing.amountMinor;
          await tx
            .update(account)
            .set({ balanceMinor: oldBal, updatedAt: new Date() })
            .where(eq(account.id, oldAcc.id));
          await upsertAccountSnapshot(tx as unknown as typeof ctx.db, {
            spaceId: ctx.spaceId,
            accountId: oldAcc.id,
            balanceMinor: oldBal,
            currency: oldAcc.currency,
          });
        }

        const newBal = newAcc.balanceMinor + nextAmount;
        await tx
          .update(account)
          .set({ balanceMinor: newBal, updatedAt: new Date() })
          .where(eq(account.id, newAcc.id));
        await upsertAccountSnapshot(tx as unknown as typeof ctx.db, {
          spaceId: ctx.spaceId,
          accountId: newAcc.id,
          balanceMinor: newBal,
          currency: newAcc.currency,
        });
      } else if (nextAmount !== existing.amountMinor) {
        const diff = nextAmount - existing.amountMinor;
        const [acc] = await tx
          .select()
          .from(account)
          .where(eq(account.id, existing.accountId))
          .limit(1);

        if (acc) {
          const newBal = acc.balanceMinor + diff;
          await tx
            .update(account)
            .set({ balanceMinor: newBal, updatedAt: new Date() })
            .where(eq(account.id, acc.id));
          await upsertAccountSnapshot(tx as unknown as typeof ctx.db, {
            spaceId: ctx.spaceId,
            accountId: acc.id,
            balanceMinor: newBal,
            currency: acc.currency,
          });
        }
      }

      const [row] = await tx
        .update(transaction)
        .set({
          accountId: nextAccountId,
          currency: nextCurrency,
          kind: nextKind,
          amountMinor: nextAmount,
          ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
          ...(input.date !== undefined ? { date: input.date } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.merchantName !== undefined ? { merchantName: input.merchantName } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          updatedAt: new Date(),
        })
        .where(eq(transaction.id, existing.id))
        .returning();

      if (input.tagIds !== undefined) {
        await tx.delete(transactionTag).where(eq(transactionTag.transactionId, existing.id));
        if (input.tagIds.length > 0) {
          await tx
            .insert(transactionTag)
            .values(input.tagIds.map((tagId) => ({ transactionId: existing.id, tagId })))
            .onConflictDoNothing();
        }
      }

      if (input.splits !== undefined) {
        await tx.delete(transactionSplit).where(eq(transactionSplit.transactionId, existing.id));
        if (input.splits.length > 0) {
          await tx.insert(transactionSplit).values(
            input.splits.map((sp) => ({
              id: randomUUID(),
              spaceId: ctx.spaceId,
              transactionId: existing.id,
              categoryId: sp.categoryId,
              amountMinor: sp.amountMinor,
              notes: sp.notes ?? null,
            })),
          );
        }
      }

      return row!;
    });

    return updated;
  }),

  delete: spaceProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const [existing] = await ctx.db
        .select()
        .from(transaction)
        .where(
          and(
            eq(transaction.id, input.id),
            eq(transaction.spaceId, ctx.spaceId),
            isNull(transaction.deletedAt),
          ),
        )
        .limit(1);

      if (!existing) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Transacao nao encontrada.' });
      }

      await ctx.db.transaction(async (tx) => {
        const toDelete = existing.transferGroupId
          ? await tx
              .select()
              .from(transaction)
              .where(
                and(
                  eq(transaction.spaceId, ctx.spaceId),
                  eq(transaction.transferGroupId, existing.transferGroupId),
                  isNull(transaction.deletedAt),
                ),
              )
          : [existing];

        for (const item of toDelete) {
          await tx
            .update(transaction)
            .set({ deletedAt: new Date(), updatedAt: new Date() })
            .where(eq(transaction.id, item.id));

          const [acc] = await tx
            .select()
            .from(account)
            .where(eq(account.id, item.accountId))
            .limit(1);

          if (acc) {
            const revertedBal = acc.balanceMinor - item.amountMinor;
            await tx
              .update(account)
              .set({ balanceMinor: revertedBal, updatedAt: new Date() })
              .where(eq(account.id, acc.id));
            await upsertAccountSnapshot(tx as unknown as typeof ctx.db, {
              spaceId: ctx.spaceId,
              accountId: acc.id,
              balanceMinor: revertedBal,
              currency: acc.currency,
            });
          }
        }
      });

      return { ok: true };
    }),

  createTransfer: spaceProcedure.input(createTransferSchema).mutation(async ({ ctx, input }) => {
    if (input.fromAccountId === input.toAccountId) {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'Escolha contas diferentes para transferencia.',
      });
    }

    const [fromAcc, toAcc] = await Promise.all([
      ctx.db
        .select()
        .from(account)
        .where(
          and(
            eq(account.id, input.fromAccountId),
            eq(account.spaceId, ctx.spaceId),
            isNull(account.deletedAt),
          ),
        )
        .limit(1)
        .then((r) => r[0]),
      ctx.db
        .select()
        .from(account)
        .where(
          and(
            eq(account.id, input.toAccountId),
            eq(account.spaceId, ctx.spaceId),
            isNull(account.deletedAt),
          ),
        )
        .limit(1)
        .then((r) => r[0]),
    ]);

    if (!fromAcc || !toAcc) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Conta de origem ou destino nao encontrada.' });
    }

    await ensureDefaultCategories(ctx.db, ctx.spaceId);
    const [transferCategory] = await ctx.db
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

    const sourceAbs = input.amountMinor < 0n ? -input.amountMinor : input.amountMinor;
    let destAbs = sourceAbs;
    if (input.destinationAmountMinor !== undefined) {
      destAbs =
        input.destinationAmountMinor < 0n
          ? -input.destinationAmountMinor
          : input.destinationAmountMinor;
    } else if (fromAcc.currency !== toAcc.currency) {
      const { rates } = await getLatestRatesToBrl(ctx.db);
      destAbs = convertMoneyMinor(
        sourceAbs,
        fromAcc.currency as Currency,
        toAcc.currency as Currency,
        rates,
      );
    }

    const transferGroupId = randomUUID();
    const outId = randomUUID();
    const inId = randomUUID();

    await ctx.db.transaction(async (tx) => {
      await tx.insert(transaction).values([
        {
          id: outId,
          spaceId: ctx.spaceId,
          accountId: fromAcc.id,
          categoryId: transferCategory?.id ?? null,
          date: input.date,
          description: `${input.description} → ${toAcc.name}`,
          amountMinor: -sourceAbs,
          currency: fromAcc.currency,
          kind: 'transfer',
          status: 'posted',
          transferGroupId,
          notes: input.notes ?? null,
        },
        {
          id: inId,
          spaceId: ctx.spaceId,
          accountId: toAcc.id,
          categoryId: transferCategory?.id ?? null,
          date: input.date,
          description: `${input.description} ← ${fromAcc.name}`,
          amountMinor: destAbs,
          currency: toAcc.currency,
          kind: 'transfer',
          status: 'posted',
          transferGroupId,
          notes: input.notes ?? null,
        },
      ]);

      const nextFromBal = fromAcc.balanceMinor - sourceAbs;
      const nextToBal = toAcc.balanceMinor + destAbs;

      await tx
        .update(account)
        .set({ balanceMinor: nextFromBal, updatedAt: new Date() })
        .where(eq(account.id, fromAcc.id));
      await tx
        .update(account)
        .set({ balanceMinor: nextToBal, updatedAt: new Date() })
        .where(eq(account.id, toAcc.id));

      await upsertAccountSnapshot(tx as unknown as typeof ctx.db, {
        spaceId: ctx.spaceId,
        accountId: fromAcc.id,
        balanceMinor: nextFromBal,
        currency: fromAcc.currency,
      });
      await upsertAccountSnapshot(tx as unknown as typeof ctx.db, {
        spaceId: ctx.spaceId,
        accountId: toAcc.id,
        balanceMinor: nextToBal,
        currency: toAcc.currency,
      });
    });

    return { transferGroupId, outId, inId };
  }),

  bulkUpdate: spaceProcedure
    .input(bulkUpdateTransactionsSchema)
    .mutation(async ({ ctx, input }) => {
      const targets = await ctx.db
        .select()
        .from(transaction)
        .where(
          and(
            eq(transaction.spaceId, ctx.spaceId),
            inArray(transaction.id, input.ids),
            isNull(transaction.deletedAt),
          ),
        );

      if (targets.length === 0) return { affectedCount: 0 };

      await ctx.db.transaction(async (tx) => {
        if (input.delete) {
          const deltaByAccount = new Map<string, bigint>();
          for (const item of targets) {
            await tx
              .update(transaction)
              .set({ deletedAt: new Date(), updatedAt: new Date() })
              .where(eq(transaction.id, item.id));
            deltaByAccount.set(
              item.accountId,
              (deltaByAccount.get(item.accountId) ?? 0n) - item.amountMinor,
            );
          }

          for (const [accId, delta] of deltaByAccount) {
            const [acc] = await tx.select().from(account).where(eq(account.id, accId)).limit(1);
            if (acc) {
              const nextBal = acc.balanceMinor + delta;
              await tx
                .update(account)
                .set({ balanceMinor: nextBal, updatedAt: new Date() })
                .where(eq(account.id, acc.id));
              await upsertAccountSnapshot(tx as unknown as typeof ctx.db, {
                spaceId: ctx.spaceId,
                accountId: acc.id,
                balanceMinor: nextBal,
                currency: acc.currency,
              });
            }
          }
          return;
        }

        if (input.categoryId !== undefined) {
          await tx
            .update(transaction)
            .set({ categoryId: input.categoryId, updatedAt: new Date() })
            .where(
              and(
                eq(transaction.spaceId, ctx.spaceId),
                inArray(
                  transaction.id,
                  targets.map((t) => t.id),
                ),
              ),
            );
        }

        if (input.addTagIds && input.addTagIds.length > 0) {
          const values = targets.flatMap((t) =>
            input.addTagIds!.map((tagId) => ({ transactionId: t.id, tagId })),
          );
          await tx.insert(transactionTag).values(values).onConflictDoNothing();
        }
      });

      return { affectedCount: targets.length };
    }),

  previewImport: spaceProcedure.input(previewImportSchema).mutation(async ({ ctx, input }) => {
    const [acc] = await ctx.db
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

    if (!acc) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Conta nao encontrada.' });
    }

    const currency = acc.currency as Currency;
    let headers: string[] = [];
    let suggestedMapping = input.mapping ?? null;
    let parsedRows: ParsedImportRow[] = [];
    let skippedRows = 0;

    if (input.format === 'csv') {
      const csvRes = normalizeCsvTransactions(input.content, currency, input.mapping);
      headers = csvRes.headers;
      suggestedMapping = csvRes.suggestedMapping;
      parsedRows = csvRes.rows;
      skippedRows = csvRes.skippedRows;
    } else {
      parsedRows = parseOfxTransactions(input.content, currency);
    }

    const extIds = parsedRows.map((r) => r.externalId);
    const existingExternal =
      extIds.length > 0
        ? await ctx.db
            .select({ externalId: transaction.externalId })
            .from(transaction)
            .where(
              and(
                eq(transaction.accountId, acc.id),
                isNull(transaction.deletedAt),
                inArray(transaction.externalId, extIds),
              ),
            )
        : [];

    const existingSet = new Set(
      existingExternal.map((r) => r.externalId).filter((v): v is string => Boolean(v)),
    );

    const activeRules = await ctx.db
      .select()
      .from(rule)
      .where(and(eq(rule.spaceId, ctx.spaceId), eq(rule.enabled, true)))
      .orderBy(asc(rule.priority));

    const enrichedRows = parsedRows.map((row) => {
      const match = applyRulesToTransaction(
        {
          description: row.description,
          amountMinor: row.amountMinor,
          accountId: acc.id,
          kind: row.kind,
        },
        activeRules,
      );
      return {
        ...row,
        isDuplicate: existingSet.has(row.externalId),
        suggestedCategoryId: match.categoryId ?? null,
      };
    });

    const duplicateCount = enrichedRows.filter((r) => r.isDuplicate).length;

    return {
      headers,
      suggestedMapping,
      skippedRows,
      duplicateCount,
      newCount: enrichedRows.length - duplicateCount,
      rows: enrichedRows,
    };
  }),

  commitImport: spaceProcedure.input(commitImportSchema).mutation(async ({ ctx, input }) => {
    const [acc] = await ctx.db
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

    if (!acc) {
      throw new TRPCError({ code: 'NOT_FOUND', message: 'Conta nao encontrada.' });
    }

    const currency = acc.currency as Currency;
    const parsedRows =
      input.format === 'csv'
        ? normalizeCsvTransactions(input.content, currency, input.mapping).rows
        : parseOfxTransactions(input.content, currency);

    const extIds = parsedRows.map((r) => r.externalId);
    const existingExternal =
      extIds.length > 0
        ? await ctx.db
            .select({ externalId: transaction.externalId })
            .from(transaction)
            .where(
              and(
                eq(transaction.accountId, acc.id),
                isNull(transaction.deletedAt),
                inArray(transaction.externalId, extIds),
              ),
            )
        : [];

    const existingSet = new Set(
      existingExternal.map((r) => r.externalId).filter((v): v is string => Boolean(v)),
    );

    const toInsert = input.skipDuplicates
      ? parsedRows.filter((r) => !existingSet.has(r.externalId))
      : parsedRows;
    const skippedDuplicates = parsedRows.length - toInsert.length;

    if (toInsert.length === 0) {
      return { importedCount: 0, skippedDuplicates };
    }

    const activeRules = await ctx.db
      .select()
      .from(rule)
      .where(and(eq(rule.spaceId, ctx.spaceId), eq(rule.enabled, true)))
      .orderBy(asc(rule.priority));

    await ctx.db.transaction(async (tx) => {
      let totalDelta = 0n;
      const ruleHits = new Map<string, number>();

      for (const row of toInsert) {
        const match = applyRulesToTransaction(
          {
            description: row.description,
            amountMinor: row.amountMinor,
            accountId: acc.id,
            kind: row.kind,
          },
          activeRules,
        );

        const txId = randomUUID();
        await tx.insert(transaction).values({
          id: txId,
          spaceId: ctx.spaceId,
          accountId: acc.id,
          categoryId: match.categoryId ?? null,
          date: row.date,
          description: row.description,
          merchantName: match.merchantName ?? null,
          amountMinor: row.amountMinor,
          currency: acc.currency,
          kind: row.kind,
          status: 'posted',
          externalId: row.externalId,
        });

        if (match.tagIds.length > 0) {
          await tx
            .insert(transactionTag)
            .values(match.tagIds.map((tagId) => ({ transactionId: txId, tagId })))
            .onConflictDoNothing();
        }

        if (match.matchedRuleId) {
          ruleHits.set(match.matchedRuleId, (ruleHits.get(match.matchedRuleId) ?? 0) + 1);
        }

        totalDelta += row.amountMinor;
      }

      const nextBalance = acc.balanceMinor + totalDelta;
      await tx
        .update(account)
        .set({ balanceMinor: nextBalance, updatedAt: new Date() })
        .where(eq(account.id, acc.id));

      await upsertAccountSnapshot(tx as unknown as typeof ctx.db, {
        spaceId: ctx.spaceId,
        accountId: acc.id,
        balanceMinor: nextBalance,
        currency: acc.currency,
      });

      for (const [ruleId, count] of ruleHits) {
        await tx
          .update(rule)
          .set({ matchCount: sql`${rule.matchCount} + ${count}` })
          .where(eq(rule.id, ruleId));
      }
    });

    return {
      importedCount: toInsert.length,
      skippedDuplicates,
    };
  }),

  removeDuplicates: spaceProcedure.mutation(async ({ ctx }) => {
    const rows = await ctx.db
      .select({
        id: transaction.id,
        accountId: transaction.accountId,
        date: transaction.date,
        description: transaction.description,
        amountMinor: transaction.amountMinor,
        externalId: transaction.externalId,
      })
      .from(transaction)
      .where(and(eq(transaction.spaceId, ctx.spaceId), isNull(transaction.deletedAt)))
      .orderBy(asc(transaction.createdAt), asc(transaction.id));

    const seenExternalIds = new Set<string>();
    const seenImportedKeys = new Set<string>();
    const duplicateIds: string[] = [];

    for (const row of rows) {
      if (row.externalId) {
        if (seenExternalIds.has(row.externalId)) {
          duplicateIds.push(row.id);
          continue;
        }
        seenExternalIds.add(row.externalId);

        const normDesc = row.description.trim().toLowerCase().replace(/\s+/g, ' ');
        const importedKey = `${row.accountId}|${row.date}|${row.amountMinor.toString()}|${normDesc}`;
        if (seenImportedKeys.has(importedKey)) {
          duplicateIds.push(row.id);
          continue;
        }
        seenImportedKeys.add(importedKey);
      }
    }

    if (duplicateIds.length > 0) {
      const now = new Date();
      for (let i = 0; i < duplicateIds.length; i += 500) {
        const chunk = duplicateIds.slice(i, i + 500);
        await ctx.db
          .update(transaction)
          .set({ deletedAt: now, updatedAt: now })
          .where(and(eq(transaction.spaceId, ctx.spaceId), inArray(transaction.id, chunk)));
      }
    }

    return { removedCount: duplicateIds.length };
  }),
});
