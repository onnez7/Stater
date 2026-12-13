import { useTRPC } from '@stater/api-client';
import { toMinorUnits } from '@stater/core';
import { useFormatMoney, usePrivacyMode, useSpaces } from '@stater/shared-hooks';
import type { BillKind, BillRecurrence, Currency } from '@stater/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  LineChart,
  Plus,
  Receipt,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { GlassButton, GlassCard, GlassInput, StatusPill } from '../components/ui/Glass';

type ViewMode = 'bills' | 'calendar' | 'cashflow';

function CashflowChart({
  days,
  hidden,
}: {
  days: Array<{ date: string; projectedBalanceMinor: bigint }>;
  hidden: boolean;
}) {
  if (days.length === 0) return null;
  const vals = days.map((d) => Number(d.projectedBalanceMinor) / 100);
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  const range = maxVal - minVal || 1;
  const w = 680;
  const h = 180;
  const pad = 14;

  const pts = vals.map((v, idx) => {
    const x = pad + (idx / Math.max(1, vals.length - 1)) * (w - pad * 2);
    const y = pad + (1 - (v - minVal) / range) * (h - pad * 2);
    return { x, y };
  });

  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  return (
    <div className={hidden ? 'blur-sm' : ''}>
      <svg viewBox={`0 0 ${w} ${h}`} className="h-48 w-full overflow-visible">
        <path
          d={line}
          fill="none"
          stroke="#2BD97C"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <div className="mt-1 flex justify-between text-[11px] text-[var(--stater-text-muted)]">
        <span>{days[0]?.date}</span>
        <span>{days[days.length - 1]?.date}</span>
      </div>
    </div>
  );
}

