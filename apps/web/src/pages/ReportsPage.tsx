import { Badge } from '@/components/ui/badge';
import { FormInput } from '@/components/ui/form-input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useTRPC } from '@upside/api-client';
import { toMinorUnits } from '@upside/core';
import { useFormatMoney } from '@upside/shared-hooks';
import type { Currency } from '@upside/validators';
import { useQuery } from '@tanstack/react-query';
import { IconSparkles } from '@tabler/icons-react';
import {
  Building2,
  Calculator,
  Download,
  FileSpreadsheet,
  Flame,
  GitBranch,
  Layers,
  PieChart,
  Printer,
  Table2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { CategoryIcon } from '../components/ui/CategoryIconPicker';


type ReportTab = 'flow' | 'pivot' | 'compare' | 'scenarios' | 'accountant' | 'retrospective';

function SankeySvgChart({
  sankey,
  currency,
  formatMoney,
}: {
  sankey: {
    totalFlowMinor: bigint;
    nodes: Array<{
      id: string;
      label: string;
      column: 0 | 1 | 2;
      amountMinor: bigint;
      color: string;
    }>;
    links: Array<{ from: string; to: string; amountMinor: bigint; color: string }>;
  };
  currency: Currency;
  formatMoney: (amountMinor: bigint, curr: Currency) => string;
}) {
  const col0 = sankey.nodes.filter((n) => n.column === 0);
  const col1 = sankey.nodes.filter((n) => n.column === 1);
  const col2 = sankey.nodes.filter((n) => n.column === 2);

  if (sankey.totalFlowMinor <= 0n || col2.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center text-xs text-[var(--Upside-text-muted)]">
        Lance receitas ou despesas no período para gerar o diagrama Sankey.
      </div>
    );
  }

  const width = 760;
  const height = Math.max(260, Math.max(col0.length, col2.length) * 44 + 40);
  const posMap = new Map<string, { x: number; y: number; h: number; color: string }>();

  function placeColumn(
    items: typeof col0,
    x: number,
  ) {
    const gap = 12;
    const usable = height - 40 - gap * Math.max(0, items.length - 1);
    let cursorY = 20;
    for (const item of items) {
      const share = Number(item.amountMinor) / Math.max(1, Number(sankey.totalFlowMinor));
      const h = Math.max(18, Math.round(share * usable));
      posMap.set(item.id, { x, y: cursorY, h, color: item.color });
      cursorY += h + gap;
    }
  }

  placeColumn(col0, 140);
  placeColumn(col1, 380);
  placeColumn(col2, 570);

  return (
    <div className="overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="min-w-[640px] w-full">
        {sankey.links.map((lk, idx) => {
          const from = posMap.get(lk.from);
          const to = posMap.get(lk.to);
          if (!from || !to) return null;
          const x1 = from.x + 14;
          const y1 = from.y + from.h / 2;
          const x2 = to.x;
          const y2 = to.y + to.h / 2;
          const cx = (x1 + x2) / 2;
          const strokeW = Math.max(3, Math.min(to.h, from.h) * 0.65);
          return (
            <path
              key={idx}
              d={`M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`}
              fill="none"
              stroke={lk.color}
              strokeOpacity={0.35}
              strokeWidth={strokeW}
            />
          );
        })}

        {sankey.nodes.map((node) => {
          const box = posMap.get(node.id);
          if (!box) return null;
          const isLeft = node.column === 0;
          const textX = isLeft ? box.x - 8 : box.x + 22;
          const anchor = isLeft ? 'end' : 'start';
          return (
            <g key={node.id}>
              <rect
                x={box.x}
                y={box.y}
                width={14}
                height={box.h}
                rx={4}
                fill={node.color}
              />
              <text
                x={textX}
                y={box.y + box.h / 2 - 2}
                textAnchor={anchor}
                fill="#FFFFFF"
                fontSize="11"
                fontWeight="600"
              >
                {node.label}
              </text>
              <text
                x={textX}
                y={box.y + box.h / 2 + 11}
                textAnchor={anchor}
                fill="#A1A1AA"
                fontSize="10"
              >
                {formatMoney(node.amountMinor, currency)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function ScenarioSvgChart({
  points,
  currency,
  formatMoney,
}: {
  points: Array<{ month: number; baselineMinor: bigint; scenarioMinor: bigint }>;
  currency: Currency;
  formatMoney: (amountMinor: bigint, curr: Currency) => string;
}) {
  if (points.length < 2) return null;
  const width = 620;
  const height = 180;
  const padX = 16;
  const padY = 16;

  const maxVal = Math.max(
    1,
    ...points.map((p) => Math.max(Number(p.baselineMinor), Number(p.scenarioMinor)) / 100),
  );
  const toX = (i: number) => padX + (i / (points.length - 1)) * (width - padX * 2);
  const toY = (valMinor: bigint) =>
    padY + (1 - Number(valMinor) / 100 / maxVal) * (height - padY * 2);

  const basePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.baselineMinor).toFixed(1)}`)
    .join(' ');
  const scenPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(i).toFixed(1)} ${toY(p.scenarioMinor).toFixed(1)}`)
    .join(' ');

  const last = points[points.length - 1]!;

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-48 w-full overflow-visible">
        <path d={basePath} fill="none" stroke="#71717A" strokeWidth="2" strokeDasharray="5 4" />
        <path d={scenPath} fill="none" stroke="#2BD97C" strokeWidth="3" />
      </svg>
      <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-[var(--Upside-text-secondary)]">
        <span>Mês 0</span>
        <span className="flex items-center gap-3">
          <span>
            <span className="mr-1 inline-block h-2 w-2 rounded-full bg-[#71717A]" />
            Atual: {formatMoney(last.baselineMinor, currency)}
          </span>
          <span className="text-[var(--status-success)]">
            <span className="mr-1 inline-block h-2 w-2 rounded-full bg-[#2BD97C]" />
            Cenário: {formatMoney(last.scenarioMinor, currency)}
          </span>
        </span>
      </div>
    </div>
  );
}

export function ReportsPage() {
  const trpc = useTRPC();
  const formatMoney = useFormatMoney();
  const [tab, setTab] = useState<ReportTab>('flow');
  const [months, setMonths] = useState(6);

  // Scenario controls
  const [initialAmount, setInitialAmount] = useState('10000');
  const [monthlyContrib, setMonthlyContrib] = useState('1000');
  const [extraSavings, setExtraSavings] = useState('300');
  const [annualReturnPct, setAnnualReturnPct] = useState('10.5');
  const [horizonMonths, setHorizonMonths] = useState('36');
  const [cancelledSubIds, setCancelledSubIds] = useState<string[]>([]);

  // Accountant period
  const today = new Date().toISOString().slice(0, 10);
  const [dateFrom, setDateFrom] = useState(`${today.slice(0, 7)}-01`);
  const [dateTo, setDateTo] = useState(today);
  const [reviewYear, setReviewYear] = useState(() => Number(today.slice(0, 4)));

  const advQuery = useQuery(trpc.reports.advanced.queryOptions({ months }));
  const compareQuery = useQuery(trpc.reports.compareSpaces.queryOptions({ months: 3 }));
  const accQuery = useQuery(trpc.reports.accountantExport.queryOptions({ dateFrom, dateTo }));
  const reviewQuery = useQuery(
    trpc.reports.yearInReview.queryOptions({ year: reviewYear }),
  );

  const baseCurr = (advQuery.data?.spaceCurrency ?? 'BRL') as Currency;

  // Fetch subscriptions once to calculate cancelled sum dynamically
  const subsBaseQuery = useQuery(trpc.reports.simulateScenario.queryOptions());
  const activeSubs = subsBaseQuery.data?.activeSubscriptions ?? [];
  const cancelledSubMonthlyMinor = useMemo(() => {
    return activeSubs
      .filter((s) => cancelledSubIds.includes(s.id))
      .reduce((acc, s) => acc + s.monthlyMinor, 0n);
  }, [activeSubs, cancelledSubIds]);

  const scenarioQuery = useQuery(
    trpc.reports.simulateScenario.queryOptions({
      initialAmountMinor: toMinorUnits(
        Number.parseFloat(initialAmount.replace(',', '.')) || 0,
        baseCurr,
      ).toString(),
      monthlyContributionMinor: toMinorUnits(
        Number.parseFloat(monthlyContrib.replace(',', '.')) || 0,
        baseCurr,
      ).toString(),
      cancelledSubscriptionMonthlyMinor: cancelledSubMonthlyMinor.toString(),
      extraSavingsMinor: toMinorUnits(
        Number.parseFloat(extraSavings.replace(',', '.')) || 0,
        baseCurr,
      ).toString(),
      annualReturnPct: Math.min(100, Math.max(0, Number.parseFloat(annualReturnPct.replace(',', '.')) || 0)),
      months: Math.min(360, Math.max(1, Number.parseInt(horizonMonths, 10) || 36)),
    }),
  );

  function toggleCancelSub(id: string) {
    setCancelledSubIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function downloadCsv() {
    const csv = accQuery.data?.csvContent;
    if (!csv) return;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Upside-contabil-${dateFrom}-a-${dateTo}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const adv = advQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Relatórios & Planejamento</h1>
          <p className="mt-1 text-sm text-[var(--Upside-text-secondary)]">
            Sankey, tabela dinâmica, comparação Pessoal × Empresa, cenários e exportação contábil.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={months}
            onChange={(e) => setMonths(Number(e.target.value))}
            className="rounded-full border border-border bg-card px-3.5 py-2 text-xs text-foreground"
          >
            <option value={3}>Últimos 3 meses</option>
            <option value={6}>Últimos 6 meses</option>
            <option value={12}>Últimos 12 meses</option>
          </select>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 print:hidden">
        {(
          [
            { key: 'flow', label: 'Fluxo & Mapas', icon: GitBranch },
            { key: 'pivot', label: 'Tabela Dinâmica', icon: Table2 },
            { key: 'compare', label: 'Comparar Espaços', icon: Layers },
            { key: 'scenarios', label: 'Planejamento & Cenários', icon: Calculator },
            { key: 'accountant', label: 'Contador & Exportação', icon: FileSpreadsheet },
            { key: 'retrospective', label: 'Retrospectiva', icon: IconSparkles },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-sm transition ${
                active
                  ? 'border-transparent bg-[var(--action-primary)] font-medium text-[var(--text-on-accent)]'
                  : 'border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)]'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'flow' && adv ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <Card className="p-5">
              <div className="text-xs text-[var(--Upside-text-muted)]">Receitas ({months}m)</div>
              <div className="tabular-nums mt-1 text-xl font-semibold text-[var(--status-success)]">
                {formatMoney(adv.incomeTotalMinor, baseCurr)}
              </div>
            </Card>
            <Card className="p-5">
              <div className="text-xs text-[var(--Upside-text-muted)]">Despesas ({months}m)</div>
              <div className="tabular-nums mt-1 text-xl font-semibold text-[#FF8A98]">
                {formatMoney(adv.expenseTotalMinor, baseCurr)}
              </div>
            </Card>
            <Card className="p-5">
              <div className="text-xs text-[var(--Upside-text-muted)]">Saldo líquido</div>
              <div className="tabular-nums mt-1 text-xl font-semibold">
                {formatMoney(adv.netSavingsMinor, baseCurr)}
              </div>
            </Card>
            <Card className="p-5">
              <div className="text-xs text-[var(--Upside-text-muted)]">Taxa de poupança</div>
              <div className="tabular-nums mt-1 text-xl font-semibold text-[#FF8E52]">
                {adv.savingsRatePct}%
              </div>
            </Card>
          </div>

          <Card className="p-5 sm:p-6">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <GitBranch className="h-4 w-4 text-[var(--text-accent)]" />
                Diagrama Sankey do fluxo de dinheiro
              </div>
              <Badge variant="accent">Entradas -&gt; Categorias & Sobras</Badge>
            </div>
            <SankeySvgChart sankey={adv.sankey} currency={baseCurr} formatMoney={formatMoney} />
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
                <PieChart className="h-4 w-4 text-[var(--text-accent)]" />
                Treemap de gastos por categoria
              </div>
              {adv.treemap.length === 0 ? (
                <p className="text-xs text-[var(--Upside-text-muted)]">Sem despesas no período.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {adv.treemap.map((block) => (
                    <div
                      key={block.categoryName}
                      className="min-w-[130px] rounded-2xl border border-border p-3"
                      style={{
                        flexGrow: Math.max(1, Math.round(block.sharePct)),
                        background: `linear-gradient(135deg, ${block.color}40, rgba(255,255,255,0.04))`,
                      }}
                    >
                      <div className="text-xs font-semibold text-foreground">{block.categoryName}</div>
                      <div className="tabular-nums mt-1 text-sm font-bold text-foreground">
                        {formatMoney(block.amountMinor, baseCurr)}
                      </div>
                      <div className="text-[11px] text-[var(--Upside-text-secondary)]">
                        {block.sharePct}% do total
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Flame className="h-4 w-4 text-[var(--text-accent)]" />
                  Heatmap diário (últimos 90 dias)
                </div>
                <span className="text-[11px] text-[var(--Upside-text-muted)]">Menor -&gt; Maior</span>
              </div>
              <div className="grid grid-cols-[repeat(15,minmax(0,1fr))] gap-1.5 sm:grid-cols-[repeat(18,minmax(0,1fr))]">
                {adv.heatmap.map((cell) => {
                  const bg =
                    cell.level === 4
                      ? 'bg-[#FF6A1A]'
                      : cell.level === 3
                        ? 'bg-[#FF6A1A]/75'
                        : cell.level === 2
                          ? 'bg-[#FF6A1A]/45'
                          : cell.level === 1
                            ? 'bg-[#FF6A1A]/20'
                            : 'bg-muted';
                  return (
                    <div
                      key={cell.date}
                      title={`${cell.date}: ${formatMoney(cell.amountMinor, baseCurr)}`}
                      className={`h-4 rounded ${bg}`}
                    />
                  );
                })}
              </div>
            </Card>
          </div>
        </div>
      ) : null}

      {tab === 'pivot' && adv ? (
        <Card className="p-5 overflow-x-auto p-0">
          <div className="border-b border-border p-4">
            <h2 className="text-base font-semibold">Tabela dinâmica: Categoria × Mês</h2>
            <p className="text-xs text-[var(--Upside-text-muted)]">
              Despesas consolidadas por categoria nos últimos {adv.pivot.months.length} meses.
            </p>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border text-[var(--Upside-text-muted)]">
              <tr>
                <th className="px-4 py-3">Categoria</th>
                {adv.pivot.months.map((m) => (
                  <th key={m} className="px-3 py-3 text-right">
                    {m}
                  </th>
                ))}
                <th className="px-3 py-3 text-right">Média/mês</th>
                <th className="px-4 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {adv.pivot.rows.map((row) => (
                <tr key={row.categoryName} className="hover:bg-muted">
                  <td className="px-4 py-2.5 font-medium text-foreground">{row.categoryName}</td>
                  {row.monthValuesMinor.map((val, i) => (
                    <td key={i} className="tabular-nums px-3 py-2.5 text-right text-[var(--Upside-text-secondary)]">
                      {val > 0n ? formatMoney(val, baseCurr) : '—'}
                    </td>
                  ))}
                  <td className="tabular-nums px-3 py-2.5 text-right text-[var(--Upside-text-muted)]">
                    {formatMoney(row.monthlyAverageMinor, baseCurr)}
                  </td>
                  <td className="tabular-nums px-4 py-2.5 text-right font-semibold text-foreground">
                    {formatMoney(row.totalMinor, baseCurr)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-border bg-muted font-semibold">
              <tr>
                <td className="px-4 py-3 text-foreground">Total mensal</td>
                {adv.pivot.columnTotalsMinor.map((val, i) => (
                  <td key={i} className="tabular-nums px-3 py-3 text-right text-foreground">
                    {formatMoney(val, baseCurr)}
                  </td>
                ))}
                <td className="px-3 py-3" />
                <td className="tabular-nums px-4 py-3 text-right text-[#FF8E52]">
                  {formatMoney(adv.pivot.grandTotalMinor, baseCurr)}
                </td>
              </tr>
            </tfoot>
          </table>
        </Card>
      ) : null}

      {tab === 'compare' && compareQuery.data ? (
        <div className="space-y-4">
          <Card className="p-5 sm:p-6 border-[#FF6A1A]/35 bg-gradient-to-br from-[#FF6A1A]/15 to-white/[0.04]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-medium uppercase tracking-wider text-[#FF8E52]">
                  Visão consolidada de todos os espaços ({compareQuery.data.consolidated.spacesCount})
                </div>
                <div className="tabular-nums mt-1 text-3xl font-semibold text-foreground">
                  {formatMoney(
                    compareQuery.data.consolidated.netWorthMinor,
                    compareQuery.data.consolidated.currency,
                  )}
                </div>
              </div>
              <Badge variant="accent">
                Moeda base: {compareQuery.data.consolidated.currency}
              </Badge>
            </div>
            <div className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-4 text-xs">
              <div>
                <div className="text-[var(--Upside-text-muted)]">Ativos somados</div>
                <div className="tabular-nums mt-1 text-base font-semibold text-[var(--status-success)]">
                  {formatMoney(
                    compareQuery.data.consolidated.totalAssetsMinor,
                    compareQuery.data.consolidated.currency,
                  )}
                </div>
              </div>
              <div>
                <div className="text-[var(--Upside-text-muted)]">Passivos somados</div>
                <div className="tabular-nums mt-1 text-base font-semibold text-[#FF8A98]">
                  {formatMoney(
                    compareQuery.data.consolidated.totalLiabilitiesMinor,
                    compareQuery.data.consolidated.currency,
                  )}
                </div>
              </div>
              <div>
                <div className="text-[var(--Upside-text-muted)]">Investimentos totais</div>
                <div className="tabular-nums mt-1 text-base font-semibold text-foreground">
                  {formatMoney(
                    compareQuery.data.consolidated.investmentsTotalMinor,
                    compareQuery.data.consolidated.currency,
                  )}
                </div>
              </div>
              <div>
                <div className="text-[var(--Upside-text-muted)]">Assinaturas / mês</div>
                <div className="tabular-nums mt-1 text-base font-semibold text-foreground">
                  {formatMoney(
                    compareQuery.data.consolidated.monthlySubscriptionsMinor,
                    compareQuery.data.consolidated.currency,
                  )}
                </div>
              </div>
            </div>
          </Card>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {compareQuery.data.spaces.map((sp) => (
              <Card key={sp.id} className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: sp.accentColor }}
                    />
                    <h3 className="font-semibold text-foreground">{sp.name}</h3>
                  </div>
                  <Badge>
                    {sp.kind === 'business' ? 'Empresa' : sp.kind === 'work' ? 'Trabalho' : 'Pessoal'}
                  </Badge>
                </div>
                {sp.cnpj ? (
                  <div className="text-[11px] text-[var(--Upside-text-muted)]">CNPJ: {sp.cnpj}</div>
                ) : null}
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[var(--Upside-text-muted)]">Patrimônio líquido</span>
                    <span className="tabular-nums font-semibold text-foreground">
                      {formatMoney(sp.netWorthMinor, sp.baseCurrency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--Upside-text-muted)]">Receitas (3m)</span>
                    <span className="tabular-nums text-[var(--status-success)]">
                      {formatMoney(sp.periodIncomeMinor, sp.baseCurrency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--Upside-text-muted)]">Despesas (3m)</span>
                    <span className="tabular-nums text-[#FF8A98]">
                      {formatMoney(sp.periodExpenseMinor, sp.baseCurrency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--Upside-text-muted)]">Investimentos</span>
                    <span className="tabular-nums text-foreground">
                      {formatMoney(sp.investmentsTotalMinor, sp.baseCurrency)}
                    </span>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </div>
      ) : null}

      {tab === 'scenarios' ? (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-12">
            <Card className="p-5 space-y-3 lg:col-span-5">
              <h2 className="text-base font-semibold">Simulador de cenários</h2>
              <p className="text-xs text-[var(--Upside-text-muted)]">
                &quot;E se eu cancelar assinaturas e investir a diferença?&quot;
              </p>
              <div className="grid grid-cols-2 gap-3">
                <FormInput
                  label="Valor inicial"
                  value={initialAmount}
                  onChange={(e) => setInitialAmount(e.target.value)}
                />
                <FormInput
                  label="Aporte mensal atual"
                  value={monthlyContrib}
                  onChange={(e) => setMonthlyContrib(e.target.value)}
                />
                <FormInput
                  label="Economia extra / mês"
                  value={extraSavings}
                  onChange={(e) => setExtraSavings(e.target.value)}
                />
                <FormInput
                  label="Rentabilidade (% a.a.)"
                  value={annualReturnPct}
                  onChange={(e) => setAnnualReturnPct(e.target.value)}
                />
              </div>
              <FormInput
                label="Prazo (meses)"
                value={horizonMonths}
                onChange={(e) => setHorizonMonths(e.target.value)}
              />

              {activeSubs.length > 0 ? (
                <div className="pt-2">
                  <div className="mb-2 text-xs font-medium text-[var(--Upside-text-secondary)]">
                    Simular cancelamento de assinaturas (+
                    {formatMoney(cancelledSubMonthlyMinor, baseCurr)}/mês):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeSubs.map((sub) => {
                      const active = cancelledSubIds.includes(sub.id);
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => toggleCancelSub(sub.id)}
                          className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs transition ${
                            active
                              ? 'border-[#2BD97C]/50 bg-[#2BD97C]/15 text-[var(--status-success)]'
                              : 'border-border bg-muted text-[var(--Upside-text-secondary)]'
                          }`}
                        >
                          {sub.name} ({formatMoney(sub.monthlyMinor, baseCurr)})
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </Card>

            <Card className="p-5 sm:p-6 flex flex-col justify-between lg:col-span-7">
              {scenarioQuery.data ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <div className="text-xs text-[var(--Upside-text-muted)]">Patrimônio no cenário</div>
                      <div className="tabular-nums mt-1 text-xl font-semibold text-[var(--status-success)]">
                        {formatMoney(scenarioQuery.data.projection.scenarioFinalMinor, baseCurr)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[var(--Upside-text-muted)]">Ganho adicional</div>
                      <div className="tabular-nums mt-1 text-xl font-semibold text-[#FF8E52]">
                        +{formatMoney(scenarioQuery.data.projection.deltaMinor, baseCurr)}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[var(--Upside-text-muted)]">Juros compostos</div>
                      <div className="tabular-nums mt-1 text-xl font-semibold text-foreground">
                        {formatMoney(scenarioQuery.data.projection.totalYieldMinor, baseCurr)}
                      </div>
                    </div>
                  </div>
                  <div className="mt-4">
                    <ScenarioSvgChart
                      points={scenarioQuery.data.projection.points}
                      currency={baseCurr}
                      formatMoney={formatMoney}
                    />
                  </div>
                </>
              ) : null}
            </Card>
          </div>

          {adv && adv.annualBudgetPlan.rows.length > 0 ? (
            <Card className="p-5 overflow-x-auto p-0">
              <div className="border-b border-border p-4">
                <h3 className="text-sm font-semibold">
                  Orçamento anual planejado ({adv.annualBudgetPlan.year})
                </h3>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border text-[var(--Upside-text-muted)]">
                  <tr>
                    <th className="px-4 py-2.5">Categoria</th>
                    {adv.annualBudgetPlan.months.map((m) => (
                      <th key={m} className="px-2 py-2.5 text-right">
                        {m.slice(5)}
                      </th>
                    ))}
                    <th className="px-4 py-2.5 text-right">Total ano</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {adv.annualBudgetPlan.rows.map((r) => (
                    <tr key={r.categoryId}>
                      <td className="px-4 py-2 font-medium text-foreground">{r.categoryName}</td>
                      {r.monthlyLimitsMinor.map((lim, i) => (
                        <td key={i} className="tabular-nums px-2 py-2 text-right text-[var(--Upside-text-secondary)]">
                          {formatMoney(lim, baseCurr)}
                        </td>
                      ))}
                      <td className="tabular-nums px-4 py-2 text-right font-semibold text-[#FF8E52]">
                        {formatMoney(r.annualTotalMinor, baseCurr)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === 'accountant' ? (
        <div className="space-y-4">
          <Card className="p-5 flex flex-wrap items-end justify-between gap-4 print:hidden">
            <div className="flex flex-wrap gap-3">
              <FormInput
                label="Data inicial"
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
              />
              <FormInput
                label="Data final"
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => window.print()}>
                <Printer className="h-4 w-4" />
                Imprimir / PDF
              </Button>
              <Button type="button" variant="default" onClick={downloadCsv}>
                <Download className="h-4 w-4" />
                Baixar CSV Contábil
              </Button>
            </div>
          </Card>

          {accQuery.data ? (
            <Card className="p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-[var(--text-accent)]" />
                  <div>
                    <h2 className="text-lg font-semibold">
                      Demonstrativo para Contador · {accQuery.data.spaceName}
                    </h2>
                    <div className="text-xs text-[var(--Upside-text-muted)]">
                      CNPJ: {accQuery.data.cnpj || 'Não informado'} · Período{' '}
                      {accQuery.data.dateFrom} a {accQuery.data.dateTo}
                    </div>
                  </div>
                </div>
                <Badge variant="accent">
                  {accQuery.data.transactionsCount} lançamento(s)
                </Badge>
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <div>
                  <div className="text-xs text-[var(--Upside-text-muted)]">Receitas</div>
                  <div className="tabular-nums mt-1 text-lg font-semibold text-[var(--status-success)]">
                    {formatMoney(accQuery.data.dre.incomeMinor, accQuery.data.spaceCurrency)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[var(--Upside-text-muted)]">Despesas</div>
                  <div className="tabular-nums mt-1 text-lg font-semibold text-[#FF8A98]">
                    {formatMoney(accQuery.data.dre.expenseMinor, accQuery.data.spaceCurrency)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[var(--Upside-text-muted)]">Resultado líquido</div>
                  <div className="tabular-nums mt-1 text-lg font-semibold text-foreground">
                    {formatMoney(accQuery.data.dre.netMinor, accQuery.data.spaceCurrency)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[var(--Upside-text-muted)]">Patrimônio líquido</div>
                  <div className="tabular-nums mt-1 text-lg font-semibold text-foreground">
                    {formatMoney(accQuery.data.netWorthMinor, accQuery.data.spaceCurrency)}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border text-[var(--Upside-text-muted)]">
                    <tr>
                      <th className="py-2">Categoria</th>
                      <th className="py-2">Natureza</th>
                      <th className="py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {accQuery.data.dre.byCategory.map((c, idx) => (
                      <tr key={idx}>
                        <td className="py-2 text-foreground">{c.categoryName}</td>
                        <td className="py-2 text-[var(--Upside-text-secondary)]">{c.kind}</td>
                        <td className="tabular-nums py-2 text-right font-medium text-foreground">
                          {formatMoney(c.amountMinor, accQuery.data.spaceCurrency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === 'retrospective' ? (
        <div className="space-y-4">
          <div className="surface-hero flex flex-wrap items-center justify-between gap-4 p-6">
            <div>
              <div
                className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider"
                style={{ color: 'var(--hero-text-secondary)' }}
              >
                <IconSparkles size={15} />
                Retrospectiva Financeira · {reviewYear}
              </div>
              <h2
                className="mt-1 text-2xl font-semibold sm:text-3xl"
                style={{ color: 'var(--hero-text-primary)' }}
              >
                {reviewQuery.data
                  ? `${reviewQuery.data.transactionsCount} lançamentos · taxa de poupança de ${reviewQuery.data.savingsRatePct}%`
                  : 'Carregando retrospectiva...'}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              {[reviewYear - 1, reviewYear, reviewYear + 1].map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setReviewYear(yr)}
                  className="cursor-pointer rounded-full px-3.5 py-1.5 text-xs font-semibold transition"
                  style={
                    yr === reviewYear
                      ? {
                          backgroundColor: 'var(--action-primary)',
                          color: 'var(--text-on-accent)',
                        }
                      : {
                          backgroundColor: 'rgba(128,128,128,0.2)',
                          color: 'var(--hero-text-primary)',
                        }
                  }
                >
                  {yr}
                </button>
              ))}
            </div>
          </div>

          {reviewQuery.data ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card className="p-5">
                  <div className="text-xs text-[var(--text-muted)]">Receitas em {reviewYear}</div>
                  <div className="tabular-nums mt-1 text-xl font-semibold text-[var(--status-success)]">
                    {formatMoney(reviewQuery.data.totalIncomeMinor, reviewQuery.data.currency)}
                  </div>
                </Card>
                <Card className="p-5">
                  <div className="text-xs text-[var(--text-muted)]">Despesas em {reviewYear}</div>
                  <div className="tabular-nums mt-1 text-xl font-semibold text-[var(--text-primary)]">
                    {formatMoney(reviewQuery.data.totalExpenseMinor, reviewQuery.data.currency)}
                  </div>
                </Card>
                <Card className="p-5">
                  <div className="text-xs text-[var(--text-muted)]">Saldo acumulado</div>
                  <div className="tabular-nums mt-1 text-xl font-semibold text-[var(--text-accent)]">
                    {formatMoney(reviewQuery.data.netSavingsMinor, reviewQuery.data.currency)}
                  </div>
                </Card>
                <Card className="p-5">
                  <div className="text-xs text-[var(--text-muted)]">
                    Assinaturas ({reviewQuery.data.activeSubscriptionsCount} ativas / ano)
                  </div>
                  <div className="tabular-nums mt-1 text-xl font-semibold text-[var(--text-primary)]">
                    {formatMoney(
                      reviewQuery.data.activeSubscriptionsAnnualMinor,
                      reviewQuery.data.currency,
                    )}
                  </div>
                </Card>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card className="p-5 space-y-3">
                  <h3 className="text-sm font-semibold">Top 5 Categorias do Ano</h3>
                  {reviewQuery.data.topCategories.length === 0 ? (
                    <p className="text-xs text-[var(--text-muted)]">
                      Nenhuma despesa registrada em {reviewYear}.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {reviewQuery.data.topCategories.map((cat) => (
                        <div key={cat.categoryName} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="flex items-center gap-2">
                              <span
                                className="flex h-6 w-6 items-center justify-center rounded-[8px]"
                                style={{ backgroundColor: `${cat.color}22` }}
                              >
                                <CategoryIcon name={cat.icon} color={cat.color} size={14} />
                              </span>
                              <span className="font-medium text-[var(--text-primary)]">
                                {cat.categoryName}
                              </span>
                            </span>
                            <span className="tabular-nums text-[var(--text-secondary)]">
                              {formatMoney(cat.amountMinor, reviewQuery.data!.currency)} ({cat.sharePct}%)
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${Math.max(4, cat.sharePct)}%`, backgroundColor: cat.color }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                <Card className="p-5 space-y-3">
                  <h3 className="text-sm font-semibold">Destaques & Top Estabelecimentos</h3>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3 text-xs">
                      <div className="text-[var(--text-muted)]">Melhor mês de economia</div>
                      <div className="mt-1 font-semibold text-[var(--status-success)]">
                        {reviewQuery.data.bestSavingMonth
                          ? `${reviewQuery.data.bestSavingMonth.month} · ${formatMoney(reviewQuery.data.bestSavingMonth.netMinor, reviewQuery.data.currency)}`
                          : '—'}
                      </div>
                    </div>
                    <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3 text-xs">
                      <div className="text-[var(--text-muted)]">Maior despesa única</div>
                      <div className="mt-1 truncate font-semibold text-[var(--text-primary)]">
                        {reviewQuery.data.biggestExpense
                          ? `${reviewQuery.data.biggestExpense.description} · ${formatMoney(reviewQuery.data.biggestExpense.amountMinor, reviewQuery.data.currency)}`
                          : '—'}
                      </div>
                    </div>
                  </div>
                  <div className="divide-y divide-[var(--border-subtle)] text-xs">
                    {reviewQuery.data.topMerchants.map((m) => (
                      <div key={m.merchant} className="flex items-center justify-between py-2">
                        <span className="truncate font-medium text-[var(--text-primary)]">
                          {m.merchant}{' '}
                          <span className="text-[var(--text-muted)]">({m.count}x)</span>
                        </span>
                        <span className="tabular-nums font-semibold text-[var(--text-primary)]">
                          {formatMoney(m.amountMinor, reviewQuery.data!.currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
