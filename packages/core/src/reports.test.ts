import { describe, expect, it } from 'vitest';
import {
  buildAccountantCsv,
  computeCategoryMonthPivot,
  computeSankeyFlow,
  computeScenarioProjection,
  computeSpendingHeatmap,
  computeTreemapBreakdown,
  computeYearInReview,
} from './reports';

describe('Fase 6 reports & scenario engine', () => {
  it('computes Sankey flow with savings or deficit nodes', () => {
    const flow = computeSankeyFlow({
      incomeMinor: 1_000_000n,
      expensesByCategory: [
        { categoryName: 'Moradia', color: '#FF6A1A', amountMinor: 400_000n },
        { categoryName: 'Mercado', color: '#2B6BFF', amountMinor: 250_000n },
      ],
    });
    expect(flow.totalFlowMinor).toBe(1_000_000n);
    expect(flow.savingsMinor).toBe(350_000n);
    expect(flow.deficitMinor).toBe(0n);
    expect(flow.nodes.some((n) => n.id === 'out:savings')).toBe(true);
    expect(flow.links.length).toBe(4);
  });

  it('builds category x month pivot totals and column sums accurately', () => {
    const pivot = computeCategoryMonthPivot({
      months: ['2026-10', '2026-11', '2026-12'],
      transactions: [
        { date: '2026-10-05', categoryName: 'Mercado', amountMinor: -12_000n },
        { date: '2026-11-10', categoryName: 'Mercado', amountMinor: -18_000n },
        { date: '2026-12-01', categoryName: 'Transporte', amountMinor: -9_000n },
      ],
    });

    expect(pivot.grandTotalMinor).toBe(39_000n);
    expect(pivot.columnTotalsMinor).toEqual([12_000n, 18_000n, 9_000n]);
    expect(pivot.rows[0]?.categoryName).toBe('Mercado');
    expect(pivot.rows[0]?.totalMinor).toBe(30_000n);
    expect(pivot.rows[0]?.monthlyAverageMinor).toBe(10_000n);
  });

  it('computes treemap proportional shares summing near 100%', () => {
    const treemap = computeTreemapBreakdown([
      { categoryName: 'Casa', color: '#FF6A1A', amountMinor: 600n },
      { categoryName: 'Lazer', color: '#2B6BFF', amountMinor: 400n },
    ]);
    expect(treemap[0]?.sharePct).toBe(60);
    expect(treemap[1]?.sharePct).toBe(40);
  });

  it('assigns intensity levels 0..4 in spending heatmap', () => {
    const map = new Map<string, bigint>([
      ['2026-12-10', 2_000n],
      ['2026-12-13', 10_000n],
    ]);
    const cells = computeSpendingHeatmap({
      endDateIso: '2026-12-13',
      days: 7,
      dailyExpensesMinor: map,
    });
    expect(cells).toHaveLength(7);
    expect(cells.find((c) => c.date === '2026-12-10')?.level).toBe(1);
    expect(cells.find((c) => c.date === '2026-12-13')?.level).toBe(4);
    expect(cells.find((c) => c.date === '2026-12-12')?.level).toBe(0);
  });

  it('projects compound growth delta from cancelled subscriptions + extra savings', () => {
    const proj = computeScenarioProjection({
      initialAmountMinor: 1_000_000n,
      monthlyContributionMinor: 100_000n,
      cancelledSubscriptionMonthlyMinor: 20_000n,
      extraSavingsMinor: 30_000n,
      annualReturnPct: 12,
      months: 24,
    });

    expect(proj.points).toHaveLength(25);
    expect(proj.scenarioFinalMinor).toBeGreaterThan(proj.baselineFinalMinor);
    expect(proj.deltaMinor).toBeGreaterThan(24n * 50_000n);
    expect(proj.totalYieldMinor).toBeGreaterThan(0n);
  });

  it('generates UTF-8 BOM accountant CSV with CNPJ and transactions', () => {
    const csv = buildAccountantCsv({
      spaceName: 'Minha Empresa LTDA',
      cnpj: '12.345.678/0001-99',
      currency: 'BRL',
      dateFrom: '2026-12-01',
      dateTo: '2026-12-31',
      incomeMinor: 1_500_000n,
      expenseMinor: 400_000n,
      netWorthMinor: 2_500_000n,
      byCategory: [{ categoryName: 'Serviços', kind: 'income', amountMinor: 1_500_000n }],
      transactions: [
        {
          date: '2026-12-10',
          description: 'Nota Fiscal 101',
          accountName: 'Banco Inter PJ',
          categoryName: 'Serviços',
          kind: 'income',
          amountMinor: 1_500_000n,
          currency: 'BRL',
        },
      ],
    });

    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('12.345.678/0001-99');
    expect(csv).toContain('Nota Fiscal 101');
  });

  it('computes year in review totals, top categories, merchants and best month', () => {
    const review = computeYearInReview({
      year: 2026,
      currency: 'BRL',
      netWorthMinor: 5_000_000n,
      activeSubscriptionsAnnualMinor: 120_000n,
      activeSubscriptionsCount: 3,
      transactions: [
        {
          date: '2026-01-05',
          description: 'Salário Jan',
          categoryName: 'Salário',
          kind: 'income',
          amountMinor: 1_000_000n,
        },
        {
          date: '2026-01-12',
          description: 'Supermercado X',
          merchantName: 'Supermercado X',
          categoryName: 'Mercado',
          categoryColor: '#F26B21',
          kind: 'expense',
          amountMinor: -200_000n,
        },
        {
          date: '2026-02-10',
          description: 'Passagem Aérea',
          merchantName: 'Latam',
          categoryName: 'Viagem',
          categoryColor: '#2F7BE0',
          kind: 'expense',
          amountMinor: -350_000n,
        },
        {
          date: '2025-12-20',
          description: 'Ano anterior ignorado',
          categoryName: 'Outros',
          kind: 'expense',
          amountMinor: -900_000n,
        },
      ],
    });

    expect(review.totalIncomeMinor).toBe(1_000_000n);
    expect(review.totalExpenseMinor).toBe(550_000n);
    expect(review.netSavingsMinor).toBe(450_000n);
    expect(review.savingsRatePct).toBe(45);
    expect(review.transactionsCount).toBe(3);
    expect(review.bestSavingMonth?.month).toBe('2026-01');
    expect(review.highestSpendMonth?.month).toBe('2026-02');
    expect(review.biggestExpense?.description).toBe('Passagem Aérea');
    expect(review.topCategories[0]?.categoryName).toBe('Viagem');
    expect(review.topMerchants[0]?.merchant).toBe('Latam');
  });
});
