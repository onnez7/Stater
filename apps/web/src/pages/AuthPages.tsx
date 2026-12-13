import { useTRPC } from '@stater/api-client';
import { useAuthProviders } from '@stater/shared-hooks';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { KeyRound, ShieldCheck, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { GlassButton, GlassCard, GlassInput, StatusPill } from '../components/ui/Glass';
import { authClient } from '../lib/auth-client';

function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FF6A1A] text-xl font-bold text-white shadow-[0_10px_30px_rgba(255,106,26,0.35)]">
            S
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1 text-sm text-[var(--stater-text-secondary)]">{subtitle}</p>
        </div>
        <GlassCard large>{children}</GlassCard>
      </div>
    </div>
  );
}

export function SignInPage() {
  const { data: providers } = useAuthProviders();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
      window.location.href = '/';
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
      const res = await authClient.twoFactor.verifyTotp({ code: totpCode });
      if (res.error) {
        setError(res.error.message ?? 'Código 2FA inválido');
        return;
      }
      window.location.href = '/';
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
      window.location.href = '/';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Passkey cancelada ou indisponível');
    } finally {
      setLoading(false);
    }
  }

  if (needsTwoFactor) {
    return (
      <AuthLayout
        title="Verificação em 2 etapas"
        subtitle="Digite o código de 6 dígitos do seu app autenticador"
      >
        <form onSubmit={handleVerifyTotp} className="space-y-4">
          <div className="flex items-center gap-2 rounded-2xl border border-[#FF6A1A]/30 bg-[#FF6A1A]/10 p-3 text-xs text-[#FF9B66]">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            Sua conta está protegida com 2FA (TOTP).
          </div>
          <GlassInput
            label="Código TOTP"
            placeholder="000000"
            value={totpCode}
            onChange={(e) => setTotpCode(e.target.value)}
            maxLength={6}
            required
          />
          {error ? <p className="text-xs text-[#FF5468]">{error}</p> : null}
          <GlassButton type="submit" variant="primary" className="w-full" disabled={loading}>
            {loading ? 'Validando...' : 'Confirmar código'}
          </GlassButton>
        </form>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Entrar no Stater"
      subtitle="Seu painel financeiro pessoal e da empresa"
    >
      <form onSubmit={handlePasswordSignIn} className="space-y-3.5">
        <GlassInput
          label="E-mail"
          type="email"
          placeholder="voce@dominio.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <GlassInput
          label="Senha"
          type="password"
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <div className="flex justify-end">
          <Link
            to="/forgot-password"
            className="text-xs text-[var(--stater-text-secondary)] hover:text-white"
          >
            Esqueceu a senha?
          </Link>
        </div>

        {error ? <p className="text-xs text-[#FF5468]">{error}</p> : null}

        <GlassButton type="submit" variant="primary" className="w-full" disabled={loading}>
          {loading ? 'Entrando...' : 'Entrar'}
        </GlassButton>
      </form>

      <div className="my-4 flex items-center gap-3">
        <div className="h-px flex-1 bg-white/10" />
        <span className="text-[11px] uppercase tracking-wider text-[var(--stater-text-muted)]">
          ou
        </span>
        <div className="h-px flex-1 bg-white/10" />
      </div>

      <div className="space-y-2">
        <GlassButton
          type="button"
          variant="secondary"
          className="w-full"
          onClick={handlePasskeySignIn}
          disabled={loading}
        >
          <KeyRound className="h-4 w-4 text-[#FF6A1A]" />
          Entrar com Passkey (Face ID / Touch ID)
        </GlassButton>

        {providers?.apple ? (
          <GlassButton
            type="button"
            variant="secondary"
            className="w-full"
            onClick={() => authClient.signIn.social({ provider: 'apple', callbackURL: '/' })}
          >
            Continuar com Apple
          </GlassButton>
        ) : null}

        {providers?.google ? (
          <GlassButton
            type="button"
            variant="secondary"
            className="w-full"
            onClick={() => authClient.signIn.social({ provider: 'google', callbackURL: '/' })}
          >
            Continuar com Google
          </GlassButton>
        ) : null}
      </div>

      <p className="mt-5 text-center text-xs text-[var(--stater-text-secondary)]">
        Ainda não tem conta?{' '}
        <Link to="/sign-up" className="font-medium text-[#FF8E52] hover:underline">
          Criar conta
        </Link>
      </p>
    </AuthLayout>
  );
}

