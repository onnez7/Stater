import {
  Outlet,
  createHashHistory,
  createRootRoute,
  createRoute,
  createRouter,
  redirect,
} from '@tanstack/react-router';
import { DesktopTitleBar } from './components/layout/DesktopTitleBar';
import { AppShell } from './components/layout/AppShell';
import { authClient } from './lib/auth-client';
import { AccountsPage } from './pages/AccountsPage';
import { AdminPage } from './pages/AdminPage';
import { AiMcpPage } from './pages/AiMcpPage';
import {
  ForgotPasswordPage,
  ResetPasswordPage,
  SignInPage,
  SignUpPage,
} from './pages/AuthPages';
import { BillsCalendarPage } from './pages/BillsCalendarPage';
import { BudgetsGoalsPage } from './pages/BudgetsGoalsPage';
import { CardsPage } from './pages/CardsPage';
import { InvestmentsPage } from './pages/InvestmentsPage';
import { PrivacyPolicyPage, TermsOfServicePage } from './pages/LegalPages';
import { OverviewPage } from './pages/OverviewPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { SubscriptionsPage } from './pages/SubscriptionsPage';
import { TransactionsPage } from './pages/TransactionsPage';

import { trpcClient, queryClient } from './lib/api';

async function requireRole(admin: boolean) {
  await requireSession();
  const me = await trpcClient.me.get.query();
  if (me.user.isAdmin !== admin) {
    queryClient.clear();
    throw redirect({ to: admin ? '/' : '/admin' });
  }
}

let lastConfirmedSessionAt = 0;

function isTransientAuthError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const status = (error as { status?: number }).status;
  if (typeof status === 'number') {
    if (status === 401 || status === 403) return false;
    if (status === 429 || status >= 500 || status === 0) return true;
  }
  const code = (error as { code?: string }).code;
  if (code === 'RATE_LIMITED' || code === 'FETCH_ERROR' || code === 'NETWORK_ERROR') {
    return true;
  }
  return true;
}

async function fetchSessionOnce() {
  try {
    const res = await authClient.getSession();
    return { res, thrown: null as unknown };
  } catch (err) {
    return { res: null, thrown: err };
  }
}

async function requireSession() {
  let { res, thrown } = await fetchSessionOnce();

  const transientFirst = thrown !== null || (res?.error && isTransientAuthError(res.error));
  if (transientFirst) {
    await new Promise((r) => setTimeout(r, 300));
    ({ res, thrown } = await fetchSessionOnce());
  }

  if (res?.data?.user) {
    lastConfirmedSessionAt = Date.now();
    return;
  }

  const stillTransient = thrown !== null || (res?.error && isTransientAuthError(res.error));
  if (stillTransient && lastConfirmedSessionAt > 0 && Date.now() - lastConfirmedSessionAt < 1000 * 60 * 30) {
    // Falha passageira de rede/proxy/429/5xx: mantém o usuário autenticado sem expulsar
    return;
  }

  lastConfirmedSessionAt = 0;
  throw redirect({ to: '/sign-in' });
}

const rootRoute = createRootRoute({
  component: () => <Outlet />,
});

const signInRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-in',
  component: () => <><DesktopTitleBar /><SignInPage /></>,
});

const signUpRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/sign-up',
  component: () => <><DesktopTitleBar /><SignUpPage /></>,
});

const forgotPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/forgot-password',
  component: () => <><DesktopTitleBar /><ForgotPasswordPage /></>,
});

const resetPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reset-password',
  component: () => <><DesktopTitleBar /><ResetPasswordPage /></>,
});

const privacyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/privacy',
  component: () => <><DesktopTitleBar /><PrivacyPolicyPage /></>,
});

const termsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/terms',
  component: () => <><DesktopTitleBar /><TermsOfServicePage /></>,
});

const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/admin',
  beforeLoad: () => requireRole(true),
  component: AdminPage,
});

const protectedLayoutRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'protected',
  beforeLoad: () => requireRole(false),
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
  component: SubscriptionsPage,
});

const investmentsRoute = createRoute({
  getParentRoute: () => protectedLayoutRoute,
  path: '/investments',
  component: InvestmentsPage,
});

const budgetsRoute = createRoute({
  getParentRoute: () => protectedLayoutRoute,
  path: '/budgets',
  component: BudgetsGoalsPage,
});

const aiRoute = createRoute({
  getParentRoute: () => protectedLayoutRoute,
  path: '/ai',
  component: AiMcpPage,
});

const reportsRoute = createRoute({
  getParentRoute: () => protectedLayoutRoute,
  path: '/reports',
  component: ReportsPage,
});

const routeTree = rootRoute.addChildren([
  signInRoute,
  signUpRoute,
  forgotPasswordRoute,
  resetPasswordRoute,
  privacyRoute,
  termsRoute,
  adminRoute,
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
  history: window.location.protocol==='file:' ? createHashHistory() : undefined,
  defaultPreload: 'intent',
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
