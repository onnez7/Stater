import { describe, expect, it } from 'vitest';
import {
  advanceSubscriptionRenewalDate,
  applyIofMinor,
  computeSubscriptionInsights,
  detectRecurringSubscriptions,
  normalizeSubscriptionMonthlyMinor,
  normalizeSubscriptionYearlyMinor,
} from './subscriptions';

describe('subscription IOF and cycle math', () => {
  it('applies IOF (3.5%) in minor units accurately', () => {
    // $20.00 = 2000 cents + 3.5% (70 cents) = 2070 cents
    expect(applyIofMinor(2000n, true, 350)).toBe(2070n);
    expect(applyIofMinor(2000n, false, 350)).toBe(2000n);
  });

  it('normalizes cycles to monthly and yearly equivalents', () => {
    expect(normalizeSubscriptionMonthlyMinor(12000n, 'yearly')).toBe(1000n);
    expect(normalizeSubscriptionYearlyMinor(4490n, 'monthly')).toBe(53880n);
    expect(advanceSubscriptionRenewalDate('2026-12-10', 'quarterly')).toBe('2027-03-10');
  });
});

describe('recurring subscription detector', () => {
  it('detects monthly charges, ignores installments and dismissed, and flags price changes', () => {
    const res = detectRecurringSubscriptions({
      today: '2026-12-15',
      dismissedFingerprints: new Set(['ignored gym']),
      existingSubscriptions: [
        {
          id: 'sub-netflix',
          name: 'Netflix',
          amountMinor: 4490n,
          currency: 'BRL',
          status: 'active',
          billingCycle: 'monthly',
        },
      ],
      transactions: [
        {
          id: '1',
          accountId: 'acc-1',
          date: '2026-11-10',
          description: 'SPOTIFY AB 11/26',
          amountMinor: -2190n,
          currency: 'BRL',
          kind: 'expense',
        },
        {
          id: '2',
          accountId: 'acc-1',
          date: '2026-12-10',
          description: 'SPOTIFY AB 12/26',
          amountMinor: -2190n,
          currency: 'BRL',
          kind: 'expense',
        },
        {
          id: '3',
          accountId: 'acc-1',
          date: '2026-11-12',
          description: 'NETFLIX.COM',
          amountMinor: -5590n,
          currency: 'BRL',
          kind: 'expense',
        },
        {
          id: '4',
          accountId: 'acc-1',
          date: '2026-11-05',
          description: 'NOTEBOOK 1/10',
          amountMinor: -50000n,
          currency: 'BRL',
          kind: 'expense',
          installmentPlanId: 'plan-1',
        },
        {
          id: '5',
          accountId: 'acc-1',
          date: '2026-12-05',
          description: 'NOTEBOOK 2/10',
          amountMinor: -50000n,
          currency: 'BRL',
          kind: 'expense',
          installmentPlanId: 'plan-1',
        },
        {
          id: '6',
          accountId: 'acc-1',
          date: '2026-11-01',
          description: 'IGNORED GYM',
          amountMinor: -9900n,
          currency: 'BRL',
          kind: 'expense',
        },
        {
          id: '7',
          accountId: 'acc-1',
          date: '2026-12-01',
          description: 'IGNORED GYM',
          amountMinor: -9900n,
          currency: 'BRL',
          kind: 'expense',
        },
      ],
    });

    expect(res.candidates).toHaveLength(1);
    expect(res.candidates[0]).toMatchObject({
      billingCycle: 'monthly',
      amountMinor: 2190n,
      nextEstimatedDate: '2027-01-10',
    });

    expect(res.priceChanges).toHaveLength(1);
    expect(res.priceChanges[0]).toMatchObject({
      subscriptionId: 'sub-netflix',
      previousAmountMinor: 4490n,
      detectedAmountMinor: 5590n,
    });
  });
});

describe('subscription insights', () => {
  it('aggregates multi-currency subscriptions with IOF and expiring trials', () => {
    const insights = computeSubscriptionInsights({
      today: '2026-12-10',
      spaceCurrency: 'BRL',
      ratesToBrl: { BRL: 1, USD: 5.0 },
      subscriptions: [
        {
          id: '1',
          name: 'Netflix',
          brandColor: '#E50914',
          billingCycle: 'monthly',
          amountMinor: 5000n,
          currency: 'BRL',
          includeIof: false,
          iofRateBps: 350,
          status: 'active',
          nextRenewalDate: '2026-12-12',
          categoryName: 'Entretenimento',
        },
        {
          id: '2',
          name: 'ChatGPT Plus',
          brandColor: '#10A37F',
          billingCycle: 'monthly',
          amountMinor: 2000n, // $20 + 3.5% IOF = $20.70 * 5 = R$ 103,50 = 10350n
          currency: 'USD',
          includeIof: true,
          iofRateBps: 350,
          status: 'active',
          nextRenewalDate: '2026-12-20',
          categoryName: 'IA',
        },
        {
          id: '3',
          name: 'Duolingo',
          brandColor: '#58CC02',
          billingCycle: 'yearly',
          amountMinor: 24000n,
          currency: 'BRL',
          includeIof: false,
          iofRateBps: 350,
          status: 'trial',
          nextRenewalDate: '2026-12-13',
          trialEndsAt: '2026-12-13',
        },
      ],
    });

    expect(insights.activeCount).toBe(2);
    expect(insights.trialCount).toBe(1);
    expect(insights.monthlyTotalMinor).toBe(15350n);
    expect(insights.yearlyTotalMinor).toBe(15350n * 12n);
    expect(insights.expiringTrials).toHaveLength(1);
    expect(insights.upNext[0]?.id).toBe('1');
  });
});
