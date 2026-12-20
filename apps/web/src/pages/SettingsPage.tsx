import { Badge } from '@/components/ui/badge';
import { FormInput } from '@/components/ui/form-input';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useTRPC } from '@upside/api-client';
import { useFormatMoney, useMe, usePrivacyMode, useSpaces, useTheme } from '@upside/shared-hooks';
import { spaceAccentPresets, type ThemeId } from '@upside/ui-tokens';
import type { AiProviderMode, Currency, LocalePreference, SpaceKind } from '@upside/validators';
import { IconMail, IconPalette, IconPhoto, IconSend } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  Link2,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  UserPlus,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useState } from 'react';
import { PluggyConnectButton } from '../components/pluggy/PluggyConnectButton';
import { WhatsAppSettingsSection } from '../components/settings/WhatsAppSettingsSection';
import { Avatar, AvatarFallback, AvatarImage } from '../components/ui/avatar';

import { InstitutionLogo } from '../components/ui/InstitutionLogo';
import { Switch } from '../components/ui/switch';
import { authClient } from '../lib/auth-client';
import { fileToDataUrl } from '../lib/utils';

type TabKey = 'profile' | 'security' | 'spaces' | 'connections' | 'whatsapp';

import { AiMcpPage } from './AiMcpPage';

export function SettingsPage() {
  const { data: me } = useMe();
  const [tab, setTab] = useState<TabKey>('profile');

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Configurações</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Preferências, autenticação, espaços pessoais/PJ, Open Finance por espaço e WhatsApp
        </p>
      </header>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'profile', label: 'Perfil & Preferências' },
            { id: 'security', label: 'Segurança (2FA & Passkeys)' },
            { id: 'spaces', label: 'Espaços & Membros' },
            { id: 'connections', label: 'Open Finance (Pluggy)' },
            { id: 'whatsapp', label: 'WhatsApp Business' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`cursor-pointer rounded-full px-4 py-2 text-sm transition ${
              tab === item.id
                ? 'bg-[var(--action-primary)] font-medium text-[var(--text-on-accent)]'
                : 'border border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:bg-[var(--surface-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'profile' ? <ProfileTab /> : null}
      {tab === 'security' ? <SecurityTab /> : null}
      {tab === 'security' && me?.mcpEnabled && <details className="rounded-xl border bg-card p-5">
        <summary className="mb-4 cursor-pointer font-medium">Avançado · Acesso MCP</summary>
        <AiMcpPage advanced />
      </details>}
      {tab === 'spaces' ? <SpacesTab /> : null}
      {tab === 'connections' ? <ConnectionsTab /> : null}
      {tab === 'whatsapp' ? <WhatsAppSettingsSection /> : null}
    </div>
  );
}

function ProfileTab() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { data: me } = useMe();
  const { privacyMode, togglePrivacy } = usePrivacyMode();
  const { themeId, presets, setTheme } = useTheme();

  const updatePrefs = useMutation(
    trpc.me.updatePreferences.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: trpc.me.get.queryKey() });
      },
    }),
  );
  const updateAvatar = useMutation(
    trpc.me.updateAvatar.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: trpc.me.get.queryKey() });
      },
    }),
  );
  const sendTestEmail = useMutation(trpc.me.sendTestEmail.mutationOptions());

  const exportQuery = useQuery({
    ...trpc.me.exportData.queryOptions(),
    enabled: false,
  });

  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [emailStatus, setEmailStatus] = useState<string | null>(null);

  const initials = (me?.user.name || 'US')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0] ?? '')
    .join('')
    .toUpperCase();

  async function handleExportJson() {
    const res = await exportQuery.refetch();
    if (!res.data) return;
    const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Upside-export-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    setDeleteError(null);
    const res = await authClient.deleteUser({
      password: deletePassword,
      callbackURL: '/sign-in',
    });
    if (res.error) {
      setDeleteError(res.error.message ?? 'Não foi possível excluir a conta');
      return;
    }
    window.location.href = '/sign-in';
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Profile Photo + 5-Theme Switcher */}
        <Card className="p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
            <div className="flex items-center gap-3.5">
              <Avatar className="h-14 w-14">
                {me?.user.image ? (
                  <AvatarImage src={me.user.image} alt={me.user.name ?? 'Usuário'} />
                ) : null}
                <AvatarFallback className="text-base">{initials}</AvatarFallback>
              </Avatar>
              <div>
                <div className="text-base font-semibold text-[var(--text-primary)]">
                  {me?.user.name ?? 'Usuário'}
                </div>
                <div className="text-xs text-[var(--text-muted)]">{me?.user.email ?? ''}</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--surface-elevated)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] transition hover:border-[var(--action-primary)]">
                <IconPhoto size={15} />
                {updateAvatar.isPending ? 'Enviando...' : 'Alterar foto'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const dataUrl = await fileToDataUrl(file, 256);
                    await updateAvatar.mutateAsync({ image: dataUrl });
                  }}
                />
              </label>
              {me?.user.image ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => updateAvatar.mutate({ image: null })}
                >
                  Remover
                </Button>
              ) : null}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              <IconPalette size={17} className="text-[var(--text-accent)]" />
              Aparência (Dark & Light)
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'dark', label: 'Escuro', desc: '#0A0A0C' },
                  { id: 'light', label: 'Claro', desc: '#F5F5F7' },
                  { id: 'system', label: 'Sistema', desc: 'Automático' },
                ] as const
              ).map((opt) => {
                const selected = (me?.preferences.theme ?? themeId) === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTheme(opt.id)}
                    className={`flex cursor-pointer flex-col items-start rounded-[16px] border p-3 text-left transition ${
                      selected
                        ? 'border-[var(--action-primary)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-default)] bg-[var(--surface-elevated)] hover:border-[var(--action-primary)]/50'
                    }`}
                  >
                    <div className="text-xs font-semibold text-[var(--text-primary)]">{opt.label}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{opt.desc}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Idioma</span>
              <select
                value={me?.preferences.locale ?? 'pt-BR'}
                onChange={(e) => updatePrefs.mutate({ locale: e.target.value as LocalePreference })}
                className="min-h-[42px] w-full rounded-[14px] border border-[var(--border-default)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              >
                <option value="pt-BR">Português (BR)</option>
                <option value="en-US">English (US)</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Moeda padrão
              </span>
              <select
                value={me?.preferences.baseCurrency ?? 'BRL'}
                onChange={(e) => updatePrefs.mutate({ baseCurrency: e.target.value as Currency })}
                className="min-h-[42px] w-full rounded-[14px] border border-[var(--border-default)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
              >
                <option value="BRL">BRL (R$)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </label>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Provedor de IA
            </span>
            <select
              value={me?.preferences.aiProviderMode ?? 'local'}
              onChange={(e) =>
                updatePrefs.mutate({ aiProviderMode: e.target.value as AiProviderMode })
              }
              className="min-h-[42px] w-full rounded-[14px] border border-[var(--border-default)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--text-primary)]"
            >
              <option value="local">Somente local (Ollama na RTX 5060 Ti)</option>
              <option value="hybrid">Local + nuvem quando necessário</option>
              <option value="cloud">Nuvem (GPT / Gemini)</option>
            </select>
          </label>

          <div className="flex items-center justify-between rounded-[16px] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-4 py-3">
            <div>
              <div className="text-sm font-medium text-[var(--text-primary)]">Modo privacidade</div>
              <div className="text-xs text-[var(--text-muted)]">
                Oculta saldos e valores na tela (R$ •••••)
              </div>
            </div>
            <Switch checked={privacyMode} onCheckedChange={togglePrivacy} />
          </div>
        </Card>

        {/* Right column: Resend Email & LGPD/Danger */}
        <div className="space-y-4">
          <Card className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-base font-semibold">
                <IconMail size={18} className="text-[var(--text-accent)]" />
                E-mail & Notificações (Resend)
              </div>
              <Badge variant="accent">Transacional</Badge>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Envio automático de verificação de conta, redefinição de senha, convites privados e
              resumo semanal via Resend (`RESEND_API_KEY` + `EMAIL_FROM`).
            </p>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-medium text-[var(--text-primary)]">
                    Resumo semanal por e-mail
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Receba o consolidado da semana e insights de IA
                  </div>
                </div>
                <Switch
                  checked={me?.preferences.emailDigestEnabled ?? true}
                  onCheckedChange={(checked) => updatePrefs.mutate({ emailDigestEnabled: checked })}
                />
              </div>

              <div className="flex items-center justify-between rounded-[14px] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-medium text-[var(--text-primary)]">
                    Alertas de vencimentos e orçamentos
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Avisos por e-mail quando contas ou metas atingirem o alerta
                  </div>
                </div>
                <Switch
                  checked={me?.preferences.emailAlertsEnabled ?? true}
                  onCheckedChange={(checked) => updatePrefs.mutate({ emailAlertsEnabled: checked })}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={sendTestEmail.isPending}
                onClick={async () => {
                  setEmailStatus(null);
                  const res = await sendTestEmail.mutateAsync();
                  setEmailStatus(
                    res.delivered
                      ? `E-mail de teste enviado via Resend (ID: ${res.id}).`
                      : 'RESEND_API_KEY ausente — e-mail registrado no log local da API.',
                  );
                }}
              >
                <IconSend size={15} />
                {sendTestEmail.isPending ? 'Enviando...' : 'Enviar e-mail de teste'}
              </Button>
              {emailStatus ? (
                <span className="text-xs text-[var(--text-secondary)]">{emailStatus}</span>
              ) : null}
            </div>
          </Card>

          <Card className="p-5 flex flex-col justify-between space-y-5">
            <div>
              <h2 className="text-base font-semibold">Seus dados (LGPD & App Store)</h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Exporte todos os seus dados em JSON ou exclua sua conta permanentemente.
              </p>
              <div className="mt-4">
                <Button variant="secondary"
                  type="button"
                  onClick={handleExportJson}
                  disabled={exportQuery.isFetching}
                >
                  <Download className="h-4 w-4 text-[var(--text-accent)]" />
                  {exportQuery.isFetching ? 'Exportando...' : 'Exportar meus dados (JSON)'}
                </Button>
              </div>
            </div>

            <div className="rounded-[16px] border border-[var(--status-error)]/25 bg-[var(--status-error)]/10 p-4">
              <div className="text-sm font-semibold text-[var(--status-error)]">Zona de perigo</div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                A exclusão remove permanentemente sua conta e seus dados pessoais.
              </p>

              {deleteConfirmOpen ? (
                <form onSubmit={handleDeleteAccount} className="mt-3 space-y-3">
                  <FormInput
                    label="Confirme sua senha"
                    type="password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    required
                  />
                  {deleteError ? (
                    <p className="text-xs text-[var(--status-error)]">{deleteError}</p>
                  ) : null}
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setDeleteConfirmOpen(false)}
                    >
                      Cancelar
                    </Button>
                    <Button type="submit" variant="destructive">
                      Excluir definitivamente
                    </Button>
                  </div>
                </form>
              ) : (
                <Button
                  type="button"
                  variant="destructive"
                  className="mt-3"
                  onClick={() => setDeleteConfirmOpen(true)}
                >
                  <Trash2 className="h-4 w-4" />
                  Excluir minha conta
                </Button>
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function SecurityTab() {
  const { data: me, refetch: refetchMe } = useMe();
  const [password, setPassword] = useState('');
  const [totpUri, setTotpUri] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [verifyCode, setVerifyCode] = useState('');
  const [secError, setSecError] = useState<string | null>(null);
  const [passkeyName, setPasskeyName] = useState('Meu dispositivo');

  const sessionsQuery = useQuery({
    queryKey: ['auth-sessions'],
    queryFn: async () => {
      const res = await authClient.listSessions();
      return res.data ?? [];
    },
  });

  const passkeysQuery = useQuery({
    queryKey: ['auth-passkeys'],
    queryFn: async () => {
      const res = await authClient.passkey.listUserPasskeys();
      return res.data ?? [];
    },
  });

  async function handleStart2FA(e: React.FormEvent) {
    e.preventDefault();
    setSecError(null);
    const res = await authClient.twoFactor.enable({ password });
    if (res.error) {
      setSecError(res.error.message ?? 'Senha inválida');
      return;
    }
    const data = res.data as { totpURI?: string; backupCodes?: string[] } | null;
    if (data?.totpURI) {
      setTotpUri(data.totpURI);
      setBackupCodes(data.backupCodes ?? []);
      const qr = await QRCode.toDataURL(data.totpURI);
      setQrDataUrl(qr);
    }
  }

  async function handleConfirm2FA(e: React.FormEvent) {
    e.preventDefault();
    setSecError(null);
    const res = await authClient.twoFactor.verifyTotp({ code: verifyCode });
    if (res.error) {
      setSecError(res.error.message ?? 'Código inválido');
      return;
    }
    setTotpUri(null);
    setQrDataUrl(null);
    setVerifyCode('');
    setPassword('');
    await refetchMe();
  }

  async function handleDisable2FA(e: React.FormEvent) {
    e.preventDefault();
    setSecError(null);
    const res = await authClient.twoFactor.disable({ password });
    if (res.error) {
      setSecError(res.error.message ?? 'Não foi possível desativar');
      return;
    }
    setPassword('');
    await refetchMe();
  }

  async function handleAddPasskey() {
    setSecError(null);
    const res = await authClient.passkey.addPasskey({ name: passkeyName });
    if (res?.error) {
      setSecError(res.error.message ?? 'Falha ao registrar passkey');
      return;
    }
    await passkeysQuery.refetch();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-base font-semibold">
            <Shield className="h-4 w-4 text-[var(--text-accent)]" />
            Autenticação 2FA (TOTP)
          </div>
          <Badge variant={me?.user.twoFactorEnabled ? 'success' : 'warning'}>
            {me?.user.twoFactorEnabled ? 'Ativo' : 'Desativado'}
          </Badge>
        </div>

        {me?.user.twoFactorEnabled ? (
          <form onSubmit={handleDisable2FA} className="space-y-3">
            <p className="text-xs text-[var(--Upside-text-secondary)]">
              2FA está ativo na sua conta. Para desativar, informe sua senha atual.
            </p>
            <FormInput
              label="Senha atual"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <Button type="submit" variant="destructive">
              Desativar 2FA
            </Button>
          </form>
        ) : totpUri ? (
          <form onSubmit={handleConfirm2FA} className="space-y-3">
            <p className="text-xs text-[var(--Upside-text-secondary)]">
              Escaneie o QR code no seu autenticador (1Password, Apple Senhas, Google Authenticator) e digite o código gerado:
            </p>
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="QR Code 2FA"
                className="h-44 w-44 rounded-2xl bg-white p-2"
              />
            ) : null}
            {backupCodes.length > 0 ? (
              <div className="rounded-2xl border border-border bg-black/30 p-3">
                <div className="text-xs font-medium text-[#FF8E52]">Códigos de recuperação:</div>
                <div className="mt-1 grid grid-cols-2 gap-1 font-mono text-xs text-foreground">
                  {backupCodes.map((code) => (
                    <span key={code}>{code}</span>
                  ))}
                </div>
              </div>
            ) : null}
            <FormInput
              label="Código de 6 dígitos"
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value)}
              maxLength={6}
              required
            />
            <Button type="submit" variant="default">
              Confirmar e ativar 2FA
            </Button>
          </form>
        ) : (
          <form onSubmit={handleStart2FA} className="space-y-3">
            <p className="text-xs text-[var(--Upside-text-secondary)]">
              Proteja seus dados financeiros exigindo um código temporário ao entrar.
            </p>
            <FormInput
              label="Sua senha"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <Button type="submit" variant="default">
              Gerar QR Code 2FA
            </Button>
          </form>
        )}

        {secError ? <p className="text-xs text-[#FF5468]">{secError}</p> : null}
      </Card>

      <div className="space-y-4">
        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2 text-base font-semibold">
            <KeyRound className="h-4 w-4 text-[var(--text-accent)]" />
            Passkeys (Face ID / Touch ID / Windows Hello)
          </div>
          <div className="flex gap-2">
            <FormInput
              placeholder="Nome do dispositivo"
              value={passkeyName}
              onChange={(e) => setPasskeyName(e.target.value)}
              className="flex-1"
            />
            <Button type="button" variant="default" onClick={handleAddPasskey}>
              <Plus className="h-4 w-4" />
              Adicionar
            </Button>
          </div>
          <div className="space-y-2">
            {(passkeysQuery.data ?? []).map((pk) => (
              <div
                key={pk.id}
                className="flex items-center justify-between rounded-2xl border border-border bg-muted px-3 py-2 text-sm"
              >
                <span>{pk.name ?? 'Passkey'}</span>
                <button
                  type="button"
                  onClick={async () => {
                    await authClient.passkey.deletePasskey({ id: pk.id });
                    await passkeysQuery.refetch();
                  }}
                  className="cursor-pointer text-xs text-[#FF8A98] hover:underline"
                >
                  Remover
                </button>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5 space-y-3">
          <div className="flex items-center gap-2 text-base font-semibold">
            <Smartphone className="h-4 w-4 text-[var(--text-accent)]" />
            Sessões ativas
          </div>
          <div className="space-y-2">
            {(sessionsQuery.data ?? []).map((sess) => (
              <div
                key={sess.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-muted px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-foreground">
                    {sess.userAgent ?? 'Sessão desconhecida'}
                  </div>
                  <div className="text-[var(--Upside-text-muted)]">
                    IP: {sess.ipAddress ?? 'local'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await authClient.revokeSession({ token: sess.token });
                    await sessionsQuery.refetch();
                  }}
                  className="shrink-0 cursor-pointer text-[#FF8A98] hover:underline"
                >
                  Encerrar
                </button>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function SpacesTab() {
  const { spaces, activeSpace, switchSpace, createSpace } = useSpaces();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<SpaceKind>('work');
  const [currency, setCurrency] = useState<Currency>('BRL');
  const [accentColor, setAccentColor] = useState<string>(spaceAccentPresets[1].hex);
  const [cnpj, setCnpj] = useState('');

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    await createSpace({
      name,
      kind,
      baseCurrency: currency,
      accentColor,
      cnpj: kind === 'business' ? cnpj : undefined,
    });
    setName('');
    setCnpj('');
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-5 space-y-3">
        <h2 className="text-base font-semibold">Seus espaços (perfis)</h2>
        <div className="space-y-2">
          {spaces.map((space) => (
            <div
              key={space.id}
              className="flex items-center justify-between rounded-2xl border border-border bg-muted p-3"
            >
              <div className="flex items-center gap-3">
                <span
                  className="h-4 w-4 rounded-full"
                  style={{ backgroundColor: space.accentColor }}
                />
                <div>
                  <div className="text-sm font-medium">{space.name}</div>
                  <div className="text-xs text-[var(--Upside-text-muted)]">
                    {space.kind} · {space.baseCurrency} · papel: {space.role}
                  </div>
                </div>
              </div>
              {space.id === activeSpace?.id ? (
                <Badge variant="success">Ativo</Badge>
              ) : (
                <Button variant="secondary" type="button" onClick={() => switchSpace(space.id)}>
                  Ativar
                </Button>
              )}
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-5">
        <h2 className="text-base font-semibold">Novo espaço</h2>
        <form onSubmit={handleCreate} className="mt-4 space-y-3">
          <FormInput
            label="Nome"
            placeholder="Ex.: Trabalho ou Empresa"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as SpaceKind)}
              className="rounded-2xl border border-border bg-card px-3 py-2.5 text-sm text-foreground"
            >
              <option value="personal">Pessoal</option>
              <option value="work">Trabalho</option>
              <option value="business">Empresa (PJ)</option>
            </select>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value as Currency)}
              className="rounded-2xl border border-border bg-card px-3 py-2.5 text-sm text-foreground"
            >
              <option value="BRL">BRL</option>
              <option value="USD">USD</option>
              <option value="EUR">EUR</option>
            </select>
          </div>
          {kind === 'business' ? (
            <FormInput
              label="CNPJ (opcional)"
              value={cnpj}
              onChange={(e) => setCnpj(e.target.value)}
            />
          ) : null}
          <div className="flex gap-2">
            {spaceAccentPresets.map((p) => (
              <button
                key={p.hex}
                type="button"
                onClick={() => setAccentColor(p.hex)}
                className={`h-7 w-7 cursor-pointer rounded-full border-2 ${
                  accentColor === p.hex ? 'border-white' : 'border-transparent'
                }`}
                style={{ backgroundColor: p.hex }}
              />
            ))}
          </div>
          <Button type="submit" variant="default">
            <Plus className="h-4 w-4" />
            Criar espaço
          </Button>
        </form>
      </Card>
    </div>
  );
}

function InvitesTab() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const invitesQuery = useQuery(trpc.invites.list.queryOptions());

  const createInvite = useMutation(
    trpc.invites.create.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: trpc.invites.list.queryKey() });
      },
    }),
  );

  const revokeInvite = useMutation(
    trpc.invites.revoke.mutationOptions({
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: trpc.invites.list.queryKey() });
      },
    }),
  );

  const [email, setEmail] = useState('');
  const [maxUses, setMaxUses] = useState(1);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    await createInvite.mutateAsync({
      email: email || undefined,
      maxUses,
      expiresInDays: 7,
    });
    setEmail('');
  }

  async function handleCopy(id: string, url: string) {
    await navigator.clipboard.writeText(url);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="p-5">
        <div className="flex items-center gap-2 text-base font-semibold">
          <UserPlus className="h-4 w-4 text-[var(--text-accent)]" />
          Gerar link de convite
        </div>
        <p className="mt-1 text-xs text-[var(--Upside-text-secondary)]">
          Quando o modo privado (`INVITE_ONLY=true`) estiver ligado, apenas quem tiver um link válido consegue criar conta.
        </p>
        <form onSubmit={handleCreate} className="mt-4 space-y-3">
          <FormInput
            label="Restringir a um e-mail (opcional)"
            type="email"
            placeholder="amigo@dominio.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <FormInput
            label="Quantidade máxima de usos"
            type="number"
            min={1}
            max={50}
            value={maxUses}
            onChange={(e) => setMaxUses(Number(e.target.value) || 1)}
          />
          <Button type="submit" variant="default" disabled={createInvite.isPending}>
            {createInvite.isPending ? 'Gerando...' : 'Criar link de convite'}
          </Button>
        </form>
      </Card>

      <Card className="p-5 space-y-3">
        <h2 className="text-base font-semibold">Convites criados</h2>
        <div className="space-y-2">
          {(invitesQuery.data ?? []).map((inv) => (
            <div
              key={inv.id}
              className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-muted p-3 text-xs"
            >
              <div className="min-w-0">
                <div className="font-mono font-semibold text-foreground">{inv.code}</div>
                <div className="text-[var(--Upside-text-muted)]">
                  Usos: {inv.usedCount}/{inv.maxUses}
                  {inv.email ? ` · ${inv.email}` : ''}
                  {inv.revokedAt ? ' · revogado' : ''}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {!inv.revokedAt ? (
                  <>
                    <Button variant="secondary"
                      type="button"
                      onClick={() => handleCopy(inv.id, inv.inviteUrl)}
                    >
                      {copiedId === inv.id ? (
                        <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      onClick={() => revokeInvite.mutate({ id: inv.id })}
                    >
                      Revogar
                    </Button>
                  </>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function ConnectionsTab() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const formatMoney = useFormatMoney();
  const configQuery = useQuery(trpc.pluggy.getConfig.queryOptions());

  const saveCreds = useMutation(
    trpc.pluggy.saveCredentials.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const saveWebhookSecret = useMutation(
    trpc.pluggy.saveWebhookSecret.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const registerWebhook = useMutation(trpc.pluggy.registerWebhook.mutationOptions());
  const discoverItems = useMutation(
    trpc.pluggy.discoverItems.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const syncAll = useMutation(
    trpc.pluggy.syncAll.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const attachItem = useMutation(
    trpc.pluggy.attachItem.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const syncConn = useMutation(
    trpc.pluggy.syncConnection.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const disconnectConn = useMutation(
    trpc.pluggy.disconnect.mutationOptions({
      onError: (e) => setConnError(e.message),
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );
  const keepSeparate = useMutation(trpc.pluggy.keepSeparate.mutationOptions({
    onSuccess: () => void queryClient.invalidateQueries(),
    onError: (e) => setConnError(e.message),
  }));
  const deduplicateSpace = useMutation(
    trpc.pluggy.deduplicateSpace.mutationOptions({
      onSuccess: () => void queryClient.invalidateQueries(),
    }),
  );

  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [signingSecretInput, setSigningSecretInput] = useState('');
  const [validateOnline, setValidateOnline] = useState(true);
  const [editingCreds, setEditingCreds] = useState(false);

  const [itemIdInput, setItemIdInput] = useState('');
  const [instNameInput, setInstNameInput] = useState('');
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [infoBanner, setInfoBanner] = useState<string | null>(null);
  const [connError, setConnError] = useState<string | null>(null);
  const [disconnectTarget, setDisconnectTarget] = useState<{
    id: string;
    institutionName: string;
  } | null>(null);

  const cfg = configQuery.data;

  async function handleSaveCreds(e: React.FormEvent) {
    e.preventDefault();
    setConnError(null);
    setStatusBanner(null);
    try {
      await saveCreds.mutateAsync({
        clientId: clientId.trim() || undefined,
        clientSecret: clientSecret.trim() || undefined,
        webhookSigningSecret: signingSecretInput.trim() || undefined,
        testConnection: validateOnline,
      });
      setClientSecret('');
      setSigningSecretInput('');
      setEditingCreds(false);
      setStatusBanner('Credenciais da Pluggy salvas e criptografadas.');
    } catch (err) {
      setConnError(err instanceof Error ? err.message : 'Falha ao salvar credenciais');
    }
  }

  async function handleSaveSigningSecret(e: React.FormEvent) {
    e.preventDefault();
    setConnError(null);
    setStatusBanner(null);
    try {
      const res = await saveWebhookSecret.mutateAsync({
        webhookSigningSecret: signingSecretInput.trim() || null,
      });
      setSigningSecretInput('');
      setStatusBanner(
        res.hasWebhookSigningSecret
          ? 'Secret de assinatura de webhook (HMAC) ativada com sucesso.'
          : 'Assinatura removida. O recebimento de webhooks está pausado.',
      );
    } catch (err) {
      setConnError(err instanceof Error ? err.message : 'Falha ao salvar signing secret');
    }
  }

  async function handleRegisterWebhook() {
    setConnError(null);
    setInfoBanner(null);
    try {
      const res = await registerWebhook.mutateAsync();
      if (res.ok) setStatusBanner(res.message);
      else setInfoBanner(res.message);
    } catch (err) {
      setConnError(err instanceof Error ? err.message : 'Erro ao registrar webhook');
    }
  }

  async function handleDiscoverItems() {
    setConnError(null);
    setInfoBanner(null);
    setStatusBanner(null);
    try {
      const res = await discoverItems.mutateAsync();
      if (!res.supported) {
        setInfoBanner(
          'Seu plano gratuito/Meu Pluggy bloqueia listagem global na API (GET /v2/items). Use o botão "Conectar banco" acima ou ative o webhook para capturar seus bancos automaticamente sem digitar nenhum ID.',
        );
        return;
      }
      setStatusBanner(
        `${res.discovered} instituição(ões) encontrada(s), ${res.accountsSynced} conta(s) e ${res.transactionsImported} transação(ões) sincronizadas.`,
      );
    } catch (err) {
      setConnError(err instanceof Error ? err.message : 'Erro ao buscar bancos na Pluggy');
    }
  }

  async function handleSyncAll() {
    setConnError(null);
    setStatusBanner(null);
    try {
      const res = await syncAll.mutateAsync();
      setStatusBanner(
        `Sincronizados: ${res.synced} banco(s), ${res.accountsSynced} conta(s), ${res.transactionsImported} nova(s) transação(ões).`,
      );
      if (res.errors.length > 0) setConnError(res.errors.join(' | '));
    } catch (err) {
      setConnError(err instanceof Error ? err.message : 'Erro ao sincronizar conexões');
    }
  }

  async function handleAttachItem(e: React.FormEvent) {
    e.preventDefault();
    setConnError(null);
    try {
      const result = await attachItem.mutateAsync({
        itemId: itemIdInput,
        institutionName: instNameInput || undefined,
      });
      setItemIdInput('');
      setInstNameInput('');
      setStatusBanner(result.reviewRequired ? 'Importação pausada. Verifique a possível duplicata abaixo.' : 'Instituição vinculada e sincronizada.');
    } catch (err) {
      setConnError(err instanceof Error ? err.message : 'Erro ao vincular conexão Pluggy');
    }
  }

  if (configQuery.isPending) return <p>Carregando integração…</p>;
  if (!cfg) return <Button onClick={() => void configQuery.refetch()}>Tentar novamente</Button>;
  if (!cfg.canManage) return <Card className="p-5">O proprietário deste espaço gerencia o Open Finance.</Card>;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="min-w-0 p-5 space-y-4">
        <div className="flex flex-wrap gap-2 items-center justify-between">
          <div className="flex items-center gap-2 text-base font-semibold">
            <Link2 className="h-4 w-4 text-[var(--text-accent)]" />
            Pluggy Open Finance
          </div>
          <Badge variant={cfg?.configured ? 'success' : 'warning'}>
            {cfg?.configured ? 'Conectado' : 'Pendente'}
          </Badge>
        </div>

        {cfg?.configured && !editingCreds ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#2BD97C]/25 bg-[#2BD97C]/10 p-3 text-xs">
            <div>
              <div className="font-semibold text-foreground">
                {cfg.credentialsSource === 'env_dev'
                  ? 'Credenciais Pluggy ativas via .env (dev local)'
                  : 'Credenciais exclusivas deste espaço (AES-256-GCM)'}
              </div>
              <div className="text-[var(--text-secondary)]">
                {cfg.credentialsSource === 'env_dev'
                  ? 'Fallback .env ativo apenas em desenvolvimento local.'
                  : `Client ID ${cfg.clientIdMasked ?? '••••'} · isolado por perfil.`}
                {cfg.includeInvestments ? ' · Investimentos ativos' : ''}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary"
                type="button"
                disabled={deduplicateSpace.isPending}
                onClick={async () => {
                  const preview = await deduplicateSpace.mutateAsync({ dryRun: true, deleteOnPluggy: false });
                  setStatusBanner(`${preview.pending} conexões aguardando revisão · ${preview.candidates.length} pares possíveis. Nenhum dado foi alterado.`);
                }}
              >
                Analisar possíveis duplicatas
              </Button>
              {deduplicateSpace.data?.candidates.map((pair, index) => (
                <p className="text-sm" key={index}>{pair.first} (…{pair.firstSuffix}) e {pair.second} (…{pair.secondSuffix}) · {pair.reason}</p>
              ))}
              <Button variant="secondary" type="button" onClick={() => setEditingCreds(true)}>
                {cfg.credentialsSource === 'env_dev' ? 'Configurar neste espaço' : 'Substituir chaves'}
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSaveCreds} className="space-y-3">
            <ol className="list-inside list-decimal space-y-2 rounded-xl bg-muted p-4 text-sm">
              <li>Confirme o espaço selecionado.</li>
              <li>Abra o painel da Pluggy e localize as credenciais.</li>
              <li>Preencha os campos abaixo e valide a conexão.</li>
              <li>Configure o webhook e a assinatura para receber atualizações.</li>
              <li>Salve e selecione Conectar banco.</li>
            </ol>
            <p className="text-xs leading-relaxed text-[var(--Upside-text-secondary)]">
              Cole seu <code className="text-foreground">clientId</code> e{' '}
              <code className="text-foreground">clientSecret</code> do painel da Pluggy (gratuito para
              uso pessoal).
            </p>
            <FormInput
              label="Pluggy Client ID"
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              required={!cfg?.configured}
            />
            <FormInput
              label="Pluggy Client Secret"
              type="password"
              placeholder="••••••••••••"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              required={!cfg?.configured}
            />
            {!cfg?.configured ? (
              <FormInput
                label="Webhook Signing Secret (opcional — whsec_...)"
                type="password"
                placeholder="whsec_..."
                value={signingSecretInput}
                onChange={(e) => setSigningSecretInput(e.target.value)}
              />
            ) : null}
            <label className="flex items-center gap-2 text-xs text-[var(--Upside-text-secondary)]">
              <input
                type="checkbox"
                checked={validateOnline}
                onChange={(e) => setValidateOnline(e.target.checked)}
              />
              Validar autenticação na API da Pluggy ao salvar
            </label>
            <div className="flex items-center gap-2">
              <Button type="submit" variant="default" disabled={saveCreds.isPending}>
                {saveCreds.isPending ? 'Salvando...' : 'Salvar e conectar'}
              </Button>
              {cfg?.configured ? (
                <Button type="button" variant="ghost" onClick={() => setEditingCreds(false)}>
                  Cancelar
                </Button>
              ) : null}
            </div>
          </form>
        )}

        {cfg?.webhookUrl ? (
          <div className="space-y-3 rounded-2xl border border-border bg-muted p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-medium text-foreground">
                <ShieldCheck className="h-4 w-4 text-[var(--text-accent)]" />
                Webhook & Assinatura HMAC
              </div>
              <Badge variant={cfg.hasWebhookSigningSecret ? 'success' : 'warning'}>
                {cfg.hasWebhookSigningSecret ? 'Assinatura HMAC ativa' : 'Webhooks pausados'}
              </Badge>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl bg-black/35 px-3 py-2">
              <code className="truncate text-[11px] text-[var(--Upside-text-secondary)]">
                {cfg.webhookUrl}
              </code>
              <Button variant="secondary"
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(cfg.webhookUrl!);
                  setCopiedWebhook(true);
                  setTimeout(() => setCopiedWebhook(false), 2000);
                }}
              >
                {copiedWebhook ? (
                  <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </Button>
            </div>

            <form onSubmit={handleSaveSigningSecret} className="flex flex-wrap items-end gap-2">
              <div className="min-w-[200px] flex-1">
                <FormInput
                  label="Signing Secret do Webhook (X-Pluggy-Signature)"
                  type="password"
                  placeholder={cfg.hasWebhookSigningSecret ? '•••••••• (já configurada)' : 'whsec_...'}
                  value={signingSecretInput}
                  onChange={(e) => setSigningSecretInput(e.target.value)}
                />
              </div>
              <Button variant="secondary" type="submit" disabled={saveWebhookSecret.isPending}>
                {saveWebhookSecret.isPending ? 'Salvando...' : 'Salvar secret'}
              </Button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
              <span className="text-[11px] text-[var(--Upside-text-muted)]">
                {cfg.webhookSigningSource === 'env_dev'
                  ? 'Secret carregada do .env (dev local).'
                  : 'Quando ativo, novos bancos chegam direto pelo webhook assinado deste espaço.'}
              </span>
              <Button variant="secondary"
                type="button"
                onClick={() => void handleRegisterWebhook()}
                disabled={registerWebhook.isPending}
              >
                {registerWebhook.isPending ? 'Registrando...' : 'Registrar webhook'}
              </Button>
            </div>

            {(cfg.webhookEvents?.length ?? 0) > 0 ? (
              <div className="border-t border-border pt-2.5">
                <div className="mb-1.5 text-[11px] font-medium text-[var(--Upside-text-secondary)]">
                  Últimos eventos recebidos
                </div>
                <div className="max-h-28 space-y-1 overflow-y-auto text-[11px]">
                  {cfg.webhookEvents.slice(0, 6).map((ev) => (
                    <div
                      key={ev.id}
                      className="flex items-center justify-between gap-2 text-[var(--Upside-text-muted)]"
                    >
                      <span className="truncate">
                        <code className="text-foreground">{ev.event}</code>
                        {ev.itemId ? ` · ${ev.itemId.slice(0, 8)}...` : ''}
                        {ev.verified ? ' · HMAC ✓' : ''}
                      </span>
                      <span className="shrink-0">
                        {new Date(ev.receivedAt).toLocaleTimeString('pt-BR')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {statusBanner ? (
          <p className="rounded-xl border border-[#2BD97C]/30 bg-[#2BD97C]/10 px-3 py-2 text-xs text-[var(--status-success)]">
            {statusBanner}
          </p>
        ) : null}
        {infoBanner ? (
          <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
            {infoBanner}
          </p>
        ) : null}
        {connError ? <p className="text-xs text-[#FF5468]">{connError}</p> : null}
      </Card>

      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Bancos conectados neste espaço</h2>
          {cfg?.configured ? (
            <div className="flex flex-wrap items-center gap-2">
              <PluggyConnectButton
                label="Conectar banco"
                variant="default"
                onConnected={(res) =>
                  setStatusBanner(
                    `Banco conectado: ${res.accountsSynced} conta(s) e ${res.transactionsImported} transação(ões) importadas.`,
                  )
                }
                onError={(msg) => setConnError(msg)}
              />
              <Button variant="secondary"
                type="button"
                onClick={() => void handleDiscoverItems()}
                disabled={discoverItems.isPending}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {discoverItems.isPending ? 'Buscando...' : 'Puxar todos da Pluggy'}
              </Button>
              {(cfg.connections?.length ?? 0) > 0 ? (
                <Button variant="secondary"
                  type="button"
                  onClick={() => void handleSyncAll()}
                  disabled={syncAll.isPending}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Sincronizar todos
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="space-y-2">
          {(cfg?.connections ?? []).length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border p-5 text-center text-xs text-[var(--Upside-text-muted)]">
              Nenhuma instituição conectada neste espaço ainda.
              {cfg?.configured
                ? ' Clique em "Conectar banco" acima para abrir o Pluggy Connect sem precisar copiar nenhum ID.'
                : ' Salve suas credenciais da Pluggy ao lado para começar.'}
            </div>
          ) : (
            (cfg?.connections ?? []).map((conn) => (
              <div
                key={conn.id}
                className="space-y-2.5 rounded-2xl border border-border bg-muted p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <InstitutionLogo
                      name={conn.institutionName}
                      logoUrl={conn.institutionLogo}
                      color={conn.accounts?.[0]?.color}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-semibold text-foreground">
                          {conn.institutionName} · …{conn.externalItemId.slice(-6)}
                        </span>
                        <Badge variant={conn.status === 'connected' ? 'success' : 'warning'}>
                          {conn.status === 'needs_review' ? 'Possível duplicata · importação pausada' : conn.status === 'login_error' ? 'Requer login' : conn.status === 'connected' ? 'Conectado' : 'Desatualizado'}
                        </Badge>
                      </div>
                      <div className="text-[var(--Upside-text-muted)]">
                        {conn.lastSyncedAt
                          ? `Última sincronização: ${new Date(conn.lastSyncedAt).toLocaleString('pt-BR')}`
                          : 'Aguardando sincronização'}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {conn.status === 'needs_review' && conn.lastError?.length === 64 && (
                      <Button variant="secondary" type="button" disabled={keepSeparate.isPending} onClick={() => {
                        if (window.confirm('Confirme apenas se verificou no banco que a conta desta conexão é diferente. Importar separadamente?')) {
                          keepSeparate.mutate({ connectionId: conn.id, key: conn.lastError! });
                        }
                      }}>Manter separada</Button>
                    )}
                    {conn.status === 'login_error' ? (
                      <PluggyConnectButton
                        itemId={conn.externalItemId}
                        label="Reconectar"
                        variant="secondary"
                        onConnected={() => setStatusBanner(`${conn.institutionName} reconectado.`)}
                      />
                    ) : null}
                    <Button variant="secondary"
                      type="button"
                      title="Solicitar atualização no Pluggy e sincronizar"
                      onClick={() =>
                        syncConn.mutate({
                          connectionId: conn.id,
                          force: true,
                          refreshAtPluggy: true,
                        })
                      }
                      disabled={syncConn.isPending}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Sincronizar
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      title="Desconectar"
                      onClick={() =>
                        setDisconnectTarget({
                          id: conn.id,
                          institutionName: conn.institutionName,
                        })
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>

                {conn.accounts && conn.accounts.length > 0 ? (
                  <div className="divide-y divide-white/[0.06] border-t border-border pt-2">
                    {conn.accounts.map((acc) => (
                      <div
                        key={acc.id}
                        className="flex items-center justify-between py-1 text-[11px]"
                      >
                        <span className="truncate text-[var(--Upside-text-secondary)]">
                          {acc.name}{' '}
                          <span className="text-[var(--Upside-text-muted)]">({acc.type})</span>
                        </span>
                        <span className="font-semibold text-foreground tabular-nums">
                          {formatMoney(acc.balanceMinor, acc.currency as Currency)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ))
          )}
        </div>

        {cfg?.configured ? (
          <details className="rounded-2xl border border-border bg-muted p-3 text-xs">
            <summary className="cursor-pointer font-medium text-[var(--Upside-text-muted)] hover:text-foreground">
              Avançado: vincular Item ID manualmente (opcional)
            </summary>
            <form onSubmit={handleAttachItem} className="mt-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <input
                placeholder="Pluggy Item ID"
                value={itemIdInput}
                onChange={(e) => setItemIdInput(e.target.value)}
                className="rounded-xl border border-border bg-muted px-3 py-2 text-xs text-foreground"
                required
              />
              <input
                placeholder="Nome do banco (opcional)"
                value={instNameInput}
                onChange={(e) => setInstNameInput(e.target.value)}
                className="rounded-xl border border-border bg-muted px-3 py-2 text-xs text-foreground"
              />
              <Button type="submit" variant="secondary" disabled={attachItem.isPending}>
                Vincular
              </Button>
            </form>
          </details>
        ) : null}
      </Card>

      {disconnectTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setDisconnectTarget(null)}
        >
          <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <Card className="p-5 sm:p-6 space-y-4 bg-card">
              <h3 className="text-lg font-semibold text-foreground">
                Desconectar {disconnectTarget.institutionName}?
              </h3>
              <p className="text-xs leading-relaxed text-[var(--Upside-text-secondary)]">
                Escolha se deseja apenas encerrar a conexão automática com a Pluggy ou também remover
                as contas e transações já importadas por este banco.
              </p>
              <div className="flex flex-col gap-2 pt-1">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={disconnectConn.isPending}
                  onClick={async () => {
                    await disconnectConn.mutateAsync({
                      connectionId: disconnectTarget.id,
                      deleteData: false,
                    });
                    setDisconnectTarget(null);
                    setStatusBanner(
                      `${disconnectTarget.institutionName} desconectado (contas e transações mantidas).`,
                    );
                  }}
                >
                  Desconectar e manter contas e transações
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={disconnectConn.isPending}
                  onClick={async () => {
                    const res = await disconnectConn.mutateAsync({
                      connectionId: disconnectTarget.id,
                      deleteData: true,
                    }).catch(() => null);
                    if (!res) { setDisconnectTarget(null); return; }
                    setDisconnectTarget(null);
                    setStatusBanner(
                      `${disconnectTarget.institutionName} desconectado e ${res.deletedAccountsCount} conta(s) + transações removidas.`,
                    );
                  }}
                >
                  Desconectar e apagar contas e transações
                </Button>
                <Button type="button" variant="ghost" onClick={() => setDisconnectTarget(null)}>
                  Cancelar
                </Button>
              </div>
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}
