import { randomUUID } from 'node:crypto';
import { applyRulesToTransaction, toMinorUnits } from '@stater/core';
import {
  bankConnection,
  bankConnectionAccountMap,
  creditCardProfile,
  financialAccount,
  investmentPosition,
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
  type PluggyAccount,
} from '@stater/integrations';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { env } from '../env';
import { upsertAccountSnapshot } from './finance-helpers';
import { resolvePluggyCredentials } from './pluggy-credentials';

type SyncResult = {
  skippedCooldown: boolean;
  accountsSynced: number;
  transactionsImported: number;
};

const inFlightSyncs = new Map<string, Promise<SyncResult>>();

const KNOWN_BANKS: Array<{ patterns: string[]; name: string; color: string }> = [
  { patterns: ['mercado pago', 'mercadopago'], name: 'Mercado Pago', color: '#009EE3' },
  { patterns: ['banco inter', 'inter'], name: 'Banco Inter', color: '#FF7A00' },
  { patterns: ['c6 bank', 'c6'], name: 'C6 Bank', color: '#242424' },
  { patterns: ['nubank', 'nuconta', 'nu '], name: 'Nubank', color: '#820AD1' },
  { patterns: ['itau', 'itaú'], name: 'Itaú', color: '#EC7000' },
  { patterns: ['bradesco'], name: 'Bradesco', color: '#CC092F' },
  { patterns: ['santander'], name: 'Santander', color: '#EC0000' },
  { patterns: ['banco do brasil', 'bb '], name: 'Banco do Brasil', color: '#F8D117' },
  { patterns: ['caixa', 'cef'], name: 'Caixa', color: '#005CA9' },
  { patterns: ['btg'], name: 'BTG Pactual', color: '#001E62' },
  { patterns: ['xp'], name: 'XP', color: '#1E1E24' },
  { patterns: ['picpay'], name: 'PicPay', color: '#21C25E' },
  { patterns: ['pagbank', 'pagseguro'], name: 'PagBank', color: '#00A868' },
  { patterns: ['sicredi'], name: 'Sicredi', color: '#32A041' },
  { patterns: ['sicoob'], name: 'Sicoob', color: '#003641' },
  { patterns: ['neon'], name: 'Neon', color: '#00AEEF' },
  { patterns: ['next'], name: 'Next', color: '#00FF5F' },
  { patterns: ['nomad'], name: 'Nomad', color: '#FFBE00' },
  { patterns: ['wise'], name: 'Wise', color: '#9FE870' },
];

function inferRealBankMeta(
  connectorName: string,
  connectorColor: string | undefined,
  accounts: PluggyAccount[],
): { name: string; color: string; isInferred: boolean } {
  const trimmed = connectorName.trim();
  const lower = trimmed.toLowerCase();
  const isGeneric =
    !trimmed ||
    lower === 'meupluggy' ||
    lower === 'meu pluggy' ||
    lower === 'instituição pluggy' ||
    lower === 'instituicao pluggy';

  if (!isGeneric) {
    return {
      name: trimmed,
      color: connectorColor || '#FF6A1A',
      isInferred: false,
    };
  }

  const orderedAccounts = [
    ...accounts.filter((a) => a.type === 'BANK'),
    ...accounts.filter((a) => a.type !== 'BANK'),
  ];

  for (const acc of orderedAccounts) {
    const raw = (acc.marketingName || acc.name || '').trim();
    if (!raw) continue;
    const cleaned = raw
      .replace(/\s*\([^)]*\)\s*/g, ' ')
      .replace(/\s*-\s*(conta|cart[aã]o|pré-paga|pre-paga|corrente|poupan[cç]a).*$/i, '')
      .trim();
    const lc = ` ${cleaned.toLowerCase()} `;

    for (const bank of KNOWN_BANKS) {
      if (bank.patterns.some((p) => lc.includes(p.trim()))) {
        return { name: bank.name, color: bank.color, isInferred: true };
      }
    }
  }

  const fallbackRaw = (orderedAccounts[0]?.marketingName || orderedAccounts[0]?.name || '').trim();
  if (fallbackRaw) {
    const cleaned = fallbackRaw.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    if (cleaned) {
      return {
        name: cleaned
          .split(/\s+/)
          .map((w) => (w.length <= 2 ? w.toUpperCase() : w[0]!.toUpperCase() + w.slice(1).toLowerCase()))
          .join(' '),
        color: connectorColor || '#FF6A1A',
        isInferred: true,
      };
    }
  }

  return { name: trimmed || 'MeuPluggy', color: connectorColor || '#FF6A1A', isInferred: false };
}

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

