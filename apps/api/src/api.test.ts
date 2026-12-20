import { describe, expect, it } from 'vitest';
import { auth } from './auth';
import { app } from './index';

describe('upside-api HTTP surface & Better Auth schema', () => {
  it('validates Better Auth Drizzle schema without SchemaMismatchError', async () => {
    const ctx = await auth.$context;
    expect(ctx.adapter).toBeDefined();
  });

  it('responds 200 on GET /api/auth/ok', async () => {
    const res = await app.request('/api/auth/ok');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean };
    expect(body).toEqual({ ok: true });
  });

  it('responds 200 on GET /health', async () => {
    const res = await app.request('/health');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; service: string };
    expect(body.ok).toBe(true);
    expect(body.service).toBe('upside-api');
  });

  it('exposes authProviders on tRPC without requiring session', async () => {
    const res = await app.request('/api/trpc/me.authProviders');
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain('inviteOnly');
    expect(text).toContain('google');
    expect(text).toContain('apple');
  });

  it('rejects unauthenticated protected tRPC call', async () => {
    const res = await app.request('/api/trpc/spaces.list');
    expect(res.status).toBe(401);
  });
});
