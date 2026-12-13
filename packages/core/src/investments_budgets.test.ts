import { describe, expect, it } from 'vitest';
import {
  computeBudgetSummary,
  computeGoalProjection,
  computePortfolioAnalytics,
  computeTaxReportSummary,
  computeWeightedAverageCost,
} from './investments_budgets';

describe('Fase 4 core analytics (investments, IR, budgets, goals)', () => {
  it('computes weighted average cost and realized gain across buys and partial sell', () => {
    const res = computeWeightedAverageCost([
      { type: 'buy', date: '2026-01-10', quantity: 100, unitPriceMinor: 3000n, feeMinor: 0n },
      { type: 'buy', date: '2026-02-10', quantity: 100, unitPriceMinor: 4000n, feeMinor: 0n },
      { type: 'sell', date: '2026-03-10', quantity: 50, unitPriceMinor: 4500n, feeMinor: 0n },
    ]);
    expect(res.quantity).toBe(150);
    expect(res.averagePriceMinor).toBe(3500n);
    expect(res.costBasisMinor).toBe(525000n);
    // Sold 50 at R$45 when avg cost was R$35 => gain R$500 (50000n)
    expect(res.realizedGainMinor).toBe(50000n);
    expect(res.lastSaleGainMinor).toBe(50000n);
  });

  it('computes multi-currency portfolio allocation and benchmarks', () => {
    const analytics = computePortfolioAnalytics({
      spaceCurrency: 'BRL',
      ratesToBrl: { USD: 5.0, BRL: 1 },
      dividends12mMinor: 12000n,
      positions: [
        {
          id: 'p1',
          ticker: 'PETR4',
          name: 'Petrobras PN',
          assetClass: 'stock_br',
          currency: 'BRL',
          country: 'BR',
          quantity: 100,
          averagePriceMinor: 3000n,
          currentPriceMinor: 3600n,
          currentValueMinor: 360000n,
        },
        {
          id: 'p2',
          ticker: 'BTC',
          name: 'Bitcoin',
          assetClass: 'crypto',
          currency: 'USD',
          country: 'GLOBAL',
          quantity: 0.01,
          averagePriceMinor: 5000000n,
          currentPriceMinor: 6000000n,
          currentValueMinor: 60000n, // $600 => R$ 3.000
        },
      ],
    });

    expect(analytics.totalValueMinor).toBe(660000n);
    expect(analytics.cryptoTotalMinor).toBe(300000n);
    expect(analytics.equityTotalMinor).toBe(360000n);
    expect(analytics.benchmarks.some((b) => b.key === 'cdi')).toBe(true);
  });

  it('flags B3 R$20k and Crypto R$35k monthly IR exemptions', () => {
    const report = computeTaxReportSummary({
      year: 2026,
      ratesToBrl: { BRL: 1 },
      positions: [],
      transactions: [
        {
          positionId: 'p1',
          assetClass: 'stock_br',
          type: 'sell',
          date: '2026-05-15',
          totalMinor: 2500000n, // R$ 25.000 > R$ 20k
          realizedGainMinor: 300000n,
          currency: 'BRL',
        },
        {
          positionId: 'p2',
          assetClass: 'crypto',
          type: 'sell',
          date: '2026-05-20',
          totalMinor: 1000000n, // R$ 10.000 <= R$ 35k
          realizedGainMinor: 100000n,
          currency: 'BRL',
        },
      ],
    });

    expect(report.monthlyGains).toHaveLength(1);
    expect(report.monthlyGains[0]!.exceedsStockBrExemption).toBe(true);
    expect(report.monthlyGains[0]!.exceedsCryptoExemption).toBe(false);
  });

  it('computes budget rollover, 80% warning alert, and 50/30/20 rule', () => {
    const summary = computeBudgetSummary({
      monthlyIncomeMinor: 1000000n,
      expensesByCategory: new Map([['cat-food', 90000n]]),
      prevMonthExpensesByCategory: new Map([['cat-food', 80000n]]),
      budgets: [
        {
          id: 'b1',
          categoryId: 'cat-food',
          categoryName: 'Alimentação',
          categoryColor: '#FF6A1A',
          limitMinor: 100000n,
          rolloverEnabled: true, // +20000n carry => 120000n effective
          bucket: 'needs',
          alertThresholdPct: 70,
        },
      ],
    });

    expect(summary.items[0]!.effectiveLimitMinor).toBe(120000n);
    expect(summary.items[0]!.percentUsed).toBe(75);
    expect(summary.items[0]!.status).toBe('warning');
    expect(summary.warningCount).toBe(1);
    expect(summary.rule503020.needs.actualPct).toBe(9);
  });

  it('computes savings goal progress and projection date', () => {
    const proj = computeGoalProjection({
      currentAmountMinor: 500000n,
      targetAmountMinor: 1000000n,
      targetDate: '2027-06-13',
      monthlyContributionMinor: 100000n,
      today: '2026-12-13',
    });
    expect(proj.progressPct).toBe(50);
    expect(proj.remainingMinor).toBe(500000n);
    expect(proj.requiredMonthlyMinor).toBe(83334n);
    expect(proj.onTrack).toBe(true);
    expect(proj.projectedCompletionDate).toBe('2027-05-13');
  });
});
