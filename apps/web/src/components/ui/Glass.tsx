import { buildBrandGradient } from '@stater/ui-tokens';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';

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
    <div className={`${large ? 'glass-card-lg' : 'glass-card'} p-5 ${className}`}>
      {children}
    </div>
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
      className={`relative overflow-hidden rounded-[26px] border border-white/15 p-5 ${className}`}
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
  const variants = {
    primary:
      'bg-[#FF6A1A] hover:bg-[#ff7d38] text-white font-medium shadow-[0_8px_24px_rgba(255,106,26,0.28)]',
    secondary:
      'bg-white/[0.08] hover:bg-white/[0.13] border border-white/[0.12] text-[var(--stater-text-primary)]',
    danger:
      'bg-[#FF5468]/15 hover:bg-[#FF5468]/25 border border-[#FF5468]/30 text-[#FF8A98]',
    ghost: 'hover:bg-white/[0.07] text-[var(--stater-text-secondary)]',
  };

  return (
    <button
      className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-2 text-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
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
        <span className="block text-xs font-medium text-[var(--stater-text-secondary)]">
          {label}
        </span>
      ) : null}
      <input
        className={`w-full rounded-2xl border border-white/10 bg-white/[0.05] px-4 py-2.5 text-sm text-[var(--stater-text-primary)] placeholder:text-[var(--stater-text-muted)] focus:border-[#FF6A1A]/60 focus:outline-none ${className}`}
        {...props}
      />
      {error ? <span className="block text-xs text-[#FF5468]">{error}</span> : null}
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
  const tones = {
    neutral: 'bg-white/[0.08] text-[var(--stater-text-secondary)] border-white/10',
    accent: 'bg-[#FF6A1A]/15 text-[#FF8E52] border-[#FF6A1A]/30',
    success: 'bg-[#2BD97C]/15 text-[#5AE89C] border-[#2BD97C]/30',
    warning: 'bg-[#F5B841]/15 text-[#F8CC73] border-[#F5B841]/30',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}
    >
      {children}
    </span>
  );
}
