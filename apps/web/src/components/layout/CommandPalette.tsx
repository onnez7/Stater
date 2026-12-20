import { usePrivacyMode, useSpaces } from '@upside/shared-hooks';
import { useNavigate } from '@tanstack/react-router';
import {
  ArrowLeftRight,
  Bot,
  CalendarDays,
  Command,
  CreditCard,
  Eye,
  EyeOff,
  Keyboard,
  Landmark,
  LayoutGrid,
  Monitor,
  PieChart,
  Repeat,
  Search,
  Settings,
  Target,
  TrendingUp,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getUpsideDesktop } from '../../lib/desktop-bridge';

const ROUTE_COMMANDS = [
  { id: 'nav:/', label: 'Ir para Overview', hint: 'G O', to: '/', icon: LayoutGrid },
  { id: 'nav:/transactions', label: 'Ir para Transações', hint: 'G T', to: '/transactions', icon: ArrowLeftRight },
  { id: 'nav:/accounts', label: 'Ir para Contas', hint: 'G A', to: '/accounts', icon: Landmark },
  { id: 'nav:/cards', label: 'Ir para Cartões', hint: 'G C', to: '/cards', icon: CreditCard },
  { id: 'nav:/bills', label: 'Ir para Contas & Calendário', hint: 'G K', to: '/bills', icon: CalendarDays },
  { id: 'nav:/subscriptions', label: 'Ir para Assinaturas', hint: 'G S', to: '/subscriptions', icon: Repeat },
  { id: 'nav:/investments', label: 'Ir para Investimentos', hint: 'G I', to: '/investments', icon: TrendingUp },
  { id: 'nav:/budgets', label: 'Ir para Orçamentos & Metas', hint: 'G B', to: '/budgets', icon: Target },
  { id: 'nav:/ai', label: 'Ir para IA & MCP', hint: 'G M', to: '/ai', icon: Bot },
  { id: 'nav:/reports', label: 'Ir para Relatórios & Planejamento', hint: 'G R', to: '/reports', icon: PieChart },
  { id: 'nav:/settings', label: 'Ir para Configurações', hint: 'G P', to: '/settings', icon: Settings },
] as const;

const GO_CHORDS: Record<string, string> = {
  o: '/',
  t: '/transactions',
  a: '/accounts',
  c: '/cards',
  k: '/bills',
  s: '/subscriptions',
  i: '/investments',
  b: '/budgets',
  m: '/ai',
  r: '/reports',
  p: '/settings',
};

