import { useTRPC } from '@stater/api-client';
import { DEFAULT_DASHBOARD_LAYOUT } from '@stater/core';
import { useFormatMoney, useMe, usePrivacyMode, useSpaces } from '@stater/shared-hooks';
import type { Currency, DashboardWidgetConfig } from '@stater/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ArrowDown,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpRight,
  Columns2,
  Eye,
  EyeOff,
  GripVertical,
  Landmark,
  Maximize2,
  Plus,
  Repeat,
  RotateCcw,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { GlassButton, GlassCard, StatusPill } from '../components/ui/Glass';
import { getStaterDesktop } from '../lib/desktop-bridge';

const WIDGET_LABELS: Record<DashboardWidgetConfig['id'], string> = {
  net_worth: 'Patrimônio Líquido & Ativos',
  monthly_flow: 'Evolução do Patrimônio',
  subscriptions_budgets: 'Assinaturas & Orçamentos',
  investments_crypto: 'Investimentos & Cripto',
  category_spending: 'Gastos por Categoria (mês)',
  recent_transactions: 'Últimos Lançamentos',
};

const LAYOUT_LS_KEY = 'stater_dashboard_layout_v1';

function NetWorthChart({
  points,
  hidden,
}: {
  points: Array<{ date: string; netWorthMinor: bigint }>;
  hidden: boolean;
}) {
  if (points.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center text-xs text-[var(--stater-text-muted)]">
        Crie uma conta para acompanhar a evolução do patrimônio.
      </div>
    );
  }

  const values = points.map((p) => Number(p.netWorthMinor) / 100);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const range = maxVal - minVal || 1;
  const width = 560;
  const height = 140;
  const padX = 12;
  const padY = 14;

  const coords = values.map((val, i) => {
    const x =
      points.length === 1
        ? width / 2
        : padX + (i / (points.length - 1)) * (width - padX * 2);
    const y = padY + (1 - (val - minVal) / range) * (height - padY * 2);
    return { x, y };
  });

  const linePath = coords
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1]!.x.toFixed(1)} ${height} L ${coords[0]!.x.toFixed(1)} ${height} Z`
      : '';

  return (
    <div className={hidden ? 'blur-sm transition' : 'transition'}>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-40 w-full overflow-visible">
        <defs>
          <linearGradient id="staterNetWorthGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FF6A1A" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#FF6A1A" stopOpacity="0.0" />
          </linearGradient>
        </defs>
        {areaPath ? <path d={areaPath} fill="url(#staterNetWorthGrad)" /> : null}
        {coords.length > 1 ? (
          <path
            d={linePath}
            fill="none"
            stroke="#FF6A1A"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}
        {coords.map((pt, idx) => (
          <circle
            key={points[idx]!.date}
            cx={pt.x}
            cy={pt.y}
            r={idx === coords.length - 1 ? 4 : 2}
            fill="#FF6A1A"
          />
        ))}
      </svg>
      <div className="mt-1 flex justify-between text-[11px] text-[var(--stater-text-muted)]">
        <span>{points[0]?.date}</span>
        <span>{points[points.length - 1]?.date}</span>
      </div>
    </div>
  );
}

export function OverviewPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { activeSpace } = useSpaces();
  const { data: meData } = useMe();
  const { privacyMode } = usePrivacyMode();
  const formatMoney = useFormatMoney();

  const summaryQuery = useQuery(trpc.overview.summary.queryOptions());
  const data = summaryQuery.data;
  const currency = (data?.spaceCurrency ?? activeSpace?.baseCurrency ?? 'BRL') as Currency;

  const [customizing, setCustomizing] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [localLayout, setLocalLayout] = useState<DashboardWidgetConfig[] | null>(null);

  const serverLayout = meData?.preferences?.dashboardLayout as
    | DashboardWidgetConfig[]
    | null
    | undefined;

  const layout = useMemo(() => {
    if (localLayout) return [...localLayout].sort((a, b) => a.order - b.order);
    if (serverLayout && serverLayout.length > 0) {
      return [...serverLayout].sort((a, b) => a.order - b.order);
    }
    try {
      const raw = localStorage.getItem(LAYOUT_LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as DashboardWidgetConfig[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return [...parsed].sort((a, b) => a.order - b.order);
        }
      }
    } catch {
      // ignore localStorage failure
    }
    return DEFAULT_DASHBOARD_LAYOUT;
  }, [localLayout, serverLayout]);

  const saveLayoutMutation = useMutation(
    trpc.me.updateDashboardLayout.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: trpc.me.get.queryKey() });
      },
    }),
  );

  function commitLayout(next: DashboardWidgetConfig[]) {
    const normalized = next.map((w, idx) => ({ ...w, order: idx }));
    setLocalLayout(normalized);
    try {
      localStorage.setItem(LAYOUT_LS_KEY, JSON.stringify(normalized));
    } catch {
      // ignore
    }
    saveLayoutMutation.mutate({ widgets: normalized });
  }

  function moveWidget(id: DashboardWidgetConfig['id'], delta: -1 | 1) {
    const idx = layout.findIndex((w) => w.id === id);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= layout.length) return;
    const copy = [...layout];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved!);
    commitLayout(copy);
  }

  function reorderByDrag(sourceId: string, targetId: string) {
    if (sourceId === targetId) return;
    const from = layout.findIndex((w) => w.id === sourceId);
    const to = layout.findIndex((w) => w.id === targetId);
    if (from < 0 || to < 0) return;
    const copy = [...layout];
    const [moved] = copy.splice(from, 1);
    copy.splice(to, 0, moved!);
    commitLayout(copy);
  }

  useEffect(() => {
    const desktop = getStaterDesktop();
    if (!desktop || !data) return;
    void desktop.updateTraySummary({
      netWorthText: formatMoney(data.netWorthMinor, currency),
      upcomingText: `${data.activeSubscriptionsCount} assinaturas · ${formatMoney(
        data.monthlySubscriptionsMinor,
        currency,
      )}/mês`,
    });
  }, [currency, data, formatMoney]);

  const maxCatMinor =
    data?.spendingByCategory.reduce(
      (acc, c) => (c.amountMinor > acc ? c.amountMinor : acc),
      0n,
    ) ?? 0n;

  function renderWidgetContent(id: DashboardWidgetConfig['id']) {
    if (id === 'net_worth') {
      return (
        <GlassCard large className="h-full">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs font-medium uppercase tracking-wider text-[var(--stater-text-secondary)]">
                Patrimônio líquido · {currency}
              </span>
              <div className="tabular-nums mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">
                {formatMoney(data?.netWorthMinor ?? 0n, currency)}
              </div>
            </div>
            <StatusPill tone="success">
              {data?.accountsCount ?? 0} {data?.accountsCount === 1 ? 'conta' : 'contas'}
            </StatusPill>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-white/[0.08] pt-4 sm:grid-cols-4">
            <div>
              <div className="text-xs text-[var(--stater-text-muted)]">Ativos</div>
              <div className="tabular-nums mt-1 text-base font-medium text-[#2BD97C]">
                {formatMoney(data?.totalAssetsMinor ?? 0n, currency)}
              </div>
            </div>
            <div>
              <div className="text-xs text-[var(--stater-text-muted)]">Passivos</div>
              <div className="tabular-nums mt-1 text-base font-medium text-[#FF8A98]">
                {formatMoney(data?.totalLiabilitiesMinor ?? 0n, currency)}
              </div>
            </div>
            <div>
              <div className="text-xs text-[var(--stater-text-muted)]">Receitas do mês</div>
              <div className="tabular-nums mt-1 text-base font-medium">
                {formatMoney(data?.monthlyIncomeMinor ?? 0n, currency)}
              </div>
            </div>
            <div>
              <div className="text-xs text-[var(--stater-text-muted)]">Gastos do mês</div>
              <div className="tabular-nums mt-1 text-base font-medium">
                {formatMoney(data?.monthlyExpenseMinor ?? 0n, currency)}
              </div>
            </div>
          </div>
        </GlassCard>
      );
    }

    if (id === 'monthly_flow') {
      return (
        <GlassCard large className="flex h-full flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <TrendingUp className="h-4 w-4 text-[#FF6A1A]" />
              Evolução do patrimônio
            </div>
            <span className="text-xs text-[var(--stater-text-muted)]">
              Saldo do mês: {formatMoney(data?.monthlyNetMinor ?? 0n, currency)}
            </span>
          </div>
          <div className="mt-3">
            <NetWorthChart points={data?.netWorthHistory ?? []} hidden={privacyMode} />
          </div>
        </GlassCard>
      );
    }

    if (id === 'subscriptions_budgets') {
      return (
        <GlassCard className="h-full space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Repeat className="h-4 w-4 text-[#FF6A1A]" />
              Assinaturas & Orçamentos
            </div>
            <Link to="/subscriptions" className="text-xs text-[#FF8E52] hover:underline">
              Gerenciar
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
              <div className="text-[11px] text-[var(--stater-text-muted)]">
                Assinaturas ({data?.activeSubscriptionsCount ?? 0} ativas)
              </div>
              <div className="tabular-nums mt-1 text-lg font-semibold">
                {formatMoney(data?.monthlySubscriptionsMinor ?? 0n, currency)}/mês
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
              <div className="text-[11px] text-[var(--stater-text-muted)]">Orçamentos em alerta</div>
              <div className="mt-1 text-lg font-semibold">
                {(data?.budgetsAlertCount ?? 0) > 0
                  ? `${data?.budgetsAlertCount} alerta(s)`
                  : 'Em dia'}
              </div>
            </div>
          </div>
        </GlassCard>
      );
    }

    if (id === 'investments_crypto') {
      return (
        <GlassCard className="h-full space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <TrendingUp className="h-4 w-4 text-[#2BD97C]" />
              Investimentos & Cripto
            </div>
            <Link to="/investments" className="text-xs text-[#FF8E52] hover:underline">
              Abrir carteira
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
              <div className="text-[11px] text-[var(--stater-text-muted)]">Total investido</div>
              <div className="tabular-nums mt-1 text-lg font-semibold text-[#2BD97C]">
                {formatMoney(data?.investmentsTotalMinor ?? 0n, currency)}
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3">
              <div className="text-[11px] text-[var(--stater-text-muted)]">Criptomoedas</div>
              <div className="tabular-nums mt-1 text-lg font-semibold">
                {formatMoney(data?.cryptoTotalMinor ?? 0n, currency)}
              </div>
            </div>
          </div>
        </GlassCard>
      );
    }

    if (id === 'category_spending') {
      return (
        <GlassCard className="h-full">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Gastos por categoria (mês)</h2>
            <Link to="/transactions" className="text-xs text-[#FF8E52] hover:underline">
              Ver todos
            </Link>
          </div>
          {data && data.spendingByCategory.length > 0 ? (
            <div className="mt-4 space-y-3">
              {data.spendingByCategory.map((cat) => {
                const pct =
                  maxCatMinor > 0n
                    ? Math.max(6, Math.round((Number(cat.amountMinor) / Number(maxCatMinor)) * 100))
                    : 0;
                return (
                  <div key={cat.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: cat.color }}
                        />
                        {cat.name}
                      </span>
                      <span className="tabular-nums font-medium">
                        {formatMoney(cat.amountMinor, currency)}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${pct}%`, backgroundColor: cat.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="mt-6 text-xs text-[var(--stater-text-muted)]">
              Nenhuma despesa registrada neste mês ainda.
            </p>
          )}
        </GlassCard>
      );
    }

    return (
      <GlassCard className="h-full">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Últimos lançamentos</h2>
          <Link to="/transactions" className="text-xs text-[#FF8E52] hover:underline">
            Abrir tabela completa
          </Link>
        </div>

        {data && data.recentTransactions.length > 0 ? (
          <div className="mt-3 divide-y divide-white/[0.07]">
            {data.recentTransactions.map((tx) => (
              <div key={tx.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.06]">
                    {tx.kind === 'transfer' ? (
                      <ArrowLeftRight className="h-4 w-4 text-[var(--stater-text-secondary)]" />
                    ) : tx.amountMinor >= 0n ? (
                      <ArrowDownLeft className="h-4 w-4 text-[#2BD97C]" />
                    ) : (
                      <ArrowUpRight className="h-4 w-4 text-[#FF8A98]" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate font-medium">{tx.description}</div>
                    <div className="text-xs text-[var(--stater-text-muted)]">
                      {tx.date} · {tx.accountName}
                      {tx.categoryName ? ` · ${tx.categoryName}` : ''}
                    </div>
                  </div>
                </div>

                <div
                  className={`tabular-nums shrink-0 font-semibold ${
                    tx.kind === 'transfer'
                      ? 'text-[var(--stater-text-secondary)]'
                      : tx.amountMinor >= 0n
                        ? 'text-[#2BD97C]'
                        : 'text-[var(--stater-text-primary)]'
                  }`}
                >
                  {formatMoney(tx.amountMinor, tx.currency)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-6 flex flex-col items-start gap-3">
            <p className="text-xs text-[var(--stater-text-muted)]">
              Comece criando uma conta e lançando ou importando seu extrato CSV/OFX.
            </p>
            <Link to="/accounts">
              <GlassButton variant="secondary">Criar primeira conta</GlassButton>
            </Link>
          </div>
        )}
      </GlassCard>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-3xl font-semibold tracking-tight">Overview</h1>
            {activeSpace ? <StatusPill tone="accent">{activeSpace.name}</StatusPill> : null}
          </div>
          <p className="mt-1 text-sm text-[var(--stater-text-secondary)]">
            Patrimônio consolidado, fluxo do mês e blocos personalizáveis
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <GlassButton
            type="button"
            variant={customizing ? 'primary' : 'secondary'}
            onClick={() => setCustomizing((v) => !v)}
          >
            <SlidersHorizontal className="h-4 w-4" />
            {customizing ? 'Concluir layout' : 'Personalizar'}
          </GlassButton>
          {customizing ? (
            <GlassButton
              type="button"
              variant="ghost"
              onClick={() => commitLayout(DEFAULT_DASHBOARD_LAYOUT)}
            >
              <RotateCcw className="h-4 w-4" />
              Restaurar padrão
            </GlassButton>
          ) : null}
          <Link to="/accounts">
            <GlassButton variant="secondary">
              <Landmark className="h-4 w-4 text-[#FF6A1A]" />
              Contas ({data?.accountsCount ?? 0})
            </GlassButton>
          </Link>
          <Link to="/transactions">
            <GlassButton variant="primary">
              <Plus className="h-4 w-4" />
              Lançar / Importar
            </GlassButton>
          </Link>
        </div>
      </header>

      {customizing ? (
        <GlassCard className="border-[#FF6A1A]/35 bg-[#FF6A1A]/10">
          <div className="text-xs font-medium text-white">
            Arraste os cartões para reordenar, altere entre largura inteira/meia ou oculte blocos. O layout é salvo no seu perfil.
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {layout.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() =>
                  commitLayout(
                    layout.map((item) =>
                      item.id === w.id ? { ...item, visible: !item.visible } : item,
                    ),
                  )
                }
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition ${
                  w.visible
                    ? 'border-[#2BD97C]/40 bg-[#2BD97C]/15 text-white'
                    : 'border-white/10 bg-white/[0.04] text-[var(--stater-text-muted)]'
                }`}
              >
                {w.visible ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                {WIDGET_LABELS[w.id]}
              </button>
            ))}
          </div>
        </GlassCard>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-12">
        {layout
          .filter((w) => customizing || w.visible)
          .map((w, idx) => (
            <div
              key={w.id}
              draggable={customizing}
              onDragStart={() => setDraggingId(w.id)}
              onDragOver={(e) => {
                if (customizing) e.preventDefault();
              }}
              onDrop={() => {
                if (customizing && draggingId) {
                  reorderByDrag(draggingId, w.id);
                  setDraggingId(null);
                }
              }}
              className={`${w.span === 'full' ? 'lg:col-span-12' : 'lg:col-span-6'} ${
                !w.visible ? 'opacity-45' : ''
              }`}
            >
              {customizing ? (
                <div className="mb-1.5 flex items-center justify-between rounded-xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-white">
                    <GripVertical className="h-3.5 w-3.5 text-[#FF6A1A]" />
                    {WIDGET_LABELS[w.id]}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveWidget(w.id, -1)}
                      disabled={idx === 0}
                      className="cursor-pointer rounded p-1 hover:bg-white/10 disabled:opacity-30"
                      title="Mover para cima"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveWidget(w.id, 1)}
                      disabled={idx === layout.length - 1}
                      className="cursor-pointer rounded p-1 hover:bg-white/10 disabled:opacity-30"
                      title="Mover para baixo"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        commitLayout(
                          layout.map((item) =>
                            item.id === w.id
                              ? { ...item, span: item.span === 'full' ? 'half' : 'full' }
                              : item,
                          ),
                        )
                      }
                      className="cursor-pointer rounded p-1 hover:bg-white/10"
                      title={w.span === 'full' ? 'Meia largura' : 'Largura inteira'}
                    >
                      {w.span === 'full' ? (
                        <Columns2 className="h-3.5 w-3.5" />
                      ) : (
                        <Maximize2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              ) : null}
              {renderWidgetContent(w.id)}
            </div>
          ))}
      </div>
    </div>
  );
}
