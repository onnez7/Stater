import { createHash, randomUUID } from 'node:crypto';
import { matchInstitutionByText } from '@upside/catalog';
import { applyRulesToTransaction, toMinorUnits } from '@upside/core';
import {
  auditLog,
  bankConnection,
  bankConnectionAccountMap,
  creditCardProfile,
  financialAccount,
  financialRecovery,
  investmentPosition,
  rule,
  transaction,
  transactionTag,
  type Database,
} from '@upside/db';
import {
  PluggyClient,
  mapPluggyAccountType,
  mapPluggyInvestmentClass,
  mapPluggyTransaction,
  normalizePluggyCurrency,
  resolvePluggyInvestmentValue,
  type PluggyAccount,
} from '@upside/integrations';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { env } from '../env';
import { possibleMirror } from './pluggy-identity';
import { upsertAccountSnapshot } from './finance-helpers';
import { resolvePluggyCredentials } from './pluggy-credentials';
import { runSpaceSubscriptionReconciliation, runSpaceTransferDetection } from './post-sync-hooks';

class MirrorReview extends Error {}

type SyncResult = {
  reviewRequired?: boolean;
  skippedCooldown: boolean;
  accountsSynced: number;
  transactionsImported: number;
};

const inFlightSyncs = new Map<string, Promise<SyncResult>>();

