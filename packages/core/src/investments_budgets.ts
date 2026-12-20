import type {
  AssetClass,
  AssetCountry,
  BudgetBucket,
  Currency,
  InvestmentTxType,
} from '@upside/validators';
import { convertMoneyMinor, type RatesToBrl } from './fx';

export interface TradeReplayItem {
  type: InvestmentTxType;
  date: string;
  quantity: number;
  unitPriceMinor: bigint;
  feeMinor?: bigint;
}

export function computeWeightedAverageCost(trades: TradeReplayItem[]): {
  quantity: number;
  averagePriceMinor: bigint;
  costBasisMinor: bigint;
  realizedGainMinor: bigint;
  lastSaleGainMinor: bigint | null;
} {
  const sorted = [...trades].sort((a, b) => a.date.localeCompare(b.date));
  let qty = 0;
  let costBasis = 0;
  let realizedGain = 0;
  let lastSaleGainMinor: bigint | null = null;

  for (const t of sorted) {
    const fee = Number(t.feeMinor ?? 0n);
    const unit = Number(t.unitPriceMinor);

    if (t.type === 'buy' && t.quantity > 0) {
      costBasis += t.quantity * unit + fee;
      qty += t.quantity;
    } else if (t.type === 'sell' && t.quantity > 0) {
      const avgUnitCost = qty > 0 ? costBasis / qty : 0;
      const soldQty = qty > 0 ? Math.min(t.quantity, qty) : t.quantity;
      const costRemoved = soldQty * avgUnitCost;
      const proceeds = t.quantity * unit - fee;
      const gain = proceeds - costRemoved;
      realizedGain += gain;
      lastSaleGainMinor = BigInt(Math.round(gain));
      qty = Math.max(0, qty - t.quantity);
      costBasis = qty > 0 ? Math.max(0, costBasis - costRemoved) : 0;
    }
  }

  const averagePriceMinor = qty > 0 ? BigInt(Math.round(costBasis / qty)) : 0n;
  return {
    quantity: Number(qty.toFixed(8)),
    averagePriceMinor,
    costBasisMinor: BigInt(Math.round(costBasis)),
    realizedGainMinor: BigInt(Math.round(realizedGain)),
    lastSaleGainMinor,
  };
}

export interface PortfolioPositionInput {
  id: string;
  ticker: string;
  name: string;
  assetClass: AssetClass;
  currency: Currency;
  country: AssetCountry;
  quantity: number;
  averagePriceMinor: bigint;
  currentPriceMinor: bigint;
  currentValueMinor: bigint;
}

export function computePositionCostMinor(pos: Pick<PortfolioPositionInput, 'quantity' | 'averagePriceMinor'>): bigint {
  return BigInt(Math.round(pos.quantity * Number(pos.averagePriceMinor)));
}

