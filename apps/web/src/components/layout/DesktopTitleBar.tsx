import { IconCopy, IconMaximize, IconMinus, IconX } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { getUpsideDesktop } from '../../lib/desktop-bridge';

export function DesktopTitleBar({ title = 'Upside' }: { title?: string }) {
  const desktop = getUpsideDesktop();
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!desktop) return;
    let active = true;
    void desktop.windowIsMaximized?.().then((val) => {
      if (active) setMaximized(Boolean(val));
    });
    const unsubscribe = desktop.onMaximizedChange?.((val) => setMaximized(val));
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [desktop]);

  if (!desktop) return null;

  return (
    <header
      className="desktop-drag sticky top-0 z-50 flex h-10 w-full select-none items-center justify-between border-b border-[var(--border-subtle)] px-3"
      style={{
        backgroundColor: 'var(--titlebar-bg)',
        color: 'var(--titlebar-text)',
      }}
    >
      <div className="flex items-center gap-2 text-xs font-medium tracking-tight">
        <span
          className="flex h-5 w-5 items-center justify-center rounded-md text-[10px] font-bold"
          style={{
            backgroundColor: 'var(--action-primary)',
            color: 'var(--text-on-accent)',
          }}
        >
          S
        </span>
        <span className="opacity-90">{title}</span>
      </div>

      <div className="desktop-no-drag flex items-center gap-1">
        <button
          type="button"
          aria-label="Minimizar"
          onClick={() => void desktop.windowMinimize?.()}
          className="flex h-7 w-9 cursor-pointer items-center justify-center rounded-lg text-[var(--text-secondary)] transition hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
        >
          <IconMinus size={15} stroke={1.8} />
        </button>
        <button
          type="button"
          aria-label={maximized ? 'Restaurar janela' : 'Maximizar janela'}
          onClick={() => void desktop.windowToggleMaximize?.().then((v) => setMaximized(Boolean(v)))}
          className="flex h-7 w-9 cursor-pointer items-center justify-center rounded-lg text-[var(--text-secondary)] transition hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]"
        >
          {maximized ? <IconCopy size={14} stroke={1.8} /> : <IconMaximize size={14} stroke={1.8} />}
        </button>
        <button
          type="button"
          aria-label="Fechar janela"
          onClick={() => void desktop.windowClose?.()}
          className="flex h-7 w-9 cursor-pointer items-center justify-center rounded-lg text-[var(--text-secondary)] transition hover:bg-[var(--status-error)] hover:text-white"
        >
          <IconX size={15} stroke={1.8} />
        </button>
      </div>
    </header>
  );
}
