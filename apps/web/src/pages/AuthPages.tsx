import { navigateAfterAuth } from '@/lib/desktop-bridge';
import { useTRPC } from '@upside/api-client';
import { useAuthProviders } from '@upside/shared-hooks';
import {
  IconCheck,
  IconEye,
  IconEyeOff,
  IconKey,
  IconShieldCheck,
  IconSparkles,
} from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { Logo } from '../components/ui/BrandLogo';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { authClient } from '../lib/auth-client';

import { Field, FieldLabel } from '../components/ui/field';
import { Card, CardContent } from '../components/ui/card';

function PasswordInput({
  id,
  label,
  value,
  onChange,
  placeholder = '••••••••',
  required = true,
  minLength,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  required?: boolean;
  minLength?: number;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <Field className="gap-2">
      <FieldLabel htmlFor={id} className="block text-xs font-medium text-[var(--text-secondary)]">
        {label}
      </FieldLabel>
      <div className="relative">
        <Input
          id={id}
          type={visible ? 'text' : 'password'}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={required}
          minLength={minLength}
          className="pr-10"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
        >
          {visible ? <IconEyeOff size={17} stroke={1.75} /> : <IconEye size={17} stroke={1.75} />}
        </button>
      </div>
    </Field>
  );
}

function AuthSplitLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--surface-page)] p-4 md:p-8">
      <Card className="w-full max-w-4xl overflow-hidden p-0 shadow-lg">
        <CardContent className="grid grid-cols-1 p-0 md:grid-cols-2">
        {/* Left: Form */}
        <div className="flex min-w-0 flex-col justify-between p-6 sm:p-8 lg:p-10">
          <div className="space-y-6">
            <Logo className="h-7" />
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                {title}
              </h1>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">{subtitle}</p>
            </div>
            {children}
          </div>

          <p className="mt-8 text-center text-xs text-[var(--text-muted)]">
            Ao continuar, você concorda com os{' '}
            <Link to="/terms" className="text-[var(--text-accent)] hover:underline">
              Termos de Uso
            </Link>{' '}
            e a{' '}
            <Link to="/privacy" className="text-[var(--text-accent)] hover:underline">
              Política de Privacidade
            </Link>
            .
          </p>
        </div>

        {/* Right: Upside Brand Showcase Panel */}
        <div className="upside-aurora relative hidden flex-col justify-between border-l border-[var(--border-subtle)] bg-[#0A0A0C] p-10 text-white md:flex">
          <div className="flex items-center justify-between">
            <Badge className="border border-white/15 bg-white/10 text-white">
              Self-hosted · Privado
            </Badge>
            <span className="h-2.5 w-2.5 rounded-full bg-[#C8FF00] shadow-[0_0_12px_#C8FF00]" />
          </div>

          <div className="space-y-4">
            <h2 className="text-3xl font-semibold leading-tight tracking-tight">
              Suas finanças, contas e investimentos em um só lugar.
            </h2>
            <p className="text-sm leading-relaxed text-white/70">
              Open Finance independente por perfil (Pessoal e Empresa), cartões, assinaturas e
              Assistente de IA rodando primeiro no seu servidor.
            </p>
            <ul className="space-y-2 pt-2 text-xs text-white/80">
              <li className="flex items-center gap-2">
                <IconCheck size={15} className="text-[#C8FF00]" />
                Zero vazamento: segredos criptografados em AES-256-GCM
              </li>
              <li className="flex items-center gap-2">
                <IconCheck size={15} className="text-[#C8FF00]" />
                WhatsApp Business com reconciliação automática × Pluggy
              </li>
              <li className="flex items-center gap-2">
                <IconCheck size={15} className="text-[#C8FF00]" />
                Passkeys, 2FA e sincronização em tempo real entre dispositivos
              </li>
            </ul>
          </div>

          <p className="text-xs text-white/45">Upside Finance · Privacidade em primeiro lugar</p>
        </div>
      </CardContent>
      </Card>
    </div>
  );
}

