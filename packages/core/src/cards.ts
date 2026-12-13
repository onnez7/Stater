import type { BillRecurrence } from '@stater/validators';

export interface StatementCycle {
  referenceMonth: string; // YYYY-MM (month of dueDate)
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  closingDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
}

function daysInMonth(year: number, month1to12: number): number {
  return new Date(Date.UTC(year, month1to12, 0)).getUTCDate();
}

function formatYmd(year: number, month1to12: number, day: number): string {
  const clampedDay = Math.max(1, Math.min(day, daysInMonth(year, month1to12)));
  return `${String(year).padStart(4, '0')}-${String(month1to12).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

function addMonthsYm(year: number, month1to12: number, delta: number): { year: number; month: number } {
  const total = year * 12 + (month1to12 - 1) + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth };
}

export function addDaysIso(dateIso: string, deltaDays: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function addMonthsIso(dateIso: string, deltaMonths: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const target = addMonthsYm(y!, m!, deltaMonths);
  return formatYmd(target.year, target.month, d!);
}

export function computeStatementCycle(
  txDateIso: string,
  closingDay: number,
  dueDay: number,
): StatementCycle {
  const [year, month, day] = txDateIso.split('-').map(Number) as [number, number, number];
  const clampedClosing = Math.max(1, Math.min(31, closingDay));
  const clampedDue = Math.max(1, Math.min(31, dueDay));

  const closingMonthOffset = day >= clampedClosing ? 1 : 0;
  const closingYm = addMonthsYm(year, month, closingMonthOffset);
  const prevClosingYm = addMonthsYm(closingYm.year, closingYm.month, -1);

  const closingDate = formatYmd(closingYm.year, closingYm.month, clampedClosing);
  const periodStart = formatYmd(prevClosingYm.year, prevClosingYm.month, clampedClosing);
  const periodEnd = addDaysIso(closingDate, -1);

  const dueMonthOffset = clampedDue <= clampedClosing ? 1 : 0;
  const dueYm = addMonthsYm(closingYm.year, closingYm.month, dueMonthOffset);
  const dueDate = formatYmd(dueYm.year, dueYm.month, clampedDue);

  return {
    referenceMonth: dueDate.slice(0, 7),
    periodStart,
    periodEnd,
    closingDate,
    dueDate,
  };
}

export interface InstallmentSlice {
  installmentNumber: number;
  installmentTotal: number;
  date: string;
  statementMonth: string;
  amountMinor: bigint; // negative for credit card purchase
}

export function buildInstallmentSchedule(params: {
  totalAmountMinor: bigint;
  installmentCount: number;
  firstDate: string;
  closingDay: number;
  dueDay: number;
}): InstallmentSlice[] {
  const count = Math.max(1, params.installmentCount);
  const absTotal = params.totalAmountMinor < 0n ? -params.totalAmountMinor : params.totalAmountMinor;
  const baseSlice = absTotal / BigInt(count);
  const remainder = absTotal % BigInt(count);

  const slices: InstallmentSlice[] = [];
  for (let idx = 0; idx < count; idx += 1) {
    const sliceAbs = idx === 0 ? baseSlice + remainder : baseSlice;
    const date = addMonthsIso(params.firstDate, idx);
    const cycle = computeStatementCycle(date, params.closingDay, params.dueDay);

    slices.push({
      installmentNumber: idx + 1,
      installmentTotal: count,
      date,
      statementMonth: cycle.referenceMonth,
      amountMinor: -sliceAbs,
    });
  }

  return slices;
}

export function advanceRecurrenceDate(
  dueDateIso: string,
  recurrence: Exclude<BillRecurrence, 'once'>,
): string {
  if (recurrence === 'weekly') return addDaysIso(dueDateIso, 7);
  if (recurrence === 'monthly') return addMonthsIso(dueDateIso, 1);
  return addMonthsIso(dueDateIso, 12);
}

export interface CashflowEvent {
  date: string;
  title: string;
  signedAmountMinor: bigint;
  source: 'bill' | 'statement' | 'subscription';
}

export interface CashflowDayPoint {
  date: string;
  deltaMinor: bigint;
  projectedBalanceMinor: bigint;
}

export interface CashflowProjectionResult {
  startingCashMinor: bigint;
  endingCashMinor: bigint;
  lowestBalanceMinor: bigint;
  lowestBalanceDate: string;
  days: CashflowDayPoint[];
}

export function projectCashflow(params: {
  startDate: string;
  days: number;
  startingCashMinor: bigint;
  events: CashflowEvent[];
}): CashflowProjectionResult {
  const byDate = new Map<string, bigint>();
  for (const ev of params.events) {
    byDate.set(ev.date, (byDate.get(ev.date) ?? 0n) + ev.signedAmountMinor);
  }

  let running = params.startingCashMinor;
  let lowestBalanceMinor = running;
  let lowestBalanceDate = params.startDate;
  const points: CashflowDayPoint[] = [];

  for (let i = 0; i < params.days; i += 1) {
    const date = addDaysIso(params.startDate, i);
    const deltaMinor = byDate.get(date) ?? 0n;
    running += deltaMinor;

    if (running < lowestBalanceMinor) {
      lowestBalanceMinor = running;
      lowestBalanceDate = date;
    }

    points.push({
      date,
      deltaMinor,
      projectedBalanceMinor: running,
    });
  }

  return {
    startingCashMinor: params.startingCashMinor,
    endingCashMinor: running,
    lowestBalanceMinor,
    lowestBalanceDate,
    days: points,
  };
}
