import type { ReactNode } from 'react';
import { buildBrandGradient } from '@upside/ui-tokens';
import { Card } from './card';
import { cn } from '../../lib/utils';
export function BrandHeroCard({
  accentColor,
  children,
  className = '',
}: {
  accentColor: string;
  children: ReactNode;
  className?: string;
}) {
  const gradient = buildBrandGradient(accentColor);
  return (
    <Card
      className={cn(
        'relative overflow-hidden rounded-[24px] border border-[var(--border-default)] p-5 text-white',
        className,
      )}
      style={{ backgroundImage: gradient.cssLinear }}
    >
      <div className="relative z-10">{children}</div>
    </Card>
  );
}

