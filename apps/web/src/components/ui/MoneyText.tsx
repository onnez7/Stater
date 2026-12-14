import { formatMoney } from '@stater/core';
import type { Currency } from '@stater/validators';
import { cn } from '../../lib/utils';

export interface MoneyTextProps {
  minorAmount: bigint | number;
  currency?: Currency;
  locale?: string;
  hidden?: boolean;
  /** hero: dims decimal part (,00) for fintech visual hierarchy */
  hero?: boolean;
  /** transaction: positive uses status-success (+), negative uses text-primary with minus (−), NEVER red */
  transaction?: boolean;
  className?: string;
}

export function MoneyText({
  minorAmount,
  currency = 'BRL',
  locale = 'pt-BR',
  hidden = false,
  hero = false,
  transaction = false,
  className,
}: MoneyTextProps) {
  const num = typeof minorAmount === 'bigint' ? minorAmount : BigInt(Math.round(minorAmount));
  const isNegative = num < 0n;
  const isPositive = num > 0n;

  if (hidden) {
    return (
      <span className={cn('tabular-nums tracking-tight', className)}>
        ••••••
      </span>
    );
  }

  const absVal = isNegative ? -num : num;
  const baseFormatted = formatMoney(absVal, currency, { locale, hidden: false });

  if (hero) {
    const sign = isNegative ? '−' : '';
    const match = baseFormatted.match(/^(.*?)([,.]\d{2,8})$/);
    if (match) {
      return (
        <span className={cn('tabular-nums tracking-tight', className)}>
          {sign}
          {match[1]}
          <span className="opacity-55">{match[2]}</span>
        </span>
      );
    }
    return (
      <span className={cn('tabular-nums tracking-tight', className)}>
        {sign}
        {baseFormatted}
      </span>
    );
  }

  if (transaction) {
    const sign = isNegative ? '− ' : isPositive ? '+ ' : '';
    return (
      <span
        className={cn(
          'tabular-nums font-medium',
          isPositive ? 'text-[var(--status-success)]' : 'text-[var(--text-primary)]',
          className,
        )}
      >
        {sign}
        {baseFormatted}
      </span>
    );
  }

  const sign = isNegative ? '−' : '';
  return (
    <span className={cn('tabular-nums', className)}>
      {sign}
      {baseFormatted}
    </span>
  );
}
