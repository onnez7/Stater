import type { Currency, DashboardWidgetConfig } from '@upside/validators';
import { addDaysIso } from './cards';
import { formatMoney } from './money';

export const DEFAULT_DASHBOARD_LAYOUT: DashboardWidgetConfig[] = [
  { id: 'net_worth', visible: true, span: 'full', order: 0 },
  { id: 'monthly_flow', visible: true, span: 'full', order: 1 },
  { id: 'subscriptions_budgets', visible: true, span: 'half', order: 2 },
  { id: 'investments_crypto', visible: true, span: 'half', order: 3 },
  { id: 'category_spending', visible: true, span: 'half', order: 4 },
  { id: 'recent_transactions', visible: true, span: 'half', order: 5 },
];

export interface SankeyNode {
  id: string;
  label: string;
  column: 0 | 1 | 2;
  amountMinor: bigint;
  color: string;
}

export interface SankeyLink {
  from: string;
  to: string;
  amountMinor: bigint;
  color: string;
}

export function computeSankeyFlow(input: {
  incomeMinor: bigint;
  expensesByCategory: Array<{ categoryName: string; color: string; amountMinor: bigint }>;
}) {
  const expenseMinor = input.expensesByCategory.reduce((acc, c) => acc + c.amountMinor, 0n);
  const savingsMinor = input.incomeMinor > expenseMinor ? input.incomeMinor - expenseMinor : 0n;
  const deficitMinor = expenseMinor > input.incomeMinor ? expenseMinor - input.incomeMinor : 0n;
  const totalFlowMinor = input.incomeMinor > expenseMinor ? input.incomeMinor : expenseMinor;

  const nodes: SankeyNode[] = [];
  const links: SankeyLink[] = [];

  if (input.incomeMinor > 0n) {
    nodes.push({
      id: 'in:income',
      label: 'Receitas do período',
      column: 0,
      amountMinor: input.incomeMinor,
      color: '#2BD97C',
    });
    links.push({
      from: 'in:income',
      to: 'hub:budget',
      amountMinor: input.incomeMinor,
      color: '#2BD97C',
    });
  }

  if (deficitMinor > 0n) {
    nodes.push({
      id: 'in:reserve',
      label: 'Uso de reserva / crédito',
      column: 0,
      amountMinor: deficitMinor,
      color: '#F59E0B',
    });
    links.push({
      from: 'in:reserve',
      to: 'hub:budget',
      amountMinor: deficitMinor,
      color: '#F59E0B',
    });
  }

  nodes.push({
    id: 'hub:budget',
    label: 'Fluxo consolidado',
    column: 1,
    amountMinor: totalFlowMinor,
    color: '#FF6A1A',
  });

  const sorted = [...input.expensesByCategory].sort((a, b) =>
    Number(b.amountMinor - a.amountMinor),
  );
  const topCats = sorted.slice(0, 6);
  const restMinor = sorted.slice(6).reduce((acc, c) => acc + c.amountMinor, 0n);

  for (const cat of topCats) {
    if (cat.amountMinor <= 0n) continue;
    const nodeId = `out:${cat.categoryName}`;
    nodes.push({
      id: nodeId,
      label: cat.categoryName,
      column: 2,
      amountMinor: cat.amountMinor,
      color: cat.color || '#FF6A1A',
    });
    links.push({
      from: 'hub:budget',
      to: nodeId,
      amountMinor: cat.amountMinor,
      color: cat.color || '#FF6A1A',
    });
  }

  if (restMinor > 0n) {
    nodes.push({
      id: 'out:others',
      label: 'Outras categorias',
      column: 2,
      amountMinor: restMinor,
      color: '#71717A',
    });
    links.push({
      from: 'hub:budget',
      to: 'out:others',
      amountMinor: restMinor,
      color: '#71717A',
    });
  }

  if (savingsMinor > 0n) {
    nodes.push({
      id: 'out:savings',
      label: 'Sobras / Economia',
      column: 2,
      amountMinor: savingsMinor,
      color: '#10B981',
    });
    links.push({
      from: 'hub:budget',
      to: 'out:savings',
      amountMinor: savingsMinor,
      color: '#10B981',
    });
  }

  return {
    totalFlowMinor,
    incomeMinor: input.incomeMinor,
    expenseMinor,
    savingsMinor,
    deficitMinor,
    nodes,
    links,
  };
}

