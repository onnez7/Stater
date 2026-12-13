import { randomUUID } from 'node:crypto';
import { applyRulesToTransaction } from '@stater/core';
import { decryptSecret } from '@stater/core/crypto';
import {
  bankConnection,
  bankConnectionAccountMap,
  financialAccount,
  pluggyCredential,
  rule,
  transaction,
  transactionTag,
  type Database,
} from '@stater/db';
import {
  PluggyClient,
  mapPluggyAccountType,
  mapPluggyTransaction,
  normalizePluggyCurrency,
} from '@stater/integrations';
import { toMinorUnits } from '@stater/core';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { env } from '../env';
import { upsertAccountSnapshot } from './finance-helpers';

export async function syncPluggyConnection(
  db: Database,
  params: {
    connectionId: string;
    force?: boolean;
  },
): Promise<{
  skippedCooldown: boolean;
  accountsSynced: number;
  transactionsImported: number;
}> {
  const [conn] = await db
    .select()
    .from(bankConnection)
    .where(eq(bankConnection.id, params.connectionId))
    .limit(1);

  if (!conn || conn.status === 'disconnected') {
    throw new Error('Conexao bancaria nao encontrada ou desconectada.');
  }

  if (!params.force && conn.lastSyncedAt) {
    const elapsedMinutes = (Date.now() - conn.lastSyncedAt.getTime()) / 60_000;
    if (elapsedMinutes < conn.syncCooldownMinutes) {
      return {
        skippedCooldown: true,
        accountsSynced: 0,
        transactionsImported: 0,
      };
    }
  }

  const [cred] = await db
    .select()
    .from(pluggyCredential)
    .where(eq(pluggyCredential.userId, conn.userId))
    .limit(1);

  if (!cred) {
    throw new Error('Credenciais Pluggy do usuario nao configuradas.');
  }

  const clientId = decryptSecret(cred.encryptedClientId, env.APP_ENCRYPTION_KEY);
  const clientSecret = decryptSecret(cred.encryptedClientSecret, env.APP_ENCRYPTION_KEY);

  const client = new PluggyClient(env.PLUGGY_API_URL);
  let accountsSynced = 0;
  let transactionsImported = 0;

  try {
    await client.authenticate(clientId, clientSecret);
    const item = await client.getItem(conn.externalItemId);
    const pluggyAccounts = await client.listAccounts(conn.externalItemId);

    const activeRules = await db
      .select()
      .from(rule)
      .where(and(eq(rule.spaceId, conn.spaceId), eq(rule.enabled, true)))
      .orderBy(asc(rule.priority));

    for (const pAcc of pluggyAccounts) {
      const mapped = mapPluggyAccountType(pAcc);
      const currency = normalizePluggyCurrency(pAcc.currencyCode);
      const signedBalance =
        mapped.classification === 'liability' && pAcc.balance > 0
          ? -toMinorUnits(pAcc.balance, currency)
          : toMinorUnits(pAcc.balance, currency);

      const [existingMap] = await db
        .select()
        .from(bankConnectionAccountMap)
        .where(
          and(
            eq(bankConnectionAccountMap.connectionId, conn.id),
            eq(bankConnectionAccountMap.externalAccountId, pAcc.id),
          ),
        )
        .limit(1);

      let finAccId = existingMap?.financialAccountId;

      if (!finAccId) {
        finAccId = randomUUID();
        await db.insert(financialAccount).values({
          id: finAccId,
          spaceId: conn.spaceId,
          name: pAcc.name,
          type: mapped.type,
          classification: mapped.classification,
          currency,
          balanceMinor: signedBalance,
          institution: item.connector?.name ?? conn.institutionName,
          color: item.connector?.primaryColor ?? '#FF6A1A',
          source: 'pluggy',
        });

        await db.insert(bankConnectionAccountMap).values({
          id: randomUUID(),
          connectionId: conn.id,
          externalAccountId: pAcc.id,
          financialAccountId: finAccId,
        });
      } else {
        await db
          .update(financialAccount)
          .set({ balanceMinor: signedBalance, updatedAt: new Date() })
          .where(eq(financialAccount.id, finAccId));
      }

      await upsertAccountSnapshot(db, {
        spaceId: conn.spaceId,
        accountId: finAccId,
        balanceMinor: signedBalance,
        currency,
      });

      accountsSynced += 1;

      // Incremental transactions (last 90 days on first sync, or since lastTxSyncedAt - 3 days)
      const fromDate = existingMap?.lastTxSyncedAt
        ? new Date(existingMap.lastTxSyncedAt.getTime() - 3 * 86_400_000)
            .toISOString()
            .slice(0, 10)
        : new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);

      let page = 1;
      let totalPages = 1;
      do {
        const txPage = await client.listTransactions(pAcc.id, { from: fromDate, page });
        totalPages = txPage.totalPages;

        const extIds = txPage.results.map((t) => `pluggy:${t.id}`);
        const existingRows =
          extIds.length > 0
            ? await db
                .select({ externalId: transaction.externalId })
                .from(transaction)
                .where(
                  and(
                    eq(transaction.accountId, finAccId),
                    isNull(transaction.deletedAt),
                    inArray(transaction.externalId, extIds),
                  ),
                )
            : [];
        const existingSet = new Set(
          existingRows.map((r) => r.externalId).filter((v): v is string => Boolean(v)),
        );

        for (const pTx of txPage.results) {
          const extId = `pluggy:${pTx.id}`;
          if (existingSet.has(extId)) continue;

          const parsed = mapPluggyTransaction(pTx, mapped.type);
          const match = applyRulesToTransaction(
            {
              description: pTx.description,
              merchantName: parsed.merchantName,
              amountMinor: parsed.amountMinor,
              accountId: finAccId,
              kind: parsed.kind,
            },
            activeRules,
          );

          const txId = randomUUID();
          await db.insert(transaction).values({
            id: txId,
            spaceId: conn.spaceId,
            accountId: finAccId,
            categoryId: match.categoryId ?? null,
            date: parsed.date,
            description: pTx.description,
            merchantName: match.merchantName ?? parsed.merchantName,
            amountMinor: parsed.amountMinor,
            currency: parsed.currency,
            kind: parsed.kind,
            status: pTx.status === 'PENDING' ? 'pending' : 'posted',
            externalId: extId,
            connectionId: conn.id,
          });

          if (match.tagIds.length > 0) {
            await db
              .insert(transactionTag)
              .values(match.tagIds.map((tagId) => ({ transactionId: txId, tagId })))
              .onConflictDoNothing();
          }

          if (match.matchedRuleId) {
            await db
              .update(rule)
              .set({ matchCount: sql`${rule.matchCount} + 1` })
              .where(eq(rule.id, match.matchedRuleId));
          }

          transactionsImported += 1;
        }

        page += 1;
      } while (page <= totalPages && page <= 10);

      await db
        .update(bankConnectionAccountMap)
        .set({ lastTxSyncedAt: new Date() })
        .where(
          and(
            eq(bankConnectionAccountMap.connectionId, conn.id),
            eq(bankConnectionAccountMap.externalAccountId, pAcc.id),
          ),
        );
    }

    await db
      .update(bankConnection)
      .set({
        status: item.status === 'LOGIN_ERROR' ? 'login_error' : 'connected',
        institutionName: item.connector?.name ?? conn.institutionName,
        institutionLogo: item.connector?.imageUrl ?? conn.institutionLogo,
        lastSyncedAt: new Date(),
        lastError: item.error?.message ?? null,
        updatedAt: new Date(),
      })
      .where(eq(bankConnection.id, conn.id));

    return {
      skippedCooldown: false,
      accountsSynced,
      transactionsImported,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro desconhecido ao sincronizar Pluggy';
    await db
      .update(bankConnection)
      .set({
        status: 'outdated',
        lastError: msg,
        updatedAt: new Date(),
      })
      .where(eq(bankConnection.id, conn.id));
    throw err;
  }
}
