import { useTRPC } from '@upside/api-client';
import { DEFAULT_DASHBOARD_LAYOUT } from '@upside/core';
import { useFormatMoney, useMe, usePrivacyMode, useSpaces } from '@upside/shared-hooks';
import type { Currency, DashboardWidgetConfig } from '@upside/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  IconAdjustmentsHorizontal,
  IconArrowDown,
  IconArrowDownLeft,
  IconArrowUp,
  IconArrowUpRight,
  IconArrowsLeftRight,
  IconBuildingBank,
  IconChartPie,
  IconColumns2,
  IconEye,
  IconEyeOff,
  IconGripVertical,
  IconMaximize,
  IconPlus,
  IconRepeat,
  IconRotateClockwise,
  IconSparkles,
  IconTrendingUp,
} from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import { CategoryIcon } from '../components/ui/CategoryIconPicker';
import { ReviewBoxCard } from '../components/finance/ReviewBoxCard';
import { GlassButton, GlassCard, StatusPill } from '../components/ui/Glass';
import { InstitutionLogo } from '../components/ui/InstitutionLogo';
import { MoneyText } from '../components/ui/MoneyText';
import { getUpsideDesktop } from '../lib/desktop-bridge';

const WIDGET_LABELS: Record<DashboardWidgetConfig['id'], string> = {
  net_worth: 'Patrimônio Líquido & Ativos',
  monthly_flow: 'Evolução do Patrimônio',
  subscriptions_budgets: 'Assinaturas & Orçamentos',
  investments_crypto: 'Investimentos & Cripto',
  category_spending: 'Gastos por Categoria (mês)',
  recent_transactions: 'Últimos Lançamentos',
};

const LAYOUT_LS_KEY = 'Upside_dashboard_layout_v1';

