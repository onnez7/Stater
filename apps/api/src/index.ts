import { createHash, randomUUID } from 'node:crypto';
import {
  user as userTable,
  bankConnection,
  member,
  pluggyCredential,
  pluggyWebhookEvent,
} from '@upside/db';
import { verifyPluggyWebhookSignature } from '@upside/integrations';
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { and, asc, eq } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { cors } from 'hono/cors';
import { auth } from './auth';
import { getDb } from './db';
import { isOriginAllowed } from './env';
import { resolvePluggyCredentials } from './lib/pluggy-credentials';
import { syncPluggyConnection } from './lib/pluggy-sync';
import { syncBus } from './lib/sync-bus';
import { handleWhatsAppVerify, handleWhatsAppWebhook } from './lib/whatsapp-webhook';
import { inviteGuardMiddleware } from './middleware/invite-guard';
import { createRateLimiter } from './middleware/rate-limit';
import { createTRPCContext } from './trpc/init';
import { appRouter } from './trpc/routers/_app';
import { registerMcpRoutes } from './lib/mcp-server';

export const app = new Hono();
app.use('*', secureHeaders({ xFrameOptions: 'DENY', crossOriginResourcePolicy: false }));

app.use(
  '*',
  cors({
    origin: (origin) => {
      if (!origin) return '';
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

// Limpa cookies legados de session_data (gerados quando cookieCache serializava avatar base64 no cookie)
const LEGACY_SESSION_DATA_RE = /^((?:__Secure-|__Host-)?better-auth\.session_data(?:\.\d+)?)=/;
app.use('*', async (c, next) => {
  await next();
  const rawCookie = c.req.header('cookie');
  if (!rawCookie) return;
  const seen = new Set<string>();
  for (const part of rawCookie.split(';')) {
    const match = part.trim().match(LEGACY_SESSION_DATA_RE);
    const cookieName = match?.[1];
    if (!cookieName || seen.has(cookieName)) continue;
    seen.add(cookieName);
    const isSecure = cookieName.startsWith('__Secure-') || cookieName.startsWith('__Host-');
    c.header(
      'Set-Cookie',
      `${cookieName}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax${isSecure ? '; Secure' : ''}`,
      { append: true },
    );
  }
});

app.get('/health', (c) =>
  c.json({
    ok: true,
    service: 'upside-api',
    timestamp: new Date().toISOString(),
  }),
);

const SYNC_WEBHOOK_EVENTS = new Set([
  'item/created',
  'item/updated',
  'transactions/created',
  'transactions/updated',
]);

async function handlePluggyWebhook(c: Context, webhookKeyParam?: string) {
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

  // 1. Resolver o espaco pelo webhookKey (ou fallback por conexao existente / clientUserId)
  let targetSpaceId: string | null = null;
  let targetUserId: string | null = null;

  if (webhookKeyParam) {
    const [cred] = await db
      .select({
        spaceId: pluggyCredential.spaceId,
        updatedByUserId: pluggyCredential.updatedByUserId,
      })
      .from(pluggyCredential)
      .where(eq(pluggyCredential.webhookKey, webhookKeyParam))
      .limit(1);
    if (!cred) return c.json({ ok: false, error: 'Unknown webhook space' }, 401);
    if (cred) {
      targetSpaceId = cred.spaceId;
      targetUserId = cred.updatedByUserId;
    }
  }

  if (!targetSpaceId && payload.clientUserId?.includes(':')) {
    const [uid, sid] = payload.clientUserId.split(':');
    if (uid) targetUserId = uid;
    if (sid) targetSpaceId = sid;
  }

  if (!targetSpaceId && itemId) {
    const [existingConn] = await db
      .select({ spaceId: bankConnection.spaceId, userId: bankConnection.userId })
      .from(bankConnection)
      .where(and(eq(bankConnection.provider, 'pluggy'), eq(bankConnection.externalItemId, itemId)))
      .limit(1);
    if (existingConn) {
      targetSpaceId = existingConn.spaceId;
      targetUserId = existingConn.userId;
    }
  }

  if (!targetSpaceId) {
    return c.json({ ok: false, error: 'Unknown webhook space' }, 401);
  }

  // 2. Verificar X-Pluggy-Signature com o Signing Secret DAQUELE espaco sobre o corpo cru
  const resolved = await resolvePluggyCredentials(db, targetSpaceId);
  if (resolved.webhookSigningSecrets.length === 0) {
    // Sem Signing Secret cadastrado: nao processa webhooks (sincronizacao segue agendada)
    return c.json({ ok: false, error: 'Webhook Signing Secret not configured for space' }, 401);
  }

  if (!verifyPluggyWebhookSignature(rawBody, sigHeader, resolved.webhookSigningSecrets)) {
    return c.json({ ok: false, error: 'Invalid X-Pluggy-Signature' }, 401);
  }

  if (payload.clientUserId?.includes(':') && payload.clientUserId.split(':')[1] !== targetSpaceId) {
    return c.json({ ok: false, error: 'Webhook space mismatch' }, 403);
  }
  if (targetUserId) {
    const [eligible] = await db
      .select({ id: userTable.id })
      .from(userTable)
      .innerJoin(member, eq(member.userId, userTable.id))
      .where(
        and(
          eq(userTable.id, targetUserId),
          eq(member.organizationId, targetSpaceId),
          eq(userTable.role, 'user'),
          eq(userTable.suspended, false),
        ),
      )
      .limit(1);
    if (!eligible) return c.json({ ok: false, error: 'Inactive membership' }, 403);
  }

  if (!targetUserId) {
    const [firstSpaceMember] = await db
      .select({ userId: member.userId })
      .from(member)
      .innerJoin(userTable, eq(userTable.id, member.userId))
      .where(
        and(
          eq(member.organizationId, targetSpaceId),
          eq(userTable.role, 'user'),
          eq(userTable.suspended, false),
        ),
      )
      .orderBy(asc(member.createdAt))
      .limit(1);
    targetUserId = firstSpaceMember?.userId ?? null;
  }

  const eventName = payload.event ?? 'unknown';
  if (!targetUserId) return c.json({ ok: false, error: 'Inactive membership' }, 403);
  const eventKey = payload.eventId
    ? createHash('sha256')
        .update(JSON.stringify([targetSpaceId, payload.eventId]))
        .digest('hex')
    : randomUUID();
  const [claim] = await db
    .insert(pluggyWebhookEvent)
    .values({
      id: eventKey,
      userId: targetUserId,
      event: eventName,
      itemId: itemId || null,
      eventId: payload.eventId ?? null,
      verified: true,
      error: 'processing',
    })
    .onConflictDoNothing()
    .returning({ id: pluggyWebhookEvent.id });
  if (!claim) return c.json({ ok: true, duplicate: true });
  const errorMsg: string | null = payload.error ? 'Erro informado pela integração.' : null;
  try {
    let connections = itemId
      ? await db
          .select()
          .from(bankConnection)
          .where(
            and(
              eq(bankConnection.spaceId, targetSpaceId),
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
            eq(bankConnection.spaceId, targetSpaceId),
            eq(bankConnection.provider, 'pluggy'),
            eq(bankConnection.externalItemId, itemId),
          ),
        );
    } else if (
      itemId &&
      connections.length === 0 &&
      SYNC_WEBHOOK_EVENTS.has(eventName) &&
      targetUserId
    ) {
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
            eq(bankConnection.spaceId, targetSpaceId),
            eq(bankConnection.provider, 'pluggy'),
            eq(bankConnection.externalItemId, itemId),
          ),
        );
    }

    if (eventName === 'item/error' || eventName === 'item/login_error') {
      for (const conn of connections) {
        if (conn.status === 'disconnected') continue;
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
        if (conn.status === 'disconnected') continue;
        await syncPluggyConnection(db, { connectionId: conn.id, force: true });
        syncBus.publish({
          userId: conn.userId,
          spaceId: conn.spaceId,
          source: `pluggy.webhook:${eventName}`,
        });
      }
    }

    await db
      .update(pluggyWebhookEvent)
      .set({ error: errorMsg })
      .where(eq(pluggyWebhookEvent.id, eventKey));
    return c.json({ ok: true, event: eventName, connections: connections.length });
  } catch {
    await db.delete(pluggyWebhookEvent).where(eq(pluggyWebhookEvent.id, eventKey));
    return c.json({ ok: false, error: 'Synchronization failed' }, 503);
  }
}

app.post('/api/webhooks/pluggy', (c) => handlePluggyWebhook(c));
app.post('/api/webhooks/pluggy/:webhookKey', (c) => handlePluggyWebhook(c, c.req.param('webhookKey')));
app.get('/api/webhooks/whatsapp', (c) => handleWhatsAppVerify(c));
app.post('/api/webhooks/whatsapp', (c) => handleWhatsAppWebhook(c));

const AUTH_MUTATION_PREFIXES = [
  '/api/auth/sign-in',
  '/api/auth/sign-up',
  '/api/auth/forget-password',
  '/api/auth/request-password-reset',
  '/api/auth/reset-password',
  '/api/auth/two-factor',
  '/api/auth/passkey',
];

const authLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 60,
  skip: (c) => {
    if (c.req.method === 'GET' || c.req.method === 'HEAD' || c.req.method === 'OPTIONS') {
      return true;
    }
    const path = c.req.path;
    return !AUTH_MUTATION_PREFIXES.some((prefix) => path.startsWith(prefix));
  },
});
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
  const [account] = await db.select().from(userTable).where(eq(userTable.id, user.id));
  if (!account || account.suspended || account.role === 'admin') return null;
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
