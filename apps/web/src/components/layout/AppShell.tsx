import { useTRPC } from '@upside/api-client';
import { useMe, usePrivacyMode, useSpaces, useTheme } from '@upside/shared-hooks';
import { spaceAccentPresets } from '@upside/ui-tokens';
import type { Currency, SpaceKind } from '@upside/validators';
import {
  IconArrowsLeftRight,
  IconBell,
  IconBriefcase,
  IconBuilding,
  IconBuildingBank,
  IconCalendarEvent,
  IconChartPie,
  IconChevronDown,
  IconCreditCard,
  IconDeviceDesktop,
  IconEye,
  IconEyeOff,
  IconLayoutGrid,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconLogout,
  IconMoon,
  IconPlus,
  IconRefresh,
  IconRepeat,
  IconRobot,
  IconSearch,
  IconSettings,
  IconSparkles,
  IconSun,
  IconTarget,
  IconTrendingUp,
  IconUser,
  IconWifiOff,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import { useEffect, useState, type ReactNode } from 'react';
import { authClient } from '../../lib/auth-client';
import { getUpsideDesktop } from '../../lib/desktop-bridge';
import { useLiveSync } from '../../lib/live-sync';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { Logo, LogoMark } from '../ui/BrandLogo';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { GlassButton, GlassInput, StatusPill } from '../ui/Glass';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../ui/tooltip';
import { CommandPalette } from './CommandPalette';
import { ContextualAiDrawer } from './ContextualAiDrawer';
import { DesktopTitleBar } from './DesktopTitleBar';

const NAV_ITEMS = [
  { to: '/', label: 'Início', icon: IconLayoutGrid },
  { to: '/transactions', label: 'Transações', icon: IconArrowsLeftRight },
  { to: '/accounts', label: 'Contas', icon: IconBuildingBank },
  { to: '/cards', label: 'Cartões', icon: IconCreditCard },
  { to: '/subscriptions', label: 'Assinaturas', icon: IconRepeat },
  { to: '/bills', label: 'Planejar & Contas', icon: IconCalendarEvent },
  { to: '/budgets', label: 'Orçamentos & Metas', icon: IconTarget },
  { to: '/investments', label: 'Patrimônio', icon: IconTrendingUp },
  { to: '/reports', label: 'Relatórios', icon: IconChartPie },
  { to: '/ai', label: 'Assistente', icon: IconRobot },
  { to: '/settings', label: 'Configurações', icon: IconSettings },
] as const;

function SpaceKindIcon({ kind }: { kind: string }) {
  if (kind === 'business') return <IconBuilding size={16} stroke={1.8} />;
  if (kind === 'work') return <IconBriefcase size={16} stroke={1.8} />;
  return <IconUser size={16} stroke={1.8} />;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const { spaces, activeSpace, switchSpace, createSpace } = useSpaces();
  const { privacyMode, togglePrivacy } = usePrivacyMode();
  const { themeId, setTheme, palette } = useTheme();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Admin dedicado vai direto para /admin sem telas financeiras
  useEffect(() => {
    if (me?.user?.isAdmin) {
      void navigate({ to: '/admin', replace: true });
    }
  }, [me?.user?.isAdmin, navigate]);

  // Atalhos Cmd+1 / Cmd+2 para trocar de perfil
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const num = Number.parseInt(e.key, 10);
      if (num >= 1 && num <= 9 && spaces[num - 1]) {
        e.preventDefault();
        void switchSpace(spaces[num - 1]!.id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [spaces, switchSpace]);
  const { status: syncStatus, syncNow } = useLiveSync(true);
  const notificationsQuery = useQuery(trpc.notifications.list.queryOptions());
  const markAllRead = useMutation(
    trpc.notifications.markAllRead.mutationOptions({
      onSuccess: () =>
        void queryClient.invalidateQueries({ queryKey: trpc.notifications.list.queryKey() }),
    }),
  );

  const [notifOpen, setNotifOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [newSpaceOpen, setNewSpaceOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );
  const desktop = getUpsideDesktop();
  const [spaceName, setSpaceName] = useState('');
  const [spaceKind, setSpaceKind] = useState<SpaceKind>('business');
  const [spaceCurrency, setSpaceCurrency] = useState<Currency>('BRL');
  const [spaceColor, setSpaceColor] = useState<string>(spaceAccentPresets[0].hex);
  const [spaceCnpj, setSpaceCnpj] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    if (desktop?.setThemeBackground) {
      void desktop.setThemeBackground(palette.titleBarBg);
    }
  }, [desktop, palette.titleBarBg]);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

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

  const activeColor = activeSpace?.accentColor ?? palette.actionPrimary;
  const userInitials = (me?.user.name || 'US')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] ?? '')
    .join('')
    .toUpperCase();

  return (
    <div className="min-h-screen bg-[var(--surface-page)] text-[var(--text-primary)]">
      <DesktopTitleBar title={`Upside · ${activeSpace?.name ?? 'Finanças'}`} />

      {isOffline ? (
        <div className="flex items-center justify-center gap-2 border-b border-[var(--border-default)] bg-[var(--status-warning)]/15 px-4 py-1.5 text-xs font-medium text-[var(--status-warning)]">
          <IconWifiOff size={14} />
          Modo offline — exibindo últimos dados em cache.
        </div>
      ) : null}

      <TooltipProvider delayDuration={150}>
      <div className={sidebarCollapsed ? 'lg:grid lg:grid-cols-[84px_1fr]' : 'lg:grid lg:grid-cols-[264px_1fr]'}>
        <aside
          className={`flex flex-col justify-between border-b border-[var(--border-subtle)] bg-[var(--surface-sidebar)] p-3.5 transition-all lg:sticky lg:border-r lg:border-b-0 ${
            desktop ? 'lg:top-10 lg:h-[calc(100vh-2.5rem)]' : 'lg:top-0 lg:h-screen'
          }`}
        >
          <div className="space-y-4 overflow-y-auto pr-0.5">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2.5">
                {sidebarCollapsed ? <LogoMark className="h-6" /> : <Logo className="h-6" />}
              </div>
              <div className="relative flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed((c) => !c)}
                  title={sidebarCollapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
                  aria-label={sidebarCollapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
                  className="hidden h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] lg:flex"
                >
                  {sidebarCollapsed ? (
                    <IconLayoutSidebarLeftExpand size={16} stroke={1.75} />
                  ) : (
                    <IconLayoutSidebarLeftCollapse size={16} stroke={1.75} />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setTheme(themeId === 'dark' ? 'light' : 'dark')}
                  title={themeId === 'dark' ? 'Mudar para Claro' : 'Mudar para Escuro'}
                  aria-label={themeId === 'dark' ? 'Mudar para Claro' : 'Mudar para Escuro'}
                  className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                >
                  {themeId === 'dark' ? <IconSun size={16} stroke={1.75} /> : <IconMoon size={16} stroke={1.75} />}
                </button>
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  title="Notificações"
                  aria-label="Notificações"
                  className="relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                >
                  <IconBell size={17} stroke={1.8} />
                  {(notificationsQuery.data?.unreadCount ?? 0) > 0 ? (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--action-primary)] px-1 text-[10px] font-bold text-[var(--text-on-accent)]">
                      {notificationsQuery.data?.unreadCount}
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  onClick={togglePrivacy}
                  title={privacyMode ? 'Mostrar valores' : 'Modo privacidade'}
                  aria-label={privacyMode ? 'Mostrar valores' : 'Modo privacidade'}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                >
                  {privacyMode ? <IconEyeOff size={17} stroke={1.8} /> : <IconEye size={17} stroke={1.8} />}
                </button>

                {notifOpen ? (
                  <div className="absolute right-0 top-11 z-40 w-68 rounded-[20px] border border-[var(--border-default)] bg-[var(--surface-card)] p-3 shadow-[var(--shadow-lg)] lg:left-0 lg:right-auto">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--text-primary)]">Notificações</span>
                      <button
                        type="button"
                        onClick={() => markAllRead.mutate()}
                        className="cursor-pointer text-[var(--text-accent)] hover:underline"
                      >
                        Marcar lidas
                      </button>
                    </div>
                    <div className="mt-2 max-h-56 space-y-1.5 overflow-y-auto text-xs">
                      {(notificationsQuery.data?.items ?? []).length === 0 ? (
                        <p className="py-3 text-center text-[var(--text-muted)]">
                          Sem notificações.
                        </p>
                      ) : (
                        (notificationsQuery.data?.items ?? []).map((n) => (
                          <div
                            key={n.id}
                            className={`rounded-[12px] border border-[var(--border-subtle)] p-2.5 ${
                              n.readAt ? 'opacity-60' : 'bg-[var(--surface-elevated)]'
                            }`}
                          >
                            <div className="font-medium text-[var(--text-primary)]">{n.title}</div>
                            <div className="text-[var(--text-muted)]">{n.body}</div>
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
                className="flex min-h-[48px] w-full cursor-pointer items-center justify-between rounded-[16px] border border-[var(--border-default)] bg-[var(--surface-elevated)] p-2.5 text-left transition hover:border-[var(--action-primary)]/40"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-white"
                    style={{ backgroundColor: activeColor }}
                  >
                    <SpaceKindIcon kind={activeSpace?.kind ?? 'personal'} />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                      {activeSpace?.name ?? 'Pessoal'}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {activeSpace?.baseCurrency ?? 'BRL'} ·{' '}
                      {activeSpace?.kind === 'business'
                        ? 'Empresa'
                        : activeSpace?.kind === 'work'
                          ? 'Trabalho'
                          : 'Pessoal'}
                    </div>
                  </div>
                </div>
                <IconChevronDown size={16} className="shrink-0 text-[var(--text-muted)]" />
              </button>

              {switcherOpen ? (
                <div className="absolute left-0 right-0 z-30 mt-2 rounded-[18px] border border-[var(--border-default)] bg-[var(--surface-card)] p-2 shadow-[var(--shadow-lg)]">
                  <div className="px-2 py-1 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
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
                          className={`flex w-full cursor-pointer items-center justify-between rounded-[12px] px-2.5 py-2 text-sm transition ${
                            isActive
                              ? 'bg-[var(--accent-soft)] font-medium text-[var(--text-primary)]'
                              : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: space.accentColor }}
                            />
                            {space.name}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)]">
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
                    className="mt-2 flex w-full cursor-pointer items-center gap-2 rounded-[12px] border border-dashed border-[var(--border-default)] px-2.5 py-2 text-xs font-medium text-[var(--text-accent)] transition hover:bg-[var(--accent-soft)]"
                  >
                    <IconPlus size={14} />
                    Novo espaço (Trabalho / Empresa)
                  </button>
                </div>
              ) : null}
            </div>

            <nav className="grid grid-cols-2 gap-1 sm:grid-cols-4 lg:grid-cols-1" aria-label="Navegação principal">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.to;
                const linkEl = (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`flex min-h-[40px] items-center rounded-[14px] px-3 py-2 text-sm transition ${
                      sidebarCollapsed ? 'lg:justify-center lg:px-0' : 'justify-between'
                    } ${
                      active
                        ? 'bg-[var(--action-primary)] font-medium text-[var(--text-on-accent)] shadow-xs'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon size={18} stroke={active ? 2 : 1.75} />
                      <span className={sidebarCollapsed ? 'truncate lg:hidden' : 'truncate'}>
                        {item.label}
                      </span>
                    </span>
                  </Link>
                );

                if (sidebarCollapsed) {
                  return (
                    <Tooltip key={item.to}>
                      <TooltipTrigger asChild>{linkEl}</TooltipTrigger>
                      <TooltipContent side="right">{item.label}</TooltipContent>
                    </Tooltip>
                  );
                }
                return linkEl;
              })}
            </nav>

            <div className="space-y-1.5 pt-1">
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="flex min-h-[38px] w-full cursor-pointer items-center justify-between rounded-[12px] border border-[var(--border-default)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
              >
                <span className="flex items-center gap-2">
                  <IconSearch size={14} className="text-[var(--text-accent)]" />
                  Paleta rápida
                </span>
                <kbd className="rounded bg-[var(--surface-card)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                  Ctrl+K
                </kbd>
              </button>
              <button
                type="button"
                onClick={() => setAiDrawerOpen(true)}
                className="flex min-h-[38px] w-full cursor-pointer items-center justify-between rounded-[12px] border border-[var(--border-default)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
              >
                <span className="flex items-center gap-2">
                  <IconSparkles size={14} className="text-[var(--text-accent)]" />
                  IA contextual
                </span>
                <kbd className="rounded bg-[var(--surface-card)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                  Shift+I
                </kbd>
              </button>
              {desktop ? (
                <button
                  type="button"
                  onClick={() => void desktop.openWindow(pathname, 'Upside · Nova Janela')}
                  className="flex min-h-[38px] w-full cursor-pointer items-center gap-2 rounded-[12px] border border-[var(--border-default)] bg-[var(--surface-elevated)] px-3 py-1.5 text-xs text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                >
                  <IconDeviceDesktop size={14} className="text-[var(--text-accent)]" />
                  Nova janela
                </button>
              ) : null}
            </div>
          </div>

          <div className="mt-4 hidden space-y-2.5 border-t border-[var(--border-subtle)] pt-3.5 lg:block">
            <button
              type="button"
              onClick={() => void syncNow()}
              title="Clique para sincronizar agora com o servidor"
              className="flex w-full cursor-pointer items-center justify-between rounded-[12px] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)] transition hover:border-[var(--border-default)] hover:text-[var(--text-primary)]"
            >
              <span className="flex items-center gap-2">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{
                    backgroundColor:
                      syncStatus === 'live'
                        ? 'var(--status-success)'
                        : syncStatus === 'reconnecting'
                          ? 'var(--status-warning)'
                          : 'var(--status-error)',
                  }}
                />
                {syncStatus === 'live'
                  ? 'Sync ao vivo'
                  : syncStatus === 'reconnecting'
                    ? 'Reconectando sync...'
                    : 'Offline'}
              </span>
              <IconRefresh size={13} stroke={1.8} />
            </button>
            <div className="flex items-center justify-between gap-2 px-1">
              <Link
                to="/settings"
                className="flex min-w-0 items-center gap-2.5 rounded-[12px] p-1 transition hover:bg-[var(--surface-elevated)]"
              >
                <Avatar className="h-9 w-9">
                  {me?.user.image ? <AvatarImage src={me.user.image} alt={me.user.name ?? 'Usuário'} /> : null}
                  <AvatarFallback>{userInitials}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                    {me?.user.name ?? 'Usuário'}
                  </div>
                  <div className="truncate text-xs text-[var(--text-muted)]">
                    {me?.user.email ?? ''}
                  </div>
                </div>
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                title="Sair"
                aria-label="Sair"
                className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-[var(--surface-elevated)] text-[var(--text-secondary)] transition hover:text-[var(--status-error)]"
              >
                <IconLogout size={17} stroke={1.8} />
              </button>
            </div>
          </div>
        </aside>

        <main className="p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
      </div>

      <Dialog open={newSpaceOpen} onOpenChange={setNewSpaceOpen}>
        <DialogContent>
          <DialogHeader>
            <div className="flex items-center justify-between pr-6">
              <DialogTitle>Criar novo espaço</DialogTitle>
              <StatusPill tone="accent">Multi-perfil</StatusPill>
            </div>
            <DialogDescription>
              Separe finanças pessoais, trabalho ou empresa com moeda e cor próprias.
            </DialogDescription>
          </DialogHeader>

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
                <span className="block text-xs font-medium text-[var(--text-secondary)]">
                  Tipo
                </span>
                <select
                  value={spaceKind}
                  onChange={(e) => setSpaceKind(e.target.value as SpaceKind)}
                  className="min-h-[42px] w-full rounded-[14px] border border-[var(--border-default)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none"
                >
                  <option value="personal">Pessoal</option>
                  <option value="work">Trabalho</option>
                  <option value="business">Empresa (PJ)</option>
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="block text-xs font-medium text-[var(--text-secondary)]">
                  Moeda base
                </span>
                <select
                  value={spaceCurrency}
                  onChange={(e) => setSpaceCurrency(e.target.value as Currency)}
                  className="min-h-[42px] w-full rounded-[14px] border border-[var(--border-default)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none"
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
              <span className="mb-2 block text-xs font-medium text-[var(--text-secondary)]">
                Cor do espaço
              </span>
              <div className="flex flex-wrap gap-2">
                {spaceAccentPresets.map((preset) => (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() => setSpaceColor(preset.hex)}
                    className={`h-7 w-7 cursor-pointer rounded-full border-2 transition ${
                      spaceColor === preset.hex
                        ? 'scale-110 border-[var(--text-primary)]'
                        : 'border-transparent'
                    }`}
                    style={{ backgroundColor: preset.hex }}
                    title={preset.name}
                  />
                ))}
              </div>
            </div>

            {createError ? <p className="text-xs text-[var(--status-error)]">{createError}</p> : null}

            <div className="flex justify-end gap-2 pt-2">
              <GlassButton type="button" variant="ghost" onClick={() => setNewSpaceOpen(false)}>
                Cancelar
              </GlassButton>
              <GlassButton type="submit" variant="primary" disabled={creating}>
                {creating ? 'Criando...' : 'Criar espaço'}
              </GlassButton>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        onOpenAiDrawer={() => setAiDrawerOpen(true)}
      />
      <ContextualAiDrawer open={aiDrawerOpen} onClose={() => setAiDrawerOpen(false)} />
    </TooltipProvider>
    </div>
  );
}
