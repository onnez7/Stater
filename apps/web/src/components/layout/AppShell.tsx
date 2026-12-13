import { useTRPC } from '@stater/api-client';
import { useMe, usePrivacyMode, useSpaces } from '@stater/shared-hooks';
import { spaceAccentPresets } from '@stater/ui-tokens';
import type { Currency, SpaceKind } from '@stater/validators';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useRouterState } from '@tanstack/react-router';
import {
  ArrowLeftRight,
  Bell,
  Bot,
  Briefcase,
  Building2,
  CalendarDays,
  ChevronDown,
  CreditCard,
  Eye,
  EyeOff,
  Landmark,
  LayoutGrid,
  LogOut,
  Monitor,
  PieChart,
  Plus,
  Repeat,
  Search,
  Settings,
  Sparkles,
  Target,
  TrendingUp,
  User,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { authClient } from '../../lib/auth-client';
import { getStaterDesktop } from '../../lib/desktop-bridge';
import { GlassButton, GlassCard, GlassInput, StatusPill } from '../ui/Glass';
import { CommandPalette } from './CommandPalette';
import { ContextualAiDrawer } from './ContextualAiDrawer';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutGrid },
  { to: '/transactions', label: 'Transações', icon: ArrowLeftRight },
  { to: '/accounts', label: 'Contas', icon: Landmark },
  { to: '/cards', label: 'Cartões', icon: CreditCard },
  { to: '/bills', label: 'Contas & Calendário', icon: CalendarDays },
  { to: '/subscriptions', label: 'Assinaturas', icon: Repeat },
  { to: '/investments', label: 'Investimentos', icon: TrendingUp },
  { to: '/budgets', label: 'Orçamentos', icon: Target },
  { to: '/ai', label: 'IA & MCP', icon: Bot },
  { to: '/reports', label: 'Relatórios', icon: PieChart },
  { to: '/settings', label: 'Configurações', icon: Settings },
] as const;

