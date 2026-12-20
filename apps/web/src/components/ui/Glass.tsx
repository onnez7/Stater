import { buildBrandGradient } from '@upside/ui-tokens';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { Badge } from './badge';
import { Button } from './button';
import { Card } from './card';
import { Input } from './input';

export function GlassCard({
  children,
  className = '',
  large = false,
}: {
  children: ReactNode;
  className?: string;
  large?: boolean;
}) {
  return (
    <Card className={cn(large ? 'rounded-[24px] p-5 sm:p-6' : 'rounded-[20px] p-5', className)}>
      {children}
    </Card>
  );
}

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
    <div
      className={cn(
        'relative overflow-hidden rounded-[24px] border border-[var(--border-default)] p-5 text-white',
        className,
      )}
      style={{ backgroundImage: gradient.cssLinear }}
    >
      <div className="relative z-10">{children}</div>
    </div>
  );
}

export function GlassButton({
  variant = 'secondary',
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
}) {
  const mappedVariant =
    variant === 'primary'
      ? 'default'
      : variant === 'danger'
        ? 'destructive'
        : variant;

  return (
    <Button variant={mappedVariant} className={className} {...props}>
      {children}
    </Button>
  );
}

export function GlassInput({
  label,
  error,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  error?: string;
}) {
  return (
    <label className="block space-y-1.5">
      {label ? (
        <span className="block text-xs font-medium text-[var(--text-secondary)]">
          {label}
        </span>
      ) : null}
      <Input className={className} {...props} />
      {error ? <span className="block text-xs text-[var(--status-error)]">{error}</span> : null}
    </label>
  );
}

export function StatusPill({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'accent' | 'success' | 'warning';
}) {
  return <Badge variant={tone}>{children}</Badge>;
}