export function computePortfolioAnalytics(params: {
  positions: PortfolioPositionInput[];
  dividends12mMinor: bigint;
  spaceCurrency: Currency;
  ratesToBrl: Partial<RatesToBrl>;
}) {
  let totalValueMinor = 0n;
  let totalCostMinor = 0n;
  let cryptoTotalMinor = 0n;
  let fixedIncomeTotalMinor = 0n;
  let equityTotalMinor = 0n;

  const byClassMap = new Map<AssetClass, bigint>();
  const byCurrencyMap = new Map<Currency, bigint>();
  const byCountryMap = new Map<AssetCountry, bigint>();

  const enriched = params.positions.map((pos) => {
    const rawValue =
      pos.currentValueMinor > 0n
        ? pos.currentValueMinor
        : BigInt(Math.round(pos.quantity * Number(pos.currentPriceMinor || pos.averagePriceMinor)));
    const rawCost = computePositionCostMinor(pos);

    const valueSpaceMinor = convertMoneyMinor(
      rawValue,
      pos.currency,
      params.spaceCurrency,
      params.ratesToBrl,
    );
    const costSpaceMinor = convertMoneyMinor(
      rawCost,
      pos.currency,
      params.spaceCurrency,
      params.ratesToBrl,
    );

    totalValueMinor += valueSpaceMinor;
    totalCostMinor += costSpaceMinor;

    if (pos.assetClass === 'crypto') cryptoTotalMinor += valueSpaceMinor;
    else if (pos.assetClass === 'fixed_income') fixedIncomeTotalMinor += valueSpaceMinor;
    else equityTotalMinor += valueSpaceMinor;

    byClassMap.set(pos.assetClass, (byClassMap.get(pos.assetClass) ?? 0n) + valueSpaceMinor);
    byCurrencyMap.set(pos.currency, (byCurrencyMap.get(pos.currency) ?? 0n) + valueSpaceMinor);
    byCountryMap.set(pos.country, (byCountryMap.get(pos.country) ?? 0n) + valueSpaceMinor);

    const gainMinor = valueSpaceMinor - costSpaceMinor;
    const gainPct =
      costSpaceMinor > 0n ? Number(((Number(gainMinor) / Number(costSpaceMinor)) * 100).toFixed(2)) : 0;

    return {
      ...pos,
      costMinor: rawCost,
      valueSpaceMinor,
      costSpaceMinor,
      gainSpaceMinor: gainMinor,
      gainPct,
    };
  });

  const unrealizedGainMinor = totalValueMinor - totalCostMinor;
  const unrealizedGainPct =
    totalCostMinor > 0n
      ? Number(((Number(unrealizedGainMinor) / Number(totalCostMinor)) * 100).toFixed(2))
      : 0;

  const toAllocation = <K extends string>(m: Map<K, bigint>) =>
    Array.from(m.entries())
      .map(([key, valueMinor]) => ({
        key,
        valueMinor,
        pct:
          totalValueMinor > 0n
            ? Number(((Number(valueMinor) / Number(totalValueMinor)) * 100).toFixed(1))
            : 0,
      }))
      .sort((a, b) => Number(b.valueMinor - a.valueMinor));

  const benchmarks = [
    { key: 'portfolio', label: 'Sua carteira', returnPct: unrealizedGainPct },
    { key: 'cdi', label: 'CDI (12m ref.)', returnPct: 11.4 },
    { key: 'ipca', label: 'IPCA (12m ref.)', returnPct: 4.8 },
    { key: 'ibov', label: 'Ibovespa (12m ref.)', returnPct: 8.5 },
    { key: 'sp500', label: 'S&P 500 (12m ref.)', returnPct: 18.2 },
    { key: 'btc', label: 'Bitcoin (12m ref.)', returnPct: 42.0 },
  ];

  return {
    totalValueMinor,
    totalCostMinor,
    unrealizedGainMinor,
    unrealizedGainPct,
    dividends12mMinor: params.dividends12mMinor,
    cryptoTotalMinor,
    fixedIncomeTotalMinor,
    equityTotalMinor,
    positions: enriched.sort((a, b) => Number(b.valueSpaceMinor - a.valueSpaceMinor)),
    byClass: toAllocation(byClassMap),
    byCurrency: toAllocation(byCurrencyMap),
    byCountry: toAllocation(byCountryMap),
    benchmarks,
  };
}