export function computeCategoryMonthPivot(input: {
  months: string[];
  transactions: Array<{
    date: string;
    categoryName: string;
    color?: string;
    amountMinor: bigint;
  }>;
}) {
  const monthSet = new Set(input.months);
  const rowMap = new Map<
    string,
    { categoryName: string; color: string; byMonth: Map<string, bigint>; totalMinor: bigint }
  >();
  const colTotals = new Map<string, bigint>();
  for (const m of input.months) colTotals.set(m, 0n);

  let grandTotalMinor = 0n;

  for (const tx of input.transactions) {
    const ym = tx.date.slice(0, 7);
    if (!monthSet.has(ym)) continue;
    const abs = tx.amountMinor < 0n ? -tx.amountMinor : tx.amountMinor;
    if (abs === 0n) continue;

    const existing = rowMap.get(tx.categoryName) ?? {
      categoryName: tx.categoryName,
      color: tx.color ?? '#FF6A1A',
      byMonth: new Map<string, bigint>(),
      totalMinor: 0n,
    };
    existing.byMonth.set(ym, (existing.byMonth.get(ym) ?? 0n) + abs);
    existing.totalMinor += abs;
    rowMap.set(tx.categoryName, existing);

    colTotals.set(ym, (colTotals.get(ym) ?? 0n) + abs);
    grandTotalMinor += abs;
  }

  const monthCount = BigInt(Math.max(1, input.months.length));
  const rows = Array.from(rowMap.values())
    .sort((a, b) => Number(b.totalMinor - a.totalMinor))
    .map((r) => ({
      categoryName: r.categoryName,
      color: r.color,
      monthValuesMinor: input.months.map((m) => r.byMonth.get(m) ?? 0n),
      totalMinor: r.totalMinor,
      monthlyAverageMinor: r.totalMinor / monthCount,
    }));

  return {
    months: input.months,
    rows,
    columnTotalsMinor: input.months.map((m) => colTotals.get(m) ?? 0n),
    grandTotalMinor,
  };
}

export function computeTreemapBreakdown(
  expensesByCategory: Array<{ categoryName: string; color: string; amountMinor: bigint }>,
) {
  const positive = expensesByCategory
    .filter((c) => c.amountMinor > 0n)
    .sort((a, b) => Number(b.amountMinor - a.amountMinor));
  const total = positive.reduce((acc, c) => acc + c.amountMinor, 0n);

  return positive.map((c) => ({
    categoryName: c.categoryName,
    color: c.color || '#FF6A1A',
    amountMinor: c.amountMinor,
    sharePct:
      total > 0n ? Number(((Number(c.amountMinor) / Number(total)) * 100).toFixed(1)) : 0,
  }));
}

export function computeSpendingHeatmap(input: {
  endDateIso: string;
  days: number;
  dailyExpensesMinor: Map<string, bigint>;
}) {
  const days = Math.min(180, Math.max(7, input.days));
  const startIso = addDaysIso(input.endDateIso, -(days - 1));

  const cells: Array<{ date: string; amountMinor: bigint }> = [];
  let maxMinor = 0n;
  for (let i = 0; i < days; i += 1) {
    const date = addDaysIso(startIso, i);
    const amountMinor = input.dailyExpensesMinor.get(date) ?? 0n;
    if (amountMinor > maxMinor) maxMinor = amountMinor;
    cells.push({ date, amountMinor });
  }

  return cells.map((cell) => {
    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (cell.amountMinor > 0n && maxMinor > 0n) {
      const ratio = Number(cell.amountMinor) / Number(maxMinor);
      if (ratio >= 0.75) level = 4;
      else if (ratio >= 0.5) level = 3;
      else if (ratio >= 0.25) level = 2;
      else level = 1;
    }
    return {
      date: cell.date,
      amountMinor: cell.amountMinor,
      level,
    };
  });
}

export function computeScenarioProjection(input: {
  initialAmountMinor: bigint;
  monthlyContributionMinor: bigint;
  cancelledSubscriptionMonthlyMinor: bigint;
  extraSavingsMinor: bigint;
  annualReturnPct: number;
  months: number;
}) {
  const months = Math.min(360, Math.max(1, input.months));
  const monthlyRate =
    input.annualReturnPct > 0
      ? Math.pow(1 + input.annualReturnPct / 100, 1 / 12) - 1
      : 0;

  let base = Number(input.initialAmountMinor);
  let scen = Number(input.initialAmountMinor);
  const baseContrib = Number(input.monthlyContributionMinor);
  const scenContrib =
    baseContrib +
    Number(input.cancelledSubscriptionMonthlyMinor) +
    Number(input.extraSavingsMinor);

  const points: Array<{
    month: number;
    baselineMinor: bigint;
    scenarioMinor: bigint;
    deltaMinor: bigint;
  }> = [
    {
      month: 0,
      baselineMinor: input.initialAmountMinor,
      scenarioMinor: input.initialAmountMinor,
      deltaMinor: 0n,
    },
  ];

  for (let m = 1; m <= months; m += 1) {
    base = base * (1 + monthlyRate) + baseContrib;
    scen = scen * (1 + monthlyRate) + scenContrib;

    const bMinor = BigInt(Math.round(base));
    const sMinor = BigInt(Math.round(scen));
    points.push({
      month: m,
      baselineMinor: bMinor,
      scenarioMinor: sMinor,
      deltaMinor: sMinor - bMinor,
    });
  }

  const last = points[points.length - 1]!;
  const totalContributedMinor =
    input.initialAmountMinor + BigInt(Math.round(scenContrib * months));
  const totalYieldMinor =
    last.scenarioMinor > totalContributedMinor
      ? last.scenarioMinor - totalContributedMinor
      : 0n;

  return {
    baselineFinalMinor: last.baselineMinor,
    scenarioFinalMinor: last.scenarioMinor,
    deltaMinor: last.deltaMinor,
    totalContributedMinor,
    totalYieldMinor,
    points,
  };
}

