import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import useEmblaCarousel from 'embla-carousel-react';
import { useCallback, type ReactNode } from 'react';
import { cn } from '../../lib/utils';

export function Carousel({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const [emblaRef, emblaApi] = useEmblaCarousel({ align: 'start', dragFree: true });

  const scrollPrev = useCallback(() => emblaApi?.scrollPrev(), [emblaApi]);
  const scrollNext = useCallback(() => emblaApi?.scrollNext(), [emblaApi]);

  return (
    <div className={cn('relative', className)}>
      <div className="overflow-hidden" ref={emblaRef}>
        <div className="flex gap-4">{children}</div>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <button
          type="button"
          aria-label="Cartão anterior"
          onClick={scrollPrev}
          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--surface-elevated)] text-[var(--text-primary)] hover:border-[var(--action-primary)]"
        >
          <IconChevronLeft size={16} stroke={1.75} />
        </button>
        <button
          type="button"
          aria-label="Próximo cartão"
          onClick={scrollNext}
          className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--surface-elevated)] text-[var(--text-primary)] hover:border-[var(--action-primary)]"
        >
          <IconChevronRight size={16} stroke={1.75} />
        </button>
      </div>
    </div>
  );
}
