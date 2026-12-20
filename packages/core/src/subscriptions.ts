import type {
  Currency,
  SubscriptionCycle,
  SubscriptionStatus,
} from '@upside/validators';
import { addDaysIso, addMonthsIso } from './cards';
import { convertMoneyMinor, type RatesToBrl } from './fx';

export function applyIofMinor(
  amountMinor: bigint,
  includeIof: boolean,
  iofRateBps = 350,
): bigint {
  const abs = amountMinor < 0n ? -amountMinor : amountMinor;
  if (!includeIof || iofRateBps <= 0) return abs;
  const iof = (abs * BigInt(iofRateBps) + 5000n) / 10000n;
  return abs + iof;
}

export function normalizeSubscriptionMonthlyMinor(
  amountMinor: bigint,
  cycle: SubscriptionCycle,
): bigint {
  const abs = amountMinor < 0n ? -amountMinor : amountMinor;
  switch (cycle) {
    case 'weekly':
      return (abs * 52n) / 12n;
    case 'monthly':
      return abs;
    case 'quarterly':
      return abs / 3n;
    case 'semiannual':
      return abs / 6n;
    case 'yearly':
      return abs / 12n;
  }
}

export function normalizeSubscriptionYearlyMinor(
  amountMinor: bigint,
  cycle: SubscriptionCycle,
): bigint {
  const abs = amountMinor < 0n ? -amountMinor : amountMinor;
  switch (cycle) {
    case 'weekly':
      return abs * 52n;
    case 'monthly':
      return abs * 12n;
    case 'quarterly':
      return abs * 4n;
    case 'semiannual':
      return abs * 2n;
    case 'yearly':
      return abs;
  }
}

export function advanceSubscriptionRenewalDate(
  currentIso: string,
  cycle: SubscriptionCycle,
): string {
  switch (cycle) {
    case 'weekly':
      return addDaysIso(currentIso, 7);
    case 'monthly':
      return addMonthsIso(currentIso, 1);
    case 'quarterly':
      return addMonthsIso(currentIso, 3);
    case 'semiannual':
      return addMonthsIso(currentIso, 6);
    case 'yearly':
      return addMonthsIso(currentIso, 12);
  }
}

export function daysBetweenIso(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split('-').map(Number) as [number, number, number];
  const [y2, m2, d2] = toIso.split('-').map(Number) as [number, number, number];
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86_400_000);
}

