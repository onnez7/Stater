import { useTRPC } from '@stater/api-client';
import { useFormatMoney, usePrivacyMode, useSpaces } from '@stater/shared-hooks';
import type { Currency } from '@stater/validators';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Landmark,
  Plus,
  TrendingUp,
} from 'lucide-react';
import { GlassButton, GlassCard, StatusPill } from '../components/ui/Glass';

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
  const { activeSpace } = useSpaces();
  const { privacyMode } = usePrivacyMode();
  const formatMoney = useFormatMoney();

  const summaryQuery = useQuery(trpc.overview.summary.queryOptions());
  const data = summaryQuery.data;
  const currency = (data?.spaceCurrency ?? activeSpace?.baseCurrency ?? 'BRL') as Currency;

  const maxCatMinor = data?.spendingByCategory.reduce(
    (acc, c) => (c.amountMinor > acc ? c.amountMinor : acc),
    0n,
  ) ?? 0n;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-3xl font-semibold tracking-tight">Overview</h1>
            {activeSpace ? <StatusPill tone="accent">{activeSpace.name}</StatusPill> : null}
          </div>
          <p className="mt-1 text-sm text-[var(--stater-text-secondary)]">
            Patrimônio consolidado, fluxo do mês e lançamentos recentes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

      <div className="grid gap-4 lg:grid-cols-12">
        <GlassCard large className="lg:col-span-7">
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

        <GlassCard large className="flex flex-col justify-between lg:col-span-5">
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
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <GlassCard className="lg:col-span-5">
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

        <GlassCard className="lg:col-span-7">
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
      </div>
    </div>
  );
}
