import { useTRPC } from '@upside/api-client';
import { toMinorUnits } from '@upside/core';
import { useFormatMoney, useSpaces } from '@upside/shared-hooks';
import { spaceAccentPresets } from '@upside/ui-tokens';
import type { CardBrand, Currency } from '@upside/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CreditCard, Plus, Settings2, ShoppingBag } from 'lucide-react';
import { useState } from 'react';
import { Carousel } from '../components/ui/carousel';
import { CreditCardVisual } from '../components/ui/CreditCardVisual';
import {
  BrandHeroCard,
  GlassButton,
  GlassCard,
  GlassInput,
  StatusPill,
} from '../components/ui/Glass';

const BRAND_LABELS: Record<CardBrand, string> = {
  mastercard: 'Mastercard',
  visa: 'Visa',
  elo: 'Elo',
  amex: 'American Express',
  hipercard: 'Hipercard',
  other: 'Outro',
};

const STATUS_BADGE: Record<string, { label: string; tone: 'neutral' | 'accent' | 'success' | 'warning' }> = {
  open: { label: 'Aberta', tone: 'accent' },
  closed: { label: 'Fechada', tone: 'warning' },
  paid: { label: 'Paga', tone: 'success' },
  overdue: { label: 'Atrasada', tone: 'warning' },
};