export function CommandPalette({
  open,
  onOpenChange,
  onOpenAiDrawer,
}: {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  onOpenAiDrawer: () => void;
}) {
  const navigate = useNavigate();
  const { spaces, switchSpace } = useSpaces();
  const { privacyMode, togglePrivacy } = usePrivacyMode();
  const [query, setQuery] = useState('');
  const [showShortcuts, setShowShortcuts] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const desktop = getUpsideDesktop();

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    let awaitingGo = false;
    let goTimer: ReturnType<typeof setTimeout> | null = null;

    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        onOpenAiDrawer();
        return;
      }

      if (e.key === 'Escape') {
        if (open) onOpenChange(false);
        if (showShortcuts) setShowShortcuts(false);
        return;
      }

      if (isInput || open) return;

      if (e.key === '?') {
        e.preventDefault();
        setShowShortcuts((v) => !v);
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === 'g' && !awaitingGo) {
        awaitingGo = true;
        if (goTimer) clearTimeout(goTimer);
        goTimer = setTimeout(() => {
          awaitingGo = false;
        }, 900);
        return;
      }

      if (awaitingGo && GO_CHORDS[lower]) {
        e.preventDefault();
        awaitingGo = false;
        if (goTimer) clearTimeout(goTimer);
        void navigate({ to: GO_CHORDS[lower]! });
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (goTimer) clearTimeout(goTimer);
    };
  }, [navigate, onOpenAiDrawer, onOpenChange, open, showShortcuts]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: Array<{
      id: string;
      group: string;
      label: string;
      hint?: string;
      icon: typeof Command;
      run: () => void;
    }> = [
      ...ROUTE_COMMANDS.map((r) => ({
        id: r.id,
        group: 'Navegação',
        label: r.label,
        hint: r.hint,
        icon: r.icon,
        run: () => {
          void navigate({ to: r.to });
          onOpenChange(false);
        },
      })),
      {
        id: 'act:ai-drawer',
        group: 'Ações rápidas',
        label: 'Abrir IA Contextual (explicar tela atual)',
        hint: 'Ctrl+Shift+I',
        icon: Bot,
        run: () => {
          onOpenChange(false);
          onOpenAiDrawer();
        },
      },
      {
        id: 'act:privacy',
        group: 'Ações rápidas',
        label: privacyMode ? 'Desativar modo privacidade' : 'Ativar modo privacidade',
        icon: privacyMode ? Eye : EyeOff,
        run: () => {
          togglePrivacy();
          onOpenChange(false);
        },
      },
      {
        id: 'act:shortcuts',
        group: 'Ações rápidas',
        label: 'Ver atalhos de teclado',
        hint: '?',
        icon: Keyboard,
        run: () => {
          onOpenChange(false);
          setShowShortcuts(true);
        },
      },
      ...(desktop
        ? [
            {
              id: 'act:new-window',
              group: 'Desktop',
              label: 'Abrir Relatórios em nova janela',
              icon: Monitor,
              run: () => {
                void desktop.openWindow('/reports', 'Upside · Relatórios');
                onOpenChange(false);
              },
            },
          ]
        : []),
      ...spaces.map((sp) => ({
        id: `space:${sp.id}`,
        group: 'Trocar de espaço',
        label: `Espaço: ${sp.name} (${sp.baseCurrency})`,
        icon: Landmark,
        run: () => {
          void switchSpace(sp.id);
          onOpenChange(false);
        },
      })),
    ];

    if (!q) return list;
    return list.filter(
      (i) => i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q),
    );
  }, [desktop, navigate, onOpenAiDrawer, onOpenChange, privacyMode, query, spaces, switchSpace, togglePrivacy]);

  return (
    <>
      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 p-4 pt-20 backdrop-blur-sm"
          onClick={() => onOpenChange(false)}
        >
          <div
            className="w-full max-w-xl overflow-hidden rounded-3xl border border-white/15 bg-[#121216]/95 shadow-2xl backdrop-blur-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3.5">
              <Search className="h-4 w-4 text-[#FF6A1A]" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && items[0]) {
                    e.preventDefault();
                    items[0].run();
                  }
                }}
                placeholder="Buscar tela, ação ou espaço... (Ctrl+K)"
                className="flex-1 bg-transparent text-sm text-white placeholder:text-[var(--Upside-text-muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="cursor-pointer rounded-full bg-white/[0.06] p-1 text-[var(--Upside-text-muted)] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-96 space-y-1 overflow-y-auto p-2">
              {items.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--Upside-text-muted)]">
                  Nenhum comando encontrado.
                </p>
              ) : (
                items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.run}
                      className="flex w-full cursor-pointer items-center justify-between rounded-2xl px-3 py-2.5 text-left text-sm text-[var(--Upside-text-secondary)] transition hover:bg-white/[0.08] hover:text-white"
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 text-[#FF6A1A]" />
                        <span>{item.label}</span>
                      </span>
                      <span className="flex items-center gap-2 text-[11px] text-[var(--Upside-text-muted)]">
                        <span>{item.group}</span>
                        {item.hint ? (
                          <kbd className="rounded-md border border-white/15 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-white">
                            {item.hint}
                          </kbd>
                        ) : null}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : null}

      {showShortcuts ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setShowShortcuts(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-white/15 bg-[#121216]/95 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Atalhos de teclado</h3>
              <button
                type="button"
                onClick={() => setShowShortcuts(false)}
                className="cursor-pointer rounded-full bg-white/[0.06] p-1 text-[var(--Upside-text-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-2 text-xs">
              {[
                ['Ctrl / Cmd + K', 'Abrir paleta de comandos'],
                ['Ctrl / Cmd + Shift + I', 'Abrir painel lateral de IA'],
                ['G + O / T / A / C', 'Overview / Transações / Contas / Cartões'],
                ['G + S / I / B / R', 'Assinaturas / Investimentos / Orçamentos / Relatórios'],
                ['?', 'Mostrar ou ocultar esta ajuda'],
              ].map(([keys, desc]) => (
                <div
                  key={keys}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2"
                >
                  <span className="text-[var(--Upside-text-secondary)]">{desc}</span>
                  <kbd className="rounded bg-white/10 px-2 py-0.5 font-mono text-[11px] text-white">
                    {keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
