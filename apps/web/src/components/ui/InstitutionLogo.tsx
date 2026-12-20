import { matchInstitutionByText } from '@upside/catalog';
import { useState } from 'react';
import { cn } from '../../lib/utils';

export interface InstitutionLogoProps {
  name: string;
  logoUrl?: string | null;
  color?: string | null;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZES = {
  sm: 'h-8 w-8 rounded-[10px] text-[11px]',
  md: 'h-10 w-10 rounded-[12px] text-xs',
  lg: 'h-12 w-12 rounded-[14px] text-sm',
};

export function InstitutionLogo({
  name,
  logoUrl,
  color,
  size = 'md',
  className,
}: InstitutionLogoProps) {
  const [imgError, setImgError] = useState(false);

  const matched = matchInstitutionByText(name);
  const resolvedUrl = !imgError ? (logoUrl || matched?.logoUrl || null) : null;
  const resolvedColor = color || matched?.primaryColor || '#2A2A2A';
  const labelForMono = matched?.name || name;
  const monogram =
    labelForMono
      .replace(/[^A-Za-z0-9\s]/g, ' ')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] ?? '')
      .join('')
      .toUpperCase() ||
    'ST';

  if (resolvedUrl) {
    return (
      <div
        className={cn(
          'relative flex shrink-0 items-center justify-center overflow-hidden border border-[var(--border-default)] bg-white p-1',
          SIZES[size],
          className,
        )}
        title={name}
      >
        <img
          src={resolvedUrl}
          alt={name}
          className="h-full w-full object-contain"
          loading="lazy"
          onError={() => setImgError(true)}
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex shrink-0 items-center justify-center font-bold tracking-tight text-white shadow-xs',
        SIZES[size],
        className,
      )}
      style={{ backgroundColor: resolvedColor }}
      title={name}
    >
      {monogram.slice(0, 3)}
    </div>
  );
}
