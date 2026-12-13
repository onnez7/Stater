import { bankConnection, pluggyCredential } from '@stater/db';
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { auth } from './auth';
import { getDb } from './db';
import { trustedOriginsList } from './env';
import { syncPluggyConnection } from './lib/pluggy-sync';
import { inviteGuardMiddleware } from './middleware/invite-guard';
import { createRateLimiter } from './middleware/rate-limit';
import { createTRPCContext } from './trpc/init';
import { appRouter } from './trpc/routers/_app';

export const app = new Hono();

app.use(
  '*',
  cors({
    origin: (origin) => {
      if (!origin) return trustedOriginsList[0] ?? '*';
      if (trustedOriginsList.includes(origin)) return origin;
      return '';
    },
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'x-invite-code', 'x-space-id'],
    exposeHeaders: ['Content-Length'],
    credentials: true,
    maxAge: 600,
  }),
);

app.get('/health', (c) =>
  c.json({
    ok: true,
    service: 'stater-api',
    timestamp: new Date().toISOString(),
  }),
);

app.post('/api/webhooks/pluggy/:userId', async (c) => {
  const userId = c.req.param('userId');
  const providedSecret = c.req.query('secret') ?? c.req.header('x-webhook-secret');
  const db = getDb();

  const [cred] = await db
    .select()
    .from(pluggyCredential)
    .where(eq(pluggyCredential.userId, userId))
    .limit(1);

  if (!cred || !providedSecret || providedSecret !== cred.webhookSecret) {
    return c.json({ ok: false, error: 'Invalid webhook secret' }, 401);
  }

  let payload: { event?: string; itemId?: string; id?: string } = {};
  try {
    payload = (await c.req.json()) as { event?: string; itemId?: string; id?: string };
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON payload' }, 400);
  }

  const itemId = payload.itemId ?? payload.id;
  if (!itemId) {
    return c.json({ ok: true, ignored: true });
  }

  const connections = await db
    .select()
    .from(bankConnection)
    .where(
      and(
        eq(bankConnection.userId, userId),
        eq(bankConnection.provider, 'pluggy'),
        eq(bankConnection.externalItemId, itemId),
      ),
    );

  if (payload.event === 'item/error' || payload.event === 'item/login_error') {
    for (const conn of connections) {
      await db
        .update(bankConnection)
        .set({
          status: 'login_error',
          lastError: `Evento Pluggy: ${payload.event}`,
          updatedAt: new Date(),
        })
        .where(eq(bankConnection.id, conn.id));
    }
    return c.json({ ok: true, handled: payload.event, connections: connections.length });
  }

  if (payload.event === 'item/updated' || payload.event === 'transactions/created') {
    for (const conn of connections) {
      try {
        await syncPluggyConnection(db, { connectionId: conn.id, force: true });
      } catch (err) {
        console.error(`[pluggy-webhook] failed syncing ${conn.id}:`, err);
      }
    }
  }

  return c.json({ ok: true, event: payload.event ?? 'unknown', connections: connections.length });
});

const authLimiter = createRateLimiter({ windowMs: 60_000, max: 60 });
app.use('/api/auth/*', authLimiter);
app.post('/api/auth/sign-up/email', inviteGuardMiddleware);
app.all('/api/auth/*', (c) => auth.handler(c.req.raw));

app.all('/api/trpc/*', (c) =>
  fetchRequestHandler({
    endpoint: '/api/trpc',
    req: c.req.raw,
    router: appRouter,
    createContext: () => createTRPCContext({ req: c.req.raw }),
  }),
);
