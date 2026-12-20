import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { ptBR } from 'date-fns/locale';
import { DayPicker, type DayPickerProps } from 'react-day-picker';
import { cn } from '../../lib/utils';

export function Calendar({ className, ...props }: DayPickerProps) {
  return (
    <DayPicker
      locale={ptBR}
      showOutsideDays
      className={cn('p-3 text-[var(--text-primary)]', className)}
      classNames={{
        months: 'flex flex-col sm:flex-row gap-4',
        month: 'space-y-3',
        month_caption: 'flex justify-center pt-1 relative items-center text-sm font-semibold capitalize',
        nav: 'flex items-center gap-1',
        button_previous:
          'absolute left-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--surface-elevated)] hover:bg-[var(--action-primary-soft)]',
        button_next:
          'absolute right-2 top-2 inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--surface-elevated)] hover:bg-[var(--action-primary-soft)]',
        month_grid: 'w-full border-collapse',
        weekdays: 'flex',
        weekday: 'w-9 text-center text-[11px] font-medium text-[var(--text-secondary)]',
        week: 'flex w-full mt-1',
        day: 'h-9 w-9 p-0 text-center text-sm',
        day_button:
          'h-9 w-9 rounded-lg font-normal hover:bg-[var(--action-primary-soft)] transition-colors',
        selected:
          '[&>button]:bg-[#005AFF] [&>button]:text-white [&>button]:font-semibold',
        today: '[&>button]:border [&>button]:border-[#005AFF]',
        outside: 'opacity-40',
        disabled: 'opacity-30 pointer-events-none',
      }}
      components={{
        Chevron: ({ orientation }) =>
          orientation === 'left' ? (
            <IconChevronLeft size={15} stroke={1.75} />
          ) : (
            <IconChevronRight size={15} stroke={1.75} />
          ),
      }}
      {...props}
    />
  );
}
