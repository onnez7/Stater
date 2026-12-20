import { describe, expect, it } from 'vitest';
import { auth } from './auth';
import { appRouter } from './trpc/routers/_app';
import type { TRPCContext } from './trpc/init';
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

  it('blocks framing, MIME sniffing and untrusted CORS', async () => {
    const res = await app.request('/health', { headers: { origin: 'https://invalid.example' } });
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.has('access-control-allow-origin')).toBe(false);
  });

  it.each([
    { userRole: 'user' },
    { userSuspended: true },
    { mustChangePassword: true },
    { adminVerified: false },
    { session: { createdAt: new Date(Date.now() - 9 * 3600_000) } },
  ])('rejects admin operations before database access %o', async (overrides) => {
    const caller = appRouter.createCaller({
      user: { id: 'test' }, session: { createdAt: new Date() },
      adminVerified: true, userRole: 'admin', ...overrides,
    } as unknown as TRPCContext);
    await expect(caller.admin.overview()).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(caller.invites.list()).rejects.toMatchObject({ code: 'FORBIDDEN' });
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

  it('expires oversized legacy session_data cookies automatically', async () => {
    const res = await app.request('/health', {
      headers: {
        cookie: `__Secure-better-auth.session_data=${'x'.repeat(20_000)}; better-auth.session_data.0=abc`,
      },
    });
    expect(res.status).toBe(200);
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('__Secure-better-auth.session_data=; Max-Age=0');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('better-auth.session_data.0=; Max-Age=0');
  });
});