function NetWorthChart({
  points,
  hidden,
}: {
  points: Array<{ date: string; netWorthMinor: bigint }>;
  hidden: boolean;
}) {
  if (points.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center text-xs text-[var(--Upside-text-muted)]">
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
          <linearGradient id="UpsideNetWorthGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--action-primary)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--action-primary)" stopOpacity="0.0" />
          </linearGradient>
        </defs>
        {areaPath ? <path d={areaPath} fill="url(#UpsideNetWorthGrad)" /> : null}
        {coords.length > 1 ? (
          <path
            d={linePath}
            fill="none"
            stroke="var(--action-primary)"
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
            fill="var(--action-primary)"
          />
        ))}
      </svg>
      <div className="mt-1 flex justify-between text-[11px] text-[var(--Upside-text-muted)]">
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
    const desktop = getUpsideDesktop();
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
        <div className="surface-hero h-full p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span
                className="text-xs font-medium uppercase tracking-wider"
                style={{ color: 'var(--hero-text-secondary)' }}
              >
                Patrimônio líquido · {currency}
              </span>
              <div
                className="mt-2 text-4xl font-semibold sm:text-5xl"
                style={{ color: 'var(--hero-text-primary)' }}
              >
                <MoneyText
                  minorAmount={data?.netWorthMinor ?? 0n}
                  currency={currency}
                  hidden={privacyMode}
                  hero
                />
              </div>
            </div>
            <span
              className="inline-flex items-center rounded-full px-3 py-1 text-xs font-medium"
              style={{
                backgroundColor: 'rgba(128,128,128,0.18)',
                color: 'var(--hero-text-primary)',
              }}
            >
              {data?.accountsCount ?? 0} {data?.accountsCount === 1 ? 'conta' : 'contas'}
            </span>
          </div>

          <div
            className="mt-5 grid grid-cols-2 gap-3 border-t pt-4 sm:grid-cols-4"
            style={{ borderColor: 'rgba(128,128,128,0.22)' }}
          >
            <div>
              <div className="text-xs" style={{ color: 'var(--hero-text-secondary)' }}>
                Ativos
              </div>
              <div className="mt-1 text-base font-semibold" style={{ color: 'var(--hero-text-primary)' }}>
                <MoneyText
                  minorAmount={data?.totalAssetsMinor ?? 0n}
                  currency={currency}
                  hidden={privacyMode}
                />
              </div>
            </div>
            <div>
              <div className="text-xs" style={{ color: 'var(--hero-text-secondary)' }}>
                Passivos
              </div>
              <div className="mt-1 text-base font-semibold" style={{ color: 'var(--hero-text-primary)' }}>
                <MoneyText
                  minorAmount={data?.totalLiabilitiesMinor ?? 0n}
                  currency={currency}
                  hidden={privacyMode}
                />
              </div>
              {data?.liabilitiesBreakdown &&
              (data.liabilitiesBreakdown.overdraftMinor > 0n ||
                data.liabilitiesBreakdown.inconsistentAccounts.length > 0) ? (
                <div className="mt-1 text-[11px] text-[var(--status-warning)]">
                  {data.liabilitiesBreakdown.inconsistentAccounts.length > 0
                    ? `Saldo inconsistente em ${data.liabilitiesBreakdown.inconsistentAccounts.map((a) => a.name).join(', ')}`
                    : `Cheque especial: ${formatMoney(data.liabilitiesBreakdown.overdraftMinor, currency)}`}
                </div>
              ) : null}
            </div>
            <div>
              <div className="text-xs" style={{ color: 'var(--hero-text-secondary)' }}>
                Receitas do mês
              </div>
              <div className="mt-1 text-base font-semibold" style={{ color: 'var(--hero-text-primary)' }}>
                <MoneyText
                  minorAmount={data?.monthlyIncomeMinor ?? 0n}
                  currency={currency}
                  hidden={privacyMode}
                />
              </div>
            </div>
            <div>
              <div className="text-xs" style={{ color: 'var(--hero-text-secondary)' }}>
                Gastos do mês
              </div>
              <div className="mt-1 text-base font-semibold" style={{ color: 'var(--hero-text-primary)' }}>
                <MoneyText
                  minorAmount={data?.monthlyExpenseMinor ?? 0n}
                  currency={currency}
                  hidden={privacyMode}
                />
              </div>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Link
              to="/transactions"
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-[14px] px-3 py-2 text-xs font-medium transition hover:opacity-90"
              style={{
                backgroundColor: 'var(--action-primary)',
                color: 'var(--text-on-accent)',
              }}
            >
              <IconPlus size={16} />
              Novo lançamento
            </Link>
            <Link
              to="/accounts"
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-[14px] px-3 py-2 text-xs font-medium transition hover:opacity-85"
              style={{
                backgroundColor: 'rgba(128,128,128,0.18)',
                color: 'var(--hero-text-primary)',
              }}
            >
              <IconBuildingBank size={16} />
              Contas & Bancos
            </Link>
            <Link
              to="/investments"
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-[14px] px-3 py-2 text-xs font-medium transition hover:opacity-85"
              style={{
                backgroundColor: 'rgba(128,128,128,0.18)',
                color: 'var(--hero-text-primary)',
              }}
            >
              <IconTrendingUp size={16} />
              Investimentos
            </Link>
            <Link
              to="/reports"
              className="flex min-h-[44px] items-center justify-center gap-2 rounded-[14px] px-3 py-2 text-xs font-medium transition hover:opacity-85"
              style={{
                backgroundColor: 'rgba(128,128,128,0.18)',
                color: 'var(--hero-text-primary)',
              }}
            >
              <IconSparkles size={16} />
              Retrospectiva
            </Link>
          </div>
        </div>
      );
    }

    if (id === 'monthly_flow') {
      return (
        <GlassCard large className="flex h-full flex-col justify-between">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              <IconTrendingUp size={18} className="text-[var(--text-accent)]" />
              Evolução do patrimônio
            </div>
            <span className="tabular-nums text-xs text-[var(--text-muted)]">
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
              <IconRepeat size={18} className="text-[var(--text-accent)]" />
              Assinaturas & Orçamentos
            </div>
            <Link to="/subscriptions" className="text-xs text-[var(--text-accent)] hover:underline">
              Gerenciar
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-[16px] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3">
              <div className="text-[11px] text-[var(--text-muted)]">
                Assinaturas ({data?.activeSubscriptionsCount ?? 0} ativas)
              </div>
              <div className="tabular-nums mt-1 text-lg font-semibold text-[var(--text-primary)]">
                {formatMoney(data?.monthlySubscriptionsMinor ?? 0n, currency)}/mês
              </div>
            </div>
            <div className="rounded-[16px] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Orçamentos em alerta</div>
              <div className="mt-1 text-lg font-semibold text-[var(--text-primary)]">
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
              <IconTrendingUp size={18} className="text-[var(--status-success)]" />
              Investimentos & Cripto
            </div>
            <Link to="/investments" className="text-xs text-[var(--text-accent)] hover:underline">
              Abrir carteira
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-[16px] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Total investido</div>
              <div className="tabular-nums mt-1 text-lg font-semibold text-[var(--status-success)]">
                {formatMoney(data?.investmentsTotalMinor ?? 0n, currency)}
              </div>
            </div>
            <div className="rounded-[16px] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3">
              <div className="text-[11px] text-[var(--text-muted)]">Criptomoedas</div>
              <div className="tabular-nums mt-1 text-lg font-semibold text-[var(--text-primary)]">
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
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <IconChartPie size={18} className="text-[var(--text-accent)]" />
              Gastos por categoria (mês)
            </h2>
            <Link to="/transactions" className="text-xs text-[var(--text-accent)] hover:underline">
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
                const iconColor = cat.iconColor || cat.color;
                return (
                  <div key={cat.name} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2">
                        <span
                          className="flex h-6 w-6 items-center justify-center rounded-[8px]"
                          style={{ backgroundColor: `${iconColor}20` }}
                        >
                          <CategoryIcon name={cat.icon} color={iconColor} size={14} />
                        </span>
                        <span className="font-medium text-[var(--text-primary)]">{cat.name}</span>
                      </span>
                      <span className="tabular-nums font-semibold text-[var(--text-primary)]">
                        {formatMoney(cat.amountMinor, currency)}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-elevated)]">
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${pct}%`, backgroundColor: iconColor }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="mt-6 text-xs text-[var(--text-muted)]">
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
          <Link to="/transactions" className="text-xs text-[var(--text-accent)] hover:underline">
            Abrir tabela completa
          </Link>
        </div>

        {data && data.recentTransactions.length > 0 ? (
          <div className="mt-3 divide-y divide-[var(--border-subtle)]">
            {data.recentTransactions.map((tx) => (
              <div key={tx.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div className="flex min-w-0 items-center gap-3">
                  {tx.categoryIcon ? (
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px]"
                      style={{
                        backgroundColor: `${tx.categoryIconColor || tx.categoryColor || '#2A2A2A'}20`,
                      }}
                    >
                      <CategoryIcon
                        name={tx.categoryIcon}
                        color={tx.categoryIconColor || tx.categoryColor || undefined}
                        size={18}
                      />
                    </div>
                  ) : tx.accountLogoUrl ? (
                    <InstitutionLogo
                      name={tx.accountName}
                      logoUrl={tx.accountLogoUrl}
                      color={tx.accountColor}
                      size="sm"
                    />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-elevated)]">
                      {tx.kind === 'transfer' ? (
                        <IconArrowsLeftRight size={16} className="text-[var(--text-secondary)]" />
                      ) : tx.amountMinor >= 0n ? (
                        <IconArrowDownLeft size={16} className="text-[var(--status-success)]" />
                      ) : (
                        <IconArrowUpRight size={16} className="text-[var(--text-secondary)]" />
                      )}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="truncate font-medium text-[var(--text-primary)]">
                      {tx.description}
                    </div>
                    <div className="text-xs text-[var(--text-muted)]">
                      {tx.date} · {tx.accountName}
                      {tx.categoryName ? ` · ${tx.categoryName}` : ''}
                    </div>
                  </div>
                </div>

                <div className="shrink-0 text-sm">
                  {tx.kind === 'transfer' ? (
                    <MoneyText
                      minorAmount={tx.amountMinor}
                      currency={tx.currency}
                      hidden={privacyMode}
                      className="font-medium text-[var(--text-secondary)]"
                    />
                  ) : (
                    <MoneyText
                      minorAmount={tx.amountMinor}
                      currency={tx.currency}
                      hidden={privacyMode}
                      transaction
                    />
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="mt-6 flex flex-col items-start gap-3">
            <p className="text-xs text-[var(--text-muted)]">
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
            <h1 className="text-3xl font-semibold tracking-tight">Início</h1>
            {activeSpace ? <StatusPill tone="accent">{activeSpace.name}</StatusPill> : null}
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Patrimônio consolidado, fluxo do mês e blocos personalizáveis
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <GlassButton
            type="button"
            variant={customizing ? 'primary' : 'secondary'}
            onClick={() => setCustomizing((v) => !v)}
          >
            <IconAdjustmentsHorizontal size={16} />
            {customizing ? 'Concluir layout' : 'Personalizar'}
          </GlassButton>
          {data?.safeToSpend ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="upside-card flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Quanto posso gastar hoje
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                <MoneyText
                  minorAmount={data.safeToSpend.safeToSpendTodayMinor}
                  currency={currency}
                  tone={data.safeToSpend.status === 'over_budget' ? 'error' : 'signal'}
                  hidden={privacyMode}
                />
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-[var(--text-secondary)]">Livre no mês</p>
              <p className="mt-1 text-sm font-semibold tabular-nums">
                <MoneyText
                  minorAmount={data.safeToSpend.safeToSpendMonthMinor}
                  currency={currency}
                  hidden={privacyMode}
                />
              </p>
            </div>
          </div>

          {data.subscriptionsSummary ? (
            <div className="upside-card flex items-center justify-between p-5">
              <div>
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Assinaturas ({data.subscriptionsSummary.activeCount} ativas)
                </p>
                <p className="mt-1 text-lg font-bold tabular-nums">
                  Pago{' '}
                  <MoneyText
                    minorAmount={data.subscriptionsSummary.paidThisMonthMinor}
                    currency={currency}
                    tone="signal"
                    hidden={privacyMode}
                  />
                </p>
              </div>
              <div className="text-right text-xs text-[var(--text-secondary)]">
                Previsto no mês
                <div className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                  <MoneyText
                    minorAmount={data.subscriptionsSummary.expectedMonthlyMinor}
                    currency={currency}
                    hidden={privacyMode}
                  />
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <ReviewBoxCard />

      {customizing ? (
            <GlassButton
              type="button"
              variant="ghost"
              onClick={() => commitLayout(DEFAULT_DASHBOARD_LAYOUT)}
            >
              <IconRotateClockwise size={16} />
              Restaurar padrão
            </GlassButton>
          ) : null}
          <Link to="/accounts">
            <GlassButton variant="secondary">
              <IconBuildingBank size={16} className="text-[var(--text-accent)]" />
              Contas ({data?.accountsCount ?? 0})
            </GlassButton>
          </Link>
          <Link to="/transactions">
            <GlassButton variant="primary">
              <IconPlus size={16} />
              Lançar / Importar
            </GlassButton>
          </Link>
        </div>
      </header>

      {data?.safeToSpend ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="upside-card flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Quanto posso gastar hoje
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                <MoneyText
                  minorAmount={data.safeToSpend.safeToSpendTodayMinor}
                  currency={currency}
                  tone={data.safeToSpend.status === 'over_budget' ? 'error' : 'signal'}
                  hidden={privacyMode}
                />
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-[var(--text-secondary)]">Livre no mês</p>
              <p className="mt-1 text-sm font-semibold tabular-nums">
                <MoneyText
                  minorAmount={data.safeToSpend.safeToSpendMonthMinor}
                  currency={currency}
                  hidden={privacyMode}
                />
              </p>
            </div>
          </div>

          {data.subscriptionsSummary ? (
            <div className="upside-card flex items-center justify-between p-5">
              <div>
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Assinaturas ({data.subscriptionsSummary.activeCount} ativas)
                </p>
                <p className="mt-1 text-lg font-bold tabular-nums">
                  Pago{' '}
                  <MoneyText
                    minorAmount={data.subscriptionsSummary.paidThisMonthMinor}
                    currency={currency}
                    tone="signal"
                    hidden={privacyMode}
                  />
                </p>
              </div>
              <div className="text-right text-xs text-[var(--text-secondary)]">
                Previsto no mês
                <div className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                  <MoneyText
                    minorAmount={data.subscriptionsSummary.expectedMonthlyMinor}
                    currency={currency}
                    hidden={privacyMode}
                  />
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <ReviewBoxCard />

      {customizing ? (
        <GlassCard className="border-[var(--action-primary)]/35 bg-[var(--accent-soft)]">
          <div className="text-xs font-medium text-[var(--text-primary)]">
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
                    ? 'border-[var(--status-success)]/40 bg-[var(--status-success)]/15 text-[var(--text-primary)]'
                    : 'border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--text-muted)]'
                }`}
              >
                {w.visible ? <IconEye size={13} /> : <IconEyeOff size={13} />}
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
              {data?.safeToSpend ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="upside-card flex items-center justify-between p-5">
            <div>
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Quanto posso gastar hoje
              </p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                <MoneyText
                  minorAmount={data.safeToSpend.safeToSpendTodayMinor}
                  currency={currency}
                  tone={data.safeToSpend.status === 'over_budget' ? 'error' : 'signal'}
                  hidden={privacyMode}
                />
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-[var(--text-secondary)]">Livre no mês</p>
              <p className="mt-1 text-sm font-semibold tabular-nums">
                <MoneyText
                  minorAmount={data.safeToSpend.safeToSpendMonthMinor}
                  currency={currency}
                  hidden={privacyMode}
                />
              </p>
            </div>
          </div>

          {data.subscriptionsSummary ? (
            <div className="upside-card flex items-center justify-between p-5">
              <div>
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Assinaturas ({data.subscriptionsSummary.activeCount} ativas)
                </p>
                <p className="mt-1 text-lg font-bold tabular-nums">
                  Pago{' '}
                  <MoneyText
                    minorAmount={data.subscriptionsSummary.paidThisMonthMinor}
                    currency={currency}
                    tone="signal"
                    hidden={privacyMode}
                  />
                </p>
              </div>
              <div className="text-right text-xs text-[var(--text-secondary)]">
                Previsto no mês
                <div className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                  <MoneyText
                    minorAmount={data.subscriptionsSummary.expectedMonthlyMinor}
                    currency={currency}
                    hidden={privacyMode}
                  />
                </div>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <ReviewBoxCard />

      {customizing ? (
                <div className="mb-1.5 flex items-center justify-between rounded-[12px] border border-[var(--border-default)] bg-[var(--surface-card)] px-3 py-1.5 text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                    <IconGripVertical size={14} className="text-[var(--text-accent)]" />
                    {WIDGET_LABELS[w.id]}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveWidget(w.id, -1)}
                      disabled={idx === 0}
                      className="cursor-pointer rounded p-1 hover:bg-[var(--surface-elevated)] disabled:opacity-30"
                      title="Mover para cima"
                    >
                      <IconArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveWidget(w.id, 1)}
                      disabled={idx === layout.length - 1}
                      className="cursor-pointer rounded p-1 hover:bg-[var(--surface-elevated)] disabled:opacity-30"
                      title="Mover para baixo"
                    >
                      <IconArrowDown size={14} />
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
                      className="cursor-pointer rounded p-1 hover:bg-[var(--surface-elevated)]"
                      title={w.span === 'full' ? 'Meia largura' : 'Largura inteira'}
                    >
                      {w.span === 'full' ? (
                        <IconColumns2 size={14} />
                      ) : (
                        <IconMaximize size={14} />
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