export function SignInPage() {
  const { data: providers } = useAuthProviders();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [backup, setBackup] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [needsTwoFactor, setNeedsTwoFactor] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePasswordSignIn(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await authClient.signIn.email({ email, password });
      if (res.error) {
        setError(res.error.message ?? 'E-mail ou senha inválidos');
        return;
      }
      if ((res.data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) {
        setNeedsTwoFactor(true);
        return;
      }
      navigateAfterAuth('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao entrar');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyTotp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = backup ? await authClient.twoFactor.verifyBackupCode({ code: totpCode })
        : await authClient.twoFactor.verifyTotp({ code: totpCode });
      if (res.error) {
        setError(res.error.message ?? 'Código 2FA inválido');
        return;
      }
      navigateAfterAuth('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao validar 2FA');
    } finally {
      setLoading(false);
    }
  }

  async function handlePasskeySignIn() {
    setError(null);
    setLoading(true);
    try {
      const res = await authClient.signIn.passkey();
      if (res?.error) {
        setError(res.error.message ?? 'Não foi possível autenticar com Passkey');
        return;
      }
      navigateAfterAuth('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Passkey cancelada ou indisponível');
    } finally {
      setLoading(false);
    }
  }

  if (needsTwoFactor) {
    return (
      <AuthSplitLayout
        title="Verificação em 2 etapas"
        subtitle="Digite o código de 6 dígitos do seu autenticador"
      >
        <form onSubmit={handleVerifyTotp} className="space-y-4">
          <div className="flex items-center gap-2 rounded-2xl border border-[#005AFF]/30 bg-[#005AFF]/10 p-3 text-xs text-[var(--text-accent)]">
            <IconShieldCheck size={16} className="shrink-0" />
            Sua conta está protegida com 2FA (TOTP).
          </div>
          <div className="space-y-1.5">
            <label htmlFor="totp-code" className="block text-xs font-medium text-[var(--text-secondary)]">
              {backup ? 'Código de recuperação' : 'Código TOTP'}
            </label>
            <Input
              id="totp-code"
              placeholder={backup ? 'Código de uso único' : '000000'}
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              maxLength={backup ? 64 : 6}
              required
            />
          </div>
          <Button variant="outline" type="button" onClick={() => { setBackup(!backup); setTotpCode(''); }}>
            {backup ? 'Usar autenticador' : 'Usar código de recuperação'}
          </Button>
          {error ? <p className="text-xs text-[var(--status-error)]">{error}</p> : null}
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? 'Validando...' : 'Confirmar código'}
          </Button>
        </form>
      </AuthSplitLayout>
    );
  }

  return (
    <AuthSplitLayout
      title="Entrar no Upside"
      subtitle="Acesse seus espaços financeiros ou o painel administrativo"
    >
      <form onSubmit={handlePasswordSignIn} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="signin-email" className="block text-xs font-medium text-[var(--text-secondary)]">
            E-mail
          </label>
          <Input
            id="signin-email"
            type="email"
            placeholder="voce@dominio.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <PasswordInput
          id="signin-password"
          label="Senha"
          value={password}
          onChange={setPassword}
        />

        <div className="flex justify-end">
          <Link
            to="/forgot-password"
            className="text-xs text-[var(--text-accent)] hover:underline"
          >
            Esqueceu a senha?
          </Link>
        </div>

        {error ? <p className="text-xs text-[var(--status-error)]">{error}</p> : null}

        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? 'Entrando...' : 'Entrar'}
        </Button>
      </form>

      <div className="my-5 flex items-center gap-3">
        <div className="h-px flex-1 bg-[var(--border-subtle)]" />
        <span className="text-[11px] uppercase tracking-wider text-[var(--text-muted)]">ou</span>
        <div className="h-px flex-1 bg-[var(--border-subtle)]" />
      </div>

      <div className="space-y-2.5">
        <Button
          type="button"
          variant="secondary"
          className="w-full"
          onClick={handlePasskeySignIn}
          disabled={loading}
        >
          <IconKey size={16} className="mr-2" />
          Entrar com chave de acesso
        </Button>

        {providers?.google && (
          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => void authClient.signIn.social({ provider: 'google' })}
          >
            Continuar com Google
          </Button>
        )}
      </div>

      <p className="mt-5 text-center text-xs text-[var(--text-secondary)]">
        Recebeu um convite privado?{' '}
        <Link to="/sign-up" className="font-medium text-[var(--text-accent)] hover:underline">
          Criar conta com convite
        </Link>
      </p>
    </AuthSplitLayout>
  );
}

