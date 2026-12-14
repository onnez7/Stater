import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { cn } from '../../lib/utils';

const buttonVariants = cva(
  'inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium transition-all disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--action-primary)]',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--action-primary)] text-[var(--text-on-accent)] hover:bg-[var(--action-primary-hover)] shadow-sm',
        secondary:
          'bg-[var(--action-secondary)] text-[var(--text-primary)] border border-[var(--border-default)] hover:bg-[var(--surface-elevated)]',
        outline:
          'border border-[var(--border-default)] bg-transparent text-[var(--text-primary)] hover:bg-[var(--surface-elevated)]',
        ghost:
          'bg-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]',
        destructive:
          'border border-[var(--status-error)]/30 bg-[var(--status-error)]/15 text-[var(--status-error)] hover:bg-[var(--status-error)]/25',
      },
      size: {
        default: 'min-h-[40px] px-4 py-2',
        sm: 'min-h-[34px] px-3 py-1.5 text-xs',
        lg: 'min-h-[46px] px-6 py-2.5 text-sm',
        icon: 'h-10 w-10 p-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';

export { buttonVariants };
