import { randomUUID } from 'node:crypto';
import {
  computePortfolioAnalytics,
  computeTaxReportSummary,
  computeWeightedAverageCost,
  convertMoneyMinor,
  toMinorUnits,
} from '@upside/core';
import { decryptSecret, encryptSecret } from '@upside/core/crypto';
import {
  exchangeConnection,
  financialAccount,
  investmentPosition,
  investmentTransaction,
  type Database,
} from '@upside/db';
import { matchInstitutionByText } from '@upside/catalog';
import {
  BinanceClient,
  MercadoBitcoinClient,
  fetchBrapiQuotes,
  fetchCoinGeckoPrices,
  fetchYahooQuote,
  resolveBinanceAssetUsdPrice,
} from '@upside/integrations';
import {
  connectExchangeSchema,
  createPositionSchema,
  recordInvestmentTxSchema,
  updatePositionSchema,
  type AssetClass,
  type AssetCountry,
  type Currency,
  type ExchangeProvider,
  type InvestmentTxType,
} from '@upside/validators';
import { TRPCError } from '@trpc/server';
import { and, asc, desc, eq, gte, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { env } from '../../env';
import {
  getLatestRatesToBrl,
  getSpaceBaseCurrency,
  todayIsoDate,
  upsertAccountSnapshot,
} from '../../lib/finance-helpers';
import { createTRPCRouter, spaceProcedure } from '../init';

async function upsertSyncedCryptoPosition(
  db: Database,
  params: {
    spaceId: string;
    connectionId: string;
    accountId: string;
    source: 'binance' | 'mercado_bitcoin';
    externalId: string;
    ticker: string;
    name: string;
    currency: Currency;
    quantity: number;
    unitPriceMinor: bigint;
    valueMinor: bigint;
  },
) {
  const [existing] = await db
    .select({ id: investmentPosition.id, averagePriceMinor: investmentPosition.averagePriceMinor })
    .from(investmentPosition)
    .where(
      and(
        eq(investmentPosition.spaceId, params.spaceId),
        eq(investmentPosition.externalId, params.externalId),
        isNull(investmentPosition.deletedAt),
      ),
    )
    .limit(1);

  if (!existing) {
    await db.insert(investmentPosition).values({
      id: randomUUID(),
      spaceId: params.spaceId,
      accountId: params.accountId,
      exchangeConnectionId: params.connectionId,
      source: params.source,
      externalId: params.externalId,
      assetClass: 'crypto',
      ticker: params.ticker,
      name: params.name,
      currency: params.currency,
      country: params.source === 'mercado_bitcoin' ? 'BR' : 'GLOBAL',
      quantity: params.quantity,
      averagePriceMinor: params.unitPriceMinor,
      currentPriceMinor: params.unitPriceMinor,
      currentValueMinor: params.valueMinor,
      priceUpdatedAt: new Date(),
    });
  } else {
    await db
      .update(investmentPosition)
      .set({
        accountId: params.accountId,
        exchangeConnectionId: params.connectionId,
        quantity: params.quantity,
        averagePriceMinor:
          existing.averagePriceMinor > 0n ? existing.averagePriceMinor : params.unitPriceMinor,
        currentPriceMinor: params.unitPriceMinor,
        currentValueMinor: params.valueMinor,
        priceUpdatedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(investmentPosition.id, existing.id));
  }
}

async function runExchangeSync(
  db: Database,
  conn: typeof exchangeConnection.$inferSelect,
): Promise<{ accountsSynced: number; positionsSynced: number }> {
  const apiKey = decryptSecret(conn.encryptedApiKey, env.APP_ENCRYPTION_KEY);
  const apiSecret = conn.encryptedApiSecret
    ? decryptSecret(conn.encryptedApiSecret, env.APP_ENCRYPTION_KEY)
    : '';

  if (conn.provider !== 'binance' && conn.provider !== 'mercado_bitcoin') {
    throw new Error('Provedor legado descontinuado. Conecte contas internacionais via Open Finance (Pluggy).');
  }

  let linkedAccId = conn.linkedAccountId;
  const isMb = conn.provider === 'mercado_bitcoin';
  const accountCurrency: Currency = isMb ? 'BRL' : 'USD';
  const instCatalog = matchInstitutionByText(isMb ? 'Mercado Bitcoin' : 'Binance');

  if (!linkedAccId) {
    linkedAccId = randomUUID();
    await db.insert(financialAccount).values({
      id: linkedAccId,
      spaceId: conn.spaceId,
      name: conn.label,
      type: 'crypto',
      classification: 'asset',
      currency: accountCurrency,
      balanceMinor: 0n,
      institution: isMb ? 'Mercado Bitcoin' : 'Binance',
      logoUrl: instCatalog?.logoUrl ?? null,
      color: instCatalog?.primaryColor ?? (isMb ? '#EF4723' : '#F0B90B'),
      source: conn.provider,
    });
    await db
      .update(exchangeConnection)
      .set({ linkedAccountId: linkedAccId })
      .where(eq(exchangeConnection.id, conn.id));
  }

  let totalBalanceMinor = 0n;
  let positionsSynced = 0;

  if (conn.provider === 'binance') {
    const binance = new BinanceClient(env.BINANCE_API_URL);
    const [spot, earn, prices] = await Promise.all([
      binance.getSpotBalances(apiKey, apiSecret),
      binance.getSimpleEarnBalances(apiKey, apiSecret),
      binance.getTickerPrices(),
    ]);

    const merged = new Map<string, number>();
    for (const row of [...spot, ...earn]) {
      merged.set(row.asset, (merged.get(row.asset) ?? 0) + row.total);
    }

    for (const [asset, qty] of merged) {
      const usdPrice = resolveBinanceAssetUsdPrice(asset, prices);
      const unitPriceMinor = toMinorUnits(usdPrice, 'USD');
      const valueMinor = toMinorUnits(qty * usdPrice, 'USD');
      totalBalanceMinor += valueMinor;

      await upsertSyncedCryptoPosition(db, {
        spaceId: conn.spaceId,
        connectionId: conn.id,
        accountId: linkedAccId,
        source: 'binance',
        externalId: `binance:${conn.id}:${asset}`,
        ticker: asset,
        name: `${asset} (Binance)`,
        currency: 'USD',
        quantity: qty,
        unitPriceMinor,
        valueMinor,
      });
      positionsSynced += 1;
    }
  } else if (conn.provider === 'mercado_bitcoin') {
    const mb = new MercadoBitcoinClient(env.MERCADO_BITCOIN_API_URL);
    const token = await mb.authorize(apiKey, apiSecret);
    const accounts = await mb.listAccounts(token);
    const merged = new Map<string, number>();

    for (const acc of accounts) {
      const balances = await mb.getBalances(token, acc.id);
      for (const b of balances) {
        merged.set(b.symbol, (merged.get(b.symbol) ?? 0) + b.total);
      }
    }

    const prices = await mb.getTickers(Array.from(merged.keys()));
    for (const [symbol, qty] of merged) {
      const brlPrice = prices[symbol] ?? (symbol === 'BRL' ? 1 : 0);
      const unitPriceMinor = toMinorUnits(brlPrice, 'BRL');
      const valueMinor = toMinorUnits(qty * brlPrice, 'BRL');
      totalBalanceMinor += valueMinor;

      await upsertSyncedCryptoPosition(db, {
        spaceId: conn.spaceId,
        connectionId: conn.id,
        accountId: linkedAccId,
        source: 'mercado_bitcoin',
        externalId: `mb:${conn.id}:${symbol}`,
        ticker: symbol,
        name: `${symbol} (Mercado Bitcoin)`,
        currency: 'BRL',
        quantity: qty,
        unitPriceMinor,
        valueMinor,
      });
      positionsSynced += 1;
    }
  }

  await db
    .update(financialAccount)
    .set({ balanceMinor: totalBalanceMinor, updatedAt: new Date() })
    .where(eq(financialAccount.id, linkedAccId));

  await upsertAccountSnapshot(db, {
    spaceId: conn.spaceId,
    accountId: linkedAccId,
    balanceMinor: totalBalanceMinor,
    currency: accountCurrency,
  });

  await db
    .update(exchangeConnection)
    .set({ status: 'connected', lastSyncedAt: new Date(), lastError: null, updatedAt: new Date() })
    .where(eq(exchangeConnection.id, conn.id));

  return { accountsSynced: 1, positionsSynced };
}

export const investmentsRouter = createTRPCRouter({
  portfolio: spaceProcedure.query(async ({ ctx }) => {
    const spaceCurrency = await getSpaceBaseCurrency(ctx.db, ctx.spaceId);
    const { rates } = await getLatestRatesToBrl(ctx.db);
    const today = todayIsoDate();
    const oneYearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;

    const [posRows, txRows, invAccounts] = await Promise.all([
      ctx.db
        .select()
        .from(investmentPosition)
        .where(and(eq(investmentPosition.spaceId, ctx.spaceId), isNull(investmentPosition.deletedAt)))
        .orderBy(desc(investmentPosition.currentValueMinor)),
      ctx.db
        .select()
        .from(investmentTransaction)
        .where(
          and(
            eq(investmentTransaction.spaceId, ctx.spaceId),
            gte(investmentTransaction.date, oneYearAgo),
          ),
        ),
      ctx.db
        .select()
        .from(financialAccount)
        .where(
          and(
            eq(financialAccount.spaceId, ctx.spaceId),
            isNull(financialAccount.deletedAt),
            isNull(financialAccount.archivedAt),
          ),
        ),
    ]);

    const brokerageAccs = invAccounts.filter(
      (a) => a.type === 'investment' || a.type === 'crypto',
    );
    const accMap = new Map(invAccounts.map((a) => [a.id, a]));

    let dividends12mMinor = 0n;
    for (const tx of txRows) {
      if (tx.type === 'dividend' || tx.type === 'jcp' || tx.type === 'staking_yield') {
        dividends12mMinor += convertMoneyMinor(
          tx.totalMinor,
          tx.currency as Currency,
          spaceCurrency,
          rates,
        );
      }
    }

    const analytics = computePortfolioAnalytics({
      spaceCurrency,
      ratesToBrl: rates,
      dividends12mMinor,
      positions: posRows.map((p) => ({
        id: p.id,
        ticker: p.ticker,
        name: p.name,
        assetClass: p.assetClass as AssetClass,
        currency: p.currency as Currency,
        country: p.country as AssetCountry,
        quantity: p.quantity,
        averagePriceMinor: p.averagePriceMinor,
        currentPriceMinor: p.currentPriceMinor,
        currentValueMinor: p.currentValueMinor,
      })),
    });

    const sourceById = new Map(posRows.map((p) => [p.id, p]));
    const posSumByAcc = new Map<string, { count: number; valueSpaceMinor: bigint }>();
    for (const ep of analytics.positions) {
      const raw = sourceById.get(ep.id);
      if (!raw?.accountId) continue;
      const prev = posSumByAcc.get(raw.accountId) ?? { count: 0, valueSpaceMinor: 0n };
      prev.count += 1;
      prev.valueSpaceMinor += ep.valueSpaceMinor;
      posSumByAcc.set(raw.accountId, prev);
    }

    let unallocatedBrokerageTotalMinor = 0n;
    const investmentAccounts = brokerageAccs.map((a) => {
      const balanceSpaceMinor = convertMoneyMinor(
        a.balanceMinor,
        a.currency as Currency,
        spaceCurrency,
        rates,
      );
      const linked = posSumByAcc.get(a.id) ?? { count: 0, valueSpaceMinor: 0n };
      const unallocatedCashSpaceMinor =
        balanceSpaceMinor > linked.valueSpaceMinor
          ? balanceSpaceMinor - linked.valueSpaceMinor
          : 0n;
      unallocatedBrokerageTotalMinor += unallocatedCashSpaceMinor;
      const catalogMatch = matchInstitutionByText(a.institution || a.name);
      return {
        id: a.id,
        name: a.name,
        type: a.type,
        institution: a.institution ?? catalogMatch?.name ?? null,
        logoUrl: a.logoUrl ?? catalogMatch?.logoUrl ?? null,
        color: a.color,
        currency: a.currency as Currency,
        source: a.source,
        balanceMinor: a.balanceMinor,
        balanceSpaceMinor,
        positionsCount: linked.count,
        positionsValueSpaceMinor: linked.valueSpaceMinor,
        unallocatedCashSpaceMinor,
      };
    });

    return {
      spaceCurrency,
      ...analytics,
      totalWithBrokerageCashMinor: analytics.totalValueMinor + unallocatedBrokerageTotalMinor,
      unallocatedBrokerageTotalMinor,
      investmentAccounts,
      positions: analytics.positions.map((p) => {
        const raw = sourceById.get(p.id);
        const linkedAcc = raw?.accountId ? accMap.get(raw.accountId) : undefined;
        return {
          ...p,
          source: raw?.source ?? 'manual',
          accountId: raw?.accountId ?? null,
          accountName: linkedAcc?.name ?? null,
          institution: linkedAcc?.institution ?? null,
          institutionLogo: linkedAcc?.logoUrl ?? null,
          priceUpdatedAt: raw?.priceUpdatedAt ?? null,
        };
      }),
    };
  }),

  createPosition: spaceProcedure
    .input(createPositionSchema)
    .mutation(async ({ ctx, input }) => {
      const id = randomUUID();
      const currPrice = input.currentPriceMinor ?? input.averagePriceMinor;
      const valueMinor = BigInt(Math.round(input.quantity * Number(currPrice)));

      const [created] = await ctx.db
        .insert(investmentPosition)
        .values({
          id,
          spaceId: ctx.spaceId,
          accountId: input.accountId ?? null,
          source: 'manual',
          assetClass: input.assetClass,
          ticker: input.ticker.toUpperCase(),
          name: input.name,
          currency: input.currency,
          country: input.country,
          quantity: input.quantity,
          averagePriceMinor: input.averagePriceMinor,
          currentPriceMinor: currPrice,
          currentValueMinor: valueMinor,
          priceUpdatedAt: new Date(),
          notes: input.notes ?? null,
        })
        .returning();

      return created!;
    }),

  updatePosition: spaceProcedure
    .input(updatePositionSchema)
    .mutation(async ({ ctx, input }) => {
      const [existing] = await ctx.db
        .select()
        .from(investmentPosition)
        .where(
          and(
            eq(investmentPosition.id, input.id),
            eq(investmentPosition.spaceId, ctx.spaceId),
            isNull(investmentPosition.deletedAt),
          ),
        )
        .limit(1);

      if (!existing) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Ativo nao encontrado.' });
      }

      const nextQty = input.quantity ?? existing.quantity;
      const nextCurrPrice = input.currentPriceMinor ?? existing.currentPriceMinor;
      const nextValue = BigInt(Math.round(nextQty * Number(nextCurrPrice)));

      const [updated] = await ctx.db
        .update(investmentPosition)
        .set({
          ...(input.accountId !== undefined ? { accountId: input.accountId } : {}),
          ...(input.assetClass !== undefined ? { assetClass: input.assetClass } : {}),
          ...(input.ticker !== undefined ? { ticker: input.ticker.toUpperCase() } : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.currency !== undefined ? { currency: input.currency } : {}),
          ...(input.country !== undefined ? { country: input.country } : {}),
          ...(input.quantity !== undefined ? { quantity: nextQty } : {}),
          ...(input.averagePriceMinor !== undefined
            ? { averagePriceMinor: input.averagePriceMinor }
            : {}),
          ...(input.currentPriceMinor !== undefined
            ? { currentPriceMinor: nextCurrPrice, priceUpdatedAt: new Date() }
            : {}),
          currentValueMinor: nextValue,
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          updatedAt: new Date(),
        })
        .where(eq(investmentPosition.id, existing.id))
        .returning();

      return updated!;
    }),

  deletePosition: spaceProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(investmentPosition)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(
          and(eq(investmentPosition.id, input.id), eq(investmentPosition.spaceId, ctx.spaceId)),
        );
      return { ok: true };
    }),

  listTransactions: spaceProcedure
    .input(z.object({ positionId: z.string().optional() }).optional())
    .query(async ({ ctx, input }) => {
      const conditions = [eq(investmentTransaction.spaceId, ctx.spaceId)];
      if (input?.positionId) {
        conditions.push(eq(investmentTransaction.positionId, input.positionId));
      }

      const [txs, positions] = await Promise.all([
        ctx.db
          .select()
          .from(investmentTransaction)
          .where(and(...conditions))
          .orderBy(desc(investmentTransaction.date), desc(investmentTransaction.createdAt))
          .limit(100),
        ctx.db
          .select({
            id: investmentPosition.id,
            ticker: investmentPosition.ticker,
            name: investmentPosition.name,
            assetClass: investmentPosition.assetClass,
          })
          .from(investmentPosition)
          .where(eq(investmentPosition.spaceId, ctx.spaceId)),
      ]);

      const posMap = new Map(positions.map((p) => [p.id, p]));
      return txs.map((t) => ({
        ...t,
        type: t.type as InvestmentTxType,
        currency: t.currency as Currency,
        ticker: posMap.get(t.positionId)?.ticker ?? '',
        positionName: posMap.get(t.positionId)?.name ?? '',
      }));
    }),

  recordTrade: spaceProcedure
    .input(recordInvestmentTxSchema)
    .mutation(async ({ ctx, input }) => {
      const [pos] = await ctx.db
        .select()
        .from(investmentPosition)
        .where(
          and(
            eq(investmentPosition.id, input.positionId),
            eq(investmentPosition.spaceId, ctx.spaceId),
            isNull(investmentPosition.deletedAt),
          ),
        )
        .limit(1);

      if (!pos) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Ativo nao encontrado.' });
      }

      const totalMinor =
        input.totalMinor ?? BigInt(Math.round(input.quantity * Number(input.unitPriceMinor)));
      const currency = input.currency ?? (pos.currency as Currency);
      const txId = randomUUID();

      await ctx.db.transaction(async (tx) => {
        await tx.insert(investmentTransaction).values({
          id: txId,
          spaceId: ctx.spaceId,
          positionId: pos.id,
          type: input.type,
          date: input.date,
          quantity: input.quantity,
          unitPriceMinor: input.unitPriceMinor,
          totalMinor,
          feeMinor: input.feeMinor,
          currency,
          notes: input.notes ?? null,
        });

        if (input.type === 'buy' || input.type === 'sell') {
          const allTrades = await tx
            .select()
            .from(investmentTransaction)
            .where(eq(investmentTransaction.positionId, pos.id))
            .orderBy(asc(investmentTransaction.date), asc(investmentTransaction.createdAt));

          const replay = computeWeightedAverageCost(
            allTrades.map((t) => ({
              type: t.type as InvestmentTxType,
              date: t.date,
              quantity: t.quantity,
              unitPriceMinor: t.unitPriceMinor,
              feeMinor: t.feeMinor,
            })),
          );

          if (input.type === 'sell' && replay.lastSaleGainMinor !== null) {
            await tx
              .update(investmentTransaction)
              .set({ realizedGainMinor: replay.lastSaleGainMinor })
              .where(eq(investmentTransaction.id, txId));
          }

          const priceRef =
            pos.currentPriceMinor > 0n ? pos.currentPriceMinor : input.unitPriceMinor;
          const nextValue = BigInt(Math.round(replay.quantity * Number(priceRef)));

          await tx
            .update(investmentPosition)
            .set({
              quantity: replay.quantity,
              averagePriceMinor: replay.averagePriceMinor,
              currentPriceMinor: priceRef,
              currentValueMinor: nextValue,
              updatedAt: new Date(),
            })
            .where(eq(investmentPosition.id, pos.id));
        }
      });

      return { id: txId, ok: true };
    }),

  refreshQuotes: spaceProcedure.mutation(async ({ ctx }) => {
    const positions = await ctx.db
      .select()
      .from(investmentPosition)
      .where(
        and(eq(investmentPosition.spaceId, ctx.spaceId), isNull(investmentPosition.deletedAt)),
      );

    const brTickers = positions
      .filter((p) => p.assetClass === 'stock_br' || p.assetClass === 'fii')
      .map((p) => p.ticker);
    const cryptoTickers = positions
      .filter((p) => p.assetClass === 'crypto')
      .map((p) => p.ticker);
    const usPositions = positions.filter(
      (p) => p.assetClass === 'stock_us' || p.assetClass === 'etf',
    );

    const [brQuotes, cryptoQuotes, yahooResults] = await Promise.all([
      fetchBrapiQuotes(brTickers, { baseUrl: env.BRAPI_API_URL, token: env.BRAPI_TOKEN }),
      fetchCoinGeckoPrices(cryptoTickers, { baseUrl: env.COINGECKO_API_URL }),
      Promise.all(
        usPositions.slice(0, 15).map(async (p) => ({
          id: p.id,
          quote: await fetchYahooQuote(p.ticker),
        })),
      ),
    ]);

    const yahooById = new Map(yahooResults.map((r) => [r.id, r.quote]));
    let updatedCount = 0;

    for (const pos of positions) {
      let nextPriceMinor: bigint | null = null;
      const ticker = pos.ticker.toUpperCase();

      if ((pos.assetClass === 'stock_br' || pos.assetClass === 'fii') && brQuotes[ticker]) {
        nextPriceMinor = toMinorUnits(brQuotes[ticker]!.price, pos.currency as Currency);
      } else if (pos.assetClass === 'crypto' && cryptoQuotes[ticker]) {
        const cQuote = cryptoQuotes[ticker]!;
        const priceNum = pos.currency === 'USD' ? cQuote.usd : cQuote.brl;
        if (priceNum > 0) {
          nextPriceMinor = toMinorUnits(priceNum, pos.currency as Currency);
        }
      } else if (yahooById.get(pos.id)) {
        const yq = yahooById.get(pos.id)!;
        nextPriceMinor = toMinorUnits(yq.price, pos.currency as Currency);
      }

      if (nextPriceMinor !== null && nextPriceMinor > 0n) {
        const nextVal = BigInt(Math.round(pos.quantity * Number(nextPriceMinor)));
        await ctx.db
          .update(investmentPosition)
          .set({
            currentPriceMinor: nextPriceMinor,
            currentValueMinor: nextVal,
            priceUpdatedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(investmentPosition.id, pos.id));
        updatedCount += 1;
      }
    }

    return { updatedCount };
  }),

  taxSummary: spaceProcedure
    .input(z.object({ year: z.number().int().min(2000).max(2100).optional() }).optional())
    .query(async ({ ctx, input }) => {
      const year = input?.year ?? Number(todayIsoDate().slice(0, 4));
      const { rates } = await getLatestRatesToBrl(ctx.db);

      const [positions, txs] = await Promise.all([
        ctx.db
          .select()
          .from(investmentPosition)
          .where(
            and(eq(investmentPosition.spaceId, ctx.spaceId), isNull(investmentPosition.deletedAt)),
          ),
        ctx.db
          .select()
          .from(investmentTransaction)
          .where(eq(investmentTransaction.spaceId, ctx.spaceId)),
      ]);

      const posMap = new Map(positions.map((p) => [p.id, p]));

      return computeTaxReportSummary({
        year,
        ratesToBrl: rates,
        positions: positions.map((p) => ({
          id: p.id,
          ticker: p.ticker,
          name: p.name,
          assetClass: p.assetClass as AssetClass,
          currency: p.currency as Currency,
          country: p.country as AssetCountry,
          quantity: p.quantity,
          averagePriceMinor: p.averagePriceMinor,
          currentPriceMinor: p.currentPriceMinor,
          currentValueMinor: p.currentValueMinor,
        })),
        transactions: txs.map((t) => ({
          positionId: t.positionId,
          assetClass: (posMap.get(t.positionId)?.assetClass ?? 'other') as AssetClass,
          type: t.type as InvestmentTxType,
          date: t.date,
          totalMinor: t.totalMinor,
          realizedGainMinor: t.realizedGainMinor,
          currency: t.currency as Currency,
        })),
      });
    }),

  listConnections: spaceProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db
      .select({
        id: exchangeConnection.id,
        provider: exchangeConnection.provider,
        label: exchangeConnection.label,
        status: exchangeConnection.status,
        readOnlyVerified: exchangeConnection.readOnlyVerified,
        lastSyncedAt: exchangeConnection.lastSyncedAt,
        lastError: exchangeConnection.lastError,
        linkedAccountId: exchangeConnection.linkedAccountId,
      })
      .from(exchangeConnection)
      .where(eq(exchangeConnection.spaceId, ctx.spaceId))
      .orderBy(desc(exchangeConnection.createdAt));

    return rows.map((r) => ({
      ...r,
      provider: r.provider as ExchangeProvider,
    }));
  }),

  connectExchange: spaceProcedure
    .input(connectExchangeSchema)
    .mutation(async ({ ctx, input }) => {
      let readOnlyVerified = false;

      if (input.provider === 'binance') {
        if (!input.apiSecret?.trim()) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'Informe a API Secret da Binance.',
          });
        }
        const binance = new BinanceClient(env.BINANCE_API_URL);
        let restrictions;
        try {
          restrictions = await binance.checkApiRestrictions(
            input.apiKey.trim(),
            input.apiSecret.trim(),
          );
        } catch (err) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message:
              err instanceof Error
                ? `Falha ao validar chave na Binance: ${err.message}`
                : 'Chave Binance inválida.',
          });
        }
        if (!restrictions.readOnlySafe) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message:
              'Chave rejeitada por segurança: desabilite a permissão de saques (Enable Withdrawals) na Binance e use apenas leitura.',
          });
        }
        readOnlyVerified = true;
      } else if (input.provider === 'mercado_bitcoin') {
        if (!input.apiSecret?.trim()) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'Informe o Client Secret (password) da API v4 do Mercado Bitcoin.',
          });
        }
        const mb = new MercadoBitcoinClient(env.MERCADO_BITCOIN_API_URL);
        try {
          await mb.authorize(input.apiKey.trim(), input.apiSecret.trim());
        } catch (err) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message:
              err instanceof Error
                ? `Falha ao autenticar no Mercado Bitcoin: ${err.message}`
                : 'Credenciais do Mercado Bitcoin inválidas.',
          });
        }
        readOnlyVerified = true;
      }

      const defaultLabel = input.provider === 'binance' ? 'Binance' : 'Mercado Bitcoin';

      const id = randomUUID();
      const [created] = await ctx.db
        .insert(exchangeConnection)
        .values({
          id,
          spaceId: ctx.spaceId,
          userId: ctx.user.id,
          provider: input.provider,
          label: input.label?.trim() || defaultLabel,
          encryptedApiKey: encryptSecret(input.apiKey.trim(), env.APP_ENCRYPTION_KEY),
          encryptedApiSecret: input.apiSecret?.trim()
            ? encryptSecret(input.apiSecret.trim(), env.APP_ENCRYPTION_KEY)
            : null,
          status: 'connected',
          readOnlyVerified,
        })
        .returning();

      const synced = await runExchangeSync(ctx.db, created!);
      return { id, ...synced };
    }),

  syncConnection: spaceProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const [conn] = await ctx.db
        .select()
        .from(exchangeConnection)
        .where(
          and(eq(exchangeConnection.id, input.id), eq(exchangeConnection.spaceId, ctx.spaceId)),
        )
        .limit(1);

      if (!conn) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Conexao nao encontrada.' });
      }

      try {
        return await runExchangeSync(ctx.db, conn);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erro ao sincronizar';
        await ctx.db
          .update(exchangeConnection)
          .set({ status: 'error', lastError: msg, updatedAt: new Date() })
          .where(eq(exchangeConnection.id, conn.id));
        throw new TRPCError({ code: 'BAD_REQUEST', message: msg });
      }
    }),

  disconnectExchange: spaceProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .delete(exchangeConnection)
        .where(
          and(eq(exchangeConnection.id, input.id), eq(exchangeConnection.spaceId, ctx.spaceId)),
        );
      return { ok: true };
    }),
});
