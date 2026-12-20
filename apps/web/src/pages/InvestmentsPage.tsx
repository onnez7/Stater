import { useTRPC } from '@upside/api-client';
import { toMinorUnits } from '@upside/core';
import { useFormatMoney } from '@upside/shared-hooks';
import type {
  AssetClass,
  AssetCountry,
  Currency,
  ExchangeProvider,
  InvestmentTxType,
} from '@upside/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  IconAlertTriangle,
  IconArrowUpRight,
  IconBuildingBank,
  IconCoins,
  IconFileSpreadsheet,
  IconPlus,
  IconRefresh,
  IconShieldCheck,
  IconTrash,
  IconTrendingUp,
  IconX,
} from '@tabler/icons-react';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import {
  GlassButton,
  GlassCard,
  GlassInput,
  StatusPill,
} from '../components/ui/Glass';
import { InstitutionLogo } from '../components/ui/InstitutionLogo';

const ASSET_CLASS_LABELS: Record<AssetClass, string> = {
  fixed_income: 'Renda Fixa',
  stock_br: 'Ações BR',
  fii: 'FIIs',
  stock_us: 'Stocks US',
  etf: 'ETFs',
  fund: 'Fundos',
  crypto: 'Cripto',
  other: 'Outros',
};

const ASSET_CLASS_COLORS: Record<AssetClass, string> = {
  fixed_income: '#2BD97C',
  stock_br: '#FF6A1A',
  fii: '#3B82F6',
  stock_us: '#8B5CF6',
  etf: '#06B6D4',
  fund: '#EC4899',
  crypto: '#F59E0B',
  other: '#6D7078',
};

const TX_TYPE_LABELS: Record<InvestmentTxType, string> = {
  buy: 'Compra',
  sell: 'Venda',
  dividend: 'Dividendo',
  jcp: 'JCP',
  staking_yield: 'Staking / Earn',
  fee: 'Taxa',
};

type TabKey = 'portfolio' | 'connections' | 'dividends' | 'ir';