function inferRealBankMeta(
  connectorName: string,
  connectorColor: string | undefined,
  connectorLogo: string | undefined,
  accounts: PluggyAccount[],
): { name: string; color: string; logoUrl: string | null; isInferred: boolean; isBrokerage: boolean } {
  const trimmed = connectorName.trim();
  const lower = trimmed.toLowerCase();
  const isGeneric =
    !trimmed ||
    lower === 'meupluggy' ||
    lower === 'meu pluggy' ||
    lower === 'instituição pluggy' ||
    lower === 'instituicao pluggy';

  if (!isGeneric) {
    const matched = matchInstitutionByText(trimmed);
    return {
      name: matched?.name ?? trimmed,
      color: matched?.primaryColor ?? connectorColor ?? '#F26B21',
      logoUrl: connectorLogo || matched?.logoUrl || null,
      isInferred: false,
      isBrokerage: matched?.isBrokerage ?? false,
    };
  }

  const orderedAccounts = [
    ...accounts.filter((a) => a.type === 'BANK'),
    ...accounts.filter((a) => a.type !== 'BANK'),
  ];

  for (const acc of orderedAccounts) {
    const raw = (acc.marketingName || acc.name || '').trim();
    if (!raw) continue;
    const matched = matchInstitutionByText(raw);
    if (matched) {
      return {
        name: matched.name,
        color: matched.primaryColor,
        logoUrl: matched.logoUrl,
        isInferred: true,
        isBrokerage: matched.isBrokerage,
      };
    }
  }

  const fallbackRaw = (orderedAccounts[0]?.marketingName || orderedAccounts[0]?.name || '').trim();
  if (fallbackRaw) {
    const cleaned = fallbackRaw.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    if (cleaned) {
      const matched = matchInstitutionByText(cleaned);
      return {
        name:
          matched?.name ??
          cleaned
            .split(/\s+/)
            .map((w) =>
              w.length <= 2 ? w.toUpperCase() : w[0]!.toUpperCase() + w.slice(1).toLowerCase(),
            )
            .join(' '),
        color: matched?.primaryColor ?? connectorColor ?? '#F26B21',
        logoUrl: matched?.logoUrl ?? null,
        isInferred: true,
        isBrokerage: matched?.isBrokerage ?? false,
      };
    }
  }

  return {
    name: trimmed || 'MeuPluggy',
    color: connectorColor || '#F26B21',
    logoUrl: null,
    isInferred: false,
    isBrokerage: false,
  };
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

  const resolved = await resolvePluggyCredentials(db, conn.spaceId);
  if (!resolved.clientId || !resolved.clientSecret) {
    throw new Error('Credenciais Pluggy nao configuradas para este espaco.');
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
      item.connector?.imageUrl,
      pluggyAccounts,
    );

    // Fetch outside the transaction so external latency never holds a DB lock.
    const previous = await db
      .select()
      .from(bankConnectionAccountMap)
      .where(eq(bankConnectionAccountMap.connectionId, conn.id));
    const batches = new Map<string, Awaited<ReturnType<PluggyClient['listAllTransactions']>>>();
    for (const acc of pluggyAccounts) {
      const last = previous.find((m) => m.externalAccountId === acc.id)?.lastTxSyncedAt;
      const from = new Date((last?.getTime() ?? Date.now()) - (last ? 3 : 90) * 86400000)
        .toISOString()
        .slice(0, 10);
      batches.set(acc.id, await client.listAllTransactions(acc.id, { from }));
    }
    const investments = env.PLUGGY_INCLUDE_INVESTMENTS
      ? await client.listInvestments(conn.externalItemId)
      : [];
    await db.transaction(async (db) => {
      await db.execute(sql`select set_config('app.current_space_id', ${conn.spaceId}, true), pg_advisory_xact_lock(hashtextextended(${conn.spaceId}, 22))`);
      const [current] = await db
        .select()
        .from(bankConnection)
        .where(eq(bankConnection.id, conn.id))
        .for('update');
      if (!current || current.status === 'disconnected') throw new Error('Conexão desativada.');
      if (current.lastSyncedAt && current.lastSyncedAt.getTime() > (conn.lastSyncedAt?.getTime() ?? 0))
        return;
      // Keep the original mapping for undo. Never recreate a retired account.
      const [retired] = await db.select({id:financialRecovery.id}).from(financialRecovery)
        .innerJoin(bankConnectionAccountMap,eq(bankConnectionAccountMap.financialAccountId,financialRecovery.archiveId))
        .where(and(eq(financialRecovery.spaceId,conn.spaceId),eq(financialRecovery.action,'merge'),sql`${financialRecovery.keepId} <> ${financialRecovery.archiveId}`,
          isNull(financialRecovery.undoneAt),eq(bankConnectionAccountMap.connectionId,conn.id))).limit(1);
      if(retired) throw new MirrorReview('archived_mapping');
      const candidates = await db
        .select()
        .from(financialAccount)
        .where(
          and(
            eq(financialAccount.spaceId, conn.spaceId),
            eq(financialAccount.source, 'pluggy'),
            isNull(financialAccount.deletedAt),
          ),
        );
      const linked = await db
        .select({
          accountId: bankConnectionAccountMap.financialAccountId,
          connectionId: bankConnection.id,
        })
        .from(bankConnectionAccountMap)
        .innerJoin(bankConnection, eq(bankConnection.id, bankConnectionAccountMap.connectionId))
        .where(
          and(
            eq(bankConnection.spaceId, conn.spaceId),
            sql`${bankConnection.status} <> 'disconnected'`,
          ),
        )
        .orderBy(asc(bankConnection.createdAt), asc(bankConnection.id));
      const approvals = await db
        .select()
        .from(auditLog)
        .where(
          and(
            eq(auditLog.spaceId, conn.spaceId),
            eq(auditLog.entityId, conn.id),
            eq(auditLog.action, 'pluggy.distinct'),
          ),
        );
      const checkIdentity = (identity: Parameters<typeof possibleMirror>[0], externalId: string) => {
        const matches = candidates.filter((a) => possibleMirror(a, identity));
        if (!matches.length) return;
        const key = createHash('sha256')
          .update(JSON.stringify([conn.id, externalId, matches.map((a) => a.id).sort()]))
          .digest('hex');
        if (!approvals.some((a) => a.metadata?.key === key)) throw new MirrorReview(key);
      };
      const activeRules = await db
        .select()
        .from(rule)
        .where(and(eq(rule.spaceId, conn.spaceId), eq(rule.enabled, true)))
        .orderBy(asc(rule.priority));

      let syncedInvestmentAccountId: string | null = null;

      for (const pAcc of pluggyAccounts) {
        const baseAccName = (pAcc.marketingName || pAcc.name || 'Conta').trim();
        const accCatalog = matchInstitutionByText(baseAccName);
        const accInstitutionName = accCatalog?.name ?? bankMeta.name;
        const accLogoUrl = accCatalog?.logoUrl ?? bankMeta.logoUrl;
        const accColor = accCatalog?.primaryColor ?? bankMeta.color;
        const accIsBrokerage = accCatalog?.isBrokerage ?? bankMeta.isBrokerage;

        const mapped = mapPluggyAccountType(pAcc, {
          institutionName: accInstitutionName,
          isBrokerage: accIsBrokerage,
        });
        const currency = normalizePluggyCurrency(pAcc.currencyCode);
        const signedBalance =
          mapped.classification === 'liability' && pAcc.balance > 0
            ? -toMinorUnits(pAcc.balance, currency)
            : toMinorUnits(pAcc.balance, currency);

        const displayName =
          accInstitutionName &&
          !bankMeta.isInferred &&
          !baseAccName.toLowerCase().includes(accInstitutionName.toLowerCase())
            ? `${accInstitutionName} - ${baseAccName}`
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

        if (finAccId && linked.find((m) => m.accountId === finAccId)?.connectionId !== conn.id) {
          throw new MirrorReview('shared_mapping');
        }
        // Also check if an active mapped account exists for an earlier reconnect with deletedAt IS NULL
        if (finAccId) {
          const [activeCheck] = await db
            .select({ id: financialAccount.id })
            .from(financialAccount)
            .where(
              and(
                eq(financialAccount.id, finAccId),
                eq(financialAccount.spaceId, conn.spaceId),
                isNull(financialAccount.deletedAt),
              ),
            )
            .limit(1);
          if (!activeCheck) {
            await db
              .delete(bankConnectionAccountMap)
              .where(eq(bankConnectionAccountMap.id, existingMap!.id));
            finAccId = undefined;
          }
        }

        if (!finAccId) {
          checkIdentity(
            {
              type: mapped.type,
              currency,
              institution: accInstitutionName,
              ownerTaxId: pAcc.taxNumber,
              accountNumber: pAcc.number,
            },
            pAcc.id,
          );
          finAccId = randomUUID();
          await db.insert(financialAccount).values({
            id: finAccId,
            spaceId: conn.spaceId,
            name: displayName,
            type: mapped.type,
            classification: mapped.classification,
            currency,
            balanceMinor: signedBalance,
            pluggyBalanceMinor: signedBalance,
            accountNumber: pAcc.number ?? null,
            ownerTaxId: pAcc.taxNumber ?? null,
            institution: accInstitutionName,
            logoUrl: accLogoUrl,
            color: accColor,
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
              type: mapped.type,
              classification: mapped.classification,
              balanceMinor: signedBalance,
              pluggyBalanceMinor: signedBalance,
              ...(pAcc.number ? { accountNumber: pAcc.number } : {}),
              ...(pAcc.taxNumber ? { ownerTaxId: pAcc.taxNumber } : {}),
              institution: accInstitutionName,
              logoUrl: accLogoUrl,
              color: accColor,
              updatedAt: new Date(),
            })
            .where(eq(financialAccount.id, finAccId));
        }

        if (mapped.type === 'investment' && !syncedInvestmentAccountId) {
          syncedInvestmentAccountId = finAccId;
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
          const availableLimitMinor =
            pAcc.creditData?.availableCreditLimit !== undefined
              ? toMinorUnits(Math.max(0, pAcc.creditData.availableCreditLimit), currency)
              : null;
          const closingDay = parseDayFromPluggyDate(pAcc.creditData?.balanceCloseDate, 25);
          const dueDay = parseDayFromPluggyDate(pAcc.creditData?.balanceDueDate, 5);
          const lastFourDigits = pAcc.number ? pAcc.number.replace(/\D/g, '').slice(-4) || null : null;
          const cardBrand = (pAcc.creditData?.brand || 'mastercard').toLowerCase();
          const cardLevel = (pAcc.creditData?.level || 'standard').toLowerCase();

          await db
            .insert(creditCardProfile)
            .values({
              accountId: finAccId,
              spaceId: conn.spaceId,
              closingDay,
              dueDay,
              creditLimitMinor,
              availableLimitMinor,
              brand: cardBrand,
              level: cardLevel,
              color: accColor,
              logoUrl: accLogoUrl,
              lastFourDigits,
            })
            .onConflictDoUpdate({
              target: creditCardProfile.accountId,
              set: {
                closingDay,
                dueDay,
                ...(creditLimitMinor > 0n ? { creditLimitMinor } : {}),
                ...(availableLimitMinor !== null ? { availableLimitMinor } : {}),
                ...(pAcc.creditData?.brand ? { brand: cardBrand } : {}),
                ...(pAcc.creditData?.level ? { level: cardLevel } : {}),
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

        const allTx = batches.get(pAcc.id) ?? [];
        const extIds = allTx.map((t) => `pluggy:${t.id}`);
        const existingSet = new Set<string>();
        const pending = new Set<string>();

        for (let i = 0; i < extIds.length; i += 500) {
          const chunk = extIds.slice(i, i + 500);
          const existingRows = await db
            .select({ externalId: transaction.externalId, status: transaction.status })
            .from(transaction)
            .where(and(eq(transaction.spaceId, conn.spaceId), inArray(transaction.externalId, chunk)));
          for (const r of existingRows) {
            if (r.externalId) existingSet.add(r.externalId);
            if (r.externalId && r.status === 'pending') pending.add(r.externalId);
          }
        }

        for (const pTx of allTx) {
          const extId = `pluggy:${pTx.id}`;
          if (existingSet.has(extId)) {
            if (pending.has(extId) && pTx.status === 'POSTED') {
              await db
                .update(transaction)
                .set({ status: 'posted', updatedAt: new Date() })
                .where(
                  and(
                    eq(transaction.spaceId, conn.spaceId),
                    eq(transaction.accountId, finAccId),
                    eq(transaction.externalId, extId),
                    isNull(transaction.deletedAt),
                  ),
                );
            }
            continue;
          }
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

          const merchantCnpj =
            pTx.paymentData?.receiver?.documentNumber?.value?.replace(/\D/g, '') ||
            pTx.merchant?.cnpj?.replace(/\D/g, '') ||
            null;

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
              merchantCnpj,
              origin: 'pluggy',
              reviewStatus: 'pending_review',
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
        if (investments.length > 0) {
          const invExtAccId = `pluggy-inv:${conn.externalItemId}`;
          const invCurrency = normalizePluggyCurrency(investments[0]?.currencyCode);
          let invTotalMinor = 0n;
          for (const inv of investments) {
            const val = resolvePluggyInvestmentValue(inv);
            invTotalMinor += toMinorUnits(val, normalizePluggyCurrency(inv.currencyCode));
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

          let invFinAccId = syncedInvestmentAccountId ?? existingInvMap?.financialAccountId;

          if (!invFinAccId) {
            checkIdentity(
              { type: 'investment', currency: invCurrency, institution: bankMeta.name },
              invExtAccId,
            );
          }

          const reusedSyncedAccount = Boolean(invFinAccId && invFinAccId === syncedInvestmentAccountId);
          if (reusedSyncedAccount && invFinAccId) {
            // Reuse brokerage account (e.g. BTG Investimentos / Avenue) instead of duplicating
            await db
              .update(financialAccount)
              .set({
                ...(invTotalMinor > 0n ? { balanceMinor: invTotalMinor } : {}),
                updatedAt: new Date(),
              })
              .where(eq(financialAccount.id, invFinAccId));
          } else if (!invFinAccId) {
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
              logoUrl: bankMeta.logoUrl,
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
                logoUrl: bankMeta.logoUrl,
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
            const resolvedVal = resolvePluggyInvestmentValue(inv);
            const valMinor = toMinorUnits(resolvedVal, curr);
            const qty = typeof inv.quantity === 'number' && inv.quantity > 0 ? inv.quantity : 1;
            const unitPriceNum =
              typeof inv.value === 'number' && inv.value > 0
                ? inv.value
                : qty > 0
                  ? resolvedVal / qty
                  : resolvedVal;
            const unitPriceMinor = toMinorUnits(unitPriceNum, curr);
            const avgPriceNum =
              typeof inv.amountOriginal === 'number' && inv.amountOriginal > 0 && qty > 0
                ? inv.amountOriginal / qty
                : unitPriceNum;
            const avgPriceMinor = toMinorUnits(avgPriceNum, curr);

            const ticker = (inv.code || inv.isin || inv.name || inv.id).slice(0, 32).toUpperCase();
            const { assetClass, country } = mapPluggyInvestmentClass(
              inv,
              inv.institution?.name ?? bankMeta.name,
            );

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
                country,
                quantity: qty,
                averagePriceMinor: avgPriceMinor,
                currentPriceMinor: unitPriceMinor,
                currentValueMinor: valMinor,
                priceUpdatedAt: new Date(),
              });
            } else {
              await db
                .update(investmentPosition)
                .set({
                  accountId: invFinAccId,
                  assetClass,
                  country,
                  quantity: qty,
                  averagePriceMinor: avgPriceMinor,
                  currentPriceMinor: unitPriceMinor,
                  currentValueMinor: valMinor,
                  priceUpdatedAt: new Date(),
                  updatedAt: new Date(),
                })
                .where(eq(investmentPosition.id, existingPos.id));
            }
          }

          if (!reusedSyncedAccount) {
            accountsSynced += 1;
          }
        }
      }

      await db
        .update(bankConnection)
        .set({
          status: item.status === 'LOGIN_ERROR' ? 'login_error' : 'connected',
          institutionName: bankMeta.name,
          institutionLogo: bankMeta.logoUrl ?? conn.institutionLogo,
          lastSyncedAt: new Date(),
          lastError: item.error?.message ?? null,
          updatedAt: new Date(),
        })
        .where(eq(bankConnection.id, conn.id));
    });
    // Pos-sync: deteccao conservadora de transferencias internas e conciliacao de assinaturas pagas
    await runSpaceTransferDetection(db, conn.spaceId).catch((e) =>
      console.warn('[pluggy-sync] transfer detection warning:', e),
    );
    await runSpaceSubscriptionReconciliation(db, conn.spaceId).catch((e) =>
      console.warn('[pluggy-sync] subscription reconcile warning:', e),
    );

    return {
      skippedCooldown: false,
      accountsSynced,
      transactionsImported,
    };
  } catch (err) {
    if (err instanceof MirrorReview) {
      await db
        .update(bankConnection)
        .set({
          status: 'needs_review',
          lastError: err.message,
          institutionName: conn.institutionName,
          updatedAt: new Date(),
        })
        .where(and(eq(bankConnection.id, conn.id), eq(bankConnection.status, conn.status)));
      return {
        reviewRequired: true,
        skippedCooldown: false,
        accountsSynced: 0,
        transactionsImported: 0,
      };
    }
    const msg = err instanceof Error ? err.message : 'Erro desconhecido ao sincronizar Pluggy';
    await db
      .update(bankConnection)
      .set({
        status: 'outdated',
        lastError: msg,
        updatedAt: new Date(),
      })
      .where(and(eq(bankConnection.id, conn.id), eq(bankConnection.status, conn.status)));
    throw err;
  }
}
