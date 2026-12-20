import { randomUUID } from 'node:crypto';
import {
  user, globalIntegrationConfig,
  mcpAccessToken,
  mcpOauthClient,
  mcpOauthCode,
  member,
  organization,
} from '@upside/db';
import {
  buildOAuthAuthorizationServerMetadata,
  buildOAuthProtectedResourceMetadata,
  generateOpaqueToken,
  hashOpaqueToken,
  mcpError,
  mcpOk,
  verifyPkceS256,
  type McpJsonRpcRequest,
} from '@upside/integrations';
import { and, eq, isNull } from 'drizzle-orm';
import type { Context, Hono } from 'hono';
import { auth } from '../auth';
import { getDb } from '../db';
import { env } from '../env';
import { executeFinancialTool, Upside_FINANCIAL_TOOLS } from './ai-tools';

function resolveOrigin(c: Context): string {
  const xfProto = c.req.header('x-forwarded-proto');
  const xfHost = c.req.header('x-forwarded-host') ?? c.req.header('host');
  if (xfProto && xfHost) {
    return `${xfProto}://${xfHost}`;
  }
  return new URL(c.req.url).origin;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function resolveAuthenticatedMcpToken(c: Context) {
  const authHeader = c.req.header('authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const rawToken = match?.[1]?.trim();
  if (!rawToken) return null;

  const db = getDb();
  const tokenHash = hashOpaqueToken(rawToken);
  const [row] = await db
    .select()
    .from(mcpAccessToken)
    .where(and(eq(mcpAccessToken.tokenHash, tokenHash), isNull(mcpAccessToken.revokedAt)))
    .limit(1);

  if (!row) return null;
  const [access] = await db.select({ id: user.id }).from(user)
    .innerJoin(member, eq(member.userId, user.id))
    .where(and(eq(user.id, row.userId), eq(user.suspended, false), eq(user.role, 'user'),
      eq(member.organizationId, row.spaceId))).limit(1);
  if (!access) return null;
  if (row.expiresAt && row.expiresAt.getTime() < Date.now()) return null;

  await db
    .update(mcpAccessToken)
    .set({ lastUsedAt: new Date() })
    .where(eq(mcpAccessToken.id, row.id));

  return row;
}

function unauthorizedMcpResponse(c: Context) {
  const origin = resolveOrigin(c);
  c.header(
    'WWW-Authenticate',
    `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`,
  );
  return c.json({ error: 'unauthorized', message: 'Bearer token ausente ou inválido.' }, 401);
}

export async function mcpEnabled() {
  const [flags] = await getDb().select().from(globalIntegrationConfig)
    .where(eq(globalIntegrationConfig.key, 'system_flags')).limit(1);
  return (flags?.publicConfig as { mcpEnabled?: boolean } | null)?.mcpEnabled === true;
}

export function registerMcpRoutes(app: Hono) {
  for (const path of ['/mcp', '/oauth/*']) {
    app.use(path, async (c, next) => {
      if (!(await mcpEnabled())) return c.json({ error: 'MCP desativado' }, 403);
      return next();
    });
  }
  // OAuth 2.1 Discovery Metadata
  app.get('/.well-known/oauth-protected-resource', (c) =>
    c.json(buildOAuthProtectedResourceMetadata(resolveOrigin(c))),
  );
  app.get('/.well-known/oauth-protected-resource/mcp', (c) =>
    c.json(buildOAuthProtectedResourceMetadata(resolveOrigin(c))),
  );
  app.get('/.well-known/oauth-authorization-server', (c) =>
    c.json(buildOAuthAuthorizationServerMetadata(resolveOrigin(c))),
  );

  // Dynamic Client Registration (RFC 7591 / MCP spec)
  app.post('/oauth/register', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as {
      client_name?: string;
      redirect_uris?: string[];
      grant_types?: string[];
      token_endpoint_auth_method?: string;
    };

    const redirectUris = Array.isArray(body.redirect_uris)
      ? body.redirect_uris.filter((u): u is string => typeof u === 'string' && u.length > 0)
      : [];

    if (redirectUris.length === 0) {
      return c.json({ error: 'invalid_client_metadata', error_description: 'redirect_uris obrigatório.' }, 400);
    }

    const clientId = `st_client_${randomUUID().replace(/-/g, '')}`;
    const db = getDb();
    await db.insert(mcpOauthClient).values({
      id: clientId,
      name: (body.client_name ?? 'Cliente MCP').slice(0, 80),
      redirectUris,
      grantTypes: Array.isArray(body.grant_types) ? body.grant_types : ['authorization_code'],
      tokenEndpointAuthMethod: body.token_endpoint_auth_method ?? 'none',
    });

    return c.json(
      {
        client_id: clientId,
        client_name: (body.client_name ?? 'Cliente MCP').slice(0, 80),
        redirect_uris: redirectUris,
        grant_types: ['authorization_code'],
        token_endpoint_auth_method: 'none',
      },
      201,
    );
  });

  // Authorization Consent Page (GET)
  app.get('/oauth/authorize', async (c) => {
    const sessionRes = await auth.api
      .getSession({ headers: c.req.raw.headers })
      .catch(() => null);

    if (!sessionRes?.user) {
      const signInUrl = `${env.APP_URL.replace(/\/$/, '')}/sign-in?redirect=${encodeURIComponent(c.req.url)}`;
      return c.redirect(signInUrl, 302);
    }

    const db = getDb();
    const clientId = c.req.query('client_id') ?? '';
    const redirectUri = c.req.query('redirect_uri') ?? '';
    const state = c.req.query('state') ?? '';
    const scope = c.req.query('scope') ?? 'mcp:read';
    const codeChallenge = c.req.query('code_challenge') ?? '';
    const codeChallengeMethod = c.req.query('code_challenge_method') ?? 'S256';

    const [client] = await db
      .select()
      .from(mcpOauthClient)
      .where(eq(mcpOauthClient.id, clientId))
      .limit(1);

    if (!client || !client.redirectUris.includes(redirectUri)) {
      return c.text('Cliente OAuth ou redirect_uri inválido.', 400);
    }

    const spaces = await db
      .select({ id: organization.id, name: organization.name })
      .from(member)
      .innerJoin(organization, eq(member.organizationId, organization.id))
      .where(eq(member.userId, sessionRes.user.id));

    const optionsHtml = spaces
      .map(
        (s) =>
          `<option value="${escapeHtml(s.id)}">${escapeHtml(s.name)}</option>`,
      )
      .join('');

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Autorizar acesso MCP · Upside</title>
  <style>
    body { margin:0; font-family:Inter,system-ui,sans-serif; background:#0B0B0C; color:#fff; display:flex; align-items:center; justify-content:center; min-height:100vh; padding:24px; }
    .card { max-width:440px; width:100%; background:rgba(255,255,255,0.06); border:1px solid rgba(255,255,255,0.12); border-radius:24px; padding:28px; backdrop-filter:blur(24px); }
    h1 { font-size:20px; margin:0 0 8px; }
    p { font-size:13px; color:#A1A1AA; line-height:1.5; }
    label { display:block; font-size:12px; color:#D4D4D8; margin:14px 0 6px; }
    select, input { width:100%; padding:10px 12px; border-radius:12px; border:1px solid rgba(255,255,255,0.14); background:#18181B; color:#fff; font-size:14px; }
    .actions { display:flex; gap:10px; margin-top:22px; }
    button { flex:1; padding:11px 16px; border-radius:14px; border:none; font-weight:600; cursor:pointer; background:#FF6A1A; color:#fff; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Conectar ${escapeHtml(client.name)} ao Upside</h1>
    <p>Logado como <strong>${escapeHtml(sessionRes.user.email)}</strong>. Escolha o espaço e as permissões do servidor MCP.</p>
    <form method="POST" action="/oauth/authorize">
      <input type="hidden" name="client_id" value="${escapeHtml(clientId)}" />
      <input type="hidden" name="redirect_uri" value="${escapeHtml(redirectUri)}" />
      <input type="hidden" name="state" value="${escapeHtml(state)}" />
      <input type="hidden" name="code_challenge" value="${escapeHtml(codeChallenge)}" />
      <input type="hidden" name="code_challenge_method" value="${escapeHtml(codeChallengeMethod)}" />
      <label>Espaço financeiro</label>
      <select name="space_id">${optionsHtml}</select>
      <label>Escopo de permissão</label>
      <select name="scope">
        <option value="mcp:read" ${!scope.includes('mcp:write') ? 'selected' : ''}>Somente leitura (mcp:read)</option>
        <option value="mcp:read mcp:write" ${scope.includes('mcp:write') ? 'selected' : ''}>Leitura e lançamentos (mcp:read mcp:write)</option>
      </select>
      <div class="actions">
        <button type="submit">Autorizar acesso</button>
      </div>
    </form>
  </div>
</body>
</html>`;
    return c.html(html);
  });

  // Authorization Issue Code (POST)
  app.post('/oauth/authorize', async (c) => {
    const sessionRes = await auth.api
      .getSession({ headers: c.req.raw.headers })
      .catch(() => null);

    if (!sessionRes?.user) {
      return c.json({ error: 'unauthorized' }, 401);
    }

    const contentType = c.req.header('content-type') ?? '';
    let payload: Record<string, string> = {};
    if (contentType.includes('application/json')) {
      payload = (await c.req.json().catch(() => ({}))) as Record<string, string>;
    } else {
      const form = await c.req.parseBody();
      for (const [k, v] of Object.entries(form)) {
        if (typeof v === 'string') payload[k] = v;
      }
    }

    const clientId = payload.client_id ?? '';
    const redirectUri = payload.redirect_uri ?? '';
    const state = payload.state ?? '';
    const scope = payload.scope ?? 'mcp:read';
    const codeChallenge = payload.code_challenge ?? '';
    const codeChallengeMethod = payload.code_challenge_method ?? 'S256';
    const requestedSpaceId = payload.space_id ?? '';

    if (!clientId || !redirectUri || !codeChallenge || codeChallengeMethod !== 'S256') {
      return c.json({ error: 'invalid_request', error_description: 'PKCE S256 obrigatório.' }, 400);
    }

    const db = getDb();
    const [client] = await db
      .select()
      .from(mcpOauthClient)
      .where(eq(mcpOauthClient.id, clientId))
      .limit(1);

    if (!client || !client.redirectUris.includes(redirectUri)) {
      return c.json({ error: 'invalid_client' }, 400);
    }

    let resolvedSpaceId = requestedSpaceId;
    if (resolvedSpaceId) {
      const [mem] = await db
        .select({ organizationId: member.organizationId })
        .from(member)
        .where(
          and(eq(member.userId, sessionRes.user.id), eq(member.organizationId, resolvedSpaceId)),
        )
        .limit(1);
      if (!mem) return c.json({ error: 'access_denied' }, 403);
    } else {
      const [firstMem] = await db
        .select({ organizationId: member.organizationId })
        .from(member)
        .where(eq(member.userId, sessionRes.user.id))
        .limit(1);
      resolvedSpaceId = firstMem?.organizationId ?? '';
    }

    if (!resolvedSpaceId) {
      return c.json({ error: 'access_denied', error_description: 'Sem espaço associado.' }, 403);
    }

    const rawCode = generateOpaqueToken('st_code_');
    await db.insert(mcpOauthCode).values({
      codeHash: hashOpaqueToken(rawCode),
      clientId,
      userId: sessionRes.user.id,
      spaceId: resolvedSpaceId,
      redirectUri,
      scope,
      codeChallenge,
      codeChallengeMethod: 'S256',
      expiresAt: new Date(Date.now() + 10 * 60_000),
    });

    const redirectTarget = new URL(redirectUri);
    redirectTarget.searchParams.set('code', rawCode);
    if (state) redirectTarget.searchParams.set('state', state);

    if ((c.req.header('accept') ?? '').includes('application/json')) {
      return c.json({
        code: rawCode,
        state: state || null,
        redirectUrl: redirectTarget.toString(),
      });
    }

    return c.redirect(redirectTarget.toString(), 302);
  });

  // OAuth 2.1 Token Endpoint (PKCE S256 Exchange)
  app.post('/oauth/token', async (c) => {
    const contentType = c.req.header('content-type') ?? '';
    let payload: Record<string, string> = {};
    if (contentType.includes('application/json')) {
      payload = (await c.req.json().catch(() => ({}))) as Record<string, string>;
    } else {
      const form = await c.req.parseBody();
      for (const [k, v] of Object.entries(form)) {
        if (typeof v === 'string') payload[k] = v;
      }
    }

    if (payload.grant_type !== 'authorization_code') {
      return c.json({ error: 'unsupported_grant_type' }, 400);
    }

    const code = payload.code ?? '';
    const clientId = payload.client_id ?? '';
    const redirectUri = payload.redirect_uri ?? '';
    const codeVerifier = payload.code_verifier ?? '';

    if (!code || !clientId || !redirectUri || !codeVerifier) {
      return c.json({ error: 'invalid_request' }, 400);
    }

    const db = getDb();
    const codeHash = hashOpaqueToken(code);
    const [row] = await db
      .select()
      .from(mcpOauthCode)
      .where(eq(mcpOauthCode.codeHash, codeHash))
      .limit(1);

    if (
      !row ||
      row.usedAt !== null ||
      row.expiresAt.getTime() < Date.now() ||
      row.clientId !== clientId ||
      row.redirectUri !== redirectUri
    ) {
      return c.json({ error: 'invalid_grant' }, 400);
    }

    if (!verifyPkceS256(codeVerifier, row.codeChallenge)) {
      return c.json({ error: 'invalid_grant', error_description: 'PKCE code_verifier inválido.' }, 400);
    }

    const [client] = await db
      .select()
      .from(mcpOauthClient)
      .where(eq(mcpOauthClient.id, clientId))
      .limit(1);

    const scopes = row.scope
      .split(/\s+/)
      .filter((s) => s === 'mcp:read' || s === 'mcp:write');
    if (scopes.length === 0) scopes.push('mcp:read');

    const rawToken = generateOpaqueToken('st_mcp_');
    const ttlSeconds = 90 * 24 * 60 * 60;

    await db.transaction(async (tx) => {
      await tx
        .update(mcpOauthCode)
        .set({ usedAt: new Date() })
        .where(eq(mcpOauthCode.codeHash, codeHash));

      await tx.insert(mcpAccessToken).values({
        id: randomUUID(),
        spaceId: row.spaceId,
        userId: row.userId,
        clientId: row.clientId,
        label: client?.name ?? 'Cliente OAuth MCP',
        tokenHash: hashOpaqueToken(rawToken),
        tokenPrefix: rawToken.slice(0, 14),
        scopes,
        expiresAt: new Date(Date.now() + ttlSeconds * 1000),
      });
    });

    return c.json({
      access_token: rawToken,
      token_type: 'Bearer',
      expires_in: ttlSeconds,
      scope: scopes.join(' '),
    });
  });

  // Streamable HTTP MCP Endpoint
  app.get('/mcp', async (c) => {
    const token = await resolveAuthenticatedMcpToken(c);
    if (!token) return unauthorizedMcpResponse(c);

    if ((c.req.header('accept') ?? '').includes('text/event-stream')) {
      c.header('Content-Type', 'text/event-stream');
      c.header('Cache-Control', 'no-cache');
      return c.body(`event: endpoint\ndata: /mcp\n\n`, 200);
    }

    return c.json({
      ok: true,
      server: 'upside-mcp',
      protocolVersion: '2025-03-26',
      spaceId: token.spaceId,
      scopes: token.scopes,
    });
  });

  app.delete('/mcp', async (c) => {
    const token = await resolveAuthenticatedMcpToken(c);
    if (!token) return unauthorizedMcpResponse(c);
    return c.json({ ok: true });
  });

  app.post('/mcp', async (c) => {
    const token = await resolveAuthenticatedMcpToken(c);
    if (!token) return unauthorizedMcpResponse(c);

    let rpc: McpJsonRpcRequest;
    try {
      rpc = (await c.req.json()) as McpJsonRpcRequest;
    } catch {
      return c.json(mcpError(null, -32700, 'Parse error'), 400);
    }

    const id = rpc.id ?? null;

    if (rpc.method === 'notifications/initialized') {
      return rpc.id !== undefined ? c.json(mcpOk(id, {})) : c.body(null, 202);
    }

    if (rpc.method === 'ping') {
      return c.json(mcpOk(id, {}));
    }

    if (rpc.method === 'initialize') {
      const sessionId = c.req.header('mcp-session-id') ?? randomUUID();
      c.header('Mcp-Session-Id', sessionId);
      return c.json(
        mcpOk(id, {
          protocolVersion: '2025-03-26',
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: 'upside-mcp',
            version: '0.1.0',
          },
        }),
      );
    }

    if (rpc.method === 'tools/list') {
      return c.json(
        mcpOk(id, {
          tools: Upside_FINANCIAL_TOOLS.map((t) => ({
            name: t.function.name,
            description: t.function.description,
            inputSchema: t.function.parameters,
          })),
        }),
      );
    }

    if (rpc.method === 'tools/call') {
      const params = rpc.params ?? {};
      const toolName = typeof params.name === 'string' ? params.name : '';
      const args =
        params.arguments && typeof params.arguments === 'object'
          ? (params.arguments as Record<string, unknown>)
          : {};

      const meta = Upside_FINANCIAL_TOOLS.find((t) => t.function.name === toolName);
      if (!meta) {
        return c.json(mcpError(id, -32601, `Ferramenta desconhecida: ${toolName}`), 404);
      }

      if (meta.requiredScope === 'mcp:write' && !token.scopes.includes('mcp:write')) {
        return c.json(
          mcpError(id, -32003, 'Escopo mcp:write necessário para executar esta operação.'),
          403,
        );
      }

      const db = getDb();
      const out = await executeFinancialTool(
        { db, spaceId: token.spaceId, userId: token.userId },
        toolName,
        args,
      );

      return c.json(
        mcpOk(id, {
          content: [
            {
              type: 'text',
              text: JSON.stringify({ summary: out.summary, data: out.data }),
            },
          ],
          isError: false,
        }),
      );
    }

    return c.json(mcpError(id, -32601, `Método JSON-RPC não suportado: ${rpc.method}`), 404);
  });
}
