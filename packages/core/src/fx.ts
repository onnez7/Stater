import type { Currency } from '@upside/validators';

export type RatesToBrl = Record<Currency, number>;

export const FALLBACK_RATES_TO_BRL: RatesToBrl = {
  BRL: 1,
  USD: 5.8,
  EUR: 6.25,
  GBP: 7.3,
  BTC: 550_000,
};

const DECIMALS: Record<Currency, number> = {
  BRL: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  BTC: 8,
};

/**
 * Converts a minor-unit amount (cents/satoshis) from one currency to another
 * using rates expressed as "1 unit of currency = X BRL".
 */
export function convertMoneyMinor(
  amountMinor: bigint,
  from: Currency,
  to: Currency,
  ratesToBrl: Partial<RatesToBrl> = {},
): bigint {
  if (from === to) return amountMinor;
  if (amountMinor === 0n) return 0n;

  const rateFrom = ratesToBrl[from] ?? FALLBACK_RATES_TO_BRL[from];
  const rateTo = ratesToBrl[to] ?? FALLBACK_RATES_TO_BRL[to];
  if (rateFrom <= 0 || rateTo <= 0) return amountMinor;

  const majorFrom = Number(amountMinor) / 10 ** DECIMALS[from];
  const majorInBrl = majorFrom * rateFrom;
  const majorTo = majorInBrl / rateTo;
  const minorTo = Math.round(majorTo * 10 ** DECIMALS[to]);

  return BigInt(minorTo);
}
