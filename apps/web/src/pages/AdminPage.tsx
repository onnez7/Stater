import { navigateAfterAuth } from '@/lib/desktop-bridge';
import { useTRPC } from '@upside/api-client';
import { useMe, useTheme } from '@upside/shared-hooks';
import {
  IconActivity,
  IconBrandWhatsapp,
  IconCheck,
  IconCopy,
  IconCpu,
  IconEye,
  IconEyeOff,
  IconHistory,
  IconKey,
  IconLogout,
  IconMail,
  IconMoon,
  IconShieldLock,
  IconSun,
  IconTicket,
  IconTrash,
  IconUsers,
} from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { authClient } from '../lib/auth-client';
import { Logo } from '../components/ui/BrandLogo';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Skeleton } from '../components/ui/skeleton';
import { Switch } from '../components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table';
import { DesktopTitleBar } from '../components/layout/DesktopTitleBar';

type AdminTab = 'users' | 'invites' | 'integrations' | 'ai_policy' | 'health' | 'audit';

import QRCode from 'qrcode';

export function AdminPage() {
  const { data: me } = useMe();
  if (!me?.user.isAdmin) return null;
  if (me.user.adminExpired || me.user.mustChangePassword || !me.user.adminVerified) {
    return (
      <AdminSetup
        expired={me.user.adminExpired}
        rotate={me.user.mustChangePassword}
        enrolled={!!me.user.twoFactorEnabled}
      />
    );
  }
  return <AdminPanel />;
}

