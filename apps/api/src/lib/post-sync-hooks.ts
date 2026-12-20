import { randomUUID } from 'node:crypto';
import {
  detectInternalTransferPairs,
  matchSubscriptionPayment,
} from '@upside/core';
import {
  category,
  distinctTransactionPair,
  financialAccount,
  member,
  subscription,
  subscriptionPriceHistory,
  transaction,
  user,
  type Database,
} from '@upside/db';
import { and, desc, eq, isNull } from 'drizzle-orm';

async function ensureSystemCategory(
  db: Database,
  spaceId: string,
  name: string,
  kind: 'expense' | 'income' | 'transfer',
  icon: string,
  color: string,
): Promise<string> {
  const existing = await db
    .select({ id: category.id })
    .from(category)
    .where(and(eq(category.spaceId, spaceId), eq(category.name, name), isNull(category.deletedAt)))
    .limit(1);

  if (existing[0]) return existing[0].id;

  const id = randomUUID();
  await db.insert(category).values({
    id,
    spaceId,
    name,
    kind,
    icon,
    iconColor: color,
    color,
    isSystem: true,
  });
  return id;
}

export async function runSpaceTransferDetection(db: Database, spaceId: string) {
  const [accounts, txs, distinctRows, members] = await Promise.all([
    db
      .select({ id: financialAccount.id, type: financialAccount.type })
      .from(financialAccount)
      .where(and(eq(financialAccount.spaceId, spaceId), isNull(financialAccount.deletedAt))),
    db
      .select()
      .from(transaction)
      .where(and(eq(transaction.spaceId, spaceId), isNull(transaction.deletedAt)))
      .orderBy(desc(transaction.date))
      .limit(600),
    db
      .select()
      .from(distinctTransactionPair)
      .where(
        and(
          eq(distinctTransactionPair.spaceId, spaceId),
          eq(distinctTransactionPair.reason, 'not_transfer'),
        ),
      ),
    db
      .select({ name: user.name })
      .from(member)
      .innerJoin(user, eq(member.userId, user.id))
      .where(eq(member.organizationId, spaceId)),
  ]);

  const accTypeMap = new Map(accounts.map((a) => [a.id, a.type]));
  const distinctSet = new Set(
    distinctRows.map((d) => [d.txIdA, d.txIdB].sort().join('::')),
  );
  const ownerAliases = members.map((m) => m.name).filter(Boolean);

  const pairs = detectInternalTransferPairs(
    txs.map((t) => ({
      id: t.id,
      accountId: t.accountId,
      accountType: accTypeMap.get(t.accountId),
      date: t.date,
      description: t.description,
      merchantName: t.merchantName,
      amountMinor: t.amountMinor,
      currency: t.currency,
      kind: t.kind,
      transferGroupId: t.transferGroupId,
      transferIgnore: t.transferIgnore,
    })),
    { ownerAliases, distinctPairs: distinctSet },
  );

  const autoPairs = pairs.filter((p) => p.confidence === 'auto');
  if (autoPairs.length > 0) {
    const transferCatId = await ensureSystemCategory(
      db,
      spaceId,
      'Transferências',
      'transfer',
      'IconArrowsLeftRight',
      '#4D8DFF',
    );

    for (const p of autoPairs) {
      const groupId = randomUUID();
      await db
        .update(transaction)
        .set({
          kind: 'transfer',
          transferGroupId: groupId,
          categoryId: transferCatId,
          updatedAt: new Date(),
        })
        .where(eq(transaction.id, p.outTxId));

      await db
        .update(transaction)
        .set({
          kind: 'transfer',
          transferGroupId: groupId,
          categoryId: transferCatId,
          updatedAt: new Date(),
        })
        .where(eq(transaction.id, p.inTxId));
    }
  }

  return {
    autoPairedCount: autoPairs.length,
    suggestions: pairs.filter((p) => p.confidence === 'suggestion'),
  };
}

export async function runSpaceSubscriptionReconciliation(db: Database, spaceId: string) {
  const [subs, txs] = await Promise.all([
    db
      .select()
      .from(subscription)
      .where(
        and(
          eq(subscription.spaceId, spaceId),
          eq(subscription.status, 'active'),
          isNull(subscription.deletedAt),
        ),
      ),
    db
      .select()
      .from(transaction)
      .where(
        and(
          eq(transaction.spaceId, spaceId),
          isNull(transaction.deletedAt),
          isNull(transaction.subscriptionId),
        ),
      )
      .orderBy(desc(transaction.date))
      .limit(400),
  ]);

  if (subs.length === 0 || txs.length === 0) {
    return { matchedCount: 0 };
  }

  const subsCatId = await ensureSystemCategory(
    db,
    spaceId,
    'Assinaturas',
    'expense',
    'IconRepeat',
    '#D946EF',
  );

  let matchedCount = 0;
  const mutableSubs = subs.map((s) => ({
    id: s.id,
    name: s.name,
    catalogSlug: s.catalogSlug,
    amountMinor: s.amountMinor,
    currency: s.currency,
    billingCycle: s.billingCycle,
    nextRenewalDate: s.nextRenewalDate,
    lastPaidCycle: s.lastPaidCycle,
  }));

  for (const tx of txs) {
    if (tx.kind === 'transfer' || tx.amountMinor >= 0n) continue;

    const match = matchSubscriptionPayment(
      {
        id: tx.id,
        date: tx.date,
        description: tx.description,
        merchantName: tx.merchantName,
        amountMinor: tx.amountMinor,
        currency: tx.currency,
        subscriptionId: tx.subscriptionId,
      },
      mutableSubs,
    );

    if (!match) continue;

    await db
      .update(transaction)
      .set({
        subscriptionId: match.subscriptionId,
        ...(tx.categoryId ? {} : { categoryId: subsCatId }),
        updatedAt: new Date(),
      })
      .where(eq(transaction.id, tx.id));

    const targetSub = mutableSubs.find((s) => s.id === match.subscriptionId);
    if (targetSub) {
      if (match.priceChanged) {
        await db.insert(subscriptionPriceHistory).values({
          id: randomUUID(),
          spaceId,
          subscriptionId: targetSub.id,
          previousAmountMinor: targetSub.amountMinor,
          newAmountMinor: match.newAmountMinor,
          currency: targetSub.currency,
          source: 'pluggy_reconcile',
        });
      }

      await db
        .update(subscription)
        .set({
          lastPaidAt: new Date(`${tx.date}T12:00:00Z`),
          lastPaidCycle: match.cycleKey,
          lastPaidTransactionId: tx.id,
          nextRenewalDate: match.nextRenewalDate,
          ...(match.priceChanged
            ? {
                lastKnownAmountMinor: targetSub.amountMinor,
                amountMinor: match.newAmountMinor,
                priceChangedAt: new Date(),
              }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(subscription.id, targetSub.id));

      targetSub.lastPaidCycle = match.cycleKey;
      targetSub.nextRenewalDate = match.nextRenewalDate;
    }

    matchedCount += 1;
  }

  return { matchedCount };
}
