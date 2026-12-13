import { randomUUID, timingSafeEqual } from 'node:crypto';
import { decryptSecret } from '@stater/core/crypto';
import { bankConnection, member, pluggyCredential } from '@stater/db';
import { verifyPluggyWebhookSignature } from '@stater/integrations';
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { auth } from './auth';
import { getDb } from './db';
import { env, trustedOriginsList } from './env';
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

function safeTokenEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

const SYNC_WEBHOOK_EVENTS = new Set([
  'item/created',
  'item/updated',
  'transactions/created',
  'transactions/updated',
]);

app.post('/api/webhooks/pluggy/:userId', async (c) => {
  const userId = c.req.param('userId');
  const providedSecret = c.req.query('secret') ?? c.req.header('x-webhook-secret');
  const sigHeader = c.req.header('x-pluggy-signature');
  const rawBody = await c.req.text();
  const db = getDb();

  const [cred] = await db
    .select()
    .from(pluggyCredential)
    .where(eq(pluggyCredential.userId, userId))
    .limit(1);

  if (!cred) {
    return c.json({ ok: false, error: 'Invalid webhook configuration' }, 401);
  }

  if (cred.encryptedWebhookSigningSecret) {
    const signingSecret = decryptSecret(
      cred.encryptedWebhookSigningSecret,
      env.APP_ENCRYPTION_KEY,
    );
    if (sigHeader) {
      if (!verifyPluggyWebhookSignature(rawBody, sigHeader, signingSecret)) {
        return c.json({ ok: false, error: 'Invalid X-Pluggy-Signature' }, 401);
      }
    } else if (!providedSecret || !safeTokenEqual(providedSecret, cred.webhookSecret)) {
      return c.json({ ok: false, error: 'Missing or invalid webhook signature' }, 401);
    }
  } else if (!providedSecret || !safeTokenEqual(providedSecret, cred.webhookSecret)) {
    return c.json({ ok: false, error: 'Invalid webhook secret' }, 401);
  }

  let payload: {
    event?: string;
    itemId?: string;
    id?: string;
    clientUserId?: string;
    data?: { itemId?: string };
  } = {};
  try {
    payload = (rawBody ? JSON.parse(rawBody) : {}) as typeof payload;
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON payload' }, 400);
  }

  const itemId = payload.itemId ?? payload.data?.itemId ?? payload.id;
  if (!itemId) {
    return c.json({ ok: true, ignored: true });
  }

  let connections = await db
    .select()
    .from(bankConnection)
    .where(
      and(
        eq(bankConnection.userId, userId),
        eq(bankConnection.provider, 'pluggy'),
        eq(bankConnection.externalItemId, itemId),
      ),
    );

  // Auto-discover items sent via Pluggy Connect or Meu Pluggy webhooks without manual Item ID input
  if (connections.length === 0 && payload.event && SYNC_WEBHOOK_EVENTS.has(payload.event)) {
    let targetSpaceId: string | null = null;

    if (payload.clientUserId?.startsWith(`${userId}:`)) {
      const candidateSpaceId = payload.clientUserId.slice(userId.length + 1);
      if (candidateSpaceId) {
        const [mem] = await db
          .select({ organizationId: member.organizationId })
          .from(member)
          .where(and(eq(member.userId, userId), eq(member.organizationId, candidateSpaceId)))
          .limit(1);
        if (mem) targetSpaceId = mem.organizationId;
      }
    }

    if (!targetSpaceId && cred.defaultSpaceId) {
      targetSpaceId = cred.defaultSpaceId;
    }

    if (!targetSpaceId) {
      const [firstMem] = await db
        .select({ organizationId: member.organizationId })
        .from(member)
        .where(eq(member.userId, userId))
        .limit(1);
      targetSpaceId = firstMem?.organizationId ?? null;
    }

    if (targetSpaceId) {
      await db
        .insert(bankConnection)
        .values({
          id: randomUUID(),
          spaceId: targetSpaceId,
          userId,
          provider: 'pluggy',
          externalItemId: itemId,
          institutionName: 'Instituição Pluggy',
          status: 'connected',
        })
        .onConflictDoNothing();

      connections = await db
        .select()
        .from(bankConnection)
        .where(
          and(
            eq(bankConnection.userId, userId),
            eq(bankConnection.provider, 'pluggy'),
            eq(bankConnection.externalItemId, itemId),
          ),
        );
    }
  }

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

  if (payload.event && SYNC_WEBHOOK_EVENTS.has(payload.event)) {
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