export function BillsCalendarPage() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { activeSpace } = useSpaces();
  const { privacyMode } = usePrivacyMode();
  const formatMoney = useFormatMoney();

  const [view, setView] = useState<ViewMode>('bills');
  const [yearMonth, setYearMonth] = useState(new Date().toISOString().slice(0, 7));
  const [horizonDays, setHorizonDays] = useState<30 | 60 | 90>(30);
  const [selectedDay, setSelectedDay] = useState<string>(new Date().toISOString().slice(0, 10));

  const billsQuery = useQuery(trpc.bills.list.queryOptions());
  const accountsQuery = useQuery(trpc.accounts.list.queryOptions());
  const calendarQuery = useQuery(trpc.calendar.month.queryOptions({ yearMonth }));
  const cashflowQuery = useQuery(
    trpc.calendar.cashflowProjection.queryOptions({ days: horizonDays }),
  );

  const createBill = useMutation(
    trpc.bills.create.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const markPaid = useMutation(
    trpc.bills.markPaid.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const deleteBill = useMutation(
    trpc.bills.delete.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );

  const [newOpen, setNewOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<BillKind>('payable');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [recurrence, setRecurrence] = useState<BillRecurrence>('monthly');
  const [accountId, setAccountId] = useState('');

  const accounts = accountsQuery.data ?? [];

  async function handleCreateBill(e: React.FormEvent) {
    e.preventDefault();
    const num = Number.parseFloat(amount.replace(',', '.')) || 0;
    await createBill.mutateAsync({
      title,
      kind,
      amountMinor: toMinorUnits(Math.abs(num), 'BRL'),
      currency: 'BRL',
      dueDate,
      recurrence,
      accountId: accountId || accounts[0]?.id || null,
    });
    setTitle('');
    setAmount('');
    setNewOpen(false);
  }

  function shiftMonth(delta: number) {
    const [y, m] = yearMonth.split('-').map(Number) as [number, number];
    const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
    setYearMonth(dt.toISOString().slice(0, 7));
  }

  const [yr, mo] = yearMonth.split('-').map(Number) as [number, number];
  const daysInMonth = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
  const firstWeekday = new Date(Date.UTC(yr, mo - 1, 1)).getUTCDay();

  const calData = calendarQuery.data;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-3xl font-semibold tracking-tight">Contas & Calendário</h1>
            {activeSpace ? <StatusPill tone="accent">{activeSpace.name}</StatusPill> : null}
          </div>
          <p className="mt-1 text-sm text-[var(--stater-text-secondary)]">
            Boletos, contas a pagar/receber, calendário financeiro e fluxo de caixa projetado
          </p>
        </div>

        <GlassButton variant="primary" onClick={() => setNewOpen(true)}>
          <Plus className="h-4 w-4" />
          Nova conta agendada
        </GlassButton>
      </header>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'bills', label: 'A Pagar & Receber', icon: Receipt },
            { id: 'calendar', label: 'Calendário Mensal', icon: CalendarDays },
            { id: 'cashflow', label: 'Fluxo Projetado (30/60/90d)', icon: LineChart },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setView(tab.id)}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-sm transition ${
                view === tab.id
                  ? 'bg-[#FF6A1A] font-medium text-white'
                  : 'border border-white/10 bg-white/[0.05] text-[var(--stater-text-secondary)] hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {view === 'bills' ? (
        <GlassCard large className="space-y-3">
          {(billsQuery.data ?? []).length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--stater-text-muted)]">
              Nenhuma conta a pagar ou receber cadastrada.
            </p>
          ) : (
            <div className="divide-y divide-white/[0.07]">
              {(billsQuery.data ?? []).map((bill) => (
                <div
                  key={bill.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                >
                  <div>
                    <div className="flex items-center gap-2 font-semibold">
                      <span>{bill.title}</span>
                      <StatusPill
                        tone={
                          bill.status === 'paid'
                            ? 'success'
                            : bill.status === 'overdue'
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {bill.status === 'paid'
                          ? 'Paga'
                          : bill.status === 'overdue'
                            ? 'Atrasada'
                            : 'Pendente'}
                      </StatusPill>
                      {bill.recurrence !== 'once' ? (
                        <StatusPill tone="accent">{bill.recurrence}</StatusPill>
                      ) : null}
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--stater-text-muted)]">
                      Vencimento: {bill.dueDate} ·{' '}
                      {bill.kind === 'payable' ? 'A pagar' : 'A receber'}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span
                      className={`tabular-nums font-semibold ${
                        bill.kind === 'receivable' ? 'text-[#2BD97C]' : 'text-white'
                      }`}
                    >
                      {formatMoney(
                        bill.kind === 'payable' ? -bill.amountMinor : bill.amountMinor,
                        bill.currency,
                      )}
                    </span>
                    {bill.status !== 'paid' ? (
                      <GlassButton
                        type="button"
                        onClick={() =>
                          markPaid.mutate({
                            id: bill.id,
                            accountId: bill.accountId ?? accounts[0]?.id,
                            createTransaction: Boolean(bill.accountId ?? accounts[0]?.id),
                          })
                        }
                      >
                        <Check className="h-3.5 w-3.5 text-[#2BD97C]" />
                        {bill.kind === 'payable' ? 'Pagar' : 'Receber'}
                      </GlassButton>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => deleteBill.mutate({ id: bill.id })}
                      className="cursor-pointer rounded-full bg-white/[0.06] p-2 text-[#FF8A98]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </GlassCard>
      ) : null}

      {view === 'calendar' ? (
        <div className="grid gap-4 lg:grid-cols-12">
          <GlassCard large className="space-y-4 lg:col-span-8">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <GlassButton type="button" onClick={() => shiftMonth(-1)}>
                  <ChevronLeft className="h-4 w-4" />
                </GlassButton>
                <span className="min-w-24 text-center text-base font-semibold">{yearMonth}</span>
                <GlassButton type="button" onClick={() => shiftMonth(1)}>
                  <ChevronRight className="h-4 w-4" />
                </GlassButton>
              </div>

              <div className="flex gap-3 text-xs">
                <span className="text-[#2BD97C]">
                  Entradas prev.: {formatMoney(calData?.expectedInflowMinor ?? 0n)}
                </span>
                <span className="text-[#FF8A98]">
                  Saídas prev.: {formatMoney(calData?.expectedOutflowMinor ?? 0n)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] text-[var(--stater-text-muted)]">
              {['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: firstWeekday }).map((_, idx) => (
                <div key={`empty-${idx}`} className="h-20 rounded-xl bg-white/[0.02]" />
              ))}
              {Array.from({ length: daysInMonth }).map((_, idx) => {
                const dayNum = idx + 1;
                const iso = `${yearMonth}-${String(dayNum).padStart(2, '0')}`;
                const dayBills = (calData?.bills ?? []).filter((b) => b.dueDate === iso);
                const dayStmts = (calData?.statements ?? []).filter((s) => s.dueDate === iso);
                const dayTxs = (calData?.transactions ?? []).filter((t) => t.date === iso);
                const selected = selectedDay === iso;

                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => setSelectedDay(iso)}
                    className={`flex h-20 cursor-pointer flex-col justify-between rounded-xl border p-2 text-left transition ${
                      selected
                        ? 'border-[#FF6A1A] bg-[#FF6A1A]/15'
                        : 'border-white/[0.07] bg-white/[0.03] hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className="text-xs font-semibold">{dayNum}</span>
                    <div className="space-y-0.5 text-[10px]">
                      {dayBills.length > 0 ? (
                        <div className="truncate text-[#FF8E52]">{dayBills.length} conta(s)</div>
                      ) : null}
                      {dayStmts.length > 0 ? (
                        <div className="truncate text-[#F5B841]">{dayStmts.length} fatura(s)</div>
                      ) : null}
                      {dayTxs.length > 0 ? (
                        <div className="truncate text-[var(--stater-text-muted)]">
                          {dayTxs.length} lanç.
                        </div>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </GlassCard>

          <GlassCard large className="space-y-3 lg:col-span-4">
            <h2 className="text-base font-semibold">Dia {selectedDay}</h2>
            <div className="space-y-2 text-xs">
              {(calData?.bills ?? [])
                .filter((b) => b.dueDate === selectedDay)
                .map((b) => (
                  <div
                    key={b.id}
                    className="flex justify-between rounded-xl border border-white/10 bg-white/[0.04] p-2.5"
                  >
                    <span>{b.title}</span>
                    <span className="tabular-nums font-semibold">
                      {formatMoney(b.amountMinor, b.currency as Currency)}
                    </span>
                  </div>
                ))}
              {(calData?.statements ?? [])
                .filter((s) => s.dueDate === selectedDay)
                .map((s) => (
                  <div
                    key={s.cardAccountId}
                    className="flex justify-between rounded-xl border border-[#F5B841]/30 bg-[#F5B841]/10 p-2.5"
                  >
                    <span>Fatura {s.cardName}</span>
                    <span className="tabular-nums font-semibold">
                      {formatMoney(s.amountMinor, s.currency)}
                    </span>
                  </div>
                ))}
              {(calData?.transactions ?? [])
                .filter((t) => t.date === selectedDay)
                .map((t) => (
                  <div
                    key={t.id}
                    className="flex justify-between rounded-xl border border-white/10 bg-white/[0.04] p-2.5"
                  >
                    <span className="truncate">{t.description}</span>
                    <span className="tabular-nums font-semibold">
                      {formatMoney(t.amountMinor, t.currency as Currency)}
                    </span>
                  </div>
                ))}
            </div>
          </GlassCard>
        </div>
      ) : null}

      {view === 'cashflow' ? (
        <div className="space-y-4">
          <GlassCard large className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Saldo projetado</h2>
                <p className="text-xs text-[var(--stater-text-secondary)]">
                  Considera saldo atual em caixa + contas agendadas + faturas de cartão
                </p>
              </div>
              <div className="flex gap-1.5">
                {([30, 60, 90] as const).map((d) => (
                  <GlassButton
                    key={d}
                    type="button"
                    variant={horizonDays === d ? 'primary' : 'secondary'}
                    onClick={() => setHorizonDays(d)}
                  >
                    {d} dias
                  </GlassButton>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 border-y border-white/[0.08] py-3">
              <div>
                <div className="text-xs text-[var(--stater-text-muted)]">Saldo inicial (caixa)</div>
                <div className="tabular-nums mt-1 text-lg font-semibold">
                  {formatMoney(cashflowQuery.data?.startingCashMinor ?? 0n)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[var(--stater-text-muted)]">
                  Menor saldo ({cashflowQuery.data?.lowestBalanceDate ?? '-'})
                </div>
                <div className="tabular-nums mt-1 text-lg font-semibold text-[#F5B841]">
                  {formatMoney(cashflowQuery.data?.lowestBalanceMinor ?? 0n)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[var(--stater-text-muted)]">
                  Saldo final ({horizonDays}d)
                </div>
                <div className="tabular-nums mt-1 text-lg font-semibold text-[#2BD97C]">
                  {formatMoney(cashflowQuery.data?.endingCashMinor ?? 0n)}
                </div>
              </div>
            </div>

            <CashflowChart
              days={cashflowQuery.data?.days ?? []}
              hidden={privacyMode}
            />
          </GlassCard>

          <GlassCard className="space-y-2">
            <h3 className="text-sm font-semibold">Eventos considerados na projeção</h3>
            {(cashflowQuery.data?.upcomingEvents ?? []).length === 0 ? (
              <p className="text-xs text-[var(--stater-text-muted)]">
                Nenhum vencimento nos próximos {horizonDays} dias.
              </p>
            ) : (
              <div className="divide-y divide-white/[0.06] text-xs">
                {(cashflowQuery.data?.upcomingEvents ?? []).map((ev, i) => (
                  <div key={`${ev.date}-${i}`} className="flex justify-between py-2">
                    <span>
                      {ev.date} · {ev.title}
                    </span>
                    <span
                      className={`tabular-nums font-semibold ${
                        ev.signedAmountMinor >= 0n ? 'text-[#2BD97C]' : 'text-[#FF8A98]'
                      }`}
                    >
                      {formatMoney(ev.signedAmountMinor)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      ) : null}

      {newOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <GlassCard large className="w-full max-w-md bg-[#131317]/95">
            <h2 className="text-lg font-semibold">Nova conta agendada</h2>
            <form onSubmit={handleCreateBill} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-2">
                {(['payable', 'receivable'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setKind(k)}
                    className={`cursor-pointer rounded-full py-2 text-xs font-semibold ${
                      kind === k
                        ? 'bg-[#FF6A1A] text-white'
                        : 'bg-white/[0.06] text-[var(--stater-text-secondary)]'
                    }`}
                  >
                    {k === 'payable' ? 'Conta a pagar' : 'Conta a receber'}
                  </button>
                ))}
              </div>
              <GlassInput
                label="Título"
                placeholder="Ex.: Aluguel, Salário, Condomínio"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
              <div className="grid grid-cols-2 gap-3">
                <GlassInput
                  label="Valor (R$)"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
                <GlassInput
                  label="Vencimento"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs text-[var(--stater-text-secondary)]">Recorrência</span>
                  <select
                    value={recurrence}
                    onChange={(e) => setRecurrence(e.target.value as BillRecurrence)}
                    className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white"
                  >
                    <option value="once">Única</option>
                    <option value="weekly">Semanal</option>
                    <option value="monthly">Mensal</option>
                    <option value="yearly">Anual</option>
                  </select>
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs text-[var(--stater-text-secondary)]">Conta</span>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white"
                  >
                    <option value="">Selecionar ao pagar</option>
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <GlassButton type="button" variant="ghost" onClick={() => setNewOpen(false)}>
                  Cancelar
                </GlassButton>
                <GlassButton type="submit" variant="primary" disabled={createBill.isPending}>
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
