import { createTRPCRouter } from '../init';
import { accountsRouter } from './accounts';
import { auditRouter } from './audit';
import { billsRouter } from './bills';
import { budgetsRouter } from './budgets';
import { calendarRouter } from './calendar';
import { cardsRouter } from './cards';
import { categoriesRouter } from './categories';
import { fxRouter } from './fx';
import { healthRouter } from './health';
import { investmentsRouter } from './investments';
import { invitesRouter } from './invites';
import { aiRouter } from './ai';
import { reportsRouter } from './reports';
import { meRouter } from './me';
import { notificationsRouter } from './notifications';
import { overviewRouter } from './overview';
import { pluggyRouter } from './pluggy';
import { rulesRouter } from './rules';
import { spacesRouter } from './spaces';
import { subscriptionsRouter } from './subscriptions';
import { tagsRouter } from './tags';
import { transactionsRouter } from './transactions';

export const appRouter = createTRPCRouter({
  health: healthRouter,
  me: meRouter,
  spaces: spacesRouter,
  invites: invitesRouter,
  audit: auditRouter,
  accounts: accountsRouter,
  categories: categoriesRouter,
  tags: tagsRouter,
  transactions: transactionsRouter,
  rules: rulesRouter,
  fx: fxRouter,
  overview: overviewRouter,
  cards: cardsRouter,
  bills: billsRouter,
  calendar: calendarRouter,
  pluggy: pluggyRouter,
  notifications: notificationsRouter,
  subscriptions: subscriptionsRouter,
  investments: investmentsRouter,
  budgets: budgetsRouter,
  ai: aiRouter,
  reports: reportsRouter,
});

export type AppRouter = typeof appRouter;
