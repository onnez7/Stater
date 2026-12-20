import { cn } from '../../lib/utils';
import { MoneyText } from './MoneyText';
import type { Currency } from '@upside/validators';

export interface CreditCardVisualProps {
  name: string;
  institution?: string | null;
  logoUrl?: string | null;
  color?: string | null;
  brand?: string | null;
  level?: string | null;
  lastFourDigits?: string | null;
  creditLimitMinor: bigint;
  usedMinor: bigint;
  availableLimitMinor?: bigint | null;
  closingDay?: number;
  dueDay?: number;
  currency?: Currency;
  selected?: boolean;
  onClick?: () => void;
  className?: string;
}

const LEVEL_STYLES: Record<string, { label: string; sheen: string }> = {
  black: { label: 'Black', sheen: 'linear-gradient(135deg, #18181B 0%, #09090B 60%, #27272A 100%)' },
  infinite: { label: 'Infinite', sheen: 'linear-gradient(135deg, #141418 0%, #09090B 65%, #1F2937 100%)' },
  ultravioleta: { label: 'Ultravioleta', sheen: 'linear-gradient(135deg, #3B0764 0%, #1E1B4B 60%, #0F0A1E 100%)' },
  platinum: { label: 'Platinum', sheen: 'linear-gradient(135deg, #334155 0%, #1E293B 60%, #0F172A 100%)' },
  gold: { label: 'Gold', sheen: 'linear-gradient(135deg, #92400E 0%, #78350F 55%, #451A03 100%)' },
  signature: { label: 'Signature', sheen: 'linear-gradient(135deg, #1E3A8A 0%, #172554 60%, #0F172A 100%)' },
  elite: { label: 'Elite', sheen: 'linear-gradient(135deg, #064E3B 0%, #022C22 65%, #0A0A0C 100%)' },
  uniclass: { label: 'Uniclass', sheen: 'linear-gradient(135deg, #9A3412 0%, #431407 65%, #1C1917 100%)' },
};

export function CreditCardVisual({
  name,
  institution,
  logoUrl,
  color,
  brand = 'mastercard',
  level = 'standard',
  lastFourDigits,
  creditLimitMinor,
  usedMinor,
  availableLimitMinor,
  closingDay,
  dueDay,
  currency = 'BRL',
  selected = false,
  onClick,
  className,
}: CreditCardVisualProps) {
  const levelKey = (level ?? 'standard').toLowerCase();
  const levelMeta = LEVEL_STYLES[levelKey];
  const baseColor = color || '#005AFF';
  const bg =
    levelMeta?.sheen ??
    `linear-gradient(135deg, ${baseColor} 0%, #141418 82%, #0A0A0C 100%)`;

  const absUsed = usedMinor < 0n ? -usedMinor : usedMinor;
  const available =
    availableLimitMinor !== undefined && availableLimitMinor !== null
      ? availableLimitMinor
      : creditLimitMinor > absUsed
        ? creditLimitMinor - absUsed
        : 0n;

  const pct =
    creditLimitMinor > 0n
      ? Math.min(100, Number((absUsed * 10000n) / creditLimitMinor) / 100)
      : 0;

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'group relative flex w-full min-w-[300px] flex-col justify-between overflow-hidden rounded-[24px] p-5 text-left text-white transition-all duration-200',
        selected
          ? 'ring-2 ring-[#005AFF] ring-offset-2 ring-offset-[var(--surface-page)]'
          : 'border border-white/12 hover:border-white/25',
        className,
      )}
      style={{ background: bg, minHeight: 196 }}
    >
      <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/10 blur-2xl" />

      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={institution ?? name}
              className="h-8 w-8 rounded-lg bg-white/95 object-contain p-1"
            />
          ) : (
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 text-xs font-bold uppercase">
              {(institution ?? name).slice(0, 2)}
            </div>
          )}
          <div>
            <p className="text-sm font-semibold leading-tight text-white">{name}</p>
            <p className="text-xs text-white/70">{institution ?? 'Cartão de Crédito'}</p>
          </div>
        </div>

        <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-white/90">
          {levelMeta?.label ?? level ?? 'Standard'}
        </span>
      </div>

      <div className="my-4 flex items-center justify-between">
        <span className="font-mono text-sm tracking-widest text-white/85">
          •••• {lastFourDigits ?? '0000'}
        </span>
        <span className="text-xs font-semibold uppercase tracking-wider text-white/75">
          {brand ?? 'Mastercard'}
        </span>
      </div>

      <div className="space-y-2">
        <div className="flex items-baseline justify-between text-xs">
          <div>
            <span className="text-white/65">Fatura atual </span>
            <MoneyText
              amountMinor={absUsed}
              currency={currency}
              tone="primary"
              className="text-sm text-white"
            />
          </div>
          {creditLimitMinor > 0n && (
            <span className="tabular-nums text-white/75">
              {pct.toFixed(0)}% de{' '}
              <MoneyText
                amountMinor={creditLimitMinor}
                currency={currency}
                tone="primary"
                className="text-xs text-white/90"
              />
            </span>
          )}
        </div>

        {creditLimitMinor > 0n && (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${pct}%`,
                backgroundColor: pct >= 85 ? '#FF5C7A' : pct >= 65 ? '#FFB020' : '#C8FF00',
              }}
            />
          </div>
        )}

        <div className="flex items-center justify-between pt-0.5 text-[11px] text-white/65">
          <span>
            Disponível:{' '}
            <MoneyText
              amountMinor={available}
              currency={currency}
              tone="primary"
              className="text-[11px] text-white/90"
            />
          </span>
          {closingDay && dueDay && (
            <span>
              Fecha dia {closingDay} · Vence dia {dueDay}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
