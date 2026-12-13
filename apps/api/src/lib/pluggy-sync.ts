import { randomUUID } from 'node:crypto';
import { applyRulesToTransaction, toMinorUnits } from '@stater/core';
import {
  bankConnection,
  bankConnectionAccountMap,
  creditCardProfile,
  financialAccount,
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
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { env } from '../env';
import { upsertAccountSnapshot } from './finance-helpers';
import { resolvePluggyCredentials } from './pluggy-credentials';

function parseDayFromPluggyDate(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const d = Number.parseInt(isoMatch[3]!, 10);
    if (d >= 1 && d <= 31) return d;
  }
  const num = Number.parseInt(raw, 10);
  if (Number.isFinite(num) && num >= 1 && num <= 31) return num;
  return fallback;
}

export async function syncPluggyConnection(
  db: Database,
  params: {
    connectionId: string;
    force?: boolean;
    refreshAtPluggy?: boolean;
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

  const resolved = await resolvePluggyCredentials(db, conn.userId);
  if (!resolved.clientId || !resolved.clientSecret) {
    throw new Error('Credenciais Pluggy nao configuradas (.env ou Configuracoes).');
  }

  const client = new PluggyClient(env.PLUGGY_API_URL);
  let accountsSynced = 0;
  let transactionsImported = 0;

  try {
    await client.authenticate(resolved.clientId, resolved.clientSecret);
    if (params.refreshAtPluggy) {
      await client.triggerItemUpdate(conn.externalItemId).catch(() => undefined);
    }

    const item = await client.getItem(conn.externalItemId);
    const pluggyAccounts = await client.listAccounts(conn.externalItemId);
    const connectorName = item.connector?.name ?? conn.institutionName;
    const isMeuPluggy = connectorName.toLowerCase() === 'meupluggy';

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

      const baseAccName = (pAcc.marketingName || pAcc.name || 'Conta').trim();
      const displayName =
        connectorName && !isMeuPluggy && !baseAccName.toLowerCase().includes(connectorName.toLowerCase())
          ? `${connectorName} - ${baseAccName}`
          : baseAccName;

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
          name: displayName,
          type: mapped.type,
          classification: mapped.classification,
          currency,
          balanceMinor: signedBalance,
          institution: connectorName,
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

      if (mapped.type === 'credit_card') {
        const creditLimitMinor =
          pAcc.creditData?.creditLimit !== undefined
            ? toMinorUnits(Math.max(0, pAcc.creditData.creditLimit), currency)
            : 0n;
        const closingDay = parseDayFromPluggyDate(pAcc.creditData?.balanceCloseDate, 25);
        const dueDay = parseDayFromPluggyDate(pAcc.creditData?.balanceDueDate, 5);
        const lastFourDigits = pAcc.number ? pAcc.number.replace(/\D/g, '').slice(-4) || null : null;

        await db
          .insert(creditCardProfile)
          .values({
            accountId: finAccId,
            spaceId: conn.spaceId,
            closingDay,
            dueDay,
            creditLimitMinor,
            brand: 'mastercard',
            lastFourDigits,
          })
          .onConflictDoUpdate({
            target: creditCardProfile.accountId,
            set: {
              closingDay,
              dueDay,
              ...(creditLimitMinor > 0n ? { creditLimitMinor } : {}),
              ...(lastFourDigits ? { lastFourDigits } : {}),
              updatedAt: new Date(),
            },
          });
      }

      await upsertAccountSnapshot(db, {
        spaceId: conn.spaceId,
        accountId: finAccId,
        balanceMinor: signedBalance,
        currency,
      });

      accountsSynced += 1;

      const fromDate = existingMap?.lastTxSyncedAt
        ? new Date(existingMap.lastTxSyncedAt.getTime() - 3 * 86_400_000)
            .toISOString()
            .slice(0, 10)
        : new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);

      const allTx = await client.listAllTransactions(pAcc.id, { from: fromDate });
      const extIds = allTx.map((t) => `pluggy:${t.id}`);
      const existingSet = new Set<string>();

      for (let i = 0; i < extIds.length; i += 500) {
        const chunk = extIds.slice(i, i + 500);
        const existingRows = await db
          .select({ externalId: transaction.externalId })
          .from(transaction)
          .where(
            and(
              eq(transaction.accountId, finAccId),
              isNull(transaction.deletedAt),
              inArray(transaction.externalId, chunk),
            ),
          );
        for (const r of existingRows) {
          if (r.externalId) existingSet.add(r.externalId);
        }
      }

      for (const pTx of allTx) {
        const extId = `pluggy:${pTx.id}`;
        if (existingSet.has(extId)) continue;
        existingSet.add(extId);

        const parsed = mapPluggyTransaction(pTx, mapped.type);
        const match = applyRulesToTransaction(
          {
            description: parsed.description,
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
          description: parsed.description,
          merchantName: match.merchantName ?? parsed.merchantName,
          amountMinor: parsed.amountMinor,
          currency: parsed.currency,
          kind: parsed.kind,
          status: pTx.status === 'PENDING' ? 'pending' : 'posted',
          notes: parsed.notes,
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

    if (env.PLUGGY_INCLUDE_INVESTMENTS) {
      const investments = await client.listInvestments(conn.externalItemId);
      if (investments.length > 0) {
        const invExtAccId = `pluggy-inv:${conn.externalItemId}`;
        const invCurrency = normalizePluggyCurrency(investments[0]?.currencyCode);
        let invTotalMinor = 0n;
        for (const inv of investments) {
          invTotalMinor += toMinorUnits(inv.balance || 0, normalizePluggyCurrency(inv.currencyCode));
        }

        const firstBankAcc = pluggyAccounts.find((a) => a.type === 'BANK');
        const invBankLabel =
          isMeuPluggy && firstBankAcc
            ? (firstBankAcc.marketingName || firstBankAcc.name || connectorName).trim()
            : connectorName;
        const invAccountName = `${invBankLabel} - Investimentos`;

        const [existingInvMap] = await db
          .select()
          .from(bankConnectionAccountMap)
          .where(
            and(
              eq(bankConnectionAccountMap.connectionId, conn.id),
              eq(bankConnectionAccountMap.externalAccountId, invExtAccId),
            ),
          )
          .limit(1);

        let invFinAccId = existingInvMap?.financialAccountId;
        if (!invFinAccId) {
          invFinAccId = randomUUID();
          await db.insert(financialAccount).values({
            id: invFinAccId,
            spaceId: conn.spaceId,
            name: invAccountName,
            type: 'investment',
            classification: 'asset',
            currency: invCurrency,
            balanceMinor: invTotalMinor,
            institution: invBankLabel,
            color: item.connector?.primaryColor ?? '#FF6A1A',
            source: 'pluggy',
          });
          await db.insert(bankConnectionAccountMap).values({
            id: randomUUID(),
            connectionId: conn.id,
            externalAccountId: invExtAccId,
            financialAccountId: invFinAccId,
          });
        } else {
          await db
            .update(financialAccount)
            .set({ balanceMinor: invTotalMinor, updatedAt: new Date() })
            .where(eq(financialAccount.id, invFinAccId));
        }

        await upsertAccountSnapshot(db, {
          spaceId: conn.spaceId,
          accountId: invFinAccId,
          balanceMinor: invTotalMinor,
          currency: invCurrency,
        });

        accountsSynced += 1;
      }
    }

    await db
      .update(bankConnection)
      .set({
        status: item.status === 'LOGIN_ERROR' ? 'login_error' : 'connected',
        institutionName: connectorName,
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