export function syncPluggyConnection(
  db: Database,
  params: {
    connectionId: string;
    force?: boolean;
    refreshAtPluggy?: boolean;
  },
): Promise<SyncResult> {
  const existing = inFlightSyncs.get(params.connectionId);
  if (existing) {
    return existing;
  }

  const promise = runSyncPluggyConnection(db, params).finally(() => {
    inFlightSyncs.delete(params.connectionId);
  });
  inFlightSyncs.set(params.connectionId, promise);
  return promise;
}

async function runSyncPluggyConnection(
  db: Database,
  params: {
    connectionId: string;
    force?: boolean;
    refreshAtPluggy?: boolean;
  },
): Promise<SyncResult> {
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
    const rawConnectorName = item.connector?.name ?? conn.institutionName;
    const bankMeta = inferRealBankMeta(
      rawConnectorName,
      item.connector?.primaryColor,
      pluggyAccounts,
    );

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
        bankMeta.name &&
        !bankMeta.isInferred &&
        !baseAccName.toLowerCase().includes(bankMeta.name.toLowerCase())
          ? `${bankMeta.name} - ${baseAccName}`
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

      // Also check if an active mapped account exists for an earlier reconnect with deletedAt IS NULL
      if (finAccId) {
        const [activeCheck] = await db
          .select({ id: financialAccount.id })
          .from(financialAccount)
          .where(and(eq(financialAccount.id, finAccId), isNull(financialAccount.deletedAt)))
          .limit(1);
        if (!activeCheck) {
          await db
            .delete(bankConnectionAccountMap)
            .where(eq(bankConnectionAccountMap.id, existingMap!.id));
          finAccId = undefined;
        }
      }

      if (!finAccId) {
        // Reuse matching active Pluggy account if reconnected cleanly
        const [reusable] = await db
          .select({ id: financialAccount.id })
          .from(financialAccount)
          .where(
            and(
              eq(financialAccount.spaceId, conn.spaceId),
              eq(financialAccount.source, 'pluggy'),
              eq(financialAccount.type, mapped.type),
              eq(financialAccount.currency, currency),
              eq(financialAccount.name, displayName),
              isNull(financialAccount.deletedAt),
            ),
          )
          .limit(1);

        if (reusable) {
          finAccId = reusable.id;
          await db
            .insert(bankConnectionAccountMap)
            .values({
              id: randomUUID(),
              connectionId: conn.id,
              externalAccountId: pAcc.id,
              financialAccountId: finAccId,
            })
            .onConflictDoNothing();
        }
      }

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
          institution: bankMeta.name,
          color: bankMeta.color,
          source: 'pluggy',
        });

        await db
          .insert(bankConnectionAccountMap)
          .values({
            id: randomUUID(),
            connectionId: conn.id,
            externalAccountId: pAcc.id,
            financialAccountId: finAccId,
          })
          .onConflictDoNothing();
      } else {
        await db
          .update(financialAccount)
          .set({
            balanceMinor: signedBalance,
            institution: bankMeta.name,
            color: bankMeta.color,
            updatedAt: new Date(),
          })
          .where(eq(financialAccount.id, finAccId));
      }

      if (mapped.type === 'credit_card') {
        let rawLimit = 0;
        if (pAcc.creditData?.creditLimit !== undefined && pAcc.creditData.creditLimit > 0) {
          rawLimit = pAcc.creditData.creditLimit;
        } else if (
          pAcc.creditData?.availableCreditLimit !== undefined &&
          pAcc.creditData.availableCreditLimit > 0
        ) {
          rawLimit = pAcc.creditData.availableCreditLimit + Math.max(0, pAcc.balance);
        }

        const creditLimitMinor = rawLimit > 0 ? toMinorUnits(rawLimit, currency) : 0n;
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
              eq(transaction.spaceId, conn.spaceId),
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
        const insertedRows = await db
          .insert(transaction)
          .values({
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
          })
          .onConflictDoNothing()
          .returning({ id: transaction.id });

        if (insertedRows.length === 0) continue;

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

        const invAccountName = `${bankMeta.name} - Investimentos`;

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
            institution: bankMeta.name,
            color: bankMeta.color,
            source: 'pluggy',
          });
          await db
            .insert(bankConnectionAccountMap)
            .values({
              id: randomUUID(),
              connectionId: conn.id,
              externalAccountId: invExtAccId,
              financialAccountId: invFinAccId,
            })
            .onConflictDoNothing();
        } else {
          await db
            .update(financialAccount)
            .set({
              balanceMinor: invTotalMinor,
              institution: bankMeta.name,
              color: bankMeta.color,
              updatedAt: new Date(),
            })
            .where(eq(financialAccount.id, invFinAccId));
        }

        await upsertAccountSnapshot(db, {
          spaceId: conn.spaceId,
          accountId: invFinAccId,
          balanceMinor: invTotalMinor,
          currency: invCurrency,
        });

        for (const inv of investments) {
          const posExtId = `pluggy-inv-pos:${inv.id}`;
          const curr = normalizePluggyCurrency(inv.currencyCode);
          const valMinor = toMinorUnits(inv.balance || 0, curr);
          const ticker = (inv.code || inv.isin || inv.name || inv.id).slice(0, 32).toUpperCase();
          const invTypeUpper = (inv.type || '').toUpperCase();
          const assetClass =
            invTypeUpper.includes('EQUITY') || invTypeUpper.includes('STOCK')
              ? 'stock_br'
              : invTypeUpper.includes('MUTUAL') || invTypeUpper.includes('FUND')
                ? 'fund'
                : 'fixed_income';

          const [existingPos] = await db
            .select({ id: investmentPosition.id })
            .from(investmentPosition)
            .where(
              and(
                eq(investmentPosition.spaceId, conn.spaceId),
                eq(investmentPosition.externalId, posExtId),
                isNull(investmentPosition.deletedAt),
              ),
            )
            .limit(1);

          if (!existingPos) {
            await db.insert(investmentPosition).values({
              id: randomUUID(),
              spaceId: conn.spaceId,
              accountId: invFinAccId,
              source: 'pluggy',
              externalId: posExtId,
              assetClass,
              ticker,
              name: inv.name || ticker,
              currency: curr,
              country: 'BR',
              quantity: 1,
              averagePriceMinor: valMinor,
              currentPriceMinor: valMinor,
              currentValueMinor: valMinor,
              priceUpdatedAt: new Date(),
            });
          } else {
            await db
              .update(investmentPosition)
              .set({
                accountId: invFinAccId,
                currentPriceMinor: valMinor,
                currentValueMinor: valMinor,
                priceUpdatedAt: new Date(),
                updatedAt: new Date(),
              })
              .where(eq(investmentPosition.id, existingPos.id));
          }
        }

        accountsSynced += 1;
      }
    }

    await db
      .update(bankConnection)
      .set({
        status: item.status === 'LOGIN_ERROR' ? 'login_error' : 'connected',
        institutionName: bankMeta.name,
        institutionLogo: bankMeta.isInferred ? null : (item.connector?.imageUrl ?? conn.institutionLogo),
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
