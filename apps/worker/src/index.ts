import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { addDaysIso, applyIofMinor, formatMoney } from '@stater/core';
import {
  bankConnection,
  createDb,
  exchangeRate,
  member,
  notificationItem,
  pushToken,
  scheduledBill,
  subscription,
} from '@stater/db';
import { sendExpoPushNotifications } from '@stater/integrations';
import { Queue, Worker } from 'bullmq';
import { and, eq, gte, isNull, lte } from 'drizzle-orm';
import IORedis from 'ioredis';

for (const candidate of ['.env', '../../.env']) {
  const fullPath = resolve(process.cwd(), candidate);
  if (existsSync(fullPath)) {
    try {
      process.loadEnvFile?.(fullPath);
    } catch {
      // Ignore unreadable env file
    }
  }
}

const REDIS_URL = process.env.REDIS_URL ?? 'redis://localhost:6379';
const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://stater:stater_dev@localhost:5432/stater';

const connection = new IORedis(REDIS_URL, {
  maxRetriesPerRequest: null,
});

const { db, client: sqlClient } = createDb(DATABASE_URL);

export const maintenanceQueue = new Queue('maintenance', { connection });

async function syncDailyFxRates() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(
      'https://api.frankfurter.dev/v1/latest?base=BRL&symbols=USD,EUR,GBP',
      { signal: controller.signal },
    );
    if (!res.ok) return { synced: false, status: res.status };

    const json = (await res.json()) as {
      date?: string;
      rates?: Record<string, number>;
    };
    const rateDate = json.date ?? new Date().toISOString().slice(0, 10);
    const apiRates = json.rates ?? {};

    for (const curr of ['USD', 'EUR', 'GBP'] as const) {
      const brlToCurr = apiRates[curr];
      if (brlToCurr && brlToCurr > 0) {
        const currToBrl = Number((1 / brlToCurr).toFixed(6));
        await db
          .insert(exchangeRate)
          .values({
            id: randomUUID(),
            baseCurrency: curr,
            quoteCurrency: 'BRL',
            date: rateDate,
            rate: currToBrl,
            source: 'frankfurter',
          })
          .onConflictDoUpdate({
            target: [exchangeRate.baseCurrency, exchangeRate.quoteCurrency, exchangeRate.date],
            set: { rate: currToBrl, source: 'frankfurter' },
          });
      }
    }

    return { synced: true, date: rateDate };
  } catch (err) {
    console.warn('[stater-worker] fx-sync skipped:', err);
    return { synced: false };
  } finally {
    clearTimeout(timer);
  }
}

async function processBillReminders() {
  const today = new Date().toISOString().slice(0, 10);
  const horizon = addDaysIso(today, 7);

  const upcomingBills = await db
    .select()
    .from(scheduledBill)
    .where(
      and(
        eq(scheduledBill.status, 'pending'),
        isNull(scheduledBill.deletedAt),
        gte(scheduledBill.dueDate, today),
        lte(scheduledBill.dueDate, horizon),
      ),
    );

  let createdCount = 0;

  for (const bill of upcomingBills) {
    const notifyFrom = addDaysIso(bill.dueDate, -bill.reminderDaysBefore);
    if (today < notifyFrom) continue;

    const spaceMembers = await db
      .select({ userId: member.userId })
      .from(member)
      .where(eq(member.organizationId, bill.spaceId));

    const formatted = formatMoney(
      bill.amountMinor,
      bill.currency as 'BRL' | 'USD' | 'EUR' | 'GBP' | 'BTC',
    );
    const title =
      bill.kind === 'payable'
        ? `Conta a vencer: ${bill.title}`
        : `Recebimento previsto: ${bill.title}`;
    const body = `Vencimento em ${bill.dueDate} · ${formatted}`;

    for (const m of spaceMembers) {
      const existing = await db
        .select({ id: notificationItem.id })
        .from(notificationItem)
        .where(
          and(
            eq(notificationItem.userId, m.userId),
            eq(notificationItem.entityType, 'scheduled_bill'),
            eq(notificationItem.entityId, `${bill.id}:${today}`),
          ),
        )
        .limit(1);

      if (existing.length > 0) continue;

      await db.insert(notificationItem).values({
        id: randomUUID(),
        spaceId: bill.spaceId,
        userId: m.userId,
        type: 'bill_due',
        title,
        body,
        entityType: 'scheduled_bill',
        entityId: `${bill.id}:${today}`,
      });
      createdCount += 1;

      const tokens = await db
        .select({ token: pushToken.token })
        .from(pushToken)
        .where(eq(pushToken.userId, m.userId));

      if (tokens.length > 0) {
        await sendExpoPushNotifications(
          tokens.map((t) => ({
            to: t.token,
            title,
            body,
            sound: 'default',
            data: { billId: bill.id },
          })),
        );
      }
    }
  }

  return { remindersCreated: createdCount };
}

