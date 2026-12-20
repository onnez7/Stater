import type { AccountClassification, AccountType, Currency } from '@upside/validators';
import { convertMoneyMinor, type RatesToBrl } from './fx';

export interface NetWorthAccountInput {
  id: string;
  type: AccountType;
  classification: AccountClassification;
  currency: Currency;
  balanceMinor: bigint;
  includeInNetWorth: boolean;
}

export interface NetWorthSummary {
  netWorthMinor: bigint;
  totalAssetsMinor: bigint;
  totalLiabilitiesMinor: bigint;
  byType: Partial<Record<AccountType, bigint>>;
  byCurrency: Partial<Record<Currency, bigint>>;
}

export function calculateNetWorthSummary(
  accounts: NetWorthAccountInput[],
  baseCurrency: Currency,
  ratesToBrl: Partial<RatesToBrl> = {},
): NetWorthSummary {
  let totalAssetsMinor = 0n;
  let totalLiabilitiesMinor = 0n;
  const byType: Partial<Record<AccountType, bigint>> = {};
  const byCurrency: Partial<Record<Currency, bigint>> = {};

  for (const acc of accounts) {
    if (!acc.includeInNetWorth) continue;

    const converted = convertMoneyMinor(acc.balanceMinor, acc.currency, baseCurrency, ratesToBrl);

    if (acc.classification === 'liability' || converted < 0n) {
      totalLiabilitiesMinor += converted < 0n ? -converted : converted;
    } else {
      totalAssetsMinor += converted;
    }

    byType[acc.type] = (byType[acc.type] ?? 0n) + converted;
    byCurrency[acc.currency] = (byCurrency[acc.currency] ?? 0n) + acc.balanceMinor;
  }

  return {
    netWorthMinor: totalAssetsMinor - totalLiabilitiesMinor,
    totalAssetsMinor,
    totalLiabilitiesMinor,
    byType,
    byCurrency,
  };
}