export function CardsPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { activeSpace } = useSpaces();
  const formatMoney = useFormatMoney();

  const cardsQuery = useQuery(trpc.cards.list.queryOptions());
  const accountsQuery = useQuery(trpc.accounts.list.queryOptions());
  const categoriesQuery = useQuery(trpc.categories.list.queryOptions());

  const cards = cardsQuery.data ?? [];
  const paymentAccounts = (accountsQuery.data ?? []).filter((a) => a.classification === 'asset');

  const [selectedCardId, setSelectedCardId] = useState<string>('');
  const activeCard = cards.find((c) => c.id === selectedCardId) ?? cards[0] ?? null;

  const statementsQuery = useQuery({
    ...trpc.cards.statements.queryOptions({ cardAccountId: activeCard?.id ?? '' }),
    enabled: Boolean(activeCard?.id),
  });
  const statements = statementsQuery.data ?? [];
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const activeStatement =
    statements.find((s) => s.referenceMonth === selectedMonth) ??
    statements.find((s) => s.isCurrent) ??
    statements[0] ??
    null;

  const createCard = useMutation(
    trpc.cards.createCard.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const upsertProfile = useMutation(
    trpc.cards.upsertProfile.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const createInstallment = useMutation(
    trpc.cards.createInstallmentPurchase.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const payStatement = useMutation(
    trpc.cards.payStatement.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );

  // Modals state
  const [newCardOpen, setNewCardOpen] = useState(false);
  const [cardName, setCardName] = useState('');
  const [cardBrand, setCardBrand] = useState<CardBrand>('mastercard');
  const [closingDay, setClosingDay] = useState('25');
  const [dueDay, setDueDay] = useState('5');
  const [limitInput, setLimitInput] = useState('5000');
  const [spendingLimitInput, setSpendingLimitInput] = useState('');
  const [lastFour, setLastFour] = useState('');
  const [cardColor, setCardColor] = useState<string>(spaceAccentPresets[3].hex);

  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [pDesc, setPDesc] = useState('');
  const [pAmount, setPAmount] = useState('');
  const [pInstallments, setPInstallments] = useState('1');
  const [pDate, setPDate] = useState(new Date().toISOString().slice(0, 10));
  const [pCategoryId, setPCategoryId] = useState('');

  const [payOpen, setPayOpen] = useState(false);
  const [payFromAccountId, setPayFromAccountId] = useState('');
  const [payAmountInput, setPayAmountInput] = useState('');

  const [configOpen, setConfigOpen] = useState(false);

  async function handleCreateCard(e: React.FormEvent) {
    e.preventDefault();
    const limitNum = Number.parseFloat(limitInput.replace(',', '.')) || 0;
    await createCard.mutateAsync({
      name: cardName,
      brand: cardBrand,
      closingDay: Number(closingDay) || 25,
      dueDay: Number(dueDay) || 5,
      creditLimitMinor: toMinorUnits(limitNum, 'BRL'),
      lastFourDigits: lastFour.trim() || null,
      color: cardColor,
    });
    setCardName('');
    setLastFour('');
    setNewCardOpen(false);
  }

  async function handleCreatePurchase(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCard) return;
    const totalNum = Number.parseFloat(pAmount.replace(',', '.')) || 0;
    await createInstallment.mutateAsync({
      accountId: activeCard.id,
      description: pDesc,
      totalAmountMinor: toMinorUnits(Math.abs(totalNum), activeCard.currency),
      installmentCount: Math.max(1, Number(pInstallments) || 1),
      firstDate: pDate,
      categoryId: pCategoryId || null,
    });
    setPDesc('');
    setPAmount('');
    setPInstallments('1');
    setPurchaseOpen(false);
  }

  async function handlePaySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCard || !activeStatement) return;
    const fromId = payFromAccountId || paymentAccounts[0]?.id;
    if (!fromId) return;
    const amtNum = Number.parseFloat(payAmountInput.replace(',', '.'));
    await payStatement.mutateAsync({
      cardAccountId: activeCard.id,
      referenceMonth: activeStatement.referenceMonth,
      fromAccountId: fromId,
      amountMinor: amtNum > 0 ? toMinorUnits(amtNum, activeCard.currency) : undefined,
    });
    setPayOpen(false);
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCard) return;
    const limitNum = Number.parseFloat(limitInput.replace(',', '.')) || 0;
    const spendingNum = Number.parseFloat(spendingLimitInput.replace(',', '.'));
    const spendingLimitMinor =
      Number.isFinite(spendingNum) && spendingNum > 0
        ? toMinorUnits(spendingNum, activeCard.currency)
        : null;
    await upsertProfile.mutateAsync({
      accountId: activeCard.id,
      closingDay: Number(closingDay) || 25,
      dueDay: Number(dueDay) || 5,
      creditLimitMinor: toMinorUnits(limitNum, activeCard.currency),
      spendingLimitMinor,
      brand: cardBrand,
      lastFourDigits: lastFour.trim() || null,
    });
    setConfigOpen(false);
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-3xl font-semibold tracking-tight">Cartões & Faturas</h1>
            {activeSpace ? <StatusPill tone="accent">{activeSpace.name}</StatusPill> : null}
          </div>
          <p className="mt-1 text-sm text-[var(--Upside-text-secondary)]">
            Fechamento, vencimento, parcelamentos futuros, limites e conciliação de faturas
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeCard ? (
            <GlassButton variant="secondary" onClick={() => setPurchaseOpen(true)}>
              <ShoppingBag className="h-4 w-4 text-[#FF6A1A]" />
              Compra parcelada
            </GlassButton>
          ) : null}
          <GlassButton variant="primary" onClick={() => setNewCardOpen(true)}>
            <Plus className="h-4 w-4" />
            Novo cartão
          </GlassButton>
        </div>
      </header>

      {cards.length === 0 ? (
        <GlassCard large className="space-y-3 p-8 text-center">
          <CreditCard className="mx-auto h-10 w-10 text-[#FF6A1A]" />
          <h2 className="text-lg font-semibold">Nenhum cartão de crédito cadastrado</h2>
          <p className="text-sm text-[var(--Upside-text-secondary)]">
            Cadastre seu cartão informando dia de fechamento, vencimento e limite para controlar faturas e parcelas.
          </p>
          <div className="pt-2">
            <GlassButton variant="primary" onClick={() => setNewCardOpen(true)}>
              <Plus className="h-4 w-4" />
              Cadastrar primeiro cartão
            </GlassButton>
          </div>
        </GlassCard>
      ) : (
        <div className="space-y-6">
          <Carousel>
            {cards.map((card) => (
              <div key={card.id} className="w-[320px] shrink-0">
                <CreditCardVisual
                  name={card.name}
                  institution={card.institution}
                  logoUrl={(card as { logoUrl?: string | null }).logoUrl ?? null}
                  color={card.color}
                  brand={card.brand}
                  level={(card as { level?: string }).level ?? 'standard'}
                  lastFourDigits={card.lastFourDigits}
                  creditLimitMinor={card.creditLimitMinor}
                  usedMinor={card.usedLimitMinor}
                  closingDay={card.closingDay}
                  dueDay={card.dueDay}
                  currency={card.currency as Currency}
                  selected={activeCard?.id === card.id}
                  onClick={() => {
                    setSelectedCardId(card.id);
                    setSelectedMonth('');
                  }}
                />
              </div>
            ))}
          </Carousel>

        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-4">
            {cards.map((card) => {
              const isSelected = activeCard?.id === card.id;
              const limitNum = Number(card.creditLimitMinor);
              const usedNum = Number(card.usedLimitMinor);
              const pct = limitNum > 0 ? Math.min(100, Math.round((usedNum / limitNum) * 100)) : 0;

              return (
                <div
                  key={card.id}
                  onClick={() => {
                    setSelectedCardId(card.id);
                    setSelectedMonth('');
                  }}
                  className={`cursor-pointer rounded-[26px] transition ${
                    isSelected ? 'ring-2 ring-[#FF6A1A]' : 'opacity-85 hover:opacity-100'
                  }`}
                >
                  <BrandHeroCard accentColor={card.color}>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-white/80">
                        {BRAND_LABELS[card.brand]}
                        {card.lastFourDigits ? ` •••• ${card.lastFourDigits}` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedCardId(card.id);
                          setCardBrand(card.brand);
                          setClosingDay(String(card.closingDay));
                          setDueDay(String(card.dueDay));
                          setLimitInput((Number(card.creditLimitMinor) / 100).toString());
                          setSpendingLimitInput(
                            card.spendingLimitMinor && card.spendingLimitMinor > 0n
                              ? (Number(card.spendingLimitMinor) / 100).toString()
                              : '',
                          );
                          setLastFour(card.lastFourDigits ?? '');
                          setConfigOpen(true);
                        }}
                        className="rounded-full bg-white/15 p-1.5 text-white hover:bg-white/25"
                        title="Configurar cartão"
                      >
                        <Settings2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="mt-3 text-xl font-semibold text-white">{card.name}</div>
                    <div className="brand-plus-lighter mt-0.5 text-xs text-white/75">
                      Fecha dia {card.closingDay} · Vence dia {card.dueDay}
                    </div>

                    <div className="mt-5 grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <div className="text-white/70">Fatura atual</div>
                        <div className="tabular-nums mt-0.5 text-base font-bold text-white">
                          {formatMoney(card.currentStatement?.remainingDueMinor ?? 0n, card.currency)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-white/70">Limite disponível</div>
                        <div className="tabular-nums mt-0.5 text-base font-semibold text-white">
                          {formatMoney(card.availableLimitMinor, card.currency)}
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 space-y-1">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-black/35">
                        <div
                          className="h-full rounded-full bg-white"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex justify-between text-[11px] text-white/75">
                        <span>Usado: {formatMoney(card.usedLimitMinor, card.currency)}</span>
                        <span>
                          {card.creditLimitMinor > 0n
                            ? `Limite: ${formatMoney(card.creditLimitMinor, card.currency)}`
                            : 'Limite não definido'}
                        </span>
                      </div>
                      {card.spendingLimitMinor && card.spendingLimitMinor > 0n ? (
                        <div className="pt-1 text-[11px] text-white/80">
                          {(() => {
                            const spent = Number(card.currentStatement?.chargesMinor ?? 0n);
                            const cap = Number(card.spendingLimitMinor);
                            const spPct = cap > 0 ? Math.min(100, Math.round((spent / cap) * 100)) : 0;
                            return (
                              <div className="space-y-1">
                                <div className="flex justify-between">
                                  <span>Teto mensal</span>
                                  <span>
                                    {formatMoney(card.currentStatement?.chargesMinor ?? 0n, card.currency)} /{' '}
                                    {formatMoney(card.spendingLimitMinor, card.currency)} ({spPct}%)
                                  </span>
                                </div>
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/35">
                                  <div
                                    className={`h-full rounded-full ${
                                      spPct >= 100
                                        ? 'bg-[#FF5468]'
                                        : spPct >= 80
                                          ? 'bg-amber-400'
                                          : 'bg-[#2BD97C]'
                                    }`}
                                    style={{ width: `${spPct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      ) : null}
                    </div>
                  </BrandHeroCard>
                </div>
              );
            })}
          </div>

          {activeCard ? (
            <GlassCard large className="space-y-5 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">Faturas · {activeCard.name}</h2>
                  <p className="text-xs text-[var(--Upside-text-secondary)]">
                    Selecione um mês para ver lançamentos, parcelas futuras e pagar a fatura
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <GlassButton
                    variant="secondary"
                    onClick={() => {
                      setCardBrand(activeCard.brand);
                      setClosingDay(String(activeCard.closingDay));
                      setDueDay(String(activeCard.dueDay));
                      setLimitInput((Number(activeCard.creditLimitMinor) / 100).toString());
                      setSpendingLimitInput(
                        activeCard.spendingLimitMinor && activeCard.spendingLimitMinor > 0n
                          ? (Number(activeCard.spendingLimitMinor) / 100).toString()
                          : '',
                      );
                      setLastFour(activeCard.lastFourDigits ?? '');
                      setConfigOpen(true);
                    }}
                  >
                    <Settings2 className="h-4 w-4" />
                    {activeCard.creditLimitMinor > 0n ? 'Limites & Fechamento' : 'Definir limite'}
                  </GlassButton>

                  {activeStatement &&
                  activeStatement.status !== 'paid' &&
                  activeStatement.remainingDueMinor > 0n ? (
                    <GlassButton
                      variant="primary"
                      onClick={() => {
                        setPayFromAccountId(
                          activeCard.defaultPaymentAccountId ?? paymentAccounts[0]?.id ?? '',
                        );
                        setPayAmountInput(
                          (Number(activeStatement.remainingDueMinor) / 100).toFixed(2),
                        );
                        setPayOpen(true);
                      }}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Pagar fatura ({formatMoney(activeStatement.remainingDueMinor, activeCard.currency)})
                    </GlassButton>
                  ) : null}
                </div>
              </div>

              <div className="flex gap-2 overflow-x-auto pb-1">
                {statements.map((st) => {
                  const isCurrentTab = activeStatement?.referenceMonth === st.referenceMonth;
                  const badge = STATUS_BADGE[st.status] ?? STATUS_BADGE.open!;
                  return (
                    <button
                      key={st.referenceMonth}
                      type="button"
                      onClick={() => setSelectedMonth(st.referenceMonth)}
                      className={`shrink-0 cursor-pointer rounded-2xl border px-3.5 py-2 text-left transition ${
                        isCurrentTab
                          ? 'border-[#FF6A1A] bg-[#FF6A1A]/15'
                          : 'border-white/10 bg-white/[0.04] hover:bg-white/[0.08]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-white">{st.referenceMonth}</span>
                        <StatusPill tone={badge.tone}>{badge.label}</StatusPill>
                      </div>
                      <div className="tabular-nums mt-1 text-sm font-semibold text-white">
                        {formatMoney(st.totalDueMinor, activeCard.currency)}
                      </div>
                    </button>
                  );
                })}
              </div>

              {activeStatement ? (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs sm:grid-cols-4">
                    <div>
                      <span className="text-[var(--Upside-text-muted)]">Período</span>
                      <div className="mt-1 font-medium">
                        {activeStatement.periodStart} → {activeStatement.periodEnd}
                      </div>
                    </div>
                    <div>
                      <span className="text-[var(--Upside-text-muted)]">Fechamento</span>
                      <div className="mt-1 font-medium">{activeStatement.closingDate}</div>
                    </div>
                    <div>
                      <span className="text-[var(--Upside-text-muted)]">Vencimento</span>
                      <div className="mt-1 font-medium">{activeStatement.dueDate}</div>
                    </div>
                    <div>
                      <span className="text-[var(--Upside-text-muted)]">Total da fatura</span>
                      <div className="tabular-nums mt-1 text-sm font-bold text-white">
                        {formatMoney(activeStatement.totalDueMinor, activeCard.currency)}
                      </div>
                    </div>
                  </div>

                  {activeStatement.transactions.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[var(--Upside-text-muted)]">
                      Nenhum lançamento nesta fatura.
                    </p>
                  ) : (
                    <div className="divide-y divide-white/[0.06]">
                      {activeStatement.transactions.map((tx) => (
                        <div
                          key={tx.id}
                          className="flex items-center justify-between gap-3 py-2.5 text-sm"
                        >
                          <div>
                            <div className="flex items-center gap-2 font-medium">
                              <span>{tx.description}</span>
                              {tx.status === 'pending' ? (
                                <StatusPill>Prevista</StatusPill>
                              ) : null}
                            </div>
                            <div className="text-xs text-[var(--Upside-text-muted)]">{tx.date}</div>
                          </div>
                          <div
                            className={`tabular-nums font-semibold ${
                              tx.kind === 'transfer' ? 'text-[#2BD97C]' : 'text-white'
                            }`}
                          >
                            {formatMoney(tx.amountMinor, tx.currency as Currency)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </GlassCard>
          ) : null}
        </div>
        </div>
      )}

      {newCardOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <GlassCard large className="w-full max-w-md bg-[#131317]/95">
            <h2 className="text-lg font-semibold">Novo cartão de crédito</h2>
            <form onSubmit={handleCreateCard} className="mt-4 space-y-3.5">
              <GlassInput
                label="Nome do cartão"
                placeholder="Ex.: Nubank Ultravioleta"
                value={cardName}
                onChange={(e) => setCardName(e.target.value)}
                required
              />
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs text-[var(--Upside-text-secondary)]">Bandeira</span>
                  <select
                    value={cardBrand}
                    onChange={(e) => setCardBrand(e.target.value as CardBrand)}
                    className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white"
                  >
                    {Object.entries(BRAND_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </label>
                <GlassInput
                  label="Últimos 4 dígitos"
                  placeholder="1234"
                  maxLength={4}
                  value={lastFour}
                  onChange={(e) => setLastFour(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <GlassInput
                  label="Dia fechamento"
                  type="number"
                  min={1}
                  max={31}
                  value={closingDay}
                  onChange={(e) => setClosingDay(e.target.value)}
                  required
                />
                <GlassInput
                  label="Dia vencimento"
                  type="number"
                  min={1}
                  max={31}
                  value={dueDay}
                  onChange={(e) => setDueDay(e.target.value)}
                  required
                />
                <GlassInput
                  label="Limite (R$)"
                  value={limitInput}
                  onChange={(e) => setLimitInput(e.target.value)}
                  required
                />
              </div>
              <div className="flex gap-2">
                {spaceAccentPresets.map((p) => (
                  <button
                    key={p.hex}
                    type="button"
                    onClick={() => setCardColor(p.hex)}
                    className={`h-7 w-7 cursor-pointer rounded-full border-2 ${
                      cardColor === p.hex ? 'border-white' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: p.hex }}
                  />
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <GlassButton type="button" variant="ghost" onClick={() => setNewCardOpen(false)}>
                  Cancelar
                </GlassButton>
                <GlassButton type="submit" variant="primary" disabled={createCard.isPending}>
                  Criar cartão
                </GlassButton>
              </div>
            </form>
          </GlassCard>
        </div>
      ) : null}

      {purchaseOpen && activeCard ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <GlassCard large className="w-full max-w-md bg-[#131317]/95">
            <h2 className="text-lg font-semibold">Compra no cartão · {activeCard.name}</h2>
            <form onSubmit={handleCreatePurchase} className="mt-4 space-y-3.5">
              <GlassInput
                label="Descrição"
                placeholder="Ex.: Notebook, Passagem aérea"
                value={pDesc}
                onChange={(e) => setPDesc(e.target.value)}
                required
              />
              <div className="grid grid-cols-3 gap-3">
                <GlassInput
                  label={`Total (${activeCard.currency})`}
                  placeholder="1200,00"
                  value={pAmount}
                  onChange={(e) => setPAmount(e.target.value)}
                  required
                />
                <GlassInput
                  label="Parcelas"
                  type="number"
                  min={1}
                  max={48}
                  value={pInstallments}
                  onChange={(e) => setPInstallments(e.target.value)}
                  required
                />
                <GlassInput
                  label="1ª data"
                  type="date"
                  value={pDate}
                  onChange={(e) => setPDate(e.target.value)}
                  required
                />
              </div>
              <label className="block space-y-1.5">
                <span className="text-xs text-[var(--Upside-text-secondary)]">
                  Categoria (opcional · regras atuam se vazio)
                </span>
                <select
                  value={pCategoryId}
                  onChange={(e) => setPCategoryId(e.target.value)}
                  className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white"
                >
                  <option value="">Automática / Sem categoria</option>
                  {(categoriesQuery.data ?? [])
                    .filter((c) => c.kind === 'expense')
                    .map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                </select>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <GlassButton type="button" variant="ghost" onClick={() => setPurchaseOpen(false)}>
                  Cancelar
                </GlassButton>
                <GlassButton type="submit" variant="primary" disabled={createInstallment.isPending}>
                  Lançar compra
                </GlassButton>
              </div>
            </form>
          </GlassCard>
        </div>
      ) : null}

      {payOpen && activeCard && activeStatement ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <GlassCard large className="w-full max-w-md bg-[#131317]/95">
            <h2 className="text-lg font-semibold">
              Pagar fatura {activeStatement.referenceMonth}
            </h2>
            <p className="mt-1 text-xs text-[var(--Upside-text-secondary)]">
              O pagamento cria uma transferência conciliada e não soma como gasto duplicado.
            </p>
            <form onSubmit={handlePaySubmit} className="mt-4 space-y-3.5">
              <label className="block space-y-1.5">
                <span className="text-xs text-[var(--Upside-text-secondary)]">Conta pagadora</span>
                <select
                  value={payFromAccountId}
                  onChange={(e) => setPayFromAccountId(e.target.value)}
                  className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white"
                  required
                >
                  {paymentAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} ({formatMoney(acc.balanceMinor, acc.currency)})
                    </option>
                  ))}
                </select>
              </label>
              <GlassInput
                label={`Valor a pagar (${activeCard.currency})`}
                value={payAmountInput}
                onChange={(e) => setPayAmountInput(e.target.value)}
                required
              />
              <div className="flex justify-end gap-2 pt-2">
                <GlassButton type="button" variant="ghost" onClick={() => setPayOpen(false)}>
                  Cancelar
                </GlassButton>
                <GlassButton type="submit" variant="primary" disabled={payStatement.isPending}>
                  Confirmar pagamento
                </GlassButton>
              </div>
            </form>
          </GlassCard>
        </div>
      ) : null}

      {configOpen && activeCard ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <GlassCard large className="w-full max-w-md bg-[#131317]/95">
            <h2 className="text-lg font-semibold">Configurar · {activeCard.name}</h2>
            <form onSubmit={handleSaveConfig} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-3 gap-3">
                <GlassInput
                  label="Fechamento"
                  type="number"
                  min={1}
                  max={31}
                  value={closingDay}
                  onChange={(e) => setClosingDay(e.target.value)}
                  required
                />
                <GlassInput
                  label="Vencimento"
                  type="number"
                  min={1}
                  max={31}
                  value={dueDay}
                  onChange={(e) => setDueDay(e.target.value)}
                  required
                />
                <GlassInput
                  label="Limite total"
                  value={limitInput}
                  onChange={(e) => setLimitInput(e.target.value)}
                  required
                />
              </div>
              <GlassInput
                label="Limite de gasto mensal (opcional · teto pessoal)"
                placeholder="Ex: 1500"
                value={spendingLimitInput}
                onChange={(e) => setSpendingLimitInput(e.target.value)}
              />
              <div className="flex justify-end gap-2">
                <GlassButton type="button" variant="ghost" onClick={() => setConfigOpen(false)}>
                  Cancelar
                </GlassButton>
                <GlassButton type="submit" variant="primary">
                  Salvar
                </GlassButton>
              </div>
            </form>
          </GlassCard>
        </div>
      ) : null}
    </div>
  );
}
