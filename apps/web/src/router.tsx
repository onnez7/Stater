import {
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
} from '@tanstack/react-router';
import { AppShell } from './components/layout/AppShell';
import { authClient } from './lib/auth-client';
import { AccountsPage } from './pages/AccountsPage';
import { ForgotPasswordPage, SignInPage, SignUpPage } from './pages/AuthPages';
import { BillsCalendarPage } from './pages/BillsCalendarPage';
import { CardsPage } from './pages/CardsPage';
import { ModulePlaceholderPage } from './pages/ModulePlaceholderPage';
import { OverviewPage } from './pages/OverviewPage';
import { SettingsPage } from './pages/SettingsPage';
import { TransactionsPage } from './pages/TransactionsPage';

async function requireSession() {
  const session = await authClient.getSession();
  if (!session.data?.user) {
    throw redirect({ to: '/sign-in' });
  }
}

const rootRoute = createRootRoute({
  component: () => <Outlet />,
});

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-in',
  component: SignInPage,
});

const signUpRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-up',
  component: SignUpPage,
});

const forgotPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/forgot-password',
  component: ForgotPasswordPage,
});

const protectedLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'protected',
  beforeLoad: requireSession,
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
});

const indexRoute = createRoute({
  getParentRoute: () => protectedLayoutRoute,
  path: '/',
  component: OverviewPage,
});

const settingsRoute = createRoute({
  getParentRoute: () => protectedLayoutRoute,
  path: '/settings',
  component: SettingsPage,
});

const transactionsRoute = createRoute({
  getParentRoute: () => protectedLayoutRoute,
  path: '/transactions',
  component: TransactionsPage,
});

const accountsRoute = createRoute({
  getParentRoute: () => protectedLayoutRoute,
  path: '/accounts',
  component: AccountsPage,
});

const cardsRoute = createRoute({
  getParentRoute: () => protectedLayoutRoute,
  path: '/cards',
  component: CardsPage,
});

const billsRoute = createRoute({
  getParentRoute: () => protectedLayoutRoute,
  path: '/bills',
  component: BillsCalendarPage,
});

const subscriptionsRoute = createRoute({
  getParentRoute: () => protectedLayoutRoute,
  path: '/subscriptions',
  component: () => (
    <ModulePlaceholderPage
      title="Assinaturas"
      phase="Fase 3"
      description="Visual de vidro e gradiente da marca com catálogo de mais de 300 serviços e detecção automática."
      highlights={[
        'Logos e cores automáticas (Netflix, Prime Video, Duolingo, Spotify...)',
        'Detecção de cobranças recorrentes vindas da Pluggy',
        'Alertas de aumento de preço e fim de teste grátis',
        'Insights de gasto mensal/anual e economia potencial',
      ]}
    />
  ),
});

const investmentsRoute = createRoute({
  getParentRoute: () => protectedLayoutRoute,
  path: '/investments',
  component: () => (
    <ModulePlaceholderPage
      title="Investimentos & Cripto"
      phase="Fase 4"
      description="Renda fixa, B3, ativos no exterior e corretoras cripto (Binance e Mercado Bitcoin)."
      highlights={[
        'Rentabilidade comparada a CDI, IPCA, Ibovespa e S&P 500',
        'Chaves somente leitura na Binance e Mercado Bitcoin (depois CCXT)',
        'Preço médio, lucro/prejuízo e dividendos',
        'Base para declaração de IR e controle de isenção',
      ]}
    />
  ),
});

const budgetsRoute = createRoute({
  getParentRoute: () => protectedLayoutRoute,
  path: '/budgets',
  component: () => (
    <ModulePlaceholderPage
      title="Orçamentos & Metas"
      phase="Fase 4"
      description="Limites por categoria com rollover, alertas antecipados e metas de reserva."
      highlights={[
        'Método 50/30/20 ou envelopes por categoria',
        'Metas vinculadas a contas com projeção de data',
        'Alertas ao atingir 80% do orçamento',
        'Fluxo de caixa projetado para 30, 60 e 90 dias',
      ]}
    />
  ),
});

const aiRoute = createRoute({
  getParentRoute: () => protectedLayoutRoute,
  path: '/ai',
  component: () => (
    <ModulePlaceholderPage
      title="IA & Servidor MCP"
      phase="Fase 5"
      description="Chat financeiro rodando no Ollama da sua RTX 5060 Ti, com reforço opcional de GPT/Gemini e endpoint MCP."
      highlights={[
        'Consultas em linguagem natural com gráficos no chat',
        'Leitura de faturas/recibos por foto ou PDF e lançamento por voz',
        'Categorização automática em lote no homelab',
        'Servidor MCP com OAuth 2.1 para Claude Desktop, ChatGPT e Cursor',
      ]}
    />
  ),
});

const reportsRoute = createRoute({
  getParentRoute: () => protectedLayoutRoute,
  path: '/reports',
  component: () => (
    <ModulePlaceholderPage
      title="Relatórios & Planejamento"
      phase="Fase 6"
      description="Análises avançadas exclusivas da tela grande: Sankey, tabela dinâmica e cenários."
      highlights={[
        'Diagrama Sankey de entradas e saídas',
        'Comparação Pessoal vs Empresa lado a lado',
        'Simulador de cenários e orçamento anual',
        'Exportação PDF/Excel para o contador',
      ]}
    />
  ),
});

const routeTree = rootRoute.addChildren([
  signInRoute,
  signUpRoute,
  forgotPasswordRoute,
  protectedLayoutRoute.addChildren([
    indexRoute,
    settingsRoute,
    transactionsRoute,
    accountsRoute,
    cardsRoute,
    billsRoute,
    subscriptionsRoute,
    investmentsRoute,
    budgetsRoute,
    aiRoute,
    reportsRoute,
  ]),
]);

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