async function processSubscriptionReminders() {
  const today = new Date().toISOString().slice(0, 10);
  const horizon = addDaysIso(today, 7);

  const subs = await db
    .select()
    .from(subscription)
    .where(
      and(
        eq(subscription.reminderEnabled, true),
        isNull(subscription.deletedAt),
        gte(subscription.nextRenewalDate, today),
        lte(subscription.nextRenewalDate, horizon),
      ),
    );

  let createdCount = 0;

  for (const sub of subs) {
    if (sub.status !== 'active' && sub.status !== 'trial') continue;
    const notifyFrom = addDaysIso(sub.nextRenewalDate, -sub.reminderDaysBefore);
    if (today < notifyFrom) continue;

    const spaceMembers = await db
      .select({ userId: member.userId })
      .from(member)
      .where(eq(member.organizationId, sub.spaceId));

    const eff = applyIofMinor(sub.amountMinor, sub.includeIof, sub.iofRateBps);
    const formatted = formatMoney(
      eff,
      sub.currency as 'BRL' | 'USD' | 'EUR' | 'GBP' | 'BTC',
    );
    const title =
      sub.status === 'trial'
        ? `Teste grátis acabando: ${sub.name}`
        : `Renovação próxima: ${sub.name}`;
    const body = `Cobrança prevista em ${sub.nextRenewalDate} · ${formatted}`;

    for (const m of spaceMembers) {
      const existing = await db
        .select({ id: notificationItem.id })
        .from(notificationItem)
        .where(
          and(
            eq(notificationItem.userId, m.userId),
            eq(notificationItem.entityType, 'subscription'),
            eq(notificationItem.entityId, `${sub.id}:${today}`),
          ),
        )
        .limit(1);

      if (existing.length > 0) continue;

      await db.insert(notificationItem).values({
        id: randomUUID(),
        spaceId: sub.spaceId,
        userId: m.userId,
        type: 'bill_due',
        title,
        body,
        entityType: 'subscription',
        entityId: `${sub.id}:${today}`,
      });
      createdCount += 1;

      const tokens = await db
        .select({ token: pushToken.token })
        .from(pushToken)
        .where(eq(pushToken.userId, m.userId));

      if (tokens.length > 0) {
        await sendExpoPushNotifications(
          tokens.map((t) => ({
            to: t.token,
            title,
            body,
            sound: 'default',
            data: { subscriptionId: sub.id },
          })),
        );
      }
    }
  }

  return { subscriptionRemindersCreated: createdCount };
}

async function checkPluggyCooldownQueue() {
  const conns = await db
    .select()
    .from(bankConnection)
    .where(eq(bankConnection.status, 'connected'));

  const dueCount = conns.filter((c) => {
    if (!c.lastSyncedAt) return true;
    return Date.now() - c.lastSyncedAt.getTime() >= c.syncCooldownMinutes * 60_000;
  }).length;

  return { checked: conns.length, dueForSync: dueCount };
}

const worker = new Worker(
  'maintenance',
  async (job) => {
    if (job.name === 'heartbeat') {
      console.log(`[stater-worker] heartbeat ok at ${new Date().toISOString()}`);
      return { ok: true };
    }
    if (job.name === 'fx-sync') {
      return syncDailyFxRates();
    }
    if (job.name === 'bill-reminders') {
      return processBillReminders();
    }
    if (job.name === 'subscription-reminders') {
      return processSubscriptionReminders();
    }
    if (job.name === 'pluggy-sync') {
      return checkPluggyCooldownQueue();
    }
    return { ignored: job.name };
  },
  { connection },
);

worker.on('failed', (job, err) => {
  console.error(`[stater-worker] job ${job?.id ?? 'unknown'} failed:`, err);
});

async function start() {
  await maintenanceQueue.upsertJobScheduler(
    'hourly-heartbeat',
    { every: 60 * 60 * 1000 },
    { name: 'heartbeat', data: {} },
  );
  await maintenanceQueue.upsertJobScheduler(
    'daily-fx-sync',
    { every: 12 * 60 * 60 * 1000 },
    { name: 'fx-sync', data: {} },
  );
  await maintenanceQueue.upsertJobScheduler(
    'daily-bill-reminders',
    { every: 12 * 60 * 60 * 1000 },
    { name: 'bill-reminders', data: {} },
  );
  await maintenanceQueue.upsertJobScheduler(
    'daily-subscription-reminders',
    { every: 12 * 60 * 60 * 1000 },
    { name: 'subscription-reminders', data: {} },
  );
  await maintenanceQueue.upsertJobScheduler(
    'pluggy-sync-check',
    { every: 6 * 60 * 60 * 1000 },
    { name: 'pluggy-sync', data: {} },
  );
  console.log('[stater-worker] BullMQ worker running (maintenance + fx-sync + reminders + pluggy)');
}

const shutdown = async () => {
  console.log('[stater-worker] shutting down...');
  await worker.close();
  await maintenanceQueue.close();
  await connection.quit();
  await sqlClient.end({ timeout: 5 });
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

start().catch((err) => {
  console.error('[stater-worker] failed to start:', err);
  process.exit(1);
});
