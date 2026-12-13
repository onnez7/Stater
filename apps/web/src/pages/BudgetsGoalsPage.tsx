import { useTRPC } from '@stater/api-client';
import { toMinorUnits } from '@stater/core';
import { useFormatMoney } from '@stater/shared-hooks';
import type { BudgetBucket, Currency } from '@stater/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PiggyBank, Plus, Target, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  GlassButton,
  GlassCard,
  GlassInput,
  StatusPill,
} from '../components/ui/Glass';

const BUCKET_LABELS: Record<BudgetBucket, string> = {
  needs: 'Necessidades (50%)',
  wants: 'Desejos (30%)',
  savings: 'Poupança (20%)',
};

export function BudgetsGoalsPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const formatMoney = useFormatMoney();

  const [tab, setTab] = useState<'budgets' | 'goals'>('budgets');
  const [yearMonth, setYearMonth] = useState(() => new Date().toISOString().slice(0, 7));

  const budgetQuery = useQuery(trpc.budgets.summary.queryOptions({ yearMonth }));
  const goalsQuery = useQuery(trpc.budgets.listGoals.queryOptions());
  const categoriesQuery = useQuery(trpc.categories.list.queryOptions());
  const accountsQuery = useQuery(trpc.accounts.list.queryOptions());

  const invalidateAll = () => {
    void queryClient.invalidateQueries();
  };

  const upsertBudget = useMutation(
    trpc.budgets.upsert.mutationOptions({ onSuccess: invalidateAll }),
  );
  const deleteBudget = useMutation(
    trpc.budgets.delete.mutationOptions({ onSuccess: invalidateAll }),
  );
  const createGoal = useMutation(
    trpc.budgets.createGoal.mutationOptions({ onSuccess: invalidateAll }),
  );
  const contributeGoal = useMutation(
    trpc.budgets.contributeGoal.mutationOptions({ onSuccess: invalidateAll }),
  );
  const deleteGoal = useMutation(
    trpc.budgets.deleteGoal.mutationOptions({ onSuccess: invalidateAll }),
  );

  // Budget modal
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [bCategoryId, setBCategoryId] = useState('');
  const [bLimit, setBLimit] = useState('');
  const [bBucket, setBBucket] = useState<BudgetBucket>('wants');
  const [bRollover, setBRollover] = useState(false);
  const [bRecurring, setBRecurring] = useState(true);

  // Goal modal
  const [goalOpen, setGoalOpen] = useState(false);
  const [gName, setGName] = useState('');
  const [gTarget, setGTarget] = useState('');
  const [gCurrent, setGCurrent] = useState('0');
  const [gMonthly, setGMonthly] = useState('');
  const [gDate, setGDate] = useState('');
  const [gAccountId, setGAccountId] = useState('');

  // Contribute modal
  const [contribGoal, setContribGoal] = useState<{
    id: string;
    name: string;
    currency: Currency;
  } | null>(null);
  const [contribAmount, setContribAmount] = useState('');

  const summary = budgetQuery.data;
  const baseCurr = summary?.spaceCurrency ?? 'BRL';
  const goals = goalsQuery.data ?? [];
  const expenseCats = (categoriesQuery.data ?? []).filter((c) => c.kind === 'expense');

  async function handleSaveBudget(e: React.FormEvent) {
    e.preventDefault();
    const catId = bCategoryId || expenseCats[0]?.id;
    if (!catId) return;
    const num = Number.parseFloat(bLimit.replace(',', '.')) || 0;
    await upsertBudget.mutateAsync({
      categoryId: catId,
      yearMonth: bRecurring ? 'recurring' : yearMonth,
      limitMinor: toMinorUnits(num, baseCurr),
      currency: baseCurr,
      rolloverEnabled: bRollover,
      bucket: bBucket,
      alertThresholdPct: 80,
    });
    setBudgetOpen(false);
    setBLimit('');
  }

  async function handleCreateGoal(e: React.FormEvent) {
    e.preventDefault();
    const tgt = Number.parseFloat(gTarget.replace(',', '.')) || 0;
    const cur = Number.parseFloat(gCurrent.replace(',', '.')) || 0;
    const mon = Number.parseFloat(gMonthly.replace(',', '.'));
    await createGoal.mutateAsync({
      name: gName.trim(),
      currency: baseCurr,
      accountId: gAccountId || null,
      targetAmountMinor: toMinorUnits(tgt, baseCurr),
      currentAmountMinor: toMinorUnits(cur, baseCurr),
      monthlyContributionMinor:
        Number.isFinite(mon) && mon > 0 ? toMinorUnits(mon, baseCurr) : null,
      targetDate: gDate || null,
    });
    setGoalOpen(false);
    setGName('');
    setGTarget('');
    setGCurrent('0');
    setGMonthly('');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Orçamentos & Metas</h1>
          <p className="text-sm text-[var(--stater-text-secondary)]">
            Limites por categoria com rollover, regra 50/30/20 e metas com projeção de prazo.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="month"
            value={yearMonth}
            onChange={(e) => setYearMonth(e.target.value)}
            className="rounded-full border border-white/10 bg-[#1B1B20] px-3.5 py-2 text-xs text-white"
          />
          {tab === 'budgets' ? (
            <GlassButton
              variant="primary"
              onClick={() => {
                setBCategoryId(expenseCats[0]?.id ?? '');
                setBudgetOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Novo orçamento
            </GlassButton>
          ) : (
            <GlassButton variant="primary" onClick={() => setGoalOpen(true)}>
              <Plus className="h-4 w-4" />
              Nova meta
            </GlassButton>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1.5 rounded-full border border-white/10 bg-white/[0.04] p-1 w-fit">
        <button
          type="button"
          onClick={() => setTab('budgets')}
          className={`cursor-pointer rounded-full px-4 py-1.5 text-xs font-medium transition ${
            tab === 'budgets'
              ? 'bg-[#FF6A1A] text-white'
              : 'text-[var(--stater-text-secondary)] hover:text-white'
          }`}
        >
          Orçamentos ({summary?.items.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab('goals')}
          className={`cursor-pointer rounded-full px-4 py-1.5 text-xs font-medium transition ${
            tab === 'goals'
              ? 'bg-[#FF6A1A] text-white'
              : 'text-[var(--stater-text-secondary)] hover:text-white'
          }`}
        >
          Metas ({goals.length})
        </button>
      </div>

      {tab === 'budgets' ? (
        <div className="space-y-4">
          {/* 50 / 30 / 20 Rule */}
          <GlassCard className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Distribuição 50 / 30 / 20 ({yearMonth})</h2>
              <span className="text-xs text-[var(--stater-text-secondary)]">
                Receita do mês: {formatMoney(summary?.rule503020.incomeMinor ?? 0n, baseCurr)}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              {(
                [
                  { key: 'needs', title: 'Necessidades (meta 50%)', d: summary?.rule503020.needs },
                  { key: 'wants', title: 'Desejos (meta 30%)', d: summary?.rule503020.wants },
                  { key: 'savings', title: 'Poupança (meta 20%)', d: summary?.rule503020.savings },
                ] as const
              ).map((b) => (
                <div
                  key={b.key}
                  className="rounded-2xl border border-white/10 bg-white/[0.04] p-3"
                >
                  <div className="text-[var(--stater-text-muted)]">{b.title}</div>
                  <div className="mt-1 flex items-baseline justify-between">
                    <span className="text-base font-semibold text-white tabular-nums">
                      {b.d?.actualPct ?? 0}%
                    </span>
                    <span className="tabular-nums text-[var(--stater-text-secondary)]">
                      {formatMoney(b.d?.actualMinor ?? 0n, baseCurr)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </GlassCard>

          {/* Budget items */}
          {(summary?.items.length ?? 0) === 0 ? (
            <GlassCard className="py-10 text-center text-xs text-[var(--stater-text-muted)]">
              Nenhum orçamento configurado ainda. Defina limites por categoria com alerta de 80%.
            </GlassCard>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {summary?.items.map((item) => {
                const barColor =
                  item.status === 'exceeded'
                    ? '#FF5468'
                    : item.status === 'warning'
                      ? '#F59E0B'
                      : item.categoryColor || '#2BD97C';
                return (
                  <GlassCard key={item.id} className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold">{item.categoryName}</span>
                          {item.rolloverEnabled ? (
                            <StatusPill tone="accent">Rollover</StatusPill>
                          ) : null}
                          {item.status !== 'ok' ? (
                            <StatusPill tone="warning">
                              {item.status === 'exceeded' ? 'Estourado' : `${item.percentUsed}%`}
                            </StatusPill>
                          ) : null}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[var(--stater-text-muted)]">
                          {BUCKET_LABELS[item.bucket]}
                          {item.rolloverCarryMinor > 0n
                            ? ` · +${formatMoney(item.rolloverCarryMinor, baseCurr)} acumulado`
                            : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteBudget.mutate({ id: item.id })}
                        className="cursor-pointer rounded-full p-1 text-[#FF8A98] hover:bg-[#FF5468]/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.08]">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${Math.min(100, item.percentUsed)}%`,
                          backgroundColor: barColor,
                        }}
                      />
                    </div>

                    <div className="flex justify-between text-xs tabular-nums">
                      <span>
                        Gasto: <strong>{formatMoney(item.spentMinor, baseCurr)}</strong>
                      </span>
                      <span className="text-[var(--stater-text-secondary)]">
                        Limite: {formatMoney(item.effectiveLimitMinor, baseCurr)}
                      </span>
                    </div>
                  </GlassCard>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {goals.length === 0 ? (
            <GlassCard className="md:col-span-2 py-10 text-center text-xs text-[var(--stater-text-muted)]">
              Nenhuma meta cadastrada ainda. Crie sua reserva de emergência, viagem ou objetivo.
            </GlassCard>
          ) : (
            goals.map((g) => (
              <GlassCard key={g.id} className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex h-9 w-9 items-center justify-center rounded-xl text-white"
                      style={{ backgroundColor: g.color }}
                    >
                      <Target className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="text-sm font-semibold">{g.name}</div>
                      <div className="text-[11px] text-[var(--stater-text-muted)]">
                        {g.linkedAccountName ? `Vinculada: ${g.linkedAccountName}` : 'Meta manual'}
                        {g.targetDate ? ` · Prazo: ${g.targetDate}` : ''}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteGoal.mutate({ id: g.id })}
                    className="cursor-pointer rounded-full p-1 text-[#FF8A98] hover:bg-[#FF5468]/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="h-2.5 overflow-hidden rounded-full bg-white/[0.08]">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${g.progressPct}%`, backgroundColor: g.color }}
                  />
                </div>

                <div className="flex justify-between text-xs tabular-nums">
                  <span>
                    {formatMoney(g.effectiveCurrentMinor, g.currency)} ({g.progressPct}%)
                  </span>
                  <span className="text-[var(--stater-text-secondary)]">
                    Objetivo: {formatMoney(g.targetAmountMinor, g.currency)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-[11px] text-[var(--stater-text-secondary)]">
                  <span>
                    {g.requiredMonthlyMinor
                      ? `Necessário: ${formatMoney(g.requiredMonthlyMinor, g.currency)}/mês`
                      : g.projectedCompletionDate
                        ? `Previsão: ${g.projectedCompletionDate}`
                        : `Falta ${formatMoney(g.remainingMinor, g.currency)}`}
                  </span>
                  {!g.accountId ? (
                    <GlassButton
                      variant="secondary"
                      className="px-3 py-1 text-xs"
                      onClick={() =>
                        setContribGoal({ id: g.id, name: g.name, currency: g.currency })
                      }
                    >
                      <PiggyBank className="h-3.5 w-3.5" />
                      Aportar
                    </GlassButton>
                  ) : null}
                </div>
              </GlassCard>
            ))
          )}
        </div>
      )}

      {/* New Budget Modal */}
      {budgetOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setBudgetOpen(false)}
        >
          <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <GlassCard large className="space-y-4 bg-[#131317]/95">
              <h2 className="text-lg font-semibold">Novo orçamento</h2>
              <form onSubmit={handleSaveBudget} className="space-y-3">
                <select
                  value={bCategoryId}
                  onChange={(e) => setBCategoryId(e.target.value)}
                  className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white"
                  required
                >
                  {expenseCats.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-3">
                  <GlassInput
                    label={`Limite mensal (${baseCurr})`}
                    value={bLimit}
                    onChange={(e) => setBLimit(e.target.value)}
                    required
                  />
                  <label className="block space-y-1.5">
                    <span className="block text-xs text-[var(--stater-text-secondary)]">
                      Grupo 50/30/20
                    </span>
                    <select
                      value={bBucket}
                      onChange={(e) => setBBucket(e.target.value as BudgetBucket)}
                      className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white"
                    >
                      <option value="needs">Necessidades (50%)</option>
                      <option value="wants">Desejos (30%)</option>
                      <option value="savings">Poupança (20%)</option>
                    </select>
                  </label>
                </div>
                <label className="flex items-center gap-2 text-xs text-[var(--stater-text-secondary)]">
                  <input
                    type="checkbox"
                    checked={bRollover}
                    onChange={(e) => setBRollover(e.target.checked)}
                  />
                  Acumular saldo não utilizado para o próximo mês (rollover)
                </label>
                <label className="flex items-center gap-2 text-xs text-[var(--stater-text-secondary)]">
                  <input
                    type="checkbox"
                    checked={bRecurring}
                    onChange={(e) => setBRecurring(e.target.checked)}
                  />
                  Aplicar todos os meses (recorrente)
                </label>
                <div className="flex justify-end gap-2">
                  <GlassButton type="button" variant="ghost" onClick={() => setBudgetOpen(false)}>
                    Cancelar
                  </GlassButton>
                  <GlassButton type="submit" variant="primary" disabled={upsertBudget.isPending}>
                    Salvar orçamento
                  </GlassButton>
                </div>
              </form>
            </GlassCard>
          </div>
        </div>
      ) : null}

      {/* New Goal Modal */}
      {goalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setGoalOpen(false)}
        >
          <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <GlassCard large className="space-y-4 bg-[#131317]/95">
              <h2 className="text-lg font-semibold">Nova meta</h2>
              <form onSubmit={handleCreateGoal} className="space-y-3">
                <GlassInput
                  label="Nome da meta"
                  placeholder="Ex: Reserva de emergência"
                  value={gName}
                  onChange={(e) => setGName(e.target.value)}
                  required
                />
                <div className="grid grid-cols-2 gap-3">
                  <GlassInput
                    label={`Valor objetivo (${baseCurr})`}
                    value={gTarget}
                    onChange={(e) => setGTarget(e.target.value)}
                    required
                  />
                  <GlassInput
                    label="Valor inicial"
                    value={gCurrent}
                    onChange={(e) => setGCurrent(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <GlassInput
                    label="Aporte mensal previsto"
                    value={gMonthly}
                    onChange={(e) => setGMonthly(e.target.value)}
                  />
                  <GlassInput
                    label="Data alvo"
                    type="date"
                    value={gDate}
                    onChange={(e) => setGDate(e.target.value)}
                  />
                </div>
                <select
                  value={gAccountId}
                  onChange={(e) => setGAccountId(e.target.value)}
                  className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white"
                >
                  <option value="">Acompanhar manualmente (sem conta vinculada)</option>
                  {(accountsQuery.data ?? [])
                    .filter((a) => a.classification === 'asset')
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        Vincular saldo de {a.name}
                      </option>
                    ))}
                </select>
                <div className="flex justify-end gap-2">
                  <GlassButton type="button" variant="ghost" onClick={() => setGoalOpen(false)}>
                    Cancelar
                  </GlassButton>
                  <GlassButton type="submit" variant="primary" disabled={createGoal.isPending}>
                    Criar meta
                  </GlassButton>
                </div>
              </form>
            </GlassCard>
          </div>
        </div>
      ) : null}

      {/* Contribute Goal Modal */}
      {contribGoal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setContribGoal(null)}
        >
          <div className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
            <GlassCard large className="space-y-4 bg-[#131317]/95">
              <h2 className="text-lg font-semibold">Aportar em {contribGoal.name}</h2>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const amt = Number.parseFloat(contribAmount.replace(',', '.')) || 0;
                  if (amt <= 0) return;
                  await contributeGoal.mutateAsync({
                    id: contribGoal.id,
                    amountMinor: toMinorUnits(amt, contribGoal.currency),
                  });
                  setContribGoal(null);
                  setContribAmount('');
                }}
                className="space-y-3"
              >
                <GlassInput
                  label={`Valor (${contribGoal.currency})`}
                  value={contribAmount}
                  onChange={(e) => setContribAmount(e.target.value)}
                  required
                />
                <div className="flex justify-end gap-2">
                  <GlassButton type="button" variant="ghost" onClick={() => setContribGoal(null)}>
                    Cancelar
                  </GlassButton>
                  <GlassButton type="submit" variant="primary">
                    Confirmar aporte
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