export function SignUpPage() {
  const trpc = useTRPC();
  const initialInvite =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('invite') ?? ''
      : '';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState(initialInvite);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inviteCheck = useQuery({
    ...trpc.invites.validate.queryOptions({
      code: inviteCode.trim() || 'INVALID',
      email: email.trim() || undefined,
    }),
    enabled: inviteCode.trim().length >= 4,
  });

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!inviteCode.trim()) {
      setError('Cadastro aberto apenas com código de convite emitido pelo administrador.');
      return;
    }
    setLoading(true);
    try {
      const res = await authClient.signUp.email(
        { name, email, password },
        {
          headers: {
            'x-invite-code': inviteCode.trim(),
          },
        },
      );
      if (res.error) {
        setError(res.error.message ?? 'Não foi possível criar sua conta');
        return;
      }
      navigateAfterAuth('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthSplitLayout
      title="Criar conta no Upside"
      subtitle="Acesso exclusivo por convite privado"
    >
      <form onSubmit={handleSignUp} className="space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="signup-invite" className="block text-xs font-medium text-[var(--text-secondary)]">
              Código de convite
            </label>
            {inviteCheck.data?.valid ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--text-signal)]">
                <IconSparkles size={13} /> Convite válido
              </span>
            ) : inviteCode.trim().length >= 4 && inviteCheck.data && !inviteCheck.data.valid ? (
              <span className="text-[11px] text-[var(--status-error)]">
                {inviteCheck.data.reason}
              </span>
            ) : null}
          </div>
          <Input
            id="signup-invite"
            placeholder="EX: A1B2C3D4E5F6"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value)}
            required
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="signup-name" className="block text-xs font-medium text-[var(--text-secondary)]">
            Nome completo
          </label>
          <Input
            id="signup-name"
            placeholder="Seu nome"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="signup-email" className="block text-xs font-medium text-[var(--text-secondary)]">
            E-mail
          </label>
          <Input
            id="signup-email"
            type="email"
            placeholder="voce@dominio.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <PasswordInput
          id="signup-password"
          label="Senha (mínimo 8 caracteres)"
          value={password}
          onChange={setPassword}
          minLength={8}
        />

        {error ? <p className="text-xs text-[var(--status-error)]">{error}</p> : null}

        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? 'Criando conta...' : 'Criar conta'}
        </Button>
      </form>

      <p className="mt-5 text-center text-xs text-[var(--text-secondary)]">
        Já tem conta?{' '}
        <Link to="/sign-in" className="font-medium text-[var(--text-accent)] hover:underline">
          Entrar
        </Link>
      </p>
    </AuthSplitLayout>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const apiBase = import.meta.env.VITE_API_URL || '';
      const res = await fetch(`${apiBase}/api/auth/request-password-reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          redirectTo: `${window.location.origin}/reset-password`,
        }),
      });
      if (!res.ok) {
        let msg = 'Não foi possível enviar o link de recuperação.';
        try {
          const data = (await res.json()) as { message?: string; error?: string };
          if (data?.message) msg = data.message;
          else if (data?.error) msg = data.error;
        } catch {
          // ignore non-JSON body
        }
        setError(msg);
        return;
      }
      setSent(true);
    } catch {
      setError('Erro de conexão ao solicitar redefinição.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthSplitLayout
      title="Recuperar senha"
      subtitle="Enviaremos um link seguro via Resend para redefinir sua senha"
    >
      {sent ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#C8FF00]/30 bg-[#C8FF00]/10 p-4 text-sm text-[var(--text-primary)]">
            Se existir uma conta com <strong>{email}</strong>, você receberá um e-mail com o link
            para redefinir sua senha.
          </div>
          <Link to="/sign-in" className="block text-center text-sm text-[var(--text-accent)] hover:underline">
            Voltar para o login
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="forgot-email" className="block text-xs font-medium text-[var(--text-secondary)]">
              E-mail cadastrado
            </label>
            <Input
              id="forgot-email"
              type="email"
              placeholder="voce@dominio.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          {error ? <p className="text-xs text-[var(--status-error)]">{error}</p> : null}
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? 'Enviando...' : 'Enviar link de recuperação'}
          </Button>
          <p className="text-center text-xs text-[var(--text-secondary)]">
            <Link to="/sign-in" className="text-[var(--text-accent)] hover:underline">
              Voltar para o login
            </Link>
          </p>
        </form>
      )}
    </AuthSplitLayout>
  );
}

export function ResetPasswordPage() {
  const params =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const token = params?.get('token') ?? '';
  const queryError = params?.get('error') ?? '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(
    queryError ? 'Link de redefinição inválido ou expirado. Solicite um novo.' : null,
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!token) {
      setError('Token de redefinição ausente ou expirado. Solicite um novo link.');
      return;
    }
    if (password.length < 8) {
      setError('A nova senha deve ter pelo menos 8 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setError('As senhas não conferem.');
      return;
    }

    setLoading(true);
    try {
      const res = await authClient.resetPassword({
        newPassword: password,
        token,
      });
      if (res.error) {
        setError(res.error.message ?? 'Não foi possível redefinir a senha.');
        return;
      }
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível redefinir a senha.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthSplitLayout
      title="Criar nova senha"
      subtitle="Defina uma nova senha segura para sua conta Upside"
    >
      {done ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#C8FF00]/30 bg-[#C8FF00]/10 p-4 text-sm text-[var(--text-primary)]">
            Sua senha foi redefinida com sucesso! Agora você já pode entrar na sua conta.
          </div>
          <Link to="/sign-in" className="block text-center text-sm font-medium text-[var(--text-accent)] hover:underline">
            Ir para o login
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <PasswordInput
            id="reset-password"
            label="Nova senha"
            value={password}
            onChange={setPassword}
            minLength={8}
            placeholder="Mínimo 8 caracteres"
          />
          <PasswordInput
            id="reset-confirm-password"
            label="Confirmar nova senha"
            value={confirmPassword}
            onChange={setConfirmPassword}
            minLength={8}
            placeholder="Repita a nova senha"
          />
          {error ? <p className="text-xs text-[var(--status-error)]">{error}</p> : null}
          <Button type="submit" className="w-full" disabled={loading || !token}>
            {loading ? 'Salvando...' : 'Salvar nova senha'}
          </Button>
          <p className="text-center text-xs text-[var(--text-secondary)]">
            <Link to="/forgot-password" className="text-[var(--text-accent)] hover:underline">
              Solicitar novo link
            </Link>
          </p>
        </form>
      )}
    </AuthSplitLayout>
  );
}