export function computeTaxReportSummary(params: {
  positions: PortfolioPositionInput[];
  transactions: Array<{
    positionId: string;
    assetClass: AssetClass;
    type: InvestmentTxType;
    date: string;
    totalMinor: bigint;
    realizedGainMinor: bigint | null;
    currency: Currency;
  }>;
  year: number;
  ratesToBrl: Partial<RatesToBrl>;
}) {
  const yearPrefix = String(params.year);

  const bensEDireitos = params.positions
    .filter((p) => p.quantity > 0)
    .map((p) => {
      const costOrigin = computePositionCostMinor(p);
      const costBrlMinor = convertMoneyMinor(costOrigin, p.currency, 'BRL', params.ratesToBrl);
      const marketBrlMinor = convertMoneyMinor(
        p.currentValueMinor,
        p.currency,
        'BRL',
        params.ratesToBrl,
      );
      return {
        positionId: p.id,
        ticker: p.ticker,
        name: p.name,
        assetClass: p.assetClass,
        country: p.country,
        quantity: p.quantity,
        costBrlMinor,
        marketBrlMinor,
      };
    });

  const byMonth = new Map<
    string,
    {
      stockBrSalesBrlMinor: bigint;
      cryptoSalesBrlMinor: bigint;
      otherSalesBrlMinor: bigint;
      realizedGainBrlMinor: bigint;
      dividendsBrlMinor: bigint;
    }
  >();

  for (const tx of params.transactions) {
    if (!tx.date.startsWith(yearPrefix)) continue;
    const ym = tx.date.slice(0, 7);
    const entry = byMonth.get(ym) ?? {
      stockBrSalesBrlMinor: 0n,
      cryptoSalesBrlMinor: 0n,
      otherSalesBrlMinor: 0n,
      realizedGainBrlMinor: 0n,
      dividendsBrlMinor: 0n,
    };

    const totalBrl = convertMoneyMinor(tx.totalMinor, tx.currency, 'BRL', params.ratesToBrl);
    if (tx.type === 'sell') {
      if (tx.assetClass === 'stock_br') entry.stockBrSalesBrlMinor += totalBrl;
      else if (tx.assetClass === 'crypto') entry.cryptoSalesBrlMinor += totalBrl;
      else entry.otherSalesBrlMinor += totalBrl;

      if (tx.realizedGainMinor !== null) {
        entry.realizedGainBrlMinor += convertMoneyMinor(
          tx.realizedGainMinor,
          tx.currency,
          'BRL',
          params.ratesToBrl,
        );
      }
    } else if (tx.type === 'dividend' || tx.type === 'jcp' || tx.type === 'staking_yield') {
      entry.dividendsBrlMinor += totalBrl;
    }

    byMonth.set(ym, entry);
  }

  const STOCK_BR_EXEMPTION_MINOR = 2_000_000n; // R$ 20.000,00
  const CRYPTO_EXEMPTION_MINOR = 3_500_000n; // R$ 35.000,00

  const monthlyGains = Array.from(byMonth.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([yearMonth, v]) => ({
      yearMonth,
      ...v,
      exceedsStockBrExemption: v.stockBrSalesBrlMinor > STOCK_BR_EXEMPTION_MINOR,
      exceedsCryptoExemption: v.cryptoSalesBrlMinor > CRYPTO_EXEMPTION_MINOR,
    }));

  return {
    year: params.year,
    bensEDireitos,
    monthlyGains,
  };
}

export interface BudgetInputItem {
  id: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  limitMinor: bigint;
  rolloverEnabled: boolean;
  bucket: BudgetBucket;
  alertThresholdPct: number;
}

