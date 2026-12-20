import { formatMoney } from '@upside/core';
import type { Currency } from '@upside/validators';
import { Text, type TextStyle } from 'react-native';
import { useAppTheme } from '@/lib/theme';

export function MoneyText({
  minorAmount,
  currency = 'BRL',
  hidden = false,
  hero = false,
  transaction = false,
  style,
}: {
  minorAmount: bigint | number;
  currency?: Currency;
  hidden?: boolean;
  hero?: boolean;
  transaction?: boolean;
  style?: TextStyle;
}) {
  const { palette } = useAppTheme();
  const num = typeof minorAmount === 'bigint' ? minorAmount : BigInt(Math.round(minorAmount));
  const isNegative = num < 0n;
  const isPositive = num > 0n;

  if (hidden) {
    return (
      <Text
        style={[
          { fontVariant: ['tabular-nums'], color: hero ? palette.heroTextPrimary : palette.textPrimary },
          style,
        ]}
      >
        ••••••
      </Text>
    );
  }

  const absVal = isNegative ? -num : num;
  const formatted = formatMoney(absVal, currency, { hidden: false });

  if (hero) {
    const sign = isNegative ? '−' : '';
    const match = formatted.match(/^(.*?)([,.]\d{2,8})$/);
    if (match) {
      return (
        <Text style={[{ fontVariant: ['tabular-nums'], color: palette.heroTextPrimary }, style]}>
          {sign}
          {match[1]}
          <Text style={{ color: palette.heroTextMuted }}>{match[2]}</Text>
        </Text>
      );
    }
    return (
      <Text style={[{ fontVariant: ['tabular-nums'], color: palette.heroTextPrimary }, style]}>
        {sign}
        {formatted}
      </Text>
    );
  }

  if (transaction) {
    const sign = isNegative ? '− ' : isPositive ? '+ ' : '';
    return (
      <Text
        style={[
          {
            fontVariant: ['tabular-nums'],
            color: isPositive ? palette.statusSuccess : palette.textPrimary,
            fontWeight: '600',
          },
          style,
        ]}
      >
        {sign}
        {formatted}
      </Text>
    );
  }

  const sign = isNegative ? '−' : '';
  return (
    <Text style={[{ fontVariant: ['tabular-nums'], color: palette.textPrimary }, style]}>
      {sign}
      {formatted}
    </Text>
  );
}
