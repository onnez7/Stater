import { IconArrowLeft, IconFileText, IconShieldLock } from '@tabler/icons-react';
import { Link } from '@tanstack/react-router';
import { GlassCard } from '../components/ui/Glass';

export function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-[var(--surface-page)] px-4 py-10 text-[var(--text-primary)]">
      <div className="mx-auto max-w-3xl space-y-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-accent)] hover:underline"
        >
          <IconArrowLeft size={15} />
          Voltar para o Upside
        </Link>

        <GlassCard large className="space-y-4">
          <div className="flex items-center gap-2.5">
            <IconShieldLock size={24} className="text-[var(--text-accent)]" />
            <h1 className="text-2xl font-semibold tracking-tight">Política de Privacidade · Upside</h1>
          </div>
          <p className="text-xs text-[var(--text-muted)]">Última atualização: Dezembro de 2026</p>

          <section className="space-y-2 text-sm text-[var(--text-secondary)]">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">1. Hospedagem Própria e Controle dos Dados</h2>
            <p>
              O Upside é um aplicativo de gestão financeira pessoal e empresarial projetado para operar
              em infraestrutura própria (self-hosted). Todos os lançamentos, contas, cartões, assinaturas
              e carteiras de investimentos ficam armazenados no seu banco de dados PostgreSQL isolado por
              Row-Level Security (RLS) e credenciais externas criptografadas em repouso com AES-256-GCM.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[var(--text-secondary)]">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">2. Integrações Opcionais (Open Finance, Corretoras e E-mail)</h2>
            <p>
              Conexões via Pluggy (Open Finance), Binance, Mercado Bitcoin, carteiras on-chain e Resend
              só são acionadas quando explicitamente configuradas por você. Nunca compartilhamos ou
              vendemos seus dados financeiros a terceiros.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[var(--text-secondary)]">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">3. Biometria, Exclusão e Exportação</h2>
            <p>
              No aplicativo móvel, Face ID / Touch ID / Biometria é processado exclusivamente no enclave
              seguro do dispositivo. Você pode exportar seus dados em CSV ou solicitar a remoção completa
              de conexões e contas a qualquer momento dentro do aplicativo.
            </p>
          </section>
        </GlassCard>
      </div>
    </div>
  );
}

export function TermsOfServicePage() {
  return (
    <div className="min-h-screen bg-[var(--surface-page)] px-4 py-10 text-[var(--text-primary)]">
      <div className="mx-auto max-w-3xl space-y-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-accent)] hover:underline"
        >
          <IconArrowLeft size={15} />
          Voltar para o Upside
        </Link>

        <GlassCard large className="space-y-4">
          <div className="flex items-center gap-2.5">
            <IconFileText size={24} className="text-[var(--text-accent)]" />
            <h1 className="text-2xl font-semibold tracking-tight">Termos de Uso · Upside</h1>
          </div>
          <p className="text-xs text-[var(--text-muted)]">Última atualização: Dezembro de 2026</p>

          <section className="space-y-2 text-sm text-[var(--text-secondary)]">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">1. Finalidade Informativa</h2>
            <p>
              O Upside consolida dados financeiros, cotações, assinaturas e insights de IA para apoiar
              sua organização pessoal e empresarial. O aplicativo não constitui consultoria financeira,
              contábil ou recomendação de compra/venda de ativos.
            </p>
          </section>

          <section className="space-y-2 text-sm text-[var(--text-secondary)]">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">2. Acesso por Convite e Segurança</h2>
            <p>
              O acesso pode ser restrito a usuários convidados pelo administrador da instância. Você é
              responsável por manter suas credenciais, códigos 2FA e chaves de API (Pluggy, exchanges,
              Resend e provedores de IA) em sigilo.
            </p>
          </section>
        </GlassCard>
      </div>
    </div>
  );
}