function AdminSetup({
  expired,
  rotate,
  enrolled,
}: {
  expired: boolean;
  rotate: boolean;
  enrolled: boolean;
}) {
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [qr, setQr] = useState('');
  const [codes, setCodes] = useState<string[]>([]);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const verify = enrolled || !!qr;
  async function submit() {
    setBusy(true);
    try {
      if (rotate) {
        if (password.trim() === newPassword.trim()) {
          throw new Error(
            'A nova senha precisa ser diferente da senha atual (temporária do seed).',
          );
        }
        const res = await authClient.changePassword({
          currentPassword: password,
          newPassword,
          revokeOtherSessions: true,
        });
        if (res.error) {
          throw new Error(res.error.message || 'Não foi possível trocar a senha.');
        }
      } else if (!verify) {
        const res = await authClient.twoFactor.enable({ password });
        if (!res.data || !('totpURI' in res.data)) throw new Error('Confira sua senha.');
        setCodes(res.data.backupCodes);
        setQr(await QRCode.toDataURL(res.data.totpURI));
        setPassword('');
        return;
      } else {
        const res = await authClient.twoFactor.verifyTotp({ code });
        if (res.error) throw new Error('Confira o código do autenticador.');
      }
      window.location.reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Tente novamente.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto max-w-md space-y-5 p-8">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">
          {expired ? 'Sessão expirada' : rotate ? 'Troque a senha inicial' : 'Verificação em duas etapas'}
        </h1>
        {rotate && !expired && (
          <p className="text-xs text-[var(--text-secondary)]">
            Informe a senha temporária criada no seed em <strong>Senha atual</strong> e escolha uma{' '}
            <strong>Nova senha diferente</strong> (mínimo 12 caracteres).
          </p>
        )}
      </div>
      {!expired && (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {(rotate || !verify) && (
            <label htmlFor="admin-current-password" className="block space-y-1.5 text-sm">
              <span>Senha atual (a que você usou para fazer login agora)</span>
              <div className="relative">
                <Input
                  id="admin-current-password"
                  name="current-password"
                  required
                  type={showCurrent ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Senha usada no login"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((v) => !v)}
                  aria-label={showCurrent ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  {showCurrent ? <IconEyeOff size={17} /> : <IconEye size={17} />}
                </button>
              </div>
            </label>
          )}
          {rotate && (
            <div className="space-y-1.5">
              <label htmlFor="admin-new-password" className="block space-y-1.5 text-sm">
                <span>Nova senha definitiva (outra senha, mín. 12 caracteres)</span>
                <div className="relative">
                  <Input
                    id="admin-new-password"
                    name="new-password"
                    required
                    minLength={12}
                    type={showNew ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Escolha outra senha diferente da acima"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew((v) => !v)}
                    aria-label={showNew ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    {showNew ? <IconEyeOff size={17} /> : <IconEye size={17} />}
                  </button>
                </div>
              </label>
              {newPassword.length > 0 && password.trim() === newPassword.trim() ? (
                <p className="text-xs text-[var(--status-error)]">
                  Os dois campos estão com a mesma senha. Coloque a senha do login no 1º campo e uma
                  senha diferente no 2º campo.
                </p>
              ) : newPassword.length > 0 && newPassword.length < 12 ? (
                <p className="text-xs text-[var(--status-warning)]">
                  Faltam {12 - newPassword.length} caractere(s) para o mínimo de 12.
                </p>
              ) : newPassword.length >= 12 && password.length > 0 ? (
                <p className="text-xs text-[var(--text-signal)]">
                  Nova senha válida e diferente da atual.
                </p>
              ) : null}
            </div>
          )}
          {qr && (
            <>
              <img src={qr} alt="Escaneie com seu autenticador" />
              <p>Guarde estes códigos de recuperação em local seguro.</p>
              <code className="break-words">{codes.join(' ')}</code>
            </>
          )}
          {!rotate && verify && (
            <label>
              Código do autenticador
              <Input
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
          )}
          <Button disabled={busy} type="submit">
            Continuar
          </Button>
        </form>
      )}
      <Button
        variant="outline"
        onClick={async () => {
          await authClient.signOut();
          navigateAfterAuth('/sign-in');
        }}
      >
        Sair
      </Button>
    </main>
  );
}

import {
  Sidebar,
  SidebarProvider,
  SidebarContent,
  SidebarInset,
  SidebarTrigger,
} from '@/components/ui/sidebar';

function AdminPanel() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const { themeId, setTheme } = useTheme();
  const [tab, setTab] = useState<AdminTab>('users');

  const overviewQ = useQuery(trpc.admin.overview.queryOptions());
  const usersQ = useQuery(trpc.admin.listUsers.queryOptions());
  const invitesQ = useQuery(trpc.invites.list.queryOptions());
  const integrationsQ = useQuery(trpc.admin.getIntegrations.queryOptions());
  const aiPolicyQ = useQuery(trpc.admin.getAiPolicy.queryOptions());
  const auditQ = useQuery(trpc.admin.auditLogs.queryOptions());

  // Invites form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteDays, setInviteDays] = useState(7);

  // Integration secret forms (always blank after save)
  const [openaiKey, setOpenaiKey] = useState('');
  const [geminiKey, setGeminiKey] = useState('');
  const [ollamaUrl, setOllamaUrl] = useState('');
  const [whisperUrl, setWhisperUrl] = useState('');
  const [resendKey, setResendKey] = useState('');
  const [waPhoneId, setWaPhoneId] = useState('');
  const [waToken, setWaToken] = useState('');
  const [waAppSecret, setWaAppSecret] = useState('');
  const [waVerifyToken, setWaVerifyToken] = useState('');

  const createInvite = useMutation(
    trpc.invites.create.mutationOptions({
      onSuccess: (res) => {
        toast.success('Convite criado com sucesso!');
        void navigator.clipboard?.writeText(res.inviteUrl);
        setInviteEmail('');
        void queryClient.invalidateQueries({ queryKey: trpc.invites.list.queryKey() });
        void queryClient.invalidateQueries({ queryKey: trpc.admin.overview.queryKey() });
      },
      onError: (e) => toast.error(e.message),
    }),
  );

  const revokeInvite = useMutation(
    trpc.invites.revoke.mutationOptions({
      onSuccess: () => {
        toast.success('Convite revogado');
        void queryClient.invalidateQueries({ queryKey: trpc.invites.list.queryKey() });
      },
      onError: (e) => toast.error(e.message),
    }),
  );

  const toggleSuspend = useMutation(
    trpc.admin.toggleSuspend.mutationOptions({
      onSuccess: () => {
        toast.success('Status do usuário atualizado');
        void queryClient.invalidateQueries({ queryKey: trpc.admin.listUsers.queryKey() });
      },
      onError: (e) => toast.error(e.message),
    }),
  );

  const setRole = useMutation(
    trpc.admin.setRole.mutationOptions({
      onSuccess: () => {
        toast.success('Papel atualizado');
        void queryClient.invalidateQueries({ queryKey: trpc.admin.listUsers.queryKey() });
      },
      onError: (e) => toast.error(e.message),
    }),
  );

  const revokeSessions = useMutation(
    trpc.admin.revokeUserSessions.mutationOptions({
      onSuccess: () => toast.success('Sessões encerradas'),
      onError: (e) => toast.error(e.message),
    }),
  );

  const saveIntegration = useMutation(
    trpc.admin.saveIntegration.mutationOptions({
      onSuccess: () => {
        toast.success('Integração salva e criptografada');
        void queryClient.invalidateQueries({ queryKey: trpc.admin.getIntegrations.queryKey() });
      },
      onError: (e) => toast.error(e.message),
    }),
  );

  const saveAiPolicy = useMutation(
    trpc.admin.saveAiPolicy.mutationOptions({
      onSuccess: () => {
        toast.success('Política de IA atualizada');
        void queryClient.invalidateQueries({ queryKey: trpc.admin.getAiPolicy.queryKey() });
      },
      onError: (e) => toast.error(e.message),
    }),
  );

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof IconUsers }> = [
    { id: 'users', label: 'Usuários', icon: IconUsers },
    { id: 'invites', label: 'Convites', icon: IconTicket },
    { id: 'integrations', label: 'Integrações globais', icon: IconKey },
    { id: 'ai_policy', label: 'Política de IA & MCP', icon: IconCpu },
    { id: 'health', label: 'Saúde do sistema', icon: IconActivity },
    { id: 'audit', label: 'Auditoria', icon: IconHistory },
  ];

  const intMap = new Map((integrationsQ.data ?? []).map((i) => [i.key, i]));

  async function handleSignOut() {
    await authClient.signOut();
    queryClient.clear();
    navigateAfterAuth('/sign-in');
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--surface-page)] text-[var(--text-primary)]">
      <DesktopTitleBar />
      <SidebarProvider openMobile={mobileOpen} onOpenMobileChange={setMobileOpen}>
        <Sidebar>
          <SidebarContent className="p-4">
            <div className="mb-6 flex items-center justify-between px-2">
              <Logo className="h-6" />
              <Badge className="bg-[#005AFF]/15 text-[#4D8DFF] border border-[#005AFF]/30">Admin</Badge>
            </div>

            <nav className="flex-1 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setMobileOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[var(--action-primary-soft)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon size={18} stroke={1.75} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="mt-6 space-y-2 border-t border-[var(--border-subtle)] pt-4">
              <div className="px-2 text-xs text-[var(--text-secondary)]">
                <p className="truncate font-medium text-[var(--text-primary)]">{me?.user.name}</p>
                <p className="truncate">{me?.user.email}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  className="flex-1"
                  onClick={() => setTheme(themeId === 'dark' ? 'light' : 'dark')}
                >
                  {themeId === 'dark' ? <IconSun size={15} /> : <IconMoon size={15} />}
                  <span className="ml-1.5">{themeId === 'dark' ? 'Claro' : 'Escuro'}</span>
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void handleSignOut()}
                  aria-label="Sair"
                >
                  <IconLogout size={16} />
                </Button>
              </div>
            </div>
          </SidebarContent>
        </Sidebar>
        <SidebarInset className="min-w-0 p-4 lg:p-8">
          <SidebarTrigger className="mb-4" />
          <div className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-6">
            {/* KPI Summary Row */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="upside-card p-5">
                <p className="text-xs font-medium text-[var(--text-secondary)]">Usuários ativos</p>
                <p className="mt-2 tabular-nums text-3xl font-bold">
                  {overviewQ.data ? `${overviewQ.data.usersCount}/${overviewQ.data.maxUsers}` : '—'}
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Pluggy plano gratuito · sem dados financeiros visíveis aqui
                </p>
              </div>
              <div className="upside-card p-5">
                <p className="text-xs font-medium text-[var(--text-secondary)]">Convites ativos</p>
                <p className="mt-2 tabular-nums text-3xl font-bold">
                  {overviewQ.data?.activeInvitesCount ?? '—'}
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Cadastro público desligado no servidor
                </p>
              </div>
              <div className="upside-card p-5">
                <p className="text-xs font-medium text-[var(--text-secondary)]">Saúde do sistema</p>
                <div className="mt-2 flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#C8FF00]" />
                  <span className="text-lg font-semibold">Operacional</span>
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  IA local: {overviewQ.data?.systemHealth.ollama ?? 'ok'}
                </p>
              </div>
            </div>

            {/* Tab: Users */}
            {tab === 'users' && (
              <section className="upside-card p-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">Usuários do servidor</h2>
                    <p className="text-sm text-[var(--text-secondary)]">
                      O administrador não visualiza contas, transações ou saldos de nenhum usuário.
                    </p>
                  </div>
                  <Badge variant="outline">
                    {usersQ.data?.nonAdminCount ?? 0} / {usersQ.data?.maxUsers ?? 10} vagas
                  </Badge>
                </div>

                {usersQ.isLoading ? (
                  <Skeleton className="h-40 w-full" />
                ) : (
                  <Table className="max-lg:block max-lg:[&_tbody]:grid max-lg:[&_tbody]:gap-3 max-lg:[&_tbody_tr]:grid max-lg:[&_tbody_tr]:grid-cols-2 max-lg:[&_tbody_tr]:items-center max-lg:[&_td]:min-w-0 max-lg:[&_td]:p-1 max-lg:[&_td:first-child]:col-span-2 max-lg:[&_td:first-child]:break-all max-lg:[&_td:last-child]:col-span-2 max-lg:[&_td:last-child]:flex max-lg:[&_td:last-child]:flex-wrap max-lg:[&_td:last-child]:gap-2">
                    <TableHeader className="max-lg:sr-only">
                      <TableRow>
                        <TableHead>Usuário</TableHead>
                        <TableHead>Papel</TableHead>
                        <TableHead>2FA</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(usersQ.data?.users ?? []).map((u) => (
                        <TableRow key={u.id}>
                          <TableCell>
                            <p className="font-medium">{u.name}</p>
                            <p className="text-xs text-[var(--text-secondary)]">{u.email}</p>
                          </TableCell>
                          <TableCell>
                            <Badge variant={u.role === 'admin' ? 'default' : 'secondary'}>
                              {u.role}
                            </Badge>
                          </TableCell>
                          <TableCell><span className="lg:sr-only">2FA · </span>{u.twoFactorEnabled ? 'Ativo' : 'Desligado'}</TableCell>
                          <TableCell>
                            <Badge variant={u.suspended ? 'destructive' : 'outline'}>
                              {u.suspended ? 'Suspenso' : 'Ativo'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right space-x-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => revokeSessions.mutate({ userId: u.id })}
                            >
                              Encerrar sessões
                            </Button>
                            {u.id !== me?.user.id && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    setRole.mutate({
                                      userId: u.id,
                                      role: u.role === 'admin' ? 'user' : 'admin',
                                    })
                                  }
                                >
                                  {u.role === 'admin' ? 'Rebaixar' : 'Promover'}
                                </Button>
                                <Button
                                  size="sm"
                                  variant={u.suspended ? 'default' : 'destructive'}
                                  onClick={() =>
                                    toggleSuspend.mutate({
                                      userId: u.id,
                                      suspended: !u.suspended,
                                    })
                                  }
                                >
                                  {u.suspended ? 'Reativar' : 'Suspender'}
                                </Button>
                              </>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </section>
            )}

            {/* Tab: Invites */}
            {tab === 'invites' && (
              <section className="upside-card space-y-5 p-6">
                <div>
                  <h2 className="text-lg font-semibold">Convites privados</h2>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Somente o admin pode gerar convites. O 11º usuário é bloqueado automaticamente.
                  </p>
                </div>

                <form
                  className="flex flex-wrap items-end gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    createInvite.mutate({
                      email: inviteEmail.trim() || undefined,
                      maxUses: 1,
                      expiresInDays: inviteDays,
                    });
                  }}
                >
                  <div className="min-w-[240px] flex-1">
                    <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                      E-mail opcional (envia via Resend)
                    </label>
                    <Input
                      type="email"
                      placeholder="pessoa@dominio.com"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                    />
                  </div>
                  <div className="w-28">
                    <label className="mb-1 block text-xs text-[var(--text-secondary)]">
                      Expira (dias)
                    </label>
                    <Input
                      type="number"
                      min={1}
                      max={90}
                      value={inviteDays}
                      onChange={(e) => setInviteDays(Number(e.target.value) || 7)}
                    />
                  </div>
                  <Button type="submit" disabled={createInvite.isPending}>
                    Gerar convite
                  </Button>
                </form>

                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Código</TableHead>
                      <TableHead>E-mail</TableHead>
                      <TableHead>Uso</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(invitesQ.data ?? []).map((inv) => (
                      <TableRow key={inv.id}>
                        <TableCell className="font-mono text-xs">{inv.code}</TableCell>
                        <TableCell>{inv.email ?? 'Qualquer e-mail'}</TableCell>
                        <TableCell className="tabular-nums">
                          {inv.usedCount}/{inv.maxUses}
                        </TableCell>
                        <TableCell>
                          <Badge variant={inv.revokedAt ? 'destructive' : 'outline'}>
                            {inv.revokedAt ? 'Revogado' : 'Ativo'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right space-x-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              void navigator.clipboard.writeText(inv.inviteUrl);
                              toast.success('Link de convite copiado!');
                            }}
                          >
                            <IconCopy size={14} className="mr-1" /> Copiar link
                          </Button>
                          {!inv.revokedAt && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => revokeInvite.mutate({ id: inv.id })}
                            >
                              <IconTrash size={14} />
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </section>
            )}

            {/* Tab: Global Integrations */}
            {tab === 'integrations' && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {/* OpenAI / Gemini */}
                <div className="upside-card space-y-4 p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold">IA em Nuvem (Reserva)</h3>
                    <Badge variant="outline">AES-256-GCM</Badge>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs text-[var(--text-secondary)]">
                      OpenAI API Key{' '}
                      {intMap.get('ai_openai')?.maskedHint
                        ? `(${intMap.get('ai_openai')?.maskedHint})`
                        : ''}
                    </label>
                    <div className="flex gap-2">
                      <Input
                        type="password"
                        placeholder="sk-..."
                        value={openaiKey}
                        onChange={(e) => setOpenaiKey(e.target.value)}
                      />
                      <Button
                        onClick={() => {
                          if (!openaiKey.trim()) return;
                          saveIntegration.mutate({
                            key: 'ai_openai',
                            enabled: true,
                            secretPayload: { apiKey: openaiKey.trim() },
                          });
                          setOpenaiKey('');
                        }}
                      >
                        Salvar
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs text-[var(--text-secondary)]">
                      Gemini API Key{' '}
                      {intMap.get('ai_gemini')?.maskedHint
                        ? `(${intMap.get('ai_gemini')?.maskedHint})`
                        : ''}
                    </label>
                    <div className="flex gap-2">
                      <Input
                        type="password"
                        placeholder="AIza..."
                        value={geminiKey}
                        onChange={(e) => setGeminiKey(e.target.value)}
                      />
                      <Button
                        onClick={() => {
                          if (!geminiKey.trim()) return;
                          saveIntegration.mutate({
                            key: 'ai_gemini',
                            enabled: true,
                            secretPayload: { apiKey: geminiKey.trim() },
                          });
                          setGeminiKey('');
                        }}
                      >
                        Salvar
                      </Button>
                    </div>
                  </div>
                </div>

                {/* Local Ollama & Whisper */}
                <div className="upside-card space-y-4 p-5">
                  <h3 className="font-semibold">IA Local (Homelab)</h3>
                  <div className="space-y-2">
                    <label className="text-xs text-[var(--text-secondary)]">URL Ollama</label>
                    <div className="flex gap-2">
                      <Input
                        placeholder="http://localhost:11434"
                        value={ollamaUrl}
                        onChange={(e) => setOllamaUrl(e.target.value)}
                      />
                      <Button
                        onClick={() =>
                          saveIntegration.mutate({
                            key: 'ai_ollama',
                            enabled: true,
                            publicConfig: { baseUrl: ollamaUrl.trim() || 'http://localhost:11434' },
                          })
                        }
                      >
                        Salvar
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs text-[var(--text-secondary)]">URL faster-whisper</label>
                    <div className="flex gap-2">
                      <Input
                        placeholder="http://localhost:8000"
                        value={whisperUrl}
                        onChange={(e) => setWhisperUrl(e.target.value)}
                      />
                      <Button
                        onClick={() =>
                          saveIntegration.mutate({
                            key: 'ai_whisper',
                            enabled: true,
                            publicConfig: { baseUrl: whisperUrl.trim() },
                          })
                        }
                      >
                        Salvar
                      </Button>
                    </div>
                  </div>
                </div>

                {/* WhatsApp Business Meta */}
                <div className="upside-card space-y-3 p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-2 font-semibold">
                      <IconBrandWhatsapp size={18} /> WhatsApp Business (Meta Cloud API)
                    </h3>
                    {intMap.get('whatsapp_meta')?.configured && (
                      <Badge className="bg-[#C8FF00] text-[#0A0A0C]">Configurado</Badge>
                    )}
                  </div>
                  <Input
                    placeholder="Phone Number ID"
                    value={waPhoneId}
                    onChange={(e) => setWaPhoneId(e.target.value)}
                  />
                  <Input
                    type="password"
                    placeholder="Token permanente do usuário de sistema"
                    value={waToken}
                    onChange={(e) => setWaToken(e.target.value)}
                  />
                  <Input
                    type="password"
                    placeholder="App Secret (validação X-Hub-Signature-256)"
                    value={waAppSecret}
                    onChange={(e) => setWaAppSecret(e.target.value)}
                  />
                  <Input
                    type="password"
                    placeholder="Verify Token (GET webhook)"
                    value={waVerifyToken}
                    onChange={(e) => setWaVerifyToken(e.target.value)}
                  />
                  <Button
                    onClick={() => {
                      saveIntegration.mutate({
                        key: 'whatsapp_meta',
                        enabled: true,
                        secretPayload: {
                          phoneNumberId: waPhoneId.trim(),
                          accessToken: waToken.trim(),
                          appSecret: waAppSecret.trim(),
                          verifyToken: waVerifyToken.trim(),
                        },
                      });
                      setWaToken('');
                      setWaAppSecret('');
                      setWaVerifyToken('');
                    }}
                  >
                    Salvar credenciais WhatsApp
                  </Button>
                </div>

                {/* Resend */}
                <div className="upside-card space-y-3 p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="flex items-center gap-2 font-semibold">
                      <IconMail size={18} /> Resend (E-mail transacional)
                    </h3>
                    {intMap.get('resend')?.maskedHint && (
                      <Badge variant="outline">{intMap.get('resend')?.maskedHint}</Badge>
                    )}
                  </div>
                  <Input
                    type="password"
                    placeholder="re_..."
                    value={resendKey}
                    onChange={(e) => setResendKey(e.target.value)}
                  />
                  <Button
                    onClick={() => {
                      if (!resendKey.trim()) return;
                      saveIntegration.mutate({
                        key: 'resend',
                        enabled: true,
                        secretPayload: { apiKey: resendKey.trim() },
                      });
                      setResendKey('');
                    }}
                  >
                    Salvar chave Resend
                  </Button>
                </div>
              </div>
            )}

            {/* Tab: AI Policy */}
            {tab === 'ai_policy' && aiPolicyQ.data && (
              <section className="upside-card space-y-5 p-6">
                <div>
                  <h2 className="text-lg font-semibold">Política do Roteador de IA & MCP</h2>
                  <p className="text-sm text-[var(--text-secondary)]">
                    Local primeiro com circuit breaker automático (3 falhas → 60s em nuvem).
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {(['chat', 'categorize', 'vision', 'transcribe'] as const).map((taskKey) => (
                    <div key={taskKey} className="rounded-2xl border border-[var(--border-subtle)] p-4">
                      <label className="mb-2 block text-xs font-medium uppercase tracking-wide text-[var(--text-secondary)]">
                        Tarefa: {taskKey}
                      </label>
                      <select
                        className="w-full rounded-xl border border-[var(--border-default)] bg-[var(--surface-elevated)] px-3 py-2 text-sm"
                        value={aiPolicyQ.data[taskKey]}
                        onChange={(e) =>
                          saveAiPolicy.mutate({
                            chat: aiPolicyQ.data!.chat as 'local_first' | 'cloud_only' | 'local_only',
                            categorize: aiPolicyQ.data!.categorize as
                              'local_first' | 'cloud_only' | 'local_only',
                            vision: aiPolicyQ.data!.vision as
                              'local_first' | 'cloud_only' | 'local_only',
                            transcribe: aiPolicyQ.data!.transcribe as
                              'local_first' | 'cloud_only' | 'local_only',
                            neverSendMediaToCloud: aiPolicyQ.data!.neverSendMediaToCloud,
                            dailyUserCostCapUsdCents: aiPolicyQ.data!.dailyUserCostCapUsdCents,
                            mcpEnabled: aiPolicyQ.data!.mcpEnabled,
                            [taskKey]: e.target.value as 'local_first' | 'cloud_only' | 'local_only',
                          })
                        }
                      >
                        <option value="local_first">Local primeiro (padrão)</option>
                        <option value="local_only">Somente local</option>
                        <option value="cloud_only">Somente nuvem</option>
                      </select>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] p-4">
                  <div>
                    <p className="text-sm font-medium">Nunca enviar imagem/áudio à nuvem</p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Fotos de notas e áudios aguardam na fila até o Ollama/Whisper voltar.
                    </p>
                  </div>
                  <Switch
                    checked={aiPolicyQ.data.neverSendMediaToCloud}
                    onCheckedChange={(checked) =>
                      saveAiPolicy.mutate({
                        chat: aiPolicyQ.data!.chat as 'local_first' | 'cloud_only' | 'local_only',
                        categorize: aiPolicyQ.data!.categorize as
                          'local_first' | 'cloud_only' | 'local_only',
                        vision: aiPolicyQ.data!.vision as 'local_first' | 'cloud_only' | 'local_only',
                        transcribe: aiPolicyQ.data!.transcribe as
                          'local_first' | 'cloud_only' | 'local_only',
                        neverSendMediaToCloud: checked,
                        dailyUserCostCapUsdCents: aiPolicyQ.data!.dailyUserCostCapUsdCents,
                        mcpEnabled: aiPolicyQ.data!.mcpEnabled,
                      })
                    }
                  />
                </div>

                <div className="flex items-center justify-between rounded-2xl border border-[var(--border-subtle)] p-4">
                  <div>
                    <p className="text-sm font-medium">Liberar MCP em Configurações → Avançado</p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Permite que usuários gerem tokens MCP para Claude/Cursor.
                    </p>
                  </div>
                  <Switch
                    checked={aiPolicyQ.data.mcpEnabled}
                    onCheckedChange={(checked) =>
                      saveAiPolicy.mutate({
                        chat: aiPolicyQ.data!.chat as 'local_first' | 'cloud_only' | 'local_only',
                        categorize: aiPolicyQ.data!.categorize as
                          'local_first' | 'cloud_only' | 'local_only',
                        vision: aiPolicyQ.data!.vision as 'local_first' | 'cloud_only' | 'local_only',
                        transcribe: aiPolicyQ.data!.transcribe as
                          'local_first' | 'cloud_only' | 'local_only',
                        neverSendMediaToCloud: aiPolicyQ.data!.neverSendMediaToCloud,
                        dailyUserCostCapUsdCents: aiPolicyQ.data!.dailyUserCostCapUsdCents,
                        mcpEnabled: checked,
                      })
                    }
                  />
                </div>
              </section>
            )}

            {/* Tab: System Health */}
            {tab === 'health' && (
              <section className="upside-card space-y-4 p-6">
                <h2 className="text-lg font-semibold">Saúde da Infraestrutura</h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-[var(--border-subtle)] p-4">
                    <p className="text-xs text-[var(--text-secondary)]">PostgreSQL</p>
                    <p className="mt-1 flex items-center gap-2 font-medium">
                      <IconCheck size={16} className="text-[#C8FF00]" /> Conectado
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[var(--border-subtle)] p-4">
                    <p className="text-xs text-[var(--text-secondary)]">Circuit Breaker IA Local</p>
                    <p className="mt-1 font-medium">
                      {overviewQ.data?.systemHealth.ollama === 'ok'
                        ? 'Fechado (Saudável)'
                        : `Aberto até ${overviewQ.data?.systemHealth.localCircuitOpenUntil ?? ''}`}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[var(--border-subtle)] p-4 sm:col-span-2">
                    <p className="text-xs text-[var(--text-secondary)]">Último Webhook Pluggy</p>
                    <p className="mt-1 text-sm">
                      {overviewQ.data?.systemHealth.lastWebhookEvent
                        ? `${overviewQ.data.systemHealth.lastWebhookEvent} em ${new Date(overviewQ.data.systemHealth.lastWebhookAt!).toLocaleString('pt-BR')}`
                        : 'Nenhum evento recebido ainda'}
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* Tab: Audit */}
            {tab === 'audit' && (
              <section className="upside-card p-6">
                <h2 className="mb-4 text-lg font-semibold">Auditoria administrativa</h2>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Data</TableHead>
                      <TableHead>Ação</TableHead>
                      <TableHead>Alvo</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(auditQ.data ?? []).map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="tabular-nums text-xs">
                          {new Date(log.createdAt).toLocaleString('pt-BR')}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{log.action}</TableCell>
                        <TableCell className="text-xs text-[var(--text-secondary)]">
                          {log.targetType ?? '—'} {log.targetId ? `(${log.targetId.slice(0, 8)})` : ''}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </section>
            )}
          </div>
        </SidebarInset>
      </SidebarProvider>
    </div>
  );
}
