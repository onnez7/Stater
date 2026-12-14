import { randomUUID, timingSafeEqual } from 'node:crypto';
import {
  bankConnection,
  member,
  pluggyCredential,
  pluggyWebhookEvent,
} from '@stater/db';
import { verifyPluggyWebhookSignature } from '@stater/integrations';
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { and, asc, eq } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { auth } from './auth';
import { getDb } from './db';
import { isOriginAllowed, trustedOriginsList } from './env';
import { resolvePluggyCredentials } from './lib/pluggy-credentials';
import { syncPluggyConnection } from './lib/pluggy-sync';
import { syncBus } from './lib/sync-bus';
import { inviteGuardMiddleware } from './middleware/invite-guard';
import { createRateLimiter } from './middleware/rate-limit';
import { createTRPCContext } from './trpc/init';
import { appRouter } from './trpc/routers/_app';
import { registerMcpRoutes } from './lib/mcp-server';

export const app = new Hono();

app.use(
  '*',
  cors({
    origin: (origin) => {
      if (!origin) return trustedOriginsList[0] ?? '*';
      if (isOriginAllowed(origin)) return origin;
      return '';
    },
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: [
      'Content-Type',
      'Authorization',
      'x-invite-code',
      'x-space-id',
      'Mcp-Session-Id',
      'MCP-Protocol-Version',
    ],
    exposeHeaders: ['Content-Length', 'Mcp-Session-Id'],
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

async function handlePluggyWebhook(c: Context, userIdParam?: string) {
  const providedSecret = c.req.query('secret') ?? c.req.header('x-webhook-secret');
  const sigHeader = c.req.header('x-pluggy-signature');
  const rawBody = await c.req.text();
  const db = getDb();

  let payload: {
    event?: string;
    eventId?: string;
    itemId?: string;
    id?: string;
    clientUserId?: string;
    error?: { code?: string; message?: string };
    data?: { itemId?: string };
  } = {};
  try {
    payload = (rawBody ? JSON.parse(rawBody) : {}) as typeof payload;
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON payload' }, 400);
  }

  const itemId = (payload.itemId ?? payload.data?.itemId ?? payload.id ?? '').trim();

  // Resolve target userId from route param, clientUserId, existing bank connection, or primary member
  let targetUserId = userIdParam ?? null;
  let parsedSpaceFromClientUser: string | null = null;

  if (payload.clientUserId) {
    const colonIdx = payload.clientUserId.indexOf(':');
    const parsedUid = colonIdx > 0 ? payload.clientUserId.slice(0, colonIdx) : payload.clientUserId;
    if (!targetUserId && parsedUid) targetUserId = parsedUid;
    if (colonIdx > 0) {
      parsedSpaceFromClientUser = payload.clientUserId.slice(colonIdx + 1) || null;
    }
  }

  if (!targetUserId && itemId) {
    const [existingConn] = await db
      .select({ userId: bankConnection.userId })
      .from(bankConnection)
      .where(and(eq(bankConnection.provider, 'pluggy'), eq(bankConnection.externalItemId, itemId)))
      .limit(1);
    if (existingConn) targetUserId = existingConn.userId;
  }

  if (!targetUserId) {
    const [firstMember] = await db
      .select({ userId: member.userId })
      .from(member)
      .orderBy(asc(member.createdAt))
      .limit(1);
    targetUserId = firstMember?.userId ?? null;
  }

  if (!targetUserId) {
    return c.json({ ok: false, error: 'No target user resolved for webhook' }, 401);
  }

  const resolved = await resolvePluggyCredentials(db, targetUserId);
  let verifiedByHmac = false;

  if (resolved.webhookSigningSecret) {
    if (sigHeader) {
      if (!verifyPluggyWebhookSignature(rawBody, sigHeader, resolved.webhookSigningSecret)) {
        return c.json({ ok: false, error: 'Invalid X-Pluggy-Signature' }, 401);
      }
      verifiedByHmac = true;
    } else if (
      userIdParam &&
      providedSecret &&
      safeTokenEqual(providedSecret, resolved.webhookSecretToken)
    ) {
      verifiedByHmac = false;
    } else {
      return c.json({ ok: false, error: 'Missing or invalid X-Pluggy-Signature' }, 401);
    }
  } else if (
    !userIdParam ||
    !providedSecret ||
    !safeTokenEqual(providedSecret, resolved.webhookSecretToken)
  ) {
    return c.json({ ok: false, error: 'Invalid webhook secret' }, 401);
  }

  const eventName = payload.event ?? 'unknown';
  let errorMsg: string | null = payload.error?.message ?? null;

  let connections = itemId
    ? await db
        .select()
        .from(bankConnection)
        .where(
          and(
            eq(bankConnection.userId, targetUserId),
            eq(bankConnection.provider, 'pluggy'),
            eq(bankConnection.externalItemId, itemId),
          ),
        )
    : [];

  if (itemId && eventName === 'item/deleted') {
    await db
      .update(bankConnection)
      .set({ status: 'disconnected', updatedAt: new Date() })
      .where(
        and(
          eq(bankConnection.userId, targetUserId),
          eq(bankConnection.provider, 'pluggy'),
          eq(bankConnection.externalItemId, itemId),
        ),
      );
  } else if (itemId && connections.length === 0 && SYNC_WEBHOOK_EVENTS.has(eventName)) {
    let targetSpaceId: string | null = null;

    if (parsedSpaceFromClientUser) {
      const [mem] = await db
        .select({ organizationId: member.organizationId })
        .from(member)
        .where(
          and(
            eq(member.userId, targetUserId),
            eq(member.organizationId, parsedSpaceFromClientUser),
          ),
        )
        .limit(1);
      if (mem) targetSpaceId = mem.organizationId;
    }

    if (!targetSpaceId && resolved.credRow?.defaultSpaceId) {
      targetSpaceId = resolved.credRow.defaultSpaceId;
    }

    if (!targetSpaceId) {
      const [firstMem] = await db
        .select({ organizationId: member.organizationId })
        .from(member)
        .where(eq(member.userId, targetUserId))
        .limit(1);
      targetSpaceId = firstMem?.organizationId ?? null;
    }

    if (targetSpaceId) {
      await db
        .insert(bankConnection)
        .values({
          id: randomUUID(),
          spaceId: targetSpaceId,
          userId: targetUserId,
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
            eq(bankConnection.userId, targetUserId),
            eq(bankConnection.provider, 'pluggy'),
            eq(bankConnection.externalItemId, itemId),
          ),
        );
    }
  }

  if (eventName === 'item/error' || eventName === 'item/login_error') {
    for (const conn of connections) {
      await db
        .update(bankConnection)
        .set({
          status: 'login_error',
          lastError: `Evento Pluggy: ${eventName}`,
          updatedAt: new Date(),
        })
        .where(eq(bankConnection.id, conn.id));
    }
  } else if (SYNC_WEBHOOK_EVENTS.has(eventName)) {
    for (const conn of connections) {
      try {
        await syncPluggyConnection(db, { connectionId: conn.id, force: true });
        syncBus.publish({
          userId: targetUserId,
          spaceId: conn.spaceId,
          source: `pluggy.webhook:${eventName}`,
        });
      } catch (err) {
        errorMsg = err instanceof Error ? err.message : 'Sync failed';
        console.error(`[pluggy-webhook] failed syncing ${conn.id}:`, err);
      }
    }
  }

  await db.insert(pluggyWebhookEvent).values({
    id: randomUUID(),
    userId: targetUserId,
    event: eventName,
    itemId: itemId || null,
    eventId: payload.eventId ?? null,
    verified: verifiedByHmac,
    error: errorMsg,
  });

  return c.json({ ok: true, event: eventName, connections: connections.length });
}

app.post('/api/webhooks/pluggy', (c) => handlePluggyWebhook(c));
app.post('/api/webhooks/pluggy/:userId', (c) => handlePluggyWebhook(c, c.req.param('userId')));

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

async function resolveSyncIdentity(req: Request) {
  let sessionResult: Awaited<ReturnType<typeof auth.api.getSession>> | null = null;
  try {
    sessionResult = await auth.api.getSession({ headers: req.headers });
  } catch {
    sessionResult = null;
  }
  const user = sessionResult?.user ?? null;
  if (!user) return null;

  const db = getDb();
  const memberships = await db
    .select({ organizationId: member.organizationId })
    .from(member)
    .where(eq(member.userId, user.id));

  return {
    userId: user.id,
    spaceIds: memberships.map((m) => m.organizationId),
  };
}

app.get('/api/sync/version', async (c) => {
  const identity = await resolveSyncIdentity(c.req.raw);
  if (!identity) {
    return c.json({ ok: false, error: 'Unauthorized' }, 401);
  }
  const version = syncBus.getVersion(identity.userId, identity.spaceIds);
  c.header('Cache-Control', 'no-store');
  return c.json({
    ok: true,
    version,
    ts: new Date().toISOString(),
  });
});

app.get('/api/sync/events', async (c) => {
  const identity = await resolveSyncIdentity(c.req.raw);
  if (!identity) {
    return c.json({ ok: false, error: 'Unauthorized' }, 401);
  }

  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const safeEnqueue = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true;
          cleanup?.();
        }
      };

      const initialVersion = syncBus.getVersion(identity.userId, identity.spaceIds);
      safeEnqueue(
        `event: connected\ndata: ${JSON.stringify({
          version: initialVersion,
          ts: new Date().toISOString(),
        })}\n\n`,
      );

      const unsubscribe = syncBus.subscribe(identity.userId, identity.spaceIds, (evt) => {
        safeEnqueue(
          `event: sync\ndata: ${JSON.stringify({
            version: evt.version,
            spaceId: evt.spaceId,
            source: evt.source,
            ts: evt.ts,
          })}\n\n`,
        );
      });

      const heartbeat = setInterval(() => {
        safeEnqueue(`: ping ${Date.now()}\n\n`);
      }, 25_000);

      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
      };

      c.req.raw.signal.addEventListener('abort', () => {
        cleanup?.();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
});

registerMcpRoutes(app);
