import { Badge } from '@/components/ui/badge';
import { FormInput } from '@/components/ui/form-input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useTRPC } from '@upside/api-client';
import { toMinorUnits } from '@upside/core';
import { useFormatMoney, useSpaces } from '@upside/shared-hooks';
import { spaceAccentPresets } from '@upside/ui-tokens';
import type { AccountType, Currency } from '@upside/validators';
import {
  IconAdjustmentsHorizontal,
  IconArchive,
  IconArrowUpRight,
  IconPhoto,
  IconPlus,
  IconRefresh,
  IconTrash,
  IconTrendingUp,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { PluggyConnectButton } from '../components/pluggy/PluggyConnectButton';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../components/ui/dialog';

import { InstitutionLogo } from '../components/ui/InstitutionLogo';
import { fileToDataUrl } from '../lib/utils';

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
  const updateAccount = useMutation(
    trpc.accounts.update.mutationOptions({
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
  const [logoUrl, setLogoUrl] = useState('');
  const [color, setColor] = useState<string>(spaceAccentPresets[0].hex);

  const [logoTarget, setLogoTarget] = useState<{ id: string; name: string; logoUrl: string | null } | null>(null);
  const [logoEditInput, setLogoEditInput] = useState('');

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
  const bankingAssets = accounts.filter(
    (a) => a.classification === 'asset' && a.type !== 'investment' && a.type !== 'crypto',
  );
  const investmentAccounts = accounts.filter(
    (a) => a.type === 'investment' || a.type === 'crypto',
  );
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
      logoUrl: logoUrl.trim() || null,
      color,
    });
    setName('');
    setInstitution('');
    setLogoUrl('');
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

  async function handleSaveAccountLogo(e: React.FormEvent) {
    e.preventDefault();
    if (!logoTarget) return;
    await updateAccount.mutateAsync({
      id: logoTarget.id,
      logoUrl: logoEditInput.trim() || null,
    });
    setLogoTarget(null);
    setLogoEditInput('');
  }

  const rates = fxQuery.data?.rates;

  function renderAccountRow(acc: (typeof accounts)[number], isLiability = false) {
    return (
      <div
        key={acc.id}
        className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-3.5"
      >
        <div className="flex min-w-0 items-center gap-3">
          <InstitutionLogo
            name={acc.institution || acc.name}
            logoUrl={acc.logoUrl}
            color={acc.color}
            size="md"
          />
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
              {acc.name}
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              {ACCOUNT_TYPE_LABELS[acc.type]}
              {acc.institution ? ` · ${acc.institution}` : ''}
            </div>
            {acc.type === 'credit_card' ? (
              <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                {acc.creditLimitMinor && acc.creditLimitMinor > 0n ? (
                  <span>
                    Limite: {formatMoney(acc.creditLimitMinor, acc.currency)} · Disponível:{' '}
                    {formatMoney(acc.availableLimitMinor ?? 0n, acc.currency)}
                  </span>
                ) : (
                  <Link to="/cards" className="text-[var(--text-accent)] hover:underline">
                    Limite não informado · Definir em Cartões
                  </Link>
                )}
                {acc.spendingLimitMinor && acc.spendingLimitMinor > 0n ? (
                  <span>· Teto mensal: {formatMoney(acc.spendingLimitMinor, acc.currency)}</span>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="min-w-0 break-all text-right">
            <div
              className={`tabular-nums text-sm font-semibold ${
                isLiability ? 'text-[var(--text-primary)]' : 'text-[var(--text-primary)]'
              }`}
            >
              {formatMoney(acc.balanceMinor, acc.currency)}
            </div>
            {acc.currency !== acc.spaceCurrency ? (
              <div className="tabular-nums text-[11px] text-[var(--text-muted)]">
                ≈ {formatMoney(acc.balanceInSpaceCurrencyMinor, acc.spaceCurrency)}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            title="Alterar logo / imagem"
            aria-label="Alterar logo da conta"
            onClick={() => {
              setLogoTarget({ id: acc.id, name: acc.name, logoUrl: acc.logoUrl ?? null });
              setLogoEditInput(acc.logoUrl ?? '');
            }}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[var(--surface-card)] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
          >
            <IconPhoto size={15} />
          </button>
          <button
            type="button"
            title="Ajustar saldo"
            aria-label="Ajustar saldo"
            onClick={() => {
              setAdjustTarget({
                id: acc.id,
                name: acc.name,
                currency: acc.currency,
                balanceMinor: acc.balanceMinor,
              });
              setAdjustValue((Number(acc.balanceMinor) / 100).toString());
            }}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[var(--surface-card)] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
          >
            <IconAdjustmentsHorizontal size={15} />
          </button>
          {!isLiability ? (
            <button
              type="button"
              title="Arquivar"
              aria-label="Arquivar conta"
              onClick={() => archiveAccount.mutate({ id: acc.id, archived: true })}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[var(--surface-card)] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
            >
              <IconArchive size={15} />
            </button>
          ) : null}
          <button
            type="button"
            title="Excluir"
            aria-label="Excluir conta"
            onClick={() => {
              setDeleteWithTransactions(true);
              setDeleteTarget({ id: acc.id, name: acc.name });
            }}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[var(--surface-card)] text-[var(--status-error)] transition hover:bg-[var(--status-error)]/15"
          >
            <IconTrash size={15} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-3xl font-semibold tracking-tight">Contas & Câmbio</h1>
            {activeSpace ? <Badge variant="accent">{activeSpace.name}</Badge> : null}
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Bancos, cartões, corretoras (BTG, C6, Avenue), contas no exterior (Wise via Pluggy) e câmbio
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pluggyConfigQuery.data?.configured && pluggyConfigQuery.data.canManage ? (
            <PluggyConnectButton label="Conectar banco" variant="secondary" />
          ) : (
            <Link to="/settings">
              <Button variant="secondary">Open Finance</Button>
            </Link>
          )}
          <Button variant="default" onClick={() => setNewOpen(true)}>
            <IconPlus size={16} />
            Nova conta
          </Button>
        </div>
      </header>

      <Card className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Câmbio base BRL
          </span>
          {rates ? (
            <>
              <Badge>1 USD = R$ {rates.USD.toFixed(2)}</Badge>
              <Badge>1 EUR = R$ {rates.EUR.toFixed(2)}</Badge>
              <Badge>1 GBP = R$ {rates.GBP.toFixed(2)}</Badge>
              <Badge>1 BTC = R$ {rates.BTC.toLocaleString('pt-BR')}</Badge>
            </>
          ) : null}
          {fxQuery.data?.lastUpdated ? (
            <span className="text-[var(--text-muted)]">
              Atualizado em {fxQuery.data.lastUpdated}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" type="button" onClick={() => setFxEditOpen(true)}>
            Ajustar manual
          </Button>
          <Button variant="secondary" type="button" onClick={() => syncFx.mutate()} disabled={syncFx.isPending}>
            <IconRefresh size={15} className={syncFx.isPending ? 'animate-spin' : ''} />
            Atualizar cotações
          </Button>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="flex min-w-0 flex-col gap-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Contas Bancárias ({bankingAssets.length})</h2>
            <Badge variant="success">Conta corrente & caixa</Badge>
          </div>
          {bankingAssets.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              Nenhuma conta bancária cadastrada neste espaço ainda.
            </p>
          ) : (
            <div className="space-y-2.5">{bankingAssets.map((acc) => renderAccountRow(acc))}</div>
          )}
        </Card>

        <Card className="flex min-w-0 flex-col gap-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Cartões & Passivos ({liabilities.length})</h2>
            <Badge variant="warning">Cartões e dívidas</Badge>
          </div>
          {liabilities.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              Nenhum cartão ou empréstimo cadastrado neste espaço.
            </p>
          ) : (
            <div className="space-y-2.5">
              {liabilities.map((acc) => renderAccountRow(acc, true))}
            </div>
          )}
        </Card>
      </div>

      {/* Dedicated Brokerage / Investment Accounts Section */}
      <Card className="flex min-w-0 flex-col gap-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <IconTrendingUp size={18} className="text-[var(--text-accent)]" />
            <h2 className="text-base font-semibold">
              Contas de Investimento & Corretoras ({investmentAccounts.length})
            </h2>
          </div>
          <Link
            to="/investments"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-accent)] hover:underline"
          >
            Abrir área de Investimentos
            <IconArrowUpRight size={14} />
          </Link>
        </div>
        {investmentAccounts.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            Contas como BTG Investimentos, C6 Bank - Investimentos, Avenue, XP ou Binance aparecerão aqui automaticamente ao conectar via Open Finance ou corretoras.
          </p>
        ) : (
          <div className="grid gap-2.5 lg:grid-cols-2">
            {investmentAccounts.map((acc) => renderAccountRow(acc))}
          </div>
        )}
      </Card>

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova conta</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreate} className="mt-4 space-y-3.5">
            <FormInput
              label="Nome da conta"
              placeholder="Ex.: Nubank, BTG Investimentos, Avenue USD"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[var(--text-secondary)]">Tipo</span>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as AccountType)}
                  className="min-h-[42px] w-full rounded-[14px] border border-[var(--border-default)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  {Object.entries(ACCOUNT_TYPE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[var(--text-secondary)]">Moeda</span>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as Currency)}
                  className="min-h-[42px] w-full rounded-[14px] border border-[var(--border-default)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  <option value="BRL">BRL (R$)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="BTC">BTC (₿)</option>
                </select>
              </label>
            </div>
            <FormInput
              label="Saldo inicial (negativo para fatura/dívida)"
              value={initialAmount}
              onChange={(e) => setInitialAmount(e.target.value)}
            />
            <FormInput
              label="Instituição (opcional — detecta logo automaticamente)"
              placeholder="Ex.: Itaú, BTG Pactual, C6 Bank, Avenue, Wise"
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
            />
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[var(--text-secondary)]">
                Imagem / Logo customizada (opcional)
              </span>
              <div className="flex items-center gap-2">
                <InstitutionLogo name={institution || name || 'ST'} logoUrl={logoUrl || null} color={color} />
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs text-[var(--text-primary)] hover:border-[var(--action-primary)]">
                  <IconPhoto size={14} />
                  Enviar imagem
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const dataUrl = await fileToDataUrl(f, 192);
                      setLogoUrl(dataUrl);
                    }}
                  />
                </label>
                {logoUrl ? (
                  <button
                    type="button"
                    onClick={() => setLogoUrl('')}
                    className="cursor-pointer text-xs text-[var(--status-error)] hover:underline"
                  >
                    Remover
                  </button>
                ) : null}
              </div>
            </div>
            <div className="flex gap-2">
              {spaceAccentPresets.map((p) => (
                <button
                  key={p.hex}
                  type="button"
                  onClick={() => setColor(p.hex)}
                  className={`h-7 w-7 cursor-pointer rounded-full border-2 ${
                    color === p.hex ? 'border-[var(--text-primary)]' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: p.hex }}
                />
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setNewOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" variant="default" disabled={createAccount.isPending}>
                {createAccount.isPending ? 'Salvando...' : 'Criar conta'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(logoTarget)} onOpenChange={(o) => !o && setLogoTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Imagem da conta · {logoTarget?.name}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveAccountLogo} className="mt-4 space-y-4">
            <div className="flex items-center gap-3">
              <InstitutionLogo
                name={logoTarget?.name ?? 'Conta'}
                logoUrl={logoEditInput || null}
                size="lg"
              />
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--surface-elevated)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)]">
                <IconPhoto size={15} />
                Escolher imagem do dispositivo
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const dataUrl = await fileToDataUrl(f, 192);
                    setLogoEditInput(dataUrl);
                  }}
                />
              </label>
            </div>
            <FormInput
              label="Ou cole uma URL da imagem (vazio usa o logo automático do banco)"
              placeholder="https://..."
              value={logoEditInput.startsWith('data:') ? '' : logoEditInput}
              onChange={(e) => setLogoEditInput(e.target.value)}
            />
            <div className="flex justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setLogoEditInput('')}
              >
                Usar logo automático
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={() => setLogoTarget(null)}>
                  Cancelar
                </Button>
                <Button type="submit" variant="default" disabled={updateAccount.isPending}>
                  Salvar
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(adjustTarget)} onOpenChange={(o) => !o && setAdjustTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Ajustar saldo · {adjustTarget?.name}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAdjustSubmit} className="mt-4 space-y-3.5">
            <FormInput
              label={`Novo saldo (${adjustTarget?.currency ?? 'BRL'})`}
              value={adjustValue}
              onChange={(e) => setAdjustValue(e.target.value)}
              required
            />
            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <input
                type="checkbox"
                checked={createAdjTx}
                onChange={(e) => setCreateAdjTx(e.target.checked)}
              />
              Registrar transação automática de ajuste
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setAdjustTarget(null)}>
                Cancelar
              </Button>
              <Button type="submit" variant="default">
                Salvar saldo
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={fxEditOpen} onOpenChange={setFxEditOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Cotação manual (→ BRL)</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleUpsertFx} className="mt-4 space-y-3.5">
            <select
              value={fxCurrency}
              onChange={(e) => setFxCurrency(e.target.value as Currency)}
              className="min-h-[42px] w-full rounded-[14px] border border-[var(--border-default)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
            >
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
              <option value="GBP">GBP</option>
              <option value="BTC">BTC</option>
            </select>
            <FormInput
              label="Valor de 1 unidade em BRL"
              value={fxRateInput}
              onChange={(e) => setFxRateInput(e.target.value)}
              required
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setFxEditOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" variant="default">
                Salvar cotação
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Excluir conta · {deleteTarget?.name}</DialogTitle>
          </DialogHeader>
          <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
            A conta será removida do seu espaço e você pode escolher se deseja apagar também todas
            as transações vinculadas a ela.
          </p>
          <label className="mt-3 flex items-center gap-2 text-xs text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={deleteWithTransactions}
              onChange={(e) => setDeleteWithTransactions(e.target.checked)}
            />
            Apagar também todas as transações desta conta
          </label>
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setDeleteTarget(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteAccount.isPending}
              onClick={async () => {
                if (!deleteTarget) return;
                await deleteAccount.mutateAsync({
                  id: deleteTarget.id,
                  deleteTransactions: deleteWithTransactions,
                });
                setDeleteTarget(null);
              }}
            >
              Confirmar exclusão
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
