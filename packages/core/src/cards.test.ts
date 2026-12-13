import { describe, expect, it } from 'vitest';
import {
  advanceRecurrenceDate,
  buildInstallmentSchedule,
  computeStatementCycle,
  projectCashflow,
} from './cards';

describe('credit card statement cycle', () => {
  it('assigns transactions before vs on/after closing day across year boundary', () => {
    const before = computeStatementCycle('2026-12-12', 25, 5);
    expect(before.closingDate).toBe('2026-12-25');
    expect(before.dueDate).toBe('2027-01-05');
    expect(before.referenceMonth).toBe('2027-01');
    expect(before.periodStart).toBe('2026-11-25');
    expect(before.periodEnd).toBe('2026-12-24');

    const onClosing = computeStatementCycle('2026-12-25', 25, 5);
    expect(onClosing.closingDate).toBe('2027-01-25');
    expect(onClosing.dueDate).toBe('2027-02-05');
    expect(onClosing.referenceMonth).toBe('2027-02');
  });

  it('clamps closing day 31 safely in February', () => {
    const feb = computeStatementCycle('2026-02-10', 31, 10);
    expect(feb.closingDate).toBe('2026-02-28');
    expect(feb.dueDate).toBe('2026-03-10');
  });
});

describe('installment schedule', () => {
  it('splits total minor units exactly with remainder on first slice', () => {
    const slices = buildInstallmentSchedule({
      totalAmountMinor: 10000n,
      installmentCount: 3,
      firstDate: '2026-12-10',
      closingDay: 25,
      dueDay: 5,
    });

    expect(slices).toHaveLength(3);
    expect(slices.map((s) => s.amountMinor)).toEqual([-3334n, -3333n, -3333n]);
    expect(slices.map((s) => s.statementMonth)).toEqual(['2027-01', '2027-02', '2027-03']);
    const sum = slices.reduce((acc, s) => acc + s.amountMinor, 0n);
    expect(sum).toBe(-10000n);
  });
});

describe('recurrence & cashflow projection', () => {
  it('advances weekly, monthly, and yearly dates', () => {
    expect(advanceRecurrenceDate('2026-01-31', 'monthly')).toBe('2026-02-28');
    expect(advanceRecurrenceDate('2026-12-10', 'weekly')).toBe('2026-12-17');
    expect(advanceRecurrenceDate('2026-12-10', 'yearly')).toBe('2027-12-10');
  });

  it('projects daily running cash balance and tracks lowest point', () => {
    const projection = projectCashflow({
      startDate: '2026-12-01',
      days: 10,
      startingCashMinor: 500000n,
      events: [
        { date: '2026-12-03', title: 'Aluguel', signedAmountMinor: -200000n, source: 'bill' },
        { date: '2026-12-05', title: 'Fatura', signedAmountMinor: -400000n, source: 'statement' },
        { date: '2026-12-08', title: 'Salário', signedAmountMinor: 700000n, source: 'bill' },
      ],
    });

    expect(projection.lowestBalanceMinor).toBe(-100000n);
    expect(projection.lowestBalanceDate).toBe('2026-12-05');
    expect(projection.endingCashMinor).toBe(600000n);
  });
});