export function InvestmentsPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const formatMoney = useFormatMoney();

  const [tab, setTab] = useState<TabKey>('portfolio');
  const [irYear, setIrYear] = useState(() => new Date().getFullYear());

  const portfolioQuery = useQuery(trpc.investments.portfolio.queryOptions());
  const txsQuery = useQuery(trpc.investments.listTransactions.queryOptions());
  const connectionsQuery = useQuery(trpc.investments.listConnections.queryOptions());
  const taxQuery = useQuery(trpc.investments.taxSummary.queryOptions({ year: irYear }));
  const accountsQuery = useQuery(trpc.accounts.list.queryOptions());

  const invalidateAll = () => {
    void queryClient.invalidateQueries();
  };

  const refreshQuotes = useMutation(
    trpc.investments.refreshQuotes.mutationOptions({ onSuccess: invalidateAll }),
  );
  const createPos = useMutation(
    trpc.investments.createPosition.mutationOptions({ onSuccess: invalidateAll }),
  );
  const deletePos = useMutation(
    trpc.investments.deletePosition.mutationOptions({ onSuccess: invalidateAll }),
  );
  const recordTrade = useMutation(
    trpc.investments.recordTrade.mutationOptions({ onSuccess: invalidateAll }),
  );
  const connectExchange = useMutation(
    trpc.investments.connectExchange.mutationOptions({ onSuccess: invalidateAll }),
  );
  const syncExchange = useMutation(
    trpc.investments.syncConnection.mutationOptions({ onSuccess: invalidateAll }),
  );
  const disconnectExchange = useMutation(
    trpc.investments.disconnectExchange.mutationOptions({ onSuccess: invalidateAll }),
  );

  // Add Position Modal
  const [newPosOpen, setNewPosOpen] = useState(false);
  const [posTicker, setPosTicker] = useState('');
  const [posName, setPosName] = useState('');
  const [posClass, setPosClass] = useState<AssetClass>('stock_br');
  const [posCurrency, setPosCurrency] = useState<Currency>('BRL');
  const [posCountry, setPosCountry] = useState<AssetCountry>('BR');
  const [posQty, setPosQty] = useState('10');
  const [posAvgPrice, setPosAvgPrice] = useState('');
  const [posCurrPrice, setPosCurrPrice] = useState('');
  const [posAccId, setPosAccId] = useState('');

  // Record Trade Modal
  const [tradeOpen, setTradeOpen] = useState(false);
  const [tradePosId, setTradePosId] = useState('');
  const [tradeType, setTradeType] = useState<InvestmentTxType>('buy');
  const [tradeDate, setTradeDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [tradeQty, setTradeQty] = useState('10');
  const [tradePrice, setTradePrice] = useState('');
  const [tradeTotal, setTradeTotal] = useState('');

  // Connect Exchange / Wise Modal
  const [connProvider, setConnProvider] = useState<ExchangeProvider | null>(null);
  const [connLabel, setConnLabel] = useState('');
  const [connKey, setConnKey] = useState('');
  const [connSecret, setConnSecret] = useState('');
  const [banner, setBanner] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const portfolio = portfolioQuery.data;
  const baseCurr = portfolio?.spaceCurrency ?? 'BRL';
  const positions = portfolio?.positions ?? [];
  const investmentAccounts = portfolio?.investmentAccounts ?? [];
  const txs = txsQuery.data ?? [];
  const connections = connectionsQuery.data ?? [];

  async function handleCreatePos(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const qty = Number.parseFloat(posQty.replace(',', '.')) || 0;
    const avg = Number.parseFloat(posAvgPrice.replace(',', '.')) || 0;
    const curr = Number.parseFloat(posCurrPrice.replace(',', '.')) || avg;
    await createPos.mutateAsync({
      accountId: posAccId || null,
      assetClass: posClass,
      ticker: posTicker.trim().toUpperCase(),
      name: posName.trim() || posTicker.trim().toUpperCase(),
      currency: posCurrency,
      country: posCountry,
      quantity: qty,
      averagePriceMinor: toMinorUnits(avg, posCurrency),
      currentPriceMinor: toMinorUnits(curr, posCurrency),
    });
    setNewPosOpen(false);
    setPosTicker('');
    setPosName('');
    setPosAvgPrice('');
    setPosCurrPrice('');
  }

  async function handleRecordTrade(e: React.FormEvent) {
    e.preventDefault();
    if (!tradePosId) return;
    const targetPos = positions.find((p) => p.id === tradePosId);
    const curr = (targetPos?.currency ?? 'BRL') as Currency;
    const qty = Number.parseFloat(tradeQty.replace(',', '.')) || 0;
    const unit = Number.parseFloat(tradePrice.replace(',', '.')) || 0;
    const totalNum = Number.parseFloat(tradeTotal.replace(',', '.'));

    await recordTrade.mutateAsync({
      positionId: tradePosId,
      type: tradeType,
      date: tradeDate,
      quantity: qty,
      unitPriceMinor: toMinorUnits(unit, curr),
      ...(Number.isFinite(totalNum) && totalNum > 0
        ? { totalMinor: toMinorUnits(totalNum, curr) }
        : {}),
      currency: curr,
    });
    setTradeOpen(false);
    setTradePrice('');
    setTradeTotal('');
  }

  async function handleConnectExchange(e: React.FormEvent) {
    e.preventDefault();
    if (!connProvider) return;
    setErrorMsg(null);
    setBanner(null);
    try {
      const res = await connectExchange.mutateAsync({
        provider: connProvider,
        label: connLabel.trim() || undefined,
        apiKey: connKey.trim(),
        apiSecret: connSecret.trim() || null,
      });
      setBanner(
        `Conectado (${res.accountsSynced} conta(s) e ${res.positionsSynced} posição(ões) sincronizadas).`,
      );
      setConnProvider(null);
      setConnLabel('');
      setConnKey('');
      setConnSecret('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao conectar integração');
    }
  }

  const dividendTxs = txs.filter(
    (t) => t.type === 'dividend' || t.type === 'jcp' || t.type === 'staking_yield',
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Investimentos, Cripto & Exterior</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Ações B3/US, FIIs, Renda Fixa, BTG, C6, Avenue (Pluggy), Binance, Mercado Bitcoin e apoio ao IR.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <GlassButton
            onClick={async () => {
              const res = await refreshQuotes.mutateAsync();
              setBanner(`${res.updatedCount} cotação(ões) atualizada(s).`);
            }}
            disabled={refreshQuotes.isPending}
          >
            <IconRefresh size={16} />
            {refreshQuotes.isPending ? 'Atualizando...' : 'Atualizar cotações'}
          </GlassButton>
          {positions.length > 0 ? (
            <GlassButton
              onClick={() => {
                setTradePosId(positions[0]!.id);
                setTradeOpen(true);
              }}
            >
              <IconArrowUpRight size={16} />
              Lançar operação
            </GlassButton>
          ) : null}
          <GlassButton variant="primary" onClick={() => setNewPosOpen(true)}>
            <IconPlus size={16} />
            Novo ativo
          </GlassButton>
        </div>
      </div>

      {banner ? (
        <div className="flex items-center justify-between rounded-[16px] border border-[var(--status-success)]/30 bg-[var(--status-success)]/10 px-4 py-2.5 text-xs text-[var(--status-success)]">
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer">
            <IconX size={14} />
          </button>
        </div>
      ) : null}
      {errorMsg ? (
        <div className="rounded-[16px] border border-[var(--status-error)]/30 bg-[var(--status-error)]/10 px-4 py-2.5 text-xs text-[var(--status-error)]">
          {errorMsg}
        </div>
      ) : null}

      {/* Bento Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <GlassCard>
          <div className="text-xs text-[var(--text-muted)]">Patrimônio investido</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {formatMoney(
              portfolio?.totalWithBrokerageCashMinor ?? portfolio?.totalValueMinor ?? 0n,
              baseCurr,
            )}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            Posições: {formatMoney(portfolio?.totalValueMinor ?? 0n, baseCurr)} · Custo:{' '}
            {formatMoney(portfolio?.totalCostMinor ?? 0n, baseCurr)}
          </div>
        </GlassCard>

        <GlassCard>
          <div className="text-xs text-[var(--text-muted)]">Resultado não realizado</div>
          <div
            className={`mt-1 text-2xl font-semibold tabular-nums ${
              (portfolio?.unrealizedGainMinor ?? 0n) >= 0n
                ? 'text-[var(--status-success)]'
                : 'text-[var(--status-error)]'
            }`}
          >
            {formatMoney(portfolio?.unrealizedGainMinor ?? 0n, baseCurr)}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            {(portfolio?.unrealizedGainPct ?? 0) >= 0 ? '+' : ''}
            {portfolio?.unrealizedGainPct ?? 0}% sobre o custo
          </div>
        </GlassCard>

        <GlassCard>
          <div className="text-xs text-[var(--text-muted)]">Cripto & Exterior</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-[var(--status-warning)]">
            {formatMoney(portfolio?.cryptoTotalMinor ?? 0n, baseCurr)}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            {investmentAccounts.length} conta(s) · {connections.length} exchange(s)
          </div>
        </GlassCard>

        <GlassCard>
          <div className="text-xs text-[var(--text-muted)]">Proventos & Earn (12m)</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums text-[var(--status-success)]">
            {formatMoney(portfolio?.dividends12mMinor ?? 0n, baseCurr)}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            Dividendos, JCP e Staking
          </div>
        </GlassCard>
      </div>

      {/* Tabs */}
      <div className="flex w-fit flex-wrap gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--surface-card)] p-1">
        {(
          [
            { id: 'portfolio', label: 'Carteira' },
            { id: 'connections', label: 'Corretoras & Cripto' },
            { id: 'dividends', label: 'Proventos & Operações' },
            { id: 'ir', label: 'Apoio ao IR' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`cursor-pointer rounded-full px-4 py-1.5 text-xs font-medium transition ${
              tab === item.id
                ? 'bg-[var(--action-primary)] text-[var(--text-on-accent)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'portfolio' ? (
        <div className="space-y-4">
          {investmentAccounts.length > 0 ? (
            <GlassCard className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">
                  Contas & Corretoras Conectadas ({investmentAccounts.length})
                </h2>
                <Link to="/settings" className="text-xs text-[var(--text-accent)] hover:underline">
                  Gerenciar Pluggy / Open Finance
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {investmentAccounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="flex items-center justify-between gap-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <InstitutionLogo
                        name={acc.institution || acc.name}
                        logoUrl={acc.logoUrl}
                        color={acc.color}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                          {acc.name}
                        </div>
                        <div className="truncate text-[11px] text-[var(--text-muted)]">
                          {acc.institution || (acc.type === 'crypto' ? 'Cripto' : 'Corretora')} ·{' '}
                          {acc.currency}
                        </div>
                      </div>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        {formatMoney(acc.balanceMinor, acc.currency)}
                      </div>
                      {acc.currency !== baseCurr ? (
                        <div className="text-[10px] text-[var(--text-muted)]">
                          ≈ {formatMoney(acc.balanceSpaceMinor, baseCurr)}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </GlassCard>
          ) : null}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Allocation */}
            <GlassCard className="lg:col-span-6 space-y-3">
              <h2 className="text-sm font-semibold">Alocação por classe</h2>
              {(portfolio?.byClass.length ?? 0) === 0 ? (
                <p className="text-xs text-[var(--Upside-text-muted)]">
                  Adicione ativos manualmente ou conecte Binance, Mercado Bitcoin ou Pluggy.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {portfolio?.byClass.map((c) => (
                    <div key={c.key} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium">{ASSET_CLASS_LABELS[c.key]}</span>
                        <span className="tabular-nums text-[var(--Upside-text-secondary)]">
                          {formatMoney(c.valueMinor, baseCurr)} ({c.pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-white/[0.07]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${c.pct}%`,
                            backgroundColor: ASSET_CLASS_COLORS[c.key],
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </GlassCard>

            {/* Benchmarks */}
            <GlassCard className="lg:col-span-6 space-y-3">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <IconTrendingUp size={16} className="text-[var(--text-accent)]" />
                Rentabilidade comparada a benchmarks
              </h2>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {portfolio?.benchmarks.map((bm) => (
                  <div
                    key={bm.key}
                    className={`rounded-2xl border p-3 ${
                      bm.key === 'portfolio'
                        ? 'border-[#FF6A1A]/40 bg-[#FF6A1A]/10'
                        : 'border-white/10 bg-white/[0.03]'
                    }`}
                  >
                    <div className="text-[11px] text-[var(--Upside-text-muted)]">{bm.label}</div>
                    <div
                      className={`mt-1 text-base font-semibold tabular-nums ${
                        bm.returnPct >= 0 ? 'text-[#2BD97C]' : 'text-[#FF8A98]'
                      }`}
                    >
                      {bm.returnPct >= 0 ? '+' : ''}
                      {bm.returnPct}%
                    </div>
                  </div>
                ))}
              </div>
            </GlassCard>
          </div>

          {/* Holdings Table */}
          <GlassCard>
            <h2 className="mb-3 text-sm font-semibold">Posições em carteira ({positions.length})</h2>
            {positions.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--Upside-text-muted)]">
                Nenhum ativo cadastrado ainda.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 text-[var(--Upside-text-muted)]">
                    <tr>
                      <th className="py-2 pr-4">Ativo</th>
                      <th className="py-2 pr-4">Classe</th>
                      <th className="py-2 pr-4 text-right">Qtd.</th>
                      <th className="py-2 pr-4 text-right">Preço médio</th>
                      <th className="py-2 pr-4 text-right">Cotação</th>
                      <th className="py-2 pr-4 text-right">Posição ({baseCurr})</th>
                      <th className="py-2 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {positions.map((pos) => (
                      <tr key={pos.id}>
                        <td className="py-2.5 pr-4">
                          <div className="flex items-center gap-2.5">
                            {pos.institution || pos.institutionLogo ? (
                              <InstitutionLogo
                                name={pos.institution || pos.accountName || pos.ticker}
                                logoUrl={pos.institutionLogo}
                                size="sm"
                              />
                            ) : null}
                            <div>
                              <div className="font-semibold text-[var(--text-primary)]">
                                {pos.ticker}
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)]">
                                {pos.name}
                                {pos.accountName ? ` · ${pos.accountName}` : ` · ${pos.source}`}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 pr-4">
                          <StatusPill tone="neutral">{ASSET_CLASS_LABELS[pos.assetClass]}</StatusPill>
                        </td>
                        <td className="py-2.5 pr-4 text-right tabular-nums">{pos.quantity}</td>
                        <td className="py-2.5 pr-4 text-right tabular-nums">
                          {formatMoney(pos.averagePriceMinor, pos.currency)}
                        </td>
                        <td className="py-2.5 pr-4 text-right tabular-nums">
                          {formatMoney(pos.currentPriceMinor, pos.currency)}
                        </td>
                        <td className="py-2.5 pr-4 text-right">
                          <div className="font-semibold text-white tabular-nums">
                            {formatMoney(pos.valueSpaceMinor, baseCurr)}
                          </div>
                          <div
                            className={`text-[10px] tabular-nums ${
                              pos.gainPct >= 0 ? 'text-[#2BD97C]' : 'text-[#FF8A98]'
                            }`}
                          >
                            {pos.gainPct >= 0 ? '+' : ''}
                            {pos.gainPct}%
                          </div>
                        </td>
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <GlassButton
                              className="px-2.5 py-1 text-[11px]"
                              onClick={() => {
                                setTradePosId(pos.id);
                                setTradeOpen(true);
                              }}
                            >
                              + Op.
                            </GlassButton>
                            <button
                              type="button"
                              onClick={() => deletePos.mutate({ id: pos.id })}
                              className="cursor-pointer rounded-full p-1.5 text-[var(--status-error)] hover:bg-[var(--status-error)]/15"
                            >
                              <IconTrash size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </GlassCard>
        </div>
      ) : null}

      {tab === 'connections' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <GlassCard className="space-y-3">
              <div className="flex items-center gap-2.5 font-semibold">
                <InstitutionLogo name="Binance" size="sm" />
                Binance
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Importa Spot + Simple Earn com verificação automática de chave somente leitura (sem
                saque).
              </p>
              <GlassButton
                variant="primary"
                onClick={() => {
                  setErrorMsg(null);
                  setConnProvider('binance');
                  setConnLabel('Binance');
                }}
              >
                <IconCoins size={15} />
                Conectar Binance
              </GlassButton>
            </GlassCard>

            <GlassCard className="space-y-3">
              <div className="flex items-center gap-2.5 font-semibold">
                <InstitutionLogo name="Mercado Bitcoin" size="sm" />
                Mercado Bitcoin (v4)
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Lê saldos em cripto e BRL direto da API v4 oficial e atualiza cotações em reais.
              </p>
              <GlassButton
                variant="primary"
                onClick={() => {
                  setErrorMsg(null);
                  setConnProvider('mercado_bitcoin');
                  setConnLabel('Mercado Bitcoin');
                }}
              >
                <IconBuildingBank size={15} />
                Conectar Mercado Bitcoin
              </GlassButton>
            </GlassCard>

            <GlassCard className="space-y-3">
              <div className="flex items-center gap-2.5 font-semibold">
                <InstitutionLogo name="BTG Pactual" size="sm" />
                BTG, C6, Avenue, XP & Wise
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Conecte bancos, corretoras no Brasil e contas no exterior (Avenue, Wise) via Pluggy
                Open Finance em Configurações.
              </p>
              <Link to="/settings">
                <GlassButton variant="secondary">Abrir Conexões Pluggy</GlassButton>
              </Link>
            </GlassCard>
          </div>

          <GlassCard className="space-y-3">
            <h2 className="text-sm font-semibold">Integrações conectadas ({connections.length})</h2>
            {connections.length === 0 ? (
              <p className="text-xs text-[var(--Upside-text-muted)]">
                Nenhuma corretora ou conta internacional conectada neste espaço ainda.
              </p>
            ) : (
              <div className="space-y-2">
                {connections.map((conn) => (
                  <div
                    key={conn.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-white">{conn.label}</span>
                        <StatusPill tone={conn.status === 'error' ? 'warning' : 'success'}>
                          {conn.readOnlyVerified ? 'Somente leitura ✓' : conn.status}
                        </StatusPill>
                      </div>
                      <div className="text-[var(--Upside-text-muted)]">
                        Provedor: {conn.provider}
                        {conn.lastSyncedAt
                          ? ` · Sincronizado: ${new Date(conn.lastSyncedAt).toLocaleString('pt-BR')}`
                          : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <GlassButton
                        onClick={() => syncExchange.mutate({ id: conn.id })}
                        disabled={syncExchange.isPending}
                      >
                        <IconRefresh size={14} />
                        Sincronizar
                      </GlassButton>
                      <GlassButton
                        variant="danger"
                        onClick={() => disconnectExchange.mutate({ id: conn.id })}
                      >
                        <IconTrash size={14} />
                      </GlassButton>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      ) : null}

      {tab === 'dividends' ? (
        <GlassCard className="space-y-3">
          <h2 className="text-sm font-semibold">
            Histórico de operações & proventos ({txs.length}, {dividendTxs.length} provento(s))
          </h2>
          {txs.length === 0 ? (
            <p className="text-xs text-[var(--Upside-text-muted)]">
              Nenhuma operação registrada ainda.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.06] text-xs">
              {txs.map((t) => (
                <div key={t.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <div className="font-semibold text-white">
                      {t.ticker} · {TX_TYPE_LABELS[t.type]}
                    </div>
                    <div className="text-[var(--Upside-text-muted)]">
                      {t.date} · Qtd: {t.quantity}
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="font-semibold text-white">
                      {formatMoney(t.totalMinor, t.currency)}
                    </div>
                    {t.realizedGainMinor !== null ? (
                      <div
                        className={`text-[10px] ${
                          t.realizedGainMinor >= 0n ? 'text-[#2BD97C]' : 'text-[#FF8A98]'
                        }`}
                      >
                        Ganho realizado: {formatMoney(t.realizedGainMinor, t.currency)}
                      </div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      ) : null}

      {tab === 'ir' ? (
        <div className="space-y-4">
          <GlassCard className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <IconFileSpreadsheet size={18} className="text-[var(--text-accent)]" />
              Apoio ao Imposto de Renda · Ano-base
            </div>
            <input
              type="number"
              min={2020}
              max={2035}
              value={irYear}
              onChange={(e) => setIrYear(Number(e.target.value) || new Date().getFullYear())}
              className="w-28 rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-1.5 text-sm text-white"
            />
          </GlassCard>

          <GlassCard className="space-y-3">
            <h3 className="text-sm font-semibold">Bens e Direitos (Custo de aquisição em BRL)</h3>
            {(taxQuery.data?.bensEDireitos.length ?? 0) === 0 ? (
              <p className="text-xs text-[var(--Upside-text-muted)]">Nenhum ativo em custódia.</p>
            ) : (
              <div className="divide-y divide-white/[0.06] text-xs">
                {taxQuery.data?.bensEDireitos.map((b) => (
                  <div key={b.positionId} className="flex items-center justify-between py-2">
                    <div>
                      <span className="font-semibold text-white">{b.ticker}</span> · {b.name} (Qtd:{' '}
                      {b.quantity})
                    </div>
                    <div className="tabular-nums text-right">
                      <div className="font-semibold text-white">
                        Custo: {formatMoney(b.costBrlMinor, 'BRL')}
                      </div>
                      <div className="text-[11px] text-[var(--Upside-text-muted)]">
                        Mercado: {formatMoney(b.marketBrlMinor, 'BRL')}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          <GlassCard className="space-y-3">
            <h3 className="text-sm font-semibold">Vendas & Isenções mensais ({irYear})</h3>
            {(taxQuery.data?.monthlyGains.length ?? 0) === 0 ? (
              <p className="text-xs text-[var(--Upside-text-muted)]">
                Nenhuma venda ou provento registrado em {irYear}.
              </p>
            ) : (
              <div className="space-y-2 text-xs">
                {taxQuery.data?.monthlyGains.map((m) => (
                  <div
                    key={m.yearMonth}
                    className="rounded-2xl border border-white/10 bg-white/[0.03] p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-white">{m.yearMonth}</span>
                      <span className="tabular-nums text-[#2BD97C]">
                        Ganho realizado: {formatMoney(m.realizedGainBrlMinor, 'BRL')}
                      </span>
                    </div>
                    <div className="mt-1 text-[var(--Upside-text-secondary)]">
                      Vendas Ações BR: {formatMoney(m.stockBrSalesBrlMinor, 'BRL')} · Cripto:{' '}
                      {formatMoney(m.cryptoSalesBrlMinor, 'BRL')} · Proventos:{' '}
                      {formatMoney(m.dividendsBrlMinor, 'BRL')}
                    </div>
                    {m.exceedsStockBrExemption || m.exceedsCryptoExemption ? (
                      <div className="mt-1.5 flex items-center gap-1.5 text-[var(--status-warning)]">
                        <IconAlertTriangle size={14} />
                        {m.exceedsStockBrExemption
                          ? 'Vendas de ações BR acima de R$ 20.000/mês. '
                          : ''}
                        {m.exceedsCryptoExemption ? 'Vendas de cripto acima de R$ 35.000/mês.' : ''}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      ) : null}

      {/* New Position Modal */}
      {newPosOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setNewPosOpen(false)}
        >
          <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <GlassCard large className="space-y-4 bg-[#131317]/95">
              <h2 className="text-lg font-semibold">Adicionar ativo</h2>
              <form onSubmit={handleCreatePos} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <GlassInput
                    label="Ticker"
                    placeholder="PETR4, AAPL, BTC"
                    value={posTicker}
                    onChange={(e) => setPosTicker(e.target.value)}
                    required
                  />
                  <GlassInput
                    label="Nome"
                    placeholder="Petrobras PN"
                    value={posName}
                    onChange={(e) => setPosName(e.target.value)}
                    required
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={posClass}
                    onChange={(e) => setPosClass(e.target.value as AssetClass)}
                    className="rounded-2xl border border-white/10 bg-[#1B1B20] px-2.5 py-2 text-xs text-white"
                  >
                    {Object.entries(ASSET_CLASS_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                  <select
                    value={posCurrency}
                    onChange={(e) => setPosCurrency(e.target.value as Currency)}
                    className="rounded-2xl border border-white/10 bg-[#1B1B20] px-2.5 py-2 text-xs text-white"
                  >
                    <option value="BRL">BRL</option>
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                  </select>
                  <select
                    value={posCountry}
                    onChange={(e) => setPosCountry(e.target.value as AssetCountry)}
                    className="rounded-2xl border border-white/10 bg-[#1B1B20] px-2.5 py-2 text-xs text-white"
                  >
                    <option value="BR">BR</option>
                    <option value="US">US</option>
                    <option value="EU">EU</option>
                    <option value="GLOBAL">Global</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <GlassInput
                    label="Quantidade"
                    value={posQty}
                    onChange={(e) => setPosQty(e.target.value)}
                    required
                  />
                  <GlassInput
                    label="Preço médio"
                    value={posAvgPrice}
                    onChange={(e) => setPosAvgPrice(e.target.value)}
                    required
                  />
                  <GlassInput
                    label="Preço atual"
                    value={posCurrPrice}
                    onChange={(e) => setPosCurrPrice(e.target.value)}
                  />
                </div>
                <select
                  value={posAccId}
                  onChange={(e) => setPosAccId(e.target.value)}
                  className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2 text-xs text-white"
                >
                  <option value="">Sem conta vinculada</option>
                  {(accountsQuery.data ?? []).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <div className="flex justify-end gap-2">
                  <GlassButton type="button" variant="ghost" onClick={() => setNewPosOpen(false)}>
                    Cancelar
                  </GlassButton>
                  <GlassButton type="submit" variant="primary" disabled={createPos.isPending}>
                    Salvar ativo
                  </GlassButton>
                </div>
              </form>
            </GlassCard>
          </div>
        </div>
      ) : null}

      {/* Trade / Dividend Modal */}
      {tradeOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setTradeOpen(false)}
        >
          <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <GlassCard large className="space-y-4 bg-[#131317]/95">
              <h2 className="text-lg font-semibold">Lançar operação / provento</h2>
              <form onSubmit={handleRecordTrade} className="space-y-3">
                <select
                  value={tradePosId}
                  onChange={(e) => setTradePosId(e.target.value)}
                  className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2 text-sm text-white"
                >
                  {positions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.ticker} · {p.name}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={tradeType}
                    onChange={(e) => setTradeType(e.target.value as InvestmentTxType)}
                    className="rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2 text-sm text-white"
                  >
                    {Object.entries(TX_TYPE_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                  <GlassInput
                    type="date"
                    value={tradeDate}
                    onChange={(e) => setTradeDate(e.target.value)}
                    required
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <GlassInput
                    label="Quantidade"
                    value={tradeQty}
                    onChange={(e) => setTradeQty(e.target.value)}
                  />
                  <GlassInput
                    label="Preço unitário"
                    value={tradePrice}
                    onChange={(e) => setTradePrice(e.target.value)}
                  />
                  <GlassInput
                    label="Total (provento)"
                    value={tradeTotal}
                    onChange={(e) => setTradeTotal(e.target.value)}
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <GlassButton type="button" variant="ghost" onClick={() => setTradeOpen(false)}>
                    Cancelar
                  </GlassButton>
                  <GlassButton type="submit" variant="primary" disabled={recordTrade.isPending}>
                    Registrar
                  </GlassButton>
                </div>
              </form>
            </GlassCard>
          </div>
        </div>
      ) : null}

      {/* Connect Exchange Modal */}
      {connProvider ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setConnProvider(null)}
        >
          <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <GlassCard large className="space-y-4">
              <div className="flex items-center gap-2 text-lg font-semibold">
                <IconShieldCheck size={20} className="text-[var(--status-success)]" />
                Conectar {connLabel || connProvider}
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                {connProvider === 'binance'
                  ? 'Use uma chave API somente leitura (sem permissão de saque ou trade).'
                  : 'Informe o Login e Password gerados na API v4 do Mercado Bitcoin.'}
              </p>
              <form onSubmit={handleConnectExchange} className="space-y-3">
                <GlassInput
                  label="Nome da conexão"
                  value={connLabel}
                  onChange={(e) => setConnLabel(e.target.value)}
                />
                <GlassInput
                  label={connProvider === 'mercado_bitcoin' ? 'Login (API v4)' : 'API Key'}
                  value={connKey}
                  onChange={(e) => setConnKey(e.target.value)}
                  required
                />
                <GlassInput
                  label={connProvider === 'mercado_bitcoin' ? 'Password (API v4)' : 'API Secret'}
                  type="password"
                  value={connSecret}
                  onChange={(e) => setConnSecret(e.target.value)}
                  required
                />
                <div className="flex justify-end gap-2">
                  <GlassButton
                    type="button"
                    variant="ghost"
                    onClick={() => setConnProvider(null)}
                  >
                    Cancelar
                  </GlassButton>
                  <GlassButton type="submit" variant="primary" disabled={connectExchange.isPending}>
                    {connectExchange.isPending ? 'Validando...' : 'Conectar e sincronizar'}
                  </GlassButton>
                </div>
              </form>
            </GlassCard>
          </div>
        </div>
      ) : null}
    </div>
  );
}