export function computeBudgetSummary(params: {
  budgets: BudgetInputItem[];
  expensesByCategory: Map<string, bigint>;
  prevMonthExpensesByCategory: Map<string, bigint>;
  monthlyIncomeMinor: bigint;
}) {
  let totalLimitMinor = 0n;
  let totalSpentMinor = 0n;
  let warningCount = 0;

  const bucketSpent: Record<BudgetBucket, bigint> = {
    needs: 0n,
    wants: 0n,
    savings: 0n,
  };

  const items = params.budgets.map((b) => {
    const prevSpent = params.prevMonthExpensesByCategory.get(b.categoryId) ?? 0n;
    const rolloverCarryMinor =
      b.rolloverEnabled && b.limitMinor > prevSpent ? b.limitMinor - prevSpent : 0n;
    const effectiveLimitMinor = b.limitMinor + rolloverCarryMinor;
    const spentMinor = params.expensesByCategory.get(b.categoryId) ?? 0n;
    const remainingMinor =
      effectiveLimitMinor > spentMinor ? effectiveLimitMinor - spentMinor : 0n;

    const percentUsed =
      effectiveLimitMinor > 0n
        ? Math.round((Number(spentMinor) / Number(effectiveLimitMinor)) * 100)
        : 0;

    let status: 'ok' | 'warning' | 'exceeded' = 'ok';
    if (percentUsed >= 100) {
      status = 'exceeded';
      warningCount += 1;
    } else if (percentUsed >= b.alertThresholdPct) {
      status = 'warning';
      warningCount += 1;
    }

    totalLimitMinor += effectiveLimitMinor;
    totalSpentMinor += spentMinor;
    bucketSpent[b.bucket] += spentMinor;

    return {
      ...b,
      rolloverCarryMinor,
      effectiveLimitMinor,
      spentMinor,
      remainingMinor,
      percentUsed,
      status,
    };
  });

  const income = params.monthlyIncomeMinor;
  const toPct = (v: bigint) =>
    income > 0n ? Number(((Number(v) / Number(income)) * 100).toFixed(1)) : 0;

  return {
    totalLimitMinor,
    totalSpentMinor,
    warningCount,
    items: items.sort((a, b) => b.percentUsed - a.percentUsed),
    rule503020: {
      incomeMinor: income,
      needs: { actualMinor: bucketSpent.needs, actualPct: toPct(bucketSpent.needs), targetPct: 50 },
      wants: { actualMinor: bucketSpent.wants, actualPct: toPct(bucketSpent.wants), targetPct: 30 },
      savings: {
        actualMinor: income > totalSpentMinor ? income - totalSpentMinor : 0n,
        actualPct: toPct(income > totalSpentMinor ? income - totalSpentMinor : 0n),
        targetPct: 20,
      },
    },
  };
}

export function computeGoalProjection(params: {
  currentAmountMinor: bigint;
  targetAmountMinor: bigint;
  targetDate: string | null;
  monthlyContributionMinor: bigint | null;
  today: string;
}) {
  const target = params.targetAmountMinor;
  const current = params.currentAmountMinor;
  const remainingMinor = target > current ? target - current : 0n;
  const progressPct =
    target > 0n ? Math.min(100, Number(((Number(current) / Number(target)) * 100).toFixed(1))) : 0;

  let requiredMonthlyMinor: bigint | null = null;
  let onTrack: boolean | null = null;

  if (params.targetDate && remainingMinor > 0n) {
    const startMs = Date.parse(`${params.today}T00:00:00Z`);
    const endMs = Date.parse(`${params.targetDate}T00:00:00Z`);
    const monthsLeft = Math.max(1, Math.ceil((endMs - startMs) / (30.4375 * 86_400_000)));
    requiredMonthlyMinor = BigInt(Math.ceil(Number(remainingMinor) / monthsLeft));
    if (params.monthlyContributionMinor !== null && params.monthlyContributionMinor > 0n) {
      onTrack = params.monthlyContributionMinor >= requiredMonthlyMinor;
    }
  } else if (remainingMinor === 0n) {
    onTrack = true;
  }

  let projectedCompletionDate: string | null = null;
  if (remainingMinor === 0n) {
    projectedCompletionDate = params.today;
  } else if (params.monthlyContributionMinor && params.monthlyContributionMinor > 0n) {
    const monthsNeeded = Math.ceil(
      Number(remainingMinor) / Number(params.monthlyContributionMinor),
    );
    const d = new Date(`${params.today}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + Math.min(600, monthsNeeded));
    projectedCompletionDate = d.toISOString().slice(0, 10);
  }

  return {
    progressPct,
    remainingMinor,
    requiredMonthlyMinor,
    projectedCompletionDate,
    onTrack,
  };
}