function SpaceKindIcon({ kind }: { kind: string }) {
  if (kind === 'business') return <Building2 className="h-4 w-4" />;
  if (kind === 'work') return <Briefcase className="h-4 w-4" />;
  return <User className="h-4 w-4" />;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const { spaces, activeSpace, switchSpace, createSpace } = useSpaces();
  const { privacyMode, togglePrivacy } = usePrivacyMode();
  const notificationsQuery = useQuery(trpc.notifications.list.queryOptions());
  const markAllRead = useMutation(
    trpc.notifications.markAllRead.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: trpc.notifications.list.queryKey() }),
    }),
  );

  const [notifOpen, setNotifOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [newSpaceOpen, setNewSpaceOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const desktop = getStaterDesktop();
  const [spaceName, setSpaceName] = useState('');
  const [spaceKind, setSpaceKind] = useState<SpaceKind>('business');
  const [spaceCurrency, setSpaceCurrency] = useState<Currency>('BRL');
  const [spaceColor, setSpaceColor] = useState<string>(spaceAccentPresets[2].hex);
  const [spaceCnpj, setSpaceCnpj] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  async function handleCreateSpace(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      await createSpace({
        name: spaceName,
        kind: spaceKind,
        baseCurrency: spaceCurrency,
        accentColor: spaceColor,
        cnpj: spaceKind === 'business' ? spaceCnpj : undefined,
      });
      setSpaceName('');
      setSpaceCnpj('');
      setNewSpaceOpen(false);
      setSwitcherOpen(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Erro ao criar espaço');
    } finally {
      setCreating(false);
    }
  }

  async function handleSignOut() {
    await authClient.signOut();
    window.location.href = '/sign-in';
  }

  const activeColor = activeSpace?.accentColor ?? '#FF6A1A';

  return (
    <div className="min-h-screen text-[var(--stater-text-primary)] lg:grid lg:grid-cols-[272px_1fr]">
      <aside className="flex flex-col justify-between border-b border-white/[0.08] bg-black/25 p-4 backdrop-blur-xl lg:sticky lg:top-0 lg:h-screen lg:border-r lg:border-b-0">
        <div className="space-y-5">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2.5">
              <div
                className="flex h-9 w-9 items-center justify-center rounded-2xl text-sm font-bold text-white shadow-[0_6px_20px_rgba(255,106,26,0.35)]"
                style={{ backgroundColor: '#FF6A1A' }}
              >
                S
              </div>
              <div>
                <div className="text-sm font-semibold tracking-tight">Stater</div>
                <div className="text-[11px] text-[var(--stater-text-muted)]">Finanças pessoais & PJ</div>
              </div>
            </div>
            <div className="relative flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                title="Notificações"
                className="relative flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-[var(--stater-text-secondary)] transition hover:bg-white/[0.12] hover:text-white"
              >
                <Bell className="h-4 w-4" />
                {(notificationsQuery.data?.unreadCount ?? 0) > 0 ? (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FF6A1A] px-1 text-[10px] font-bold text-white">
                    {notificationsQuery.data?.unreadCount}
                  </span>
                ) : null}
              </button>
              <button
                type="button"
                onClick={togglePrivacy}
                title={privacyMode ? 'Mostrar valores' : 'Modo privacidade'}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-[var(--stater-text-secondary)] transition hover:bg-white/[0.12] hover:text-white"
              >
                {privacyMode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>

              {notifOpen ? (
                <div className="absolute left-0 top-10 z-40 w-64 rounded-2xl border border-white/12 bg-[#141418]/95 p-3 shadow-2xl backdrop-blur-2xl">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">Notificações</span>
                    <button
                      type="button"
                      onClick={() => markAllRead.mutate()}
                      className="cursor-pointer text-[#FF8E52] hover:underline"
                    >
                      Marcar lidas
                    </button>
                  </div>
                  <div className="mt-2 max-h-56 space-y-1.5 overflow-y-auto text-xs">
                    {(notificationsQuery.data?.items ?? []).length === 0 ? (
                      <p className="py-3 text-center text-[var(--stater-text-muted)]">
                        Sem notificações.
                      </p>
                    ) : (
                      (notificationsQuery.data?.items ?? []).map((n) => (
                        <div
                          key={n.id}
                          className={`rounded-xl border border-white/10 p-2 ${
                            n.readAt ? 'opacity-60' : 'bg-white/[0.05]'
                          }`}
                        >
                          <div className="font-medium text-white">{n.title}</div>
                          <div className="text-[var(--stater-text-muted)]">{n.body}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setSwitcherOpen((v) => !v)}
              className="flex w-full cursor-pointer items-center justify-between rounded-2xl border border-white/10 bg-white/[0.06] p-3 text-left transition hover:bg-white/[0.10]"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
                  style={{ backgroundColor: activeColor }}
                >
                  <SpaceKindIcon kind={activeSpace?.kind ?? 'personal'} />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">
                    {activeSpace?.name ?? 'Pessoal'}
                  </div>
                  <div className="text-[11px] text-[var(--stater-text-muted)]">
                    {activeSpace?.baseCurrency ?? 'BRL'} · {activeSpace?.kind === 'business' ? 'Empresa' : activeSpace?.kind === 'work' ? 'Trabalho' : 'Pessoal'}
                  </div>
                </div>
              </div>
              <ChevronDown className="h-4 w-4 shrink-0 text-[var(--stater-text-muted)]" />
            </button>

            {switcherOpen ? (
              <div className="absolute left-0 right-0 z-30 mt-2 rounded-2xl border border-white/12 bg-[#141418]/95 p-2 shadow-2xl backdrop-blur-2xl">
                <div className="px-2 py-1 text-[11px] font-medium uppercase tracking-wider text-[var(--stater-text-muted)]">
                  Seus espaços
                </div>
                <div className="mt-1 space-y-1">
                  {spaces.map((space) => {
                    const isActive = space.id === activeSpace?.id;
                    return (
                      <button
                        key={space.id}
                        type="button"
                        onClick={async () => {
                          await switchSpace(space.id);
                          setSwitcherOpen(false);
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-sm transition ${
                          isActive
                            ? 'bg-white/12 text-white'
                            : 'text-[var(--stater-text-secondary)] hover:bg-white/[0.07]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: space.accentColor }}
                          />
                          {space.name}
                        </span>
                        <span className="text-[11px] text-[var(--stater-text-muted)]">
                          {space.baseCurrency}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNewSpaceOpen(true);
                    setSwitcherOpen(false);
                  }}
                  className="mt-2 flex w-full cursor-pointer items-center gap-2 rounded-xl border border-dashed border-white/15 px-2.5 py-2 text-xs font-medium text-[#FF8E52] transition hover:bg-[#FF6A1A]/10"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Novo espaço (Trabalho / Empresa)
                </button>
              </div>
            ) : null}
          </div>

          <nav className="grid grid-cols-2 gap-1 sm:grid-cols-5 lg:grid-cols-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex items-center justify-between rounded-xl px-3 py-2 text-sm transition ${
                    active
                      ? 'bg-white/[0.11] font-medium text-white shadow-inner'
                      : 'text-[var(--stater-text-secondary)] hover:bg-white/[0.05] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className={`h-4 w-4 ${active ? 'text-[#FF6A1A]' : ''}`} />
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </nav>

          <div className="space-y-1.5 pt-1">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-[var(--stater-text-secondary)] transition hover:bg-white/[0.08] hover:text-white"
            >
              <span className="flex items-center gap-2">
                <Search className="h-3.5 w-3.5 text-[#FF6A1A]" />
                Paleta rápida
              </span>
              <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">Ctrl+K</kbd>
            </button>
            <button
              type="button"
              onClick={() => setAiDrawerOpen(true)}
              className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-[var(--stater-text-secondary)] transition hover:bg-white/[0.08] hover:text-white"
            >
              <span className="flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-[#FF6A1A]" />
                IA contextual
              </span>
              <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">Shift+I</kbd>
            </button>
            {desktop ? (
              <button
                type="button"
                onClick={() => void desktop.openWindow(pathname, 'Stater · Nova Janela')}
                className="flex w-full cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs text-[var(--stater-text-secondary)] transition hover:bg-white/[0.08] hover:text-white"
              >
                <Monitor className="h-3.5 w-3.5 text-[#FF6A1A]" />
                Nova janela
              </button>
            ) : null}
          </div>
        </div>

        <div className="mt-4 hidden border-t border-white/[0.08] pt-4 lg:block">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <div className="truncate text-sm font-medium">{me?.user.name ?? 'Usuário'}</div>
              <div className="truncate text-xs text-[var(--stater-text-muted)]">
                {me?.user.email ?? ''}
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              title="Sair"
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-white/[0.06] text-[var(--stater-text-secondary)] transition hover:bg-white/[0.12] hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <main className="p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>

      {newSpaceOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <GlassCard large className="w-full max-w-md bg-[#131317]/95">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Criar novo espaço</h2>
              <StatusPill tone="accent">Multi-perfil</StatusPill>
            </div>
            <p className="mt-1 text-xs text-[var(--stater-text-secondary)]">
              Separe finanças pessoais, trabalho ou empresa com moeda e cor próprias.
            </p>
            <form onSubmit={handleCreateSpace} className="mt-4 space-y-3.5">
              <GlassInput
                label="Nome do espaço"
                placeholder="Ex.: Minha Empresa LTDA"
                value={spaceName}
                onChange={(e) => setSpaceName(e.target.value)}
                required
              />

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="block text-xs font-medium text-[var(--stater-text-secondary)]">
                    Tipo
                  </span>
                  <select
                    value={spaceKind}
                    onChange={(e) => setSpaceKind(e.target.value as SpaceKind)}
                    className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white focus:outline-none"
                  >
                    <option value="personal">Pessoal</option>
                    <option value="work">Trabalho</option>
                    <option value="business">Empresa (PJ)</option>
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="block text-xs font-medium text-[var(--stater-text-secondary)]">
                    Moeda base
                  </span>
                  <select
                    value={spaceCurrency}
                    onChange={(e) => setSpaceCurrency(e.target.value as Currency)}
                    className="w-full rounded-2xl border border-white/10 bg-[#1B1B20] px-3 py-2.5 text-sm text-white focus:outline-none"
                  >
                    <option value="BRL">BRL (R$)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="GBP">GBP (£)</option>
                  </select>
                </label>
              </div>

              {spaceKind === 'business' ? (
                <GlassInput
                  label="CNPJ (opcional)"
                  placeholder="00.000.000/0001-00"
                  value={spaceCnpj}
                  onChange={(e) => setSpaceCnpj(e.target.value)}
                />
              ) : null}

              <div>
                <span className="mb-2 block text-xs font-medium text-[var(--stater-text-secondary)]">
                  Cor do espaço
                </span>
                <div className="flex flex-wrap gap-2">
                  {spaceAccentPresets.map((preset) => (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() => setSpaceColor(preset.hex)}
                      className={`h-7 w-7 cursor-pointer rounded-full border-2 transition ${
                        spaceColor === preset.hex ? 'scale-110 border-white' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                      title={preset.name}
                    />
                  ))}
                </div>
              </div>

              {createError ? <p className="text-xs text-[#FF5468]">{createError}</p> : null}

              <div className="flex justify-end gap-2 pt-2">
                <GlassButton type="button" variant="ghost" onClick={() => setNewSpaceOpen(false)}>
                  Cancelar
                </GlassButton>
                <GlassButton type="submit" variant="primary" disabled={creating}>
                  {creating ? 'Criando...' : 'Criar espaço'}
                </GlassButton>
              </div>
            </form>
          </GlassCard>
        </div>
      ) : null}

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        onOpenAiDrawer={() => setAiDrawerOpen(true)}
      />
      <ContextualAiDrawer open={aiDrawerOpen} onClose={() => setAiDrawerOpen(false)} />
    </div>
  );
}