export function SignUpPage() {
  const trpc = useTRPC();
  const { data: providers } = useAuthProviders();
  const searchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const initialInvite = searchParams?.get('invite') ?? '';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState(initialInvite);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inviteCheck = useQuery({
    ...trpc.invites.validate.queryOptions({ code: inviteCode, email: email || undefined }),
    enabled: inviteCode.trim().length >= 4,
  });

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await authClient.signUp.email(
        {
          name,
          email,
          password,
        },
        inviteCode.trim()
          ? {
              headers: {
                'x-invite-code': inviteCode.trim(),
              },
            }
          : undefined,
      );

      if (res.error) {
        setError(res.error.message ?? 'Não foi possível criar a conta');
        return;
      }
      window.location.href = '/';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout
      title="Criar conta no Stater"
      subtitle="Seu espaço Pessoal já nasce pronto automaticamente"
    >
      {providers?.inviteOnly ? (
        <div className="mb-4 flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs">
          <span className="flex items-center gap-1.5 text-[var(--stater-text-secondary)]">
            <Sparkles className="h-3.5 w-3.5 text-[#FF6A1A]" />
            Acesso privado por convite
          </span>
          <StatusPill tone={inviteCheck.data?.valid ? 'success' : 'accent'}>
            {inviteCheck.data?.valid ? 'Convite válido' : 'Informe o código'}
          </StatusPill>
        </div>
      ) : null}

      <form onSubmit={handleSignUp} className="space-y-3.5">
        <GlassInput
          label="Seu nome"
          placeholder="Ex.: Roni"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <GlassInput
          label="E-mail"
          type="email"
          placeholder="voce@dominio.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <GlassInput
          label="Senha (mínimo 8 caracteres)"
          type="password"
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={8}
          required
        />
        {(providers?.inviteOnly || inviteCode) ? (
          <GlassInput
            label="Código de convite"
            placeholder="Ex.: A1B2C3D4E5F6"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
            error={
              inviteCode.trim().length >= 4 && inviteCheck.data && !inviteCheck.data.valid
                ? inviteCheck.data.reason
                : undefined
            }
          />
        ) : null}

        {error ? <p className="text-xs text-[#FF5468]">{error}</p> : null}

        <GlassButton type="submit" variant="primary" className="w-full" disabled={loading}>
          {loading ? 'Criando conta...' : 'Criar conta e entrar'}
        </GlassButton>
      </form>

      <p className="mt-5 text-center text-xs text-[var(--stater-text-secondary)]">
        Já tem conta?{' '}
        <Link to="/sign-in" className="font-medium text-[#FF8E52] hover:underline">
          Entrar
        </Link>
      </p>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await authClient.requestPasswordReset({
      email,
      redirectTo: `${window.location.origin}/sign-in`,
    });
    if (res.error) {
      setError(res.error.message ?? 'Erro ao solicitar redefinição');
      return;
    }
    setSent(true);
  }

  return (
    <AuthLayout
      title="Recuperar senha"
      subtitle="Enviaremos um link de redefinição para o seu e-mail"
    >
      {sent ? (
        <div className="space-y-4 text-center">
          <p className="text-sm text-[var(--stater-text-secondary)]">
            Se o e-mail existir, você receberá as instruções em instantes.
          </p>
          <Link to="/sign-in" className="inline-block text-sm font-medium text-[#FF8E52]">
            Voltar para o login
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <GlassInput
            label="E-mail da conta"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          {error ? <p className="text-xs text-[#FF5468]">{error}</p> : null}
          <GlassButton type="submit" variant="primary" className="w-full">
            Enviar link de recuperação
          </GlassButton>
          <p className="text-center text-xs">
            <Link to="/sign-in" className="text-[var(--stater-text-secondary)] hover:text-white">
              Voltar
            </Link>
          </p>
        </form>
      )}
    </AuthLayout>
  );
}
