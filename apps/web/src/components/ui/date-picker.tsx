import { IconCalendar, IconX } from '@tabler/icons-react';
import { format, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useState } from 'react';
import { cn } from '../../lib/utils';
import { Calendar } from './calendar';
import { Popover, PopoverContent, PopoverTrigger } from './popover';

export function DatePicker({
  value,
  onChange,
  placeholder = 'Selecionar data',
  className,
  clearable = true,
}: {
  value: string; // YYYY-MM-DD or ''
  onChange: (next: string) => void;
  placeholder?: string;
  className?: string;
  clearable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const selected = value ? parseISO(value) : undefined;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            'inline-flex h-10 items-center justify-between gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--text-primary)] hover:border-[var(--action-primary)] transition-colors',
            !value && 'text-[var(--text-secondary)]',
            className,
          )}
        >
          <span className="inline-flex items-center gap-2 truncate">
            <IconCalendar size={16} stroke={1.75} className="shrink-0 opacity-75" />
            {selected && !Number.isNaN(selected.getTime())
              ? format(selected, 'dd MMM yyyy', { locale: ptBR })
              : placeholder}
          </span>
          {clearable && value && (
            <span
              role="button"
              tabIndex={0}
              aria-label="Limpar data"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.stopPropagation();
                  onChange('');
                }
              }}
              className="rounded-md p-0.5 hover:bg-black/15"
            >
              <IconX size={13} stroke={1.75} />
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-auto rounded-2xl border border-[var(--border-default)] bg-[var(--surface-card)] p-0 shadow-xl"
      >
        <Calendar
          mode="single"
          selected={selected}
          onSelect={(day) => {
            if (day) {
              onChange(format(day, 'yyyy-MM-dd'));
              setOpen(false);
            }
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
