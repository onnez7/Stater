import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import { cn } from '../../lib/utils';

export function Pagination({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  className,
}: {
  page: number;
  totalPages: number;
  totalItems?: number;
  pageSize?: number;
  onPageChange: (nextPage: number) => void;
  className?: string;
}) {
  const safeTotal = Math.max(1, totalPages);
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 pt-3 text-xs text-[var(--text-secondary)]',
        className,
      )}
    >
      <div className="tabular-nums">
        {totalItems !== undefined ? (
          <span>
            Página <strong className="text-[var(--text-primary)]">{page}</strong> de{' '}
            <strong className="text-[var(--text-primary)]">{safeTotal}</strong> · {totalItems}{' '}
            registros{pageSize ? ` (${pageSize}/pág)` : ''}
          </span>
        ) : (
          <span>
            Página <strong className="text-[var(--text-primary)]">{page}</strong> de{' '}
            <strong className="text-[var(--text-primary)]">{safeTotal}</strong>
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--action-primary)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <IconChevronLeft size={14} stroke={1.75} />
          Anterior
        </button>
        <button
          type="button"
          disabled={page >= safeTotal}
          onClick={() => onPageChange(Math.min(safeTotal, page + 1))}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--action-primary)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          Próxima
          <IconChevronRight size={14} stroke={1.75} />
        </button>
      </div>
    </div>
  );
}
