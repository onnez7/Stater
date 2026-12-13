import { useTRPC } from '@stater/api-client';
import { toMinorUnits } from '@stater/core';
import { useFormatMoney, useSpaces } from '@stater/shared-hooks';
import { spaceAccentPresets } from '@stater/ui-tokens';
import type { AccountType, Currency } from '@stater/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Archive, Landmark, Plus, RefreshCw, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { PluggyConnectButton } from '../components/pluggy/PluggyConnectButton';
import { GlassButton, GlassCard, GlassInput, StatusPill } from '../components/ui/Glass';

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: 'Conta Corrente',
  savings: 'Poupança',
  credit_card: 'Cartão de Crédito',
  investment: 'Investimento',
  crypto: 'Cripto',
  cash: 'Dinheiro Vivo',
  property: 'Imóvel',
  vehicle: 'Veículo',
  loan: 'Empréstimo / Financiamento',
  other_asset: 'Outro Ativo',
  other_liability: 'Outro Passivo',
};

export function AccountsPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { activeSpace } = useSpaces();
  const formatMoney = useFormatMoney();

  const accountsQuery = useQuery(trpc.accounts.list.queryOptions());
  const fxQuery = useQuery(trpc.fx.rates.queryOptions());
  const pluggyConfigQuery = useQuery(trpc.pluggy.getConfig.queryOptions());

  const createAccount = useMutation(
    trpc.accounts.create.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const adjustBalance = useMutation(
    trpc.accounts.adjustBalance.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const archiveAccount = useMutation(
    trpc.accounts.archive.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const deleteAccount = useMutation(
    trpc.accounts.delete.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const syncFx = useMutation(
    trpc.fx.syncNow.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const upsertRate = useMutation(
    trpc.fx.upsertRate.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );

  const [newOpen, setNewOpen] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('checking');
  const [currency, setCurrency] = useState<Currency>('BRL');
  const [initialAmount, setInitialAmount] = useState('0');
  const [institution, setInstitution] = useState('');
  const [color, setColor] = useState<string>(spaceAccentPresets[0].hex);

  const [adjustTarget, setAdjustTarget] = useState<{
    id: string;
    name: string;
    currency: Currency;
    balanceMinor: bigint;
  } | null>(null);
  const [adjustValue, setAdjustValue] = useState('');
  const [createAdjTx, setCreateAdjTx] = useState(true);

  const [fxEditOpen, setFxEditOpen] = useState(false);
  const [fxCurrency, setFxCurrency] = useState<Currency>('USD');
  const [fxRateInput, setFxRateInput] = useState('5.80');

  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleteWithTransactions, setDeleteWithTransactions] = useState(true);

  const accounts = accountsQuery.data ?? [];
  const assets = accounts.filter((a) => a.classification === 'asset');
  const liabilities = accounts.filter((a) => a.classification === 'liability');

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const numeric = Number.parseFloat(initialAmount.replace(',', '.')) || 0;
    const minor = toMinorUnits(numeric, currency);
    await createAccount.mutateAsync({
      name,
      type,
      currency,
      balanceMinor: minor,
      institution: institution || null,
      color,
    });
    setName('');
    setInstitution('');
    setInitialAmount('0');
    setNewOpen(false);
  }

  async function handleAdjustSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustTarget) return;
    const numeric = Number.parseFloat(adjustValue.replace(',', '.')) || 0;
    await adjustBalance.mutateAsync({
      accountId: adjustTarget.id,
      newBalanceMinor: toMinorUnits(numeric, adjustTarget.currency),
      createAdjustmentTransaction: createAdjTx,
    });
    setAdjustTarget(null);
  }

  async function handleUpsertFx(e: React.FormEvent) {
    e.preventDefault();
    const rate = Number.parseFloat(fxRateInput.replace(',', '.'));
    if (!rate || rate <= 0) return;
    await upsertRate.mutateAsync({ baseCurrency: fxCurrency, quoteCurrency: 'BRL', rate });
    setFxEditOpen(false);
  }

  const rates = fxQuery.data?.rates;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-3xl font-semibold tracking-tight">Contas & Câmbio</h1>
            {activeSpace ? <StatusPill tone="accent">{activeSpace.name}</StatusPill> : null}
          </div>
          <p className="mt-1 text-sm text-[var(--stater-text-secondary)]">
            Bancos, cartões, contas no exterior (USD/EUR), cripto e bens em múltiplas moedas
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pluggyConfigQuery.data?.configured ? (
            <PluggyConnectButton label="Conectar banco" variant="secondary" />
          ) : (
            <Link
              to="/settings"
              className="inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.08] px-4 py-2 text-sm text-[var(--stater-text-primary)] hover:bg-white/[0.13]"
            >
              Open Finance
            </Link>
          )}
          <GlassButton variant="primary" onClick={() => setNewOpen(true)}>
            <Plus className="h-4 w-4" />
            Nova conta
          </GlassButton>
        </div>
      </header>

      <GlassCard className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-semibold uppercase tracking-wider text-[var(--stater-text-secondary)]">
            Câmbio base BRL
          </span>
          {rates ? (
            <>
              <StatusPill>1 USD = R$ {rates.USD.toFixed(2)}</StatusPill>
              <StatusPill>1 EUR = R$ {rates.EUR.toFixed(2)}</StatusPill>
              <StatusPill>1 GBP = R$ {rates.GBP.toFixed(2)}</StatusPill>
              <StatusPill>1 BTC = R$ {rates.BTC.toLocaleString('pt-BR')}</StatusPill>
            </>
          ) : null}
          {fxQuery.data?.lastUpdated ? (
            <span className="text-[var(--stater-text-muted)]">
              Atualizado em {fxQuery.data.lastUpdated}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <GlassButton type="button" onClick={() => setFxEditOpen(true)}>
            Ajustar manual
          </GlassButton>
          <GlassButton
            type="button"
            onClick={() => syncFx.mutate()}
            disabled={syncFx.isPending}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncFx.isPending ? 'animate-spin' : ''}`} />
            Atualizar cotações
          </GlassButton>
        </div>
      </GlassCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <GlassCard large className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Ativos ({assets.length})</h2>
            <StatusPill tone="success">Contas e reservas</StatusPill>
          </div>
          {assets.length === 0 ? (
            <p className="text-xs text-[var(--stater-text-muted)]">
              Nenhum ativo cadastrado neste espaço ainda.
            </p>
          ) : (
            <div className="space-y-2.5">
              {assets.map((acc) => (
                <div
                  key={acc.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                      style={{ backgroundColor: acc.color }}
                    >
                      <Landmark className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">{acc.name}</div>
                      <div className="text-xs text-[var(--stater-text-muted)]">
                        {ACCOUNT_TYPE_LABELS[acc.type]}
                        {acc.institution ? ` · ${acc.institution}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="tabular-nums text-sm font-semibold">
                        {formatMoney(acc.balanceMinor, acc.currency)}
                      </div>
                      {acc.currency !== acc.spaceCurrency ? (
                        <div className="tabular-nums text-[11px] text-[var(--stater-text-muted)]">
                          ≈ {formatMoney(acc.balanceInSpaceCurrencyMinor, acc.spaceCurrency)}
                        </div>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      title="Ajustar saldo"
                      onClick={() => {
                        setAdjustTarget({
                          id: acc.id,
                          name: acc.name,
                          currency: acc.currency,
                          balanceMinor: acc.balanceMinor,
                        });
                        setAdjustValue((Number(acc.balanceMinor) / 100).toString());
                      }}
                      className="cursor-pointer rounded-full bg-white/[0.06] p-2 text-[var(--stater-text-secondary)] hover:text-white"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Arquivar"
                      onClick={() => archiveAccount.mutate({ id: acc.id, archived: true })}
                      className="cursor-pointer rounded-full bg-white/[0.06] p-2 text-[var(--stater-text-secondary)] hover:text-white"
                    >
                      <Archive className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Excluir"
                      onClick={() => {
                        setDeleteWithTransactions(true);
                        setDeleteTarget({ id: acc.id, name: acc.name });
                      }}
                      className="cursor-pointer rounded-full bg-white/[0.06] p-2 text-[#FF8A98] hover:bg-[#FF5468]/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>

        <GlassCard large className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Passivos ({liabilities.length})</h2>
            <StatusPill tone="warning">Cartões e dívidas</StatusPill>
          </div>
          {liabilities.length === 0 ? (
            <p className="text-xs text-[var(--stater-text-muted)]">
              Nenhum cartão ou empréstimo cadastrado neste espaço.
            </p>
          ) : (
            <div className="space-y-2.5">
              {liabilities.map((acc) => (
                <div
                  key={acc.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                      style={{ backgroundColor: acc.color }}
                    >
                      <Landmark className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">{acc.name}</div>
                      <div className="text-xs text-[var(--stater-text-muted)]">
                        {ACCOUNT_TYPE_LABELS[acc.type]}
                        {acc.institution ? ` · ${acc.institution}` : ''}
                      </div>
                      {acc.type === 'credit_card' ? (
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--stater-text-secondary)]">
                          {acc.creditLimitMinor && acc.creditLimitMinor > 0n ? (
                            <span>
                              Limite: {formatMoney(acc.creditLimitMinor, acc.currency)} · Disponível:{' '}
                              {formatMoney(acc.availableLimitMinor ?? 0n, acc.currency)}
                            </span>
                          ) : (
                            <Link to="/cards" className="text-[#FF9B5E] hover:underline">
                              Limite não informado · Definir em Cartões
                            </Link>
                          )}
                          {acc.spendingLimitMinor && acc.spendingLimitMinor > 0n ? (
                            <span>
                              · Teto mensal: {formatMoney(acc.spendingLimitMinor, acc.currency)}
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="tabular-nums text-sm font-semibold text-[#FF8A98]">
                      {formatMoney(acc.balanceMinor, acc.currency)}
                    </div>
                    <button
                      type="button"
                      title="Ajustar saldo"
                      onClick={() => {
                        setAdjustTarget({
                          id: acc.id,
                          name: acc.name,
                          currency: acc.currency,
                          balanceMinor: acc.balanceMinor,
                        });
                        setAdjustValue((Number(acc.balanceMinor) / 100).toString());
                      }}
                      className="cursor-pointer rounded-full bg-white/[0.06] p-2 text-[var(--stater-text-secondary)] hover:text-white"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Excluir"
                      onClick={() => {
                        setDeleteWithTransactions(true);
                        setDeleteTarget({ id: acc.id, name: acc.name });
                      }}
                      className="cursor-pointer rounded-full bg-white/[0.06] p-2 text-[#FF8A98] hover:bg-[#FF5468]/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      </div>

      {newOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <GlassCard large className="w-full max-w-md bg-[#131317]/95">
            <h2 className="text-lg font-semibold">Nova conta</h2>
            <form onSubmit={handleCreate} className="mt-4 space-y-3.5">
              <GlassInput
                label="Nome da conta"
                placeholder="Ex.: Nubank, Wise USD, Binance"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--stater-text-secondary)]">
                    Tipo
                  </span>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as AccountType)}
                    className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white"
                  >
                    {Object.entries(ACCOUNT_TYPE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--stater-text-secondary)]">
                    Moeda
                  </span>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as Currency)}
                    className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white"
                  >
                    <option value="BRL">BRL (R$)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                    <option value="BTC">BTC (₿)</option>
                  </select>
                </label>
              </div>
              <GlassInput
                label="Saldo inicial (negativo para fatura/dívida)"
                value={initialAmount}
                onChange={(e) => setInitialAmount(e.target.value)}
              />
              <GlassInput
                label="Instituição (opcional)"
                placeholder="Ex.: Itaú, Wise, Nomad"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
              />
              <div className="flex gap-2">
                {spaceAccentPresets.map((p) => (
                  <button
                    key={p.hex}
                    type="button"
                    onClick={() => setColor(p.hex)}
                    className={`h-7 w-7 cursor-pointer rounded-full border-2 ${
                      color === p.hex ? 'border-white' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: p.hex }}
                  />
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <GlassButton type="button" variant="ghost" onClick={() => setNewOpen(false)}>
                  Cancelar
                </GlassButton>
                <GlassButton type="submit" variant="primary" disabled={createAccount.isPending}>
                  {createAccount.isPending ? 'Salvando...' : 'Criar conta'}
                </GlassButton>
              </div>
            </form>
          </GlassCard>
        </div>
      ) : null}

      {adjustTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <GlassCard large className="w-full max-w-sm bg-[#131317]/95">
            <h2 className="text-lg font-semibold">Ajustar saldo · {adjustTarget.name}</h2>
            <form onSubmit={handleAdjustSubmit} className="mt-4 space-y-3.5">
              <GlassInput
                label={`Novo saldo (${adjustTarget.currency})`}
                value={adjustValue}
                onChange={(e) => setAdjustValue(e.target.value)}
                required
              />
              <label className="flex items-center gap-2 text-xs text-[var(--stater-text-secondary)]">
                <input
                  type="checkbox"
                  checked={createAdjTx}
                  onChange={(e) => setCreateAdjTx(e.target.checked)}
                />
                Registrar transação automática de ajuste
              </label>
              <div className="flex justify-end gap-2">
                <GlassButton type="button" variant="ghost" onClick={() => setAdjustTarget(null)}>
                  Cancelar
                </GlassButton>
                <GlassButton type="submit" variant="primary">
                  Salvar saldo
                </GlassButton>
              </div>
            </form>
          </GlassCard>
        </div>
      ) : null}

      {fxEditOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <GlassCard large className="w-full max-w-sm bg-[#131317]/95">
            <h2 className="text-lg font-semibold">Cotação manual (→ BRL)</h2>
            <form onSubmit={handleUpsertFx} className="mt-4 space-y-3.5">
              <select
                value={fxCurrency}
                onChange={(e) => setFxCurrency(e.target.value as Currency)}
                className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white"
              >
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
                <option value="BTC">BTC</option>
              </select>
              <GlassInput
                label="Valor de 1 unidade em BRL"
                value={fxRateInput}
                onChange={(e) => setFxRateInput(e.target.value)}
                required
              />
              <div className="flex justify-end gap-2">
                <GlassButton type="button" variant="ghost" onClick={() => setFxEditOpen(false)}>
                  Cancelar
                </GlassButton>
                <GlassButton type="submit" variant="primary">
                  Salvar cotação
                </GlassButton>
              </div>
            </form>
          </GlassCard>
        </div>
      ) : null}

      {deleteTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setDeleteTarget(null)}
        >
          <GlassCard large className="w-full max-w-md space-y-4 bg-[#131317]/95">
            <h2 className="text-lg font-semibold">Excluir conta · {deleteTarget.name}</h2>
            <p className="text-xs leading-relaxed text-[var(--stater-text-secondary)]">
              A conta será removida do seu espaço e você pode escolher se deseja apagar também todas
              as transações vinculadas a ela.
            </p>
            <label className="flex items-center gap-2 text-xs text-white">
              <input
                type="checkbox"
                checked={deleteWithTransactions}
                onChange={(e) => setDeleteWithTransactions(e.target.checked)}
              />
              Apagar também todas as transações desta conta
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <GlassButton type="button" variant="ghost" onClick={() => setDeleteTarget(null)}>
                Cancelar
              </GlassButton>
              <GlassButton
                type="button"
                variant="danger"
                disabled={deleteAccount.isPending}
                onClick={async () => {
                  await deleteAccount.mutateAsync({
                    id: deleteTarget.id,
                    deleteTransactions: deleteWithTransactions,
                  });
                  setDeleteTarget(null);
                }}
              >
                Confirmar exclusão
              </GlassButton>
            </div>
          </GlassCard>
        </div>
      ) : null}
    </div>
  );
}
