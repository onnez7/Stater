import { navigateAfterAuth } from '@/lib/desktop-bridge';
import { Badge } from '@/components/ui/badge';
import { FormInput } from '@/components/ui/form-input';
import { Button } from '@/components/ui/button';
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

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../ui/tooltip';
import { CommandPalette } from './CommandPalette';
import { ContextualAiDrawer } from './ContextualAiDrawer';
import { DesktopTitleBar } from './DesktopTitleBar';

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from '../ui/sidebar';

const NAV_ITEMS = [
  { to: '/', label: 'Início', icon: IconLayoutGrid },
  { to: '/transactions', label: 'Transações', icon: IconArrowsLeftRight },
  { to: '/accounts', label: 'Contas e Cartões', icon: IconBuildingBank },
  { to: '/bills', label: 'Planejar', icon: IconCalendarEvent },
  { to: '/investments', label: 'Patrimônio', icon: IconTrendingUp },
  { to: '/reports', label: 'Relatórios', icon: IconChartPie },
  { to: '/ai', label: 'Assistente', icon: IconRobot },
] as const;

const SECTIONS = [
  [
    { to: '/accounts', label: 'Contas' },
    { to: '/cards', label: 'Cartões' },
  ],
  [
    { to: '/bills', label: 'Calendário e contas' },
    { to: '/budgets', label: 'Orçamentos e metas' },
    { to: '/subscriptions', label: 'Assinaturas' },
  ],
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
  const [mobileOpen, setMobileOpen] = useState(false);
  const section = SECTIONS.find((group) => group.some((item) => item.to === pathname));
  useEffect(() => setMobileOpen(false), [pathname]);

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
    queryClient.clear();
    navigateAfterAuth('/sign-in');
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
        <SidebarProvider openMobile={mobileOpen} onOpenMobileChange={setMobileOpen}>
          <Sidebar className={desktop ? 'md:top-10 md:h-[calc(100svh-2.5rem)]' : ''}>
            <SidebarContent className="gap-4 p-4">
              <div className="flex items-center justify-between">
                <Logo className="h-6" />
                <div className="relative flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTheme(themeId === 'dark' ? 'light' : 'dark')}
                    title={themeId === 'dark' ? 'Mudar para Claro' : 'Mudar para Escuro'}
                    aria-label={themeId === 'dark' ? 'Mudar para Claro' : 'Mudar para Escuro'}
                    className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--surface-elevated)] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                  >
                    {themeId === 'dark' ? (
                      <IconSun size={16} stroke={1.75} />
                    ) : (
                      <IconMoon size={16} stroke={1.75} />
                    )}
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
                    {privacyMode ? (
                      <IconEyeOff size={17} stroke={1.8} />
                    ) : (
                      <IconEye size={17} stroke={1.8} />
                    )}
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
                          <p className="py-3 text-center text-[var(--text-muted)]">Sem notificações.</p>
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

              <nav aria-label="Navegação principal">
                <SidebarMenu>
                  {NAV_ITEMS.map((item) => (
                    <SidebarMenuItem key={item.to}>
                      <SidebarMenuButton
                        asChild
                        isActive={(section?.[0].to ?? pathname) === item.to}
                        className="h-10 gap-3 rounded-xl px-3 data-[active=true]:bg-primary data-[active=true]:text-primary-foreground"
                      >
                        <Link to={item.to}>
                          <item.icon />
                          <span>{item.label}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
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
            </SidebarContent>
            <SidebarFooter className="border-t border-sidebar-border p-4">
              <SidebarMenuButton asChild isActive={pathname === '/settings'}>
                <Link to="/settings">
                  <IconSettings />
                  Configurações
                </Link>
              </SidebarMenuButton>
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
                    {me?.user.image ? (
                      <AvatarImage src={me.user.image} alt={me.user.name ?? 'Usuário'} />
                    ) : null}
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
            </SidebarFooter>
          </Sidebar>
          <SidebarInset className="min-w-0 px-4 pb-8 sm:px-6 lg:px-9">
            <div className="mx-auto w-full max-w-6xl">
              <header className="mb-6 flex min-h-16 items-center gap-3 border-b border-border">
                <SidebarTrigger aria-label="Alternar menu" />
                {section ? (
                  <nav aria-label="Seção" className="flex gap-1 overflow-x-auto">
                    {section.map((item) => (
                      <Link
                        key={item.to}
                        to={item.to}
                        className="whitespace-nowrap rounded-lg px-3 py-2 text-sm text-muted-foreground"
                        activeProps={{ className: 'bg-muted text-foreground font-medium' }}
                      >
                        {item.label}
                      </Link>
                    ))}
                  </nav>
                ) : (
                  <span className="text-sm text-muted-foreground">{activeSpace?.name ?? 'Upside'}</span>
                )}
              </header>
              {children}
            </div>
          </SidebarInset>
        </SidebarProvider>

        <Dialog open={newSpaceOpen} onOpenChange={setNewSpaceOpen}>
          <DialogContent>
            <DialogHeader>
              <div className="flex items-center justify-between pr-6">
                <DialogTitle>Criar novo espaço</DialogTitle>
                <Badge variant="accent">Multi-perfil</Badge>
              </div>
              <DialogDescription>
                Separe finanças pessoais, trabalho ou empresa com moeda e cor próprias.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleCreateSpace} className="mt-4 space-y-3.5">
              <FormInput
                label="Nome do espaço"
                placeholder="Ex.: Minha Empresa LTDA"
                value={spaceName}
                onChange={(e) => setSpaceName(e.target.value)}
                required
              />

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="block text-xs font-medium text-[var(--text-secondary)]">Tipo</span>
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
                <FormInput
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
                <Button type="button" variant="ghost" onClick={() => setNewSpaceOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" variant="default" disabled={creating}>
                  {creating ? 'Criando...' : 'Criar espaço'}
                </Button>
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
