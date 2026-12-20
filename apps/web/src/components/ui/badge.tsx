import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { cn } from '../../lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default:
          'border-transparent bg-[var(--action-primary)] text-[var(--text-on-accent)]',
        secondary:
          'border-[var(--border-subtle)] bg-[var(--surface-elevated)] text-[var(--text-primary)]',
        outline:
          'border-[var(--border-default)] bg-transparent text-[var(--text-secondary)]',
        neutral:
          'border-[var(--border-default)] bg-[var(--surface-elevated)] text-[var(--text-secondary)]',
        accent:
          'border-[var(--action-primary)]/30 bg-[var(--accent-soft)] text-[var(--text-accent)]',
        success:
          'border-[var(--status-success)]/30 bg-[var(--status-success)]/15 text-[var(--status-success)]',
        warning:
          'border-[var(--status-warning)]/30 bg-[var(--status-warning)]/15 text-[var(--status-warning)]',
        destructive:
          'border-[var(--status-error)]/30 bg-[var(--status-error)]/15 text-[var(--status-error)]',
      },
    },
    defaultVariants: {
      variant: 'neutral',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { badgeVariants };
