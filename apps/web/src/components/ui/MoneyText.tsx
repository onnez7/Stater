import { useFormatMoney } from '@upside/shared-hooks';
import type { Currency } from '@upside/validators';
import { cn } from '../../lib/utils';

export function MoneyText({
  amountMinor,
  minorAmount,
  currency = 'BRL',
  variant = 'default',
  hero = false,
  transaction = false,
  tone = 'auto',
  showSign = false,
  hidden = false,
  className,
}: {
  amountMinor?: bigint | number;
  minorAmount?: bigint | number;
  currency?: Currency;
  variant?: 'default' | 'hero' | 'compact';
  hero?: boolean;
  transaction?: boolean;
  tone?: 'auto' | 'primary' | 'signal' | 'error';
  showSign?: boolean;
  hidden?: boolean;
  className?: string;
}) {
  const fmt = useFormatMoney();
  const raw = amountMinor ?? minorAmount ?? 0n;
  const minor = typeof raw === 'bigint' ? raw : BigInt(Math.round(raw));
  const isNegative = minor < 0n;
  const isPositive = minor > 0n;
  const absMinor = isNegative ? -minor : minor;

  if (hidden) {
    return <span className={cn('tabular-nums font-semibold', className)}>R$ •••••</span>;
  }

  const effectiveSign = showSign || transaction;
  const formatted = fmt(absMinor, currency);
  const signPrefix = isNegative ? '− ' : effectiveSign && isPositive ? '+ ' : '';

  const colorStyle =
    tone === 'signal' || (tone === 'auto' && effectiveSign && isPositive)
      ? { color: 'var(--text-signal)' }
      : tone === 'error'
        ? { color: 'var(--status-error)' }
        : undefined;

  if (variant === 'hero' || hero) {
    const commaIdx = formatted.lastIndexOf(',');
    if (commaIdx > 0) {
      return (
        <span
          className={cn('tabular-nums font-bold tracking-tight', className)}
          style={colorStyle}
        >
          {signPrefix}
          {formatted.slice(0, commaIdx)}
          <span className="opacity-55">{formatted.slice(commaIdx)}</span>
        </span>
      );
    }
  }

  return (
    <span className={cn('tabular-nums font-semibold', className)} style={colorStyle}>
      {signPrefix}
      {formatted}
    </span>
  );
}
