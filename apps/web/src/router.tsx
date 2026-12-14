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
import { AiMcpPage } from './pages/AiMcpPage';
import { ForgotPasswordPage, SignInPage, SignUpPage } from './pages/AuthPages';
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

const privacyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/privacy',
  component: PrivacyPolicyPage,
});

const termsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/terms',
  component: TermsOfServicePage,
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
  privacyRoute,
  termsRoute,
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
