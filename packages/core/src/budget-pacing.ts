export interface SafeToSpendInput {
  expectedIncomeMinor: bigint;
  fixedBillsRemainingMinor: bigint;
  subscriptionsRemainingMinor: bigint;
  installmentsAndCardDueMinor: bigint;
  goalsContributionMinor: bigint;
  spentSoFarThisMonthMinor: bigint;
  daysRemainingInMonth: number;
}

export interface SafeToSpendResult {
  safeToSpendMonthMinor: bigint;
  safeToSpendTodayMinor: bigint;
  committedMinor: bigint;
  status: 'healthy' | 'tight' | 'over_budget';
}

export function computeSafeToSpend(input: SafeToSpendInput): SafeToSpendResult {
  const committedMinor =
    input.fixedBillsRemainingMinor +
    input.subscriptionsRemainingMinor +
    input.installmentsAndCardDueMinor +
    input.goalsContributionMinor;

  const safeToSpendMonthMinor =
    input.expectedIncomeMinor - committedMinor - input.spentSoFarThisMonthMinor;

  const days = Math.max(1, input.daysRemainingInMonth);
  const safeToSpendTodayMinor =
    safeToSpendMonthMinor > 0n ? safeToSpendMonthMinor / BigInt(days) : 0n;

  let status: 'healthy' | 'tight' | 'over_budget' = 'healthy';
  if (safeToSpendMonthMinor < 0n) {
    status = 'over_budget';
  } else if (
    input.expectedIncomeMinor > 0n &&
    safeToSpendMonthMinor * 100n < input.expectedIncomeMinor * 15n
  ) {
    status = 'tight';
  }

  return {
    safeToSpendMonthMinor,
    safeToSpendTodayMinor,
    committedMinor,
    status,
  };
}

export interface SpendingPaceResult {
  currentMonthSpentMinor: bigint;
  previousMonthSameDaySpentMinor: bigint;
  deltaMinor: bigint;
  deltaPercent: number;
  trend: 'faster' | 'slower' | 'equal';
}

export function computeSpendingPace(
  currentMonthSpentMinor: bigint,
  previousMonthSameDaySpentMinor: bigint,
): SpendingPaceResult {
  const deltaMinor = currentMonthSpentMinor - previousMonthSameDaySpentMinor;
  const deltaPercent =
    previousMonthSameDaySpentMinor > 0n
      ? Number(((deltaMinor * 10000n) / previousMonthSameDaySpentMinor)) / 100
      : currentMonthSpentMinor > 0n
        ? 100
        : 0;

  const trend =
    deltaMinor > 0n ? 'faster' : deltaMinor < 0n ? 'slower' : 'equal';

  return {
    currentMonthSpentMinor,
    previousMonthSameDaySpentMinor,
    deltaMinor,
    deltaPercent,
    trend,
  };
}
