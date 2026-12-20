import { useTheme } from '@upside/shared-hooks';
import { cn } from '../../lib/utils';

export function Logo({
  className,
  forceVariant,
}: {
  className?: string;
  forceVariant?: 'white' | 'blue';
}) {
  const { palette } = useTheme(false);
  const variant = forceVariant ?? (palette.isLight ? 'blue' : 'white');
  const src = variant === 'blue' ? '/brand/upside___Blue.png' : '/brand/upside___White.png';
  return (
    <img
      src={src}
      alt="Upside"
      className={cn('h-7 w-auto select-none object-contain', className)}
      draggable={false}
    />
  );
}

export function LogoMark({
  className,
  forceVariant,
}: {
  className?: string;
  forceVariant?: 'white' | 'blue';
}) {
  const { palette } = useTheme(false);
  const variant = forceVariant ?? (palette.isLight ? 'blue' : 'white');
  const src = variant === 'blue' ? '/brand/UP___Blue.png' : '/brand/UP___White.png';
  return (
    <img
      src={src}
      alt="UP"
      className={cn('h-6 w-auto select-none object-contain', className)}
      draggable={false}
    />
  );
}
