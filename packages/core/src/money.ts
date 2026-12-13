import type { Currency } from '@stater/validators';

const CURRENCY_DECIMALS: Record<Currency, number> = {
  BRL: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  BTC: 8,
};

const CURRENCY_SYMBOLS: Record<Currency, string> = {
  BRL: 'R$',
  USD: 'US$',
  EUR: '€',
  GBP: '£',
  BTC: '₿',
};

export interface FormatMoneyOptions {
  locale?: string;
  hidden?: boolean;
  compact?: boolean;
}

export function toMinorUnits(majorAmount: number, currency: Currency): bigint {
  const decimals = CURRENCY_DECIMALS[currency];
  const factor = 10 ** decimals;
  return BigInt(Math.round(majorAmount * factor));
}

export function fromMinorUnits(minorAmount: bigint | number, currency: Currency): number {
  const decimals = CURRENCY_DECIMALS[currency];
  const factor = 10 ** decimals;
  return Number(minorAmount) / factor;
}

export function formatMoney(
  minorAmount: bigint | number,
  currency: Currency,
  opts: FormatMoneyOptions = {},
): string {
  const { locale = 'pt-BR', hidden = false, compact = false } = opts;

  if (hidden) {
    return `${CURRENCY_SYMBOLS[currency]} •••••`;
  }

  const value = fromMinorUnits(minorAmount, currency);

  if (currency === 'BTC') {
    const formatted = new Intl.NumberFormat(locale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 8,
    }).format(value);
    return `₿ ${formatted}`;
  }

  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    notation: compact ? 'compact' : 'standard',
    maximumFractionDigits: compact ? 1 : 2,
  }).format(value);
}
