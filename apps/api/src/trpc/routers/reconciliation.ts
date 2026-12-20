import { randomUUID } from 'node:crypto';
import { findProvisionalPluggyMatches } from '@upside/core';
import {
  distinctTransactionPair,
  merchantAlias,
  transaction,
  transactionTag,
  whatsappLink,
} from '@upside/db';
import { TRPCError } from '@trpc/server';
import { and, desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import { z } from 'zod';
import {
  runSpaceSubscriptionReconciliation,
  runSpaceTransferDetection,
} from '../../lib/post-sync-hooks';
import { createTRPCRouter, spaceProcedure } from '../init';

export const reconciliationRouter = createTRPCRouter({
  listPending: spaceProcedure.query(async ({ ctx }) => {
    const [txs, distinctRows, waLink] = await Promise.all([
      ctx.db
        .select()
        .from(transaction)
        .where(and(eq(transaction.spaceId, ctx.spaceId), isNull(transaction.deletedAt)))
        .orderBy(desc(transaction.date))
        .limit(400),
      ctx.db
        .select()
        .from(distinctTransactionPair)
        .where(eq(distinctTransactionPair.spaceId, ctx.spaceId)),
      ctx.db
        .select({ autoMergeEnabled: whatsappLink.autoMergeEnabled })
        .from(whatsappLink)
        .where(eq(whatsappLink.userId, ctx.user.id))
        .limit(1),
    ]);

    const distinctDupSet = new Set(
      distinctRows
        .filter((d) => d.reason === 'not_duplicate')
        .map((d) => [d.txIdA, d.txIdB].sort().join('::')),
    );

    const matches = findProvisionalPluggyMatches(
      txs.map((t) => ({
        id: t.id,
        spaceId: t.spaceId,
        accountId: t.accountId,
        origin: (t.origin as 'pluggy' | 'whatsapp' | 'manual' | 'import') ?? 'manual',
        reviewStatus: (t.reviewStatus as 'confirmed' | 'pending_review' | 'provisional') ?? 'confirmed',
        date: t.date,
        amountMinor: t.amountMinor,
        currency: t.currency,
        description: t.description,
        merchantName: t.merchantName,
        merchantCnpj: t.merchantCnpj,
        mergedIntoId: t.mergedIntoId,
      })),
      {
        autoMergeEnabled: Boolean(waLink[0]?.autoMergeEnabled ?? false),
        distinctPairs: distinctDupSet,
      },
    );

    const txMap = new Map(txs.map((t) => [t.id, t]));
    const pendingMerges = matches
      .map((m) => ({
        ...m,
        provisionalTx: txMap.get(m.provisionalTxId),
        pluggyTx: txMap.get(m.pluggyTxId),
      }))
      .filter((m) => m.provisionalTx && m.pluggyTx);

    const pendingOpenFinanceCount = txs.filter(
      (t) => t.origin === 'pluggy' && t.reviewStatus === 'pending_review',
    ).length;

    const staleProvisionals = txs.filter((t) => {
      if (t.reviewStatus !== 'provisional') return false;
      const ageDays = (Date.now() - Date.parse(`${t.date}T00:00:00Z`)) / 86_400_000;
      return ageDays >= 7;
    });

    return {
      pendingMerges,
      pendingOpenFinanceCount,
      staleProvisionalsCount: staleProvisionals.length,
    };
  }),

  merge: spaceProcedure
    .input(
      z.object({
        provisionalTxId: z.string().min(1),
        pluggyTxId: z.string().min(1),
        learnAlias: z.boolean().default(true),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [prov] = await ctx.db
        .select()
        .from(transaction)
        .where(
          and(
            eq(transaction.id, input.provisionalTxId),
            eq(transaction.spaceId, ctx.spaceId),
            isNull(transaction.deletedAt),
          ),
        )
        .limit(1);

      const [plug] = await ctx.db
        .select()
        .from(transaction)
        .where(
          and(
            eq(transaction.id, input.pluggyTxId),
            eq(transaction.spaceId, ctx.spaceId),
            isNull(transaction.deletedAt),
          ),
        )
        .limit(1);

      if (!prov || !plug) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Transação não encontrada para mesclagem.' });
      }

      if (prov.id === plug.id || prov.reviewStatus !== 'provisional' || plug.origin !== 'pluggy' ||
          prov.currency !== plug.currency || prov.amountMinor !== plug.amountMinor) {
        throw new TRPCError({ code: 'BAD_REQUEST', message: 'Par incompatível para conciliação.' });
      }
      const now = new Date();
      await ctx.db.transaction(async (tx) => {
        const locked = await tx.select().from(transaction).where(and(eq(transaction.spaceId, ctx.spaceId),
          inArray(transaction.id, [prov.id, plug.id]), isNull(transaction.deletedAt)))
          .orderBy(transaction.id).for('update');
        if (locked.length !== 2 || locked.some(t => t.updatedAt.getTime() !==
            (t.id === prov.id ? prov : plug).updatedAt.getTime())) {
          throw new TRPCError({ code: 'CONFLICT', message: 'Os lançamentos mudaram. Atualize a revisão.' });
        }
        // Pluggy e a fonte de verdade para valor, data, conta e externalId;
        // copia informacao rica (categoria, estabelecimento, itens, notas, recibo, CNPJ) do provisorio
        await tx
          .update(transaction)
          .set({
            categoryId: prov.categoryId ?? plug.categoryId,
            merchantName: prov.merchantName ?? plug.merchantName,
            merchantCnpj: prov.merchantCnpj ?? plug.merchantCnpj,
            notes: prov.notes ?? plug.notes,
            receiptUrl: prov.receiptUrl ?? plug.receiptUrl,
            extractedItems: prov.extractedItems ?? plug.extractedItems,
            reviewStatus: 'confirmed',
            updatedAt: now,
          })
          .where(eq(transaction.id, plug.id));

        // Copia tags do provisorio para a transacao da Pluggy
        const provTags = await tx
          .select({ tagId: transactionTag.tagId })
          .from(transactionTag)
          .where(eq(transactionTag.transactionId, prov.id));
        if (provTags.length > 0) {
          await tx
            .insert(transactionTag)
            .values(provTags.map((t) => ({ transactionId: plug.id, tagId: t.tagId })))
            .onConflictDoNothing();
        }

        // Soft delete do provisorio com ponteiro mergedIntoId para permitir Desfazer
        await tx
          .update(transaction)
          .set({
            mergedIntoId: plug.id,
            deletedAt: now,
            updatedAt: now,
          })
          .where(eq(transaction.id, prov.id));

        // Aprendizado de merchant_alias
        if (input.learnAlias && (prov.merchantName || prov.description)) {
          const displayName = (prov.merchantName || prov.description).trim();
          const cnpj = (plug.merchantCnpj || prov.merchantCnpj || '').replace(/\D/g, '');
          const matchType = cnpj.length === 14 ? 'cnpj' : 'name';
          const matchKey =
            matchType === 'cnpj'
              ? cnpj
              : plug.description
                  .normalize('NFD')
                  .replace(/[\u0300-\u036f]/g, '')
                  .toLowerCase()
                  .trim()
                  .slice(0, 80);

          if (matchKey) {
            await tx
              .insert(merchantAlias)
              .values({
                id: randomUUID(),
                spaceId: ctx.spaceId,
                matchType,
                matchKey,
                displayName,
                categoryId: prov.categoryId ?? plug.categoryId ?? null,
              })
              .onConflictDoUpdate({
                target: [merchantAlias.spaceId, merchantAlias.matchType, merchantAlias.matchKey],
                set: {
                  displayName,
                  categoryId: prov.categoryId ?? plug.categoryId ?? null,
                  updatedAt: now,
                },
              });
          }
        }
      });

      return { ok: true, mergedIntoId: plug.id };
    }),

  unmerge: spaceProcedure
    .input(z.object({ provisionalTxId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(transaction)
        .set({
          mergedIntoId: null,
          deletedAt: null,
          reviewStatus: 'provisional',
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(transaction.id, input.provisionalTxId),
            eq(transaction.spaceId, ctx.spaceId),
            eq(transaction.reviewStatus, 'provisional'),
            isNotNull(transaction.mergedIntoId),
          ),
        );
      return { ok: true };
    }),

  dismissPair: spaceProcedure
    .input(
      z.object({
        txIdA: z.string().min(1),
        txIdB: z.string().min(1),
        reason: z.enum(['not_duplicate', 'not_transfer']).default('not_duplicate'),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const [a, b] = [input.txIdA, input.txIdB].sort();
      await ctx.db
        .insert(distinctTransactionPair)
        .values({
          id: randomUUID(),
          spaceId: ctx.spaceId,
          txIdA: a!,
          txIdB: b!,
          reason: input.reason,
        })
        .onConflictDoNothing();
      return { ok: true };
    }),

  confirmReviewBatch: spaceProcedure
    .input(z.object({ transactionIds: z.array(z.string().min(1)).min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(transaction)
        .set({ reviewStatus: 'confirmed', updatedAt: new Date() })
        .where(
          and(
            eq(transaction.spaceId, ctx.spaceId),
            eq(transaction.reviewStatus, 'pending_review'),
            isNull(transaction.deletedAt),
            inArray(transaction.id, input.transactionIds),
          ),
        );
      return { ok: true, confirmedCount: input.transactionIds.length };
    }),

  detectTransfers: spaceProcedure.mutation(async ({ ctx }) => {
    return runSpaceTransferDetection(ctx.db, ctx.spaceId);
  }),

  reconcileSubscriptions: spaceProcedure.mutation(async ({ ctx }) => {
    return runSpaceSubscriptionReconciliation(ctx.db, ctx.spaceId);
  }),
});