export function normalizeMerchantFingerprint(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface RecurringDetectionTx {
  id: string;
  accountId: string;
  date: string;
  description: string;
  merchantName?: string | null;
  amountMinor: bigint;
  currency: Currency;
  kind: 'expense' | 'income' | 'transfer';
  installmentPlanId?: string | null;
}

export interface ExistingSubscriptionRef {
  id: string;
  name: string;
  amountMinor: bigint;
  currency: Currency;
  status: SubscriptionStatus;
  billingCycle: SubscriptionCycle;
}

export interface DetectedSubscriptionCandidate {
  fingerprint: string;
  sampleDescription: string;
  billingCycle: SubscriptionCycle;
  amountMinor: bigint;
  currency: Currency;
  occurrences: number;
  lastDate: string;
  nextEstimatedDate: string;
  accountId: string;
}

export interface DetectedPriceChange {
  subscriptionId: string;
  subscriptionName: string;
  previousAmountMinor: bigint;
  detectedAmountMinor: bigint;
  currency: Currency;
  detectedDate: string;
}

function classifyIntervalCycle(medianDays: number): SubscriptionCycle | null {
  if (medianDays >= 5 && medianDays <= 9) return 'weekly';
  if (medianDays >= 25 && medianDays <= 35) return 'monthly';
  if (medianDays >= 80 && medianDays <= 100) return 'quarterly';
  if (medianDays >= 170 && medianDays <= 195) return 'semiannual';
  if (medianDays >= 350 && medianDays <= 380) return 'yearly';
  return null;
}

export function detectRecurringSubscriptions(params: {
  transactions: RecurringDetectionTx[];
  existingSubscriptions: ExistingSubscriptionRef[];
  dismissedFingerprints: Set<string>;
  today: string;
}): {
  candidates: DetectedSubscriptionCandidate[];
  priceChanges: DetectedPriceChange[];
} {
  const groups = new Map<string, RecurringDetectionTx[]>();

  for (const tx of params.transactions) {
    if (tx.kind !== 'expense' || tx.installmentPlanId) continue;
    const fp = normalizeMerchantFingerprint(tx.merchantName || tx.description);
    if (fp.length < 3) continue;
    const list = groups.get(fp) ?? [];
    list.push(tx);
    groups.set(fp, list);
  }

  const activeSubs = params.existingSubscriptions
    .filter((s) => s.status === 'active' || s.status === 'trial')
    .map((s) => ({ ...s, fp: normalizeMerchantFingerprint(s.name) }));

  const candidates: DetectedSubscriptionCandidate[] = [];
  const priceChanges: DetectedPriceChange[] = [];

  for (const [fp, list] of groups) {
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    const latest = sorted[sorted.length - 1]!;
    const latestAbs = latest.amountMinor < 0n ? -latest.amountMinor : latest.amountMinor;

    const matchedSub = activeSubs.find(
      (s) =>
        s.fp === fp ||
        (s.fp.length >= 4 && fp.includes(s.fp)) ||
        (fp.length >= 4 && s.fp.includes(fp)),
    );

    if (matchedSub) {
      if (matchedSub.currency === latest.currency) {
        const diff =
          latestAbs > matchedSub.amountMinor
            ? latestAbs - matchedSub.amountMinor
            : matchedSub.amountMinor - latestAbs;
        if (diff >= 50n) {
          priceChanges.push({
            subscriptionId: matchedSub.id,
            subscriptionName: matchedSub.name,
            previousAmountMinor: matchedSub.amountMinor,
            detectedAmountMinor: latestAbs,
            currency: matchedSub.currency,
            detectedDate: latest.date,
          });
        }
      }
      continue;
    }

    if (params.dismissedFingerprints.has(fp) || sorted.length < 2) continue;

    // Distinct occurrence dates
    const uniqueDates = Array.from(new Set(sorted.map((t) => t.date))).sort();
    if (uniqueDates.length < 2) continue;

    const intervals: number[] = [];
    for (let i = 1; i < uniqueDates.length; i += 1) {
      intervals.push(daysBetweenIso(uniqueDates[i - 1]!, uniqueDates[i]!));
    }
    const sortedIntervals = [...intervals].sort((a, b) => a - b);
    const median = sortedIntervals[Math.floor(sortedIntervals.length / 2)]!;
    const cycle = classifyIntervalCycle(median);
    if (!cycle) continue;

    let nextEstimatedDate = advanceSubscriptionRenewalDate(latest.date, cycle);
    let safety = 0;
    while (nextEstimatedDate < params.today && safety < 24) {
      nextEstimatedDate = advanceSubscriptionRenewalDate(nextEstimatedDate, cycle);
      safety += 1;
    }

    candidates.push({
      fingerprint: fp,
      sampleDescription: latest.merchantName || latest.description,
      billingCycle: cycle,
      amountMinor: latestAbs,
      currency: latest.currency,
      occurrences: sorted.length,
      lastDate: latest.date,
      nextEstimatedDate,
      accountId: latest.accountId,
    });
  }

  return {
    candidates: candidates.sort((a, b) => b.occurrences - a.occurrences),
    priceChanges,
  };
}

export interface SubscriptionInsightInput {
  id: string;
  name: string;
  brandColor: string;
  logoUrl?: string | null;
  billingCycle: SubscriptionCycle;
  amountMinor: bigint;
  currency: Currency;
  includeIof: boolean;
  iofRateBps: number;
  status: SubscriptionStatus;
  nextRenewalDate: string;
  trialEndsAt?: string | null;
  categoryName?: string | null;
  categoryColor?: string | null;
}

export function computeSubscriptionInsights(params: {
  subscriptions: SubscriptionInsightInput[];
  spaceCurrency: Currency;
  ratesToBrl: Partial<RatesToBrl>;
  today: string;
}) {
  const activeOrTrial = params.subscriptions.filter(
    (s) => s.status === 'active' || s.status === 'trial',
  );
  const currentYm = params.today.slice(0, 7);

  let monthlyTotalMinor = 0n;
  let yearlyTotalMinor = 0n;
  let dueThisMonthMinor = 0n;
  let activeCount = 0;
  let trialCount = 0;

  const byCategoryMap = new Map<
    string,
    { name: string; color: string; monthlyMinor: bigint }
  >();
  const topExpensive: Array<{
    id: string;
    name: string;
    brandColor: string;
    monthlySpaceMinor: bigint;
    yearlySpaceMinor: bigint;
  }> = [];

  const upNext: Array<
    SubscriptionInsightInput & {
      effectiveAmountMinor: bigint;
      daysUntilRenewal: number;
    }
  > = [];

  const expiringTrials: Array<
    SubscriptionInsightInput & {
      daysUntilTrialEnd: number;
    }
  > = [];

  for (const sub of activeOrTrial) {
    if (sub.status === 'trial') trialCount += 1;
    else activeCount += 1;

    const effective = applyIofMinor(sub.amountMinor, sub.includeIof, sub.iofRateBps);
    const spaceEffective = convertMoneyMinor(
      effective,
      sub.currency,
      params.spaceCurrency,
      params.ratesToBrl,
    );

    const monthlySpace = normalizeSubscriptionMonthlyMinor(spaceEffective, sub.billingCycle);
    const yearlySpace = normalizeSubscriptionYearlyMinor(spaceEffective, sub.billingCycle);

    if (sub.status === 'active') {
      monthlyTotalMinor += monthlySpace;
      yearlyTotalMinor += yearlySpace;

      if (sub.nextRenewalDate.slice(0, 7) === currentYm) {
        dueThisMonthMinor += spaceEffective;
      }

      const catKey = sub.categoryName ?? 'Sem categoria';
      const existingCat = byCategoryMap.get(catKey) ?? {
        name: catKey,
        color: sub.categoryColor ?? '#6D7078',
        monthlyMinor: 0n,
      };
      existingCat.monthlyMinor += monthlySpace;
      byCategoryMap.set(catKey, existingCat);

      topExpensive.push({
        id: sub.id,
        name: sub.name,
        brandColor: sub.brandColor,
        monthlySpaceMinor: monthlySpace,
        yearlySpaceMinor: yearlySpace,
      });
    }

    const daysUntilRenewal = daysBetweenIso(params.today, sub.nextRenewalDate);
    if (daysUntilRenewal >= 0 && daysUntilRenewal <= 30) {
      upNext.push({
        ...sub,
        effectiveAmountMinor: effective,
        daysUntilRenewal,
      });
    }

    if (sub.status === 'trial' && sub.trialEndsAt) {
      const daysUntilTrialEnd = daysBetweenIso(params.today, sub.trialEndsAt);
      if (daysUntilTrialEnd >= 0 && daysUntilTrialEnd <= 7) {
        expiringTrials.push({ ...sub, daysUntilTrialEnd });
      }
    }
  }

  return {
    activeCount,
    trialCount,
    monthlyTotalMinor,
    yearlyTotalMinor,
    dueThisMonthMinor,
    upNext: upNext.sort((a, b) => a.daysUntilRenewal - b.daysUntilRenewal),
    expiringTrials: expiringTrials.sort((a, b) => a.daysUntilTrialEnd - b.daysUntilTrialEnd),
    byCategory: Array.from(byCategoryMap.values()).sort((a, b) =>
      a.monthlyMinor > b.monthlyMinor ? -1 : 1,
    ),
    topExpensive: topExpensive.sort((a, b) =>
      a.yearlySpaceMinor > b.yearlySpaceMinor ? -1 : 1,
    ),
  };
}