function escapeCsvCell(value: string): string {
  if (/[;"\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function buildAccountantCsv(input: {
  spaceName: string;
  cnpj?: string | null;
  currency: Currency;
  dateFrom: string;
  dateTo: string;
  incomeMinor: bigint;
  expenseMinor: bigint;
  netWorthMinor: bigint;
  byCategory: Array<{ categoryName: string; kind: string; amountMinor: bigint }>;
  transactions: Array<{
    date: string;
    description: string;
    accountName: string;
    categoryName: string;
    kind: string;
    amountMinor: bigint;
    currency: Currency;
  }>;
}): string {
  const lines: string[] = [
    '\uFEFF# Relatório Contábil Upside',
    `Espaço;${escapeCsvCell(input.spaceName)}`,
    `CNPJ;${escapeCsvCell(input.cnpj || 'Não informado')}`,
    `Período;${input.dateFrom} a ${input.dateTo}`,
    `Moeda Base;${input.currency}`,
    `Receitas;${formatMoney(input.incomeMinor, input.currency)}`,
    `Despesas;${formatMoney(input.expenseMinor, input.currency)}`,
    `Resultado Líquido;${formatMoney(input.incomeMinor - input.expenseMinor, input.currency)}`,
    `Patrimônio Líquido;${formatMoney(input.netWorthMinor, input.currency)}`,
    '',
    'RESUMO POR CATEGORIA',
    'Categoria;Tipo;Total',
    ...input.byCategory.map((c) =>
      [
        escapeCsvCell(c.categoryName),
        escapeCsvCell(c.kind),
        escapeCsvCell(formatMoney(c.amountMinor, input.currency)),
      ].join(';'),
    ),
    '',
    'LANÇAMENTOS DETALHADOS',
    'Data;Descrição;Conta;Categoria;Tipo;Valor',
    ...input.transactions.map((t) =>
      [
        t.date,
        escapeCsvCell(t.description),
        escapeCsvCell(t.accountName),
        escapeCsvCell(t.categoryName),
        t.kind,
        escapeCsvCell(formatMoney(t.amountMinor, t.currency)),
      ].join(';'),
    ),
  ];

  return lines.join('\r\n');
}

export interface YearInReviewInput {
  year: number;
  currency: Currency;
  transactions: Array<{
    date: string;
    description: string;
    merchantName?: string | null;
    categoryName: string;
    categoryColor?: string;
    categoryIcon?: string;
    kind: 'income' | 'expense' | 'transfer';
    amountMinor: bigint;
  }>;
  activeSubscriptionsAnnualMinor: bigint;
  activeSubscriptionsCount: number;
  netWorthMinor: bigint;
}

export interface YearInReviewResult {
  year: number;
  currency: Currency;
  totalIncomeMinor: bigint;
  totalExpenseMinor: bigint;
  netSavingsMinor: bigint;
  savingsRatePct: number;
  transactionsCount: number;
  netWorthMinor: bigint;
  activeSubscriptionsAnnualMinor: bigint;
  activeSubscriptionsCount: number;
  bestSavingMonth: { month: string; netMinor: bigint } | null;
  highestSpendMonth: { month: string; expenseMinor: bigint } | null;
  biggestExpense: {
    date: string;
    description: string;
    categoryName: string;
    amountMinor: bigint;
  } | null;
  monthlySeries: Array<{
    month: string;
    incomeMinor: bigint;
    expenseMinor: bigint;
    netMinor: bigint;
  }>;
  topCategories: Array<{
    categoryName: string;
    color: string;
    icon: string;
    amountMinor: bigint;
    sharePct: number;
  }>;
  topMerchants: Array<{
    merchant: string;
    count: number;
    amountMinor: bigint;
  }>;
}

export function computeYearInReview(input: YearInReviewInput): YearInReviewResult {
  const yearPrefix = `${input.year}-`;
  const months = Array.from(
    { length: 12 },
    (_, i) => `${input.year}-${String(i + 1).padStart(2, '0')}`,
  );
  const monthMap = new Map<string, { incomeMinor: bigint; expenseMinor: bigint }>();
  for (const m of months) {
    monthMap.set(m, { incomeMinor: 0n, expenseMinor: 0n });
  }

  let totalIncomeMinor = 0n;
  let totalExpenseMinor = 0n;
  let transactionsCount = 0;

  const catMap = new Map<
    string,
    { categoryName: string; color: string; icon: string; amountMinor: bigint }
  >();
  const merchantMap = new Map<string, { merchant: string; count: number; amountMinor: bigint }>();
  let biggestExpense: YearInReviewResult['biggestExpense'] = null;

  for (const tx of input.transactions) {
    if (!tx.date.startsWith(yearPrefix) || tx.kind === 'transfer') continue;
    const ym = tx.date.slice(0, 7);
    const bucket = monthMap.get(ym);
    if (!bucket) continue;
    transactionsCount += 1;

    if (tx.kind === 'income' || tx.amountMinor > 0n) {
      const abs = tx.amountMinor > 0n ? tx.amountMinor : -tx.amountMinor;
      totalIncomeMinor += abs;
      bucket.incomeMinor += abs;
    } else {
      const abs = tx.amountMinor < 0n ? -tx.amountMinor : tx.amountMinor;
      totalExpenseMinor += abs;
      bucket.expenseMinor += abs;

      const catEntry = catMap.get(tx.categoryName) ?? {
        categoryName: tx.categoryName,
        color: tx.categoryColor || '#F26B21',
        icon: tx.categoryIcon || 'IconTag',
        amountMinor: 0n,
      };
      catEntry.amountMinor += abs;
      catMap.set(tx.categoryName, catEntry);

      const merchantLabel = (tx.merchantName || tx.description || 'Outros').trim();
      const mKey = merchantLabel.toLowerCase();
      const mEntry = merchantMap.get(mKey) ?? {
        merchant: merchantLabel,
        count: 0,
        amountMinor: 0n,
      };
      mEntry.count += 1;
      mEntry.amountMinor += abs;
      merchantMap.set(mKey, mEntry);

      if (!biggestExpense || abs > biggestExpense.amountMinor) {
        biggestExpense = {
          date: tx.date,
          description: tx.description,
          categoryName: tx.categoryName,
          amountMinor: abs,
        };
      }
    }
  }

  const netSavingsMinor = totalIncomeMinor - totalExpenseMinor;
  const savingsRatePct =
    totalIncomeMinor > 0n
      ? Number(((Number(netSavingsMinor) / Number(totalIncomeMinor)) * 100).toFixed(1))
      : 0;

  const monthlySeries = months.map((m) => {
    const b = monthMap.get(m)!;
    return {
      month: m,
      incomeMinor: b.incomeMinor,
      expenseMinor: b.expenseMinor,
      netMinor: b.incomeMinor - b.expenseMinor,
    };
  });

  let bestSavingMonth: YearInReviewResult['bestSavingMonth'] = null;
  let highestSpendMonth: YearInReviewResult['highestSpendMonth'] = null;
  for (const row of monthlySeries) {
    if (row.incomeMinor > 0n || row.expenseMinor > 0n) {
      if (!bestSavingMonth || row.netMinor > bestSavingMonth.netMinor) {
        bestSavingMonth = { month: row.month, netMinor: row.netMinor };
      }
      if (
        row.expenseMinor > 0n &&
        (!highestSpendMonth || row.expenseMinor > highestSpendMonth.expenseMinor)
      ) {
        highestSpendMonth = { month: row.month, expenseMinor: row.expenseMinor };
      }
    }
  }

  const topCategories = Array.from(catMap.values())
    .sort((a, b) => (b.amountMinor > a.amountMinor ? 1 : b.amountMinor < a.amountMinor ? -1 : 0))
    .slice(0, 5)
    .map((c) => ({
      ...c,
      sharePct:
        totalExpenseMinor > 0n
          ? Number(((Number(c.amountMinor) / Number(totalExpenseMinor)) * 100).toFixed(1))
          : 0,
    }));

  const topMerchants = Array.from(merchantMap.values())
    .sort((a, b) => (b.amountMinor > a.amountMinor ? 1 : b.amountMinor < a.amountMinor ? -1 : 0))
    .slice(0, 5);

  return {
    year: input.year,
    currency: input.currency,
    totalIncomeMinor,
    totalExpenseMinor,
    netSavingsMinor,
    savingsRatePct,
    transactionsCount,
    netWorthMinor: input.netWorthMinor,
    activeSubscriptionsAnnualMinor: input.activeSubscriptionsAnnualMinor,
    activeSubscriptionsCount: input.activeSubscriptionsCount,
    bestSavingMonth,
    highestSpendMonth,
    biggestExpense,
    monthlySeries,
    topCategories,
    topMerchants,
  };
}
