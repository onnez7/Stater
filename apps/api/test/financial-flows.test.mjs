import { it, vi, expect, afterEach } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { generateDrizzleJson, generateMigration } from 'drizzle-kit/api';
import * as schema from '../../../packages/db/src/schema/index';
vi.mock('../src/db', () => ({ getDb: () => db }));
let db;
let pg;
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await pg?.close();
});
it('serializes sign-up, verifies MFA and preserves distinct Pix across Pluggy retries and pagination', async () => {
  const ddl = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema));
  if (process.env.V22_DOCKER_TEST === '1') {
    // Explicit disposable local database. Never read DATABASE_URL or reset an existing schema.
    const { createDb } = await import('../../../packages/db/src/client');
    const { client, db: real } = createDb(
      'postgres://postgres:v22-temporary@127.0.0.1:55482/v22_rehearsal',
    );
    pg = { exec: (s) => client.unsafe(s), close: () => client.end() };
    db = real;
    for (const sql of ddl) await pg.exec(sql);
    const { readFile } = await import('node:fs/promises');
    const reserved = await client.reserve();
    try {
      await reserved.unsafe(
        await readFile(
          new URL('../../../packages/db/migrations/0003_recovery.sql', import.meta.url),
          'utf8',
        ),
      );
    } finally {
      reserved.release();
    }
  } else {
    pg = new PGlite();
    db = drizzle(pg, { schema });
    for (const sql of ddl) await pg.exec(sql.replace(/vector\(\d+\)/g, 'text'));
  }
  vi.stubEnv('PLUGGY_CLIENT_ID', 'stub')
    .stubEnv('APP_ENCRYPTION_KEY', 'ab'.repeat(32))
    .stubEnv('BETTER_AUTH_SECRET', 'test-only-secret-for-isolated-integration-suite')
    .stubEnv('BETTER_AUTH_URL', 'http://localhost:3001')
    .stubEnv('APP_URL', 'http://localhost:5173')
    .stubEnv('PLUGGY_CLIENT_SECRET', 'stub')
    .stubEnv('INVITE_ONLY', 'true')
    .stubEnv('MAX_USERS', '1')
    .stubEnv('REQUIRE_EMAIL_VERIFICATION', 'false')
    .stubEnv('RESEND_API_KEY', '');
  const { app } = await import('../src/index');
  await db
    .insert(schema.user)
    .values({ id: 'a', email: 'owner@example.org', role: 'admin', name: 'A' });
  await db.insert(schema.appInvite).values({
    id: 't',
    createdByUserId: 'a',
    code: 'testinvite',
    expiresAt: new Date(Date.now() + 60000),
  });
  let cookie = '';
  async function post(path, body) {
    const res = await app.request('/api/auth/' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-invite-code': 'testinvite', cookie },
      body: JSON.stringify(body),
    });
    for (const val of res.headers.getSetCookie())
      if (val.includes('session_token=')) cookie = val.split(';')[0];
    const data = await res.json().catch(() => ({}));

    return { ok: res.ok, data };
  }
  const password = 'ExampleOnly_1234';
  const results = await Promise.all(
    ['one', 'two'].map((name) =>
      post('sign-up/email', { email: name + '@example.org', name, password, role: 'admin' }),
    ),
  );
  expect(results.filter((r) => r.ok)).toHaveLength(1);
  expect((await app.request('/api/trpc/admin.overview', { headers: { cookie } })).status).toBe(403);
  expect((await db.select().from(schema.appInvite))[0].usedCount).toBe(1);
  expect((await db.select().from(schema.user)).filter((u) => u.role === 'user')).toHaveLength(1);
  await pg.exec(`update "user" set role='admin',must_change_password=true`);
  const newPassword = password + 'x';
  expect(
    (
      await post('change-password', {
        currentPassword: password,
        newPassword,
        revokeOtherSessions: true,
      })
    ).ok,
  ).toBe(true);
  expect((await db.select().from(schema.user)).some((u) => u.id !== 'a' && u.mustChangePassword)).toBe(
    false,
  );
  expect((await app.request('/api/trpc/admin.overview', { headers: { cookie } })).status).toBe(403);
  const setup = await post('two-factor/enable', { password: newPassword });
  expect(setup.ok).toBe(true);
  const { base32 } = await import('@better-auth/utils/base32');
  const { createOTP } = await import('@better-auth/utils/otp');
  const secret = new TextDecoder().decode(
    base32.decode(new URL(setup.data.totpURI).searchParams.get('secret')),
  );
  const code = await createOTP(secret).totp();
  expect((await post('two-factor/verify-totp', { code })).ok).toBe(true);
  const admin = await app.request('/api/trpc/admin.overview', { headers: { cookie } });
  expect(admin.status).toBe(200);
  // Repeated imports, mirrored item IDs and legitimate identical Pix.
  const { PluggyClient } = await import('../../../packages/integrations/src/index');
  const { syncPluggyConnection } = await import('../src/lib/pluggy-sync');
  const [space] = await db.select().from(schema.organization);
  for (const id of ['first', 'mirror'])
    await db
      .insert(schema.bankConnection)
      .values({ id, externalItemId: id, userId: 'a', spaceId: space.id, institutionName: 'Bank' });
  vi.spyOn(PluggyClient.prototype, 'authenticate').mockResolvedValue(true);
  vi.spyOn(PluggyClient.prototype, 'getItem').mockResolvedValue({ connector: { name: 'Bank' } });
  vi.spyOn(PluggyClient.prototype, 'listInvestments').mockResolvedValue([]);
  vi.spyOn(PluggyClient.prototype, 'listAccounts').mockImplementation(async (id) => [
    {
      id,
      type: 'BANK',
      name: 'Bank',
      number: '1234',
      balance: 20,
      currencyCode: 'BRL',
      taxNumber: '12345678901',
    },
  ]);
  vi.spyOn(PluggyClient.prototype, 'listAllTransactions').mockImplementation(async (id) =>
    [1, 2].map((n) => ({
      id: id + n,
      date: '2026-12-01',
      amount: -0.5,
      description: 'Pix',
      currencyCode: 'BRL',
      status: 'POSTED',
    })),
  );
  const sync = (id) => syncPluggyConnection(db, { connectionId: id, force: true });
  await Promise.all([sync('first'), sync('first')]);
  await sync('first');
  await sync('first');
  expect((await sync('mirror')).reviewRequired).toBe(true);
  expect(await db.select().from(schema.transaction)).toHaveLength(2);
  expect(await db.select().from(schema.financialAccount)).toHaveLength(1);
  const { appRouter } = await import('../src/trpc/routers/_app');
  const [membership] = await db.select().from(schema.member);
  const caller = appRouter.createCaller({
    db,
    user: { id: membership.userId },
    userRole: 'user',
    session: { createdAt: new Date() },
    activeSpaceId: space.id,
  });
  const outsider = appRouter.createCaller({
    db,
    user: { id: 'outsider' },
    userRole: 'user',
    session: { createdAt: new Date() },
    activeSpaceId: space.id,
  });
  await expect(outsider.transactions.list()).rejects.toMatchObject({ code: 'FORBIDDEN' });
  const one = await caller.transactions.list({ limit: 1, offset: 0 });
  const two = await caller.transactions.list({ limit: 1, offset: 0, afterId: one.nextCursor });
  expect(one.items[0].id).not.toEqual(two.items[0].id);
  expect(two.nextCursor).toBeUndefined();
  await expect(caller.pluggy.deduplicateSpace({ dryRun: false })).rejects.toMatchObject({
    code: 'BAD_REQUEST',
  });
  expect(await db.select().from(schema.transaction)).toHaveLength(2);
  await caller.pluggy.disconnect({ connectionId: 'first', deleteData: false, deleteOnPluggy: false });
  await caller.pluggy.attachItem({ itemId: 'first' });
  expect(await db.select().from(schema.financialAccount)).toHaveLength(1);
  expect(await db.select().from(schema.transaction)).toHaveLength(2);
  // Historic duplicate, unrelated manual entry and both overlapping and unique snapshots.
  const [current] = await db.select().from(schema.financialAccount);
  const [pix] = await db.select().from(schema.transaction);
  const old = 'retired';
  const ids = { keepId: current.id, archiveId: old };
  await db.insert(schema.financialAccount).values({ ...current, id: old });
  await db.insert(schema.transaction).values([
    { ...pix, id: 'copy', accountId: old, externalId: 'pluggy:oldpix' },
    { ...pix, id: 'manual', accountId: old, origin: 'manual', externalId: null, connectionId: null },
  ]);
  await db.insert(schema.balanceSnapshot).values({
    id: 'old-day',
    accountId: old,
    spaceId: space.id,
    date: '2022-01-01',
    balanceMinor: 42n,
  });
  const state = async () =>
    Promise.all(
      [schema.financialAccount, schema.transaction, schema.balanceSnapshot].map((t) =>
        db.select().from(t).orderBy(t.id),
      ),
    );
  const review = () => caller.pluggy.previewHistory(ids);
  const original = await state();
  const before = await review();
  expect(before.pairs).toHaveLength(1);
  expect(before.pairs[0].ambiguous).toBe(true);
  expect(before.balanceDelta).toBe(-current.balanceMinor);
  const input = { ...ids, token: before.token, action: 'merge', pairs: before.pairs };
  await expect(
    caller.pluggy.applyHistory({ ...input, pairs: [{ keep: pix.id, archive: 'manual' }] }),
  ).rejects.toMatchObject({ code: 'CONFLICT' });
  await expect(caller.pluggy.applyHistory({ ...input, token: '0'.repeat(64) })).rejects.toMatchObject({
    code: 'CONFLICT',
  });
  expect(await state()).toEqual(original);
  const races = await Promise.allSettled([
    caller.pluggy.applyHistory(input),
    caller.pluggy.applyHistory(input),
  ]);
  expect(races.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  const batch = races.find((r) => r.status === 'fulfilled').value;
  const [accounts, entries, snapshots] = await state();
  expect(accounts.filter((a) => !a.deletedAt)).toHaveLength(1);
  expect(entries.filter((e) => !e.deletedAt)).toHaveLength(3);
  expect(entries.find((e) => e.id === 'manual').accountId).toBe(current.id);
  expect(snapshots.find((e) => e.id === 'old-day').accountId).toBe(current.id);
  await caller.pluggy.undoHistory(batch);
  expect(await state()).toEqual(original);
  await expect(caller.pluggy.undoHistory(batch)).rejects.toMatchObject({ code: 'CONFLICT' });
  const distinct = await caller.pluggy.applyHistory({ ...input, action: 'separate', pairs: [] });
  expect((await caller.pluggy.historyReview()).candidates).toHaveLength(0);
  await expect(caller.pluggy.applyHistory(input)).rejects.toMatchObject({ code: 'CONFLICT' });
  await caller.pluggy.undoHistory(distinct);
  const again = await caller.pluggy.applyHistory(input);
  await sync('first');
  expect((await state())[1].filter((e) => !e.deletedAt)).toHaveLength(3);
  await caller.pluggy.undoHistory(again);
  const same = { keepId: current.id, archiveId: current.id };
  const compare = () => caller.pluggy.previewHistory(same);
  const samePreview = await compare();
  const sameInput = { ...same, token: samePreview.token, pairs: samePreview.pairs };
  const dismissed = await caller.pluggy.applyHistory({ ...sameInput, action: 'separate' });
  expect((await compare()).pairs).toHaveLength(0);
  await caller.pluggy.undoHistory(dismissed);
  const inside = await caller.pluggy.applyHistory({ ...sameInput, action: 'merge' });
  expect((await sync('first')).reviewRequired).toBeFalsy();
  expect((await state())[1].filter((e) => !e.deletedAt)).toHaveLength(3);
  await caller.pluggy.undoHistory(inside);
  expect((await state())[1]).toEqual(original[1]);
  // Concurrent WhatsApp delivery and bad signatures.
  const { encryptSecret } = await import('../../../packages/core/src/crypto');
  const { env } = await import('../src/env');
  const { createHmac } = await import('node:crypto');
  const appSecret = 'fixture';
  await db.insert(schema.globalIntegrationConfig).values({
    key: 'whatsapp_meta',
    enabled: true,
    encryptedPayload: encryptSecret(JSON.stringify({ appSecret }), env.APP_ENCRYPTION_KEY),
  });
  await db.insert(schema.whatsappLink).values({
    id: 'w',
    phoneE164: '+5511000000000',
    userId: membership.userId,
    defaultSpaceId: space.id,
  });
  await pg.exec(`update "user" set role='user' where id<>'a'`);
  const body = JSON.stringify({
    entry: [
      {
        changes: [
          { value: { messages: [{ id: 'm', from: '5511000000000', text: { body: 'mercado 184' } }] } },
        ],
      },
    ],
  });
  const receive = (key) =>
    app.request('/api/webhooks/whatsapp', {
      method: 'POST',
      body,
      headers: {
        'x-hub-signature-256': 'sha256=' + createHmac('sha256', key).update(body).digest('hex'),
      },
    });
  expect((await receive('wrong')).status).toBe(401);
  const responses = await Promise.all([receive(appSecret), receive(appSecret)]);
  expect(responses.map((r) => r.status)).toEqual([200, 200]);
  expect(await db.select().from(schema.whatsappMessageLog)).toHaveLength(1);
  expect(await db.select().from(schema.transaction)).toHaveLength(original[1].length + 1);
  // CSV import retries must not change the balance twice.
  const account = current;
  const csv = {
    accountId: account.id,
    format: 'csv',
    content: 'data;descricao;valor\n01/12/2026;Mercado;-12,00',
    skipDuplicates: true,
  };
  const imported = await Promise.all([
    caller.transactions.commitImport(csv),
    caller.transactions.commitImport(csv),
  ]);
  expect(imported.reduce((sum, item) => sum + item.importedCount, 0)).toBe(1);
  expect(
    (await db.select().from(schema.financialAccount)).find((a) => a.id === current.id).balanceMinor,
  ).toBe(800n);
  await db.insert(schema.subscription).values({
    id: 'service',
    spaceId: space.id,
    accountId: current.id,
    name: 'Streaming',
    amountMinor: 100n,
    nextRenewalDate: '2026-12-01',
  });
  const pay = () =>
    caller.subscriptions.renewNow({
      id: 'service',
      paidDate: '2026-12-02',
      expectedRenewalDate: '2026-12-01',
      createTransaction: true,
    });
  const paid = await Promise.allSettled([pay(), pay()]);
  expect(paid.filter((p) => p.status === 'fulfilled')).toHaveLength(1);
  await expect(pay()).rejects.toMatchObject({ code: 'CONFLICT' });
  const [service] = await db.select().from(schema.subscription);
  expect(service.lastPaidCycle).toBe('2026-12');
  expect(
    (await db.select().from(schema.transaction)).filter((t) => t.subscriptionId === service.id),
  ).toHaveLength(1);
  // A Pluggy event ID is scoped to one space.
  const seal = (value) => encryptSecret(value, env.APP_ENCRYPTION_KEY);
  await db
    .insert(schema.organization)
    .values({ id: 'other', name: 'Other', slug: 'other', createdAt: new Date() });
  await db.insert(schema.member).values({
    id: 'second',
    organizationId: 'other',
    role: 'owner',
    userId: membership.userId,
    createdAt: new Date(),
  });
  for (const id of [space.id, 'other']) {
    await db.insert(schema.pluggyCredential).values({
      spaceId: id,
      webhookKey: id,
      updatedByUserId: membership.userId,
      encryptedClientId: seal('stub'),
      encryptedClientSecret: seal('stub'),
      encryptedWebhookSigningSecret: seal('fixture' + id),
    });
  }
  const pluggyBody = JSON.stringify({ eventId: 'event-1', event: 'test' });
  const webhook = (id, signingId = id) => {
    const t = Math.floor(Date.now() / 1000);
    const hash = createHmac('sha256', 'fixture' + signingId)
      .update(t + '.' + pluggyBody)
      .digest('hex');
    return app.request('/api/webhooks/pluggy/' + id, {
      method: 'POST',
      body: pluggyBody,
      headers: { 'x-pluggy-signature': 't=' + t + ',v1=' + hash },
    });
  };
  expect((await webhook('other', space.id)).status).toBe(401);
  const deliveries = await Promise.all([webhook(space.id), webhook(space.id), webhook('other')]);
  expect(deliveries.map((d) => d.status)).toEqual([200, 200, 200]);
  expect(await db.select().from(schema.pluggyWebhookEvent)).toHaveLength(2);
}, 30000);
