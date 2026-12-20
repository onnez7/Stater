import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  addDaysIso,
  applyIofMinor,
  computeDeterministicTextEmbedding,
  computeWeeklyFinancialInsights,
  convertMoneyMinor,
  formatMoney,
  getIsoWeekKey,
  normalizeEmbeddingVector,
  normalizeSubscriptionMonthlyMinor,
} from '@upside/core';
import {
  aiInsight,
  bankConnection,
  budget,
  category,
  createDb,
  exchangeRate,
  member,
  notificationItem,
  organization,
  pushToken,
  scheduledBill,
  spaceSettings,
  subscription,
  transaction,
  transactionEmbedding,
  user,
  userPreferences,
} from '@upside/db';
import {
  buildWeeklyDigestEmailHtml,
  OllamaClient,
  ResendClient,
  sendExpoPushNotifications,
} from '@upside/integrations';
import { Queue, Worker } from 'bullmq';
import { and, desc, eq, gte, isNull, lte, or } from 'drizzle-orm';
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
  process.env.DATABASE_URL ?? 'postgresql://Upside:Upside_dev@localhost:5432/Upside';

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
    console.warn('[upside-worker] fx-sync skipped:', err);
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

async function processBudgetAlerts() {
  const today = new Date().toISOString().slice(0, 10);
  const ym = today.slice(0, 7);
  const start = `${ym}-01`;
  const end = `${ym}-31`;

  const budgetsList = await db
    .select()
    .from(budget)
    .where(or(eq(budget.yearMonth, 'recurring'), eq(budget.yearMonth, ym)));

  if (budgetsList.length === 0) return { budgetAlertsCreated: 0 };

  let createdCount = 0;
  for (const b of budgetsList) {
    const txs = await db
      .select({ amountMinor: transaction.amountMinor })
      .from(transaction)
      .where(
        and(
          eq(transaction.spaceId, b.spaceId),
          eq(transaction.categoryId, b.categoryId),
          eq(transaction.kind, 'expense'),
          isNull(transaction.deletedAt),
          gte(transaction.date, start),
          lte(transaction.date, end),
        ),
      );

    let spentMinor = 0n;
    for (const t of txs) {
      spentMinor += t.amountMinor < 0n ? -t.amountMinor : t.amountMinor;
    }

    const pct = b.limitMinor > 0n ? Math.round((Number(spentMinor) / Number(b.limitMinor)) * 100) : 0;
    if (pct < b.alertThresholdPct) continue;

    const [cat] = await db
      .select({ name: category.name })
      .from(category)
      .where(eq(category.id, b.categoryId))
      .limit(1);

    const entityId = `budget:${b.id}:${ym}`;
    const existingNotifs = await db
      .select({ id: notificationItem.id })
      .from(notificationItem)
      .where(
        and(
          eq(notificationItem.spaceId, b.spaceId),
          eq(notificationItem.entityType, 'budget'),
          eq(notificationItem.entityId, entityId),
        ),
      )
      .limit(1);

    if (existingNotifs.length > 0) continue;

    const members = await db
      .select({ userId: member.userId })
      .from(member)
      .where(eq(member.organizationId, b.spaceId));

    for (const m of members) {
      await db.insert(notificationItem).values({
        id: randomUUID(),
        spaceId: b.spaceId,
        userId: m.userId,
        type: pct >= 100 ? 'warning' : 'info',
        title: `Orçamento ${cat?.name ?? 'Categoria'}: ${pct}% usado`,
        body: `Você já utilizou ${pct}% do limite mensal definido para ${cat?.name ?? 'esta categoria'}.`,
        entityType: 'budget',
        entityId,
      });
      createdCount += 1;
    }
  }

  return { budgetAlertsCreated: createdCount };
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

async function processWeeklyAiInsights() {
  const today = new Date().toISOString().slice(0, 10);
  const periodKey = getIsoWeekKey(today);
  const start60 = addDaysIso(today, -60);
  const start30 = addDaysIso(today, -30);
  const currentYm = today.slice(0, 7);

  const [spaces, rateRows] = await Promise.all([
    db
      .select({
        id: organization.id,
        baseCurrency: spaceSettings.baseCurrency,
      })
      .from(organization)
      .leftJoin(spaceSettings, eq(organization.id, spaceSettings.organizationId)),
    db
      .select()
      .from(exchangeRate)
      .where(eq(exchangeRate.quoteCurrency, 'BRL'))
      .orderBy(desc(exchangeRate.date)),
  ]);

  const rates: Record<'BRL' | 'USD' | 'EUR' | 'GBP' | 'BTC', number> = {
    BRL: 1,
    USD: 5.5,
    EUR: 6,
    GBP: 7,
    BTC: 500000,
  };
  const seenCurr = new Set<string>();
  for (const r of rateRows) {
    if (!seenCurr.has(r.baseCurrency) && r.baseCurrency in rates) {
      rates[r.baseCurrency as 'BRL' | 'USD' | 'EUR' | 'GBP' | 'BTC'] = r.rate;
      seenCurr.add(r.baseCurrency);
    }
  }

  let insightsSaved = 0;
  for (const sp of spaces) {
    const spaceCurrency = (sp.baseCurrency ?? 'BRL') as 'BRL' | 'USD' | 'EUR' | 'GBP' | 'BTC';
    const [txs, cats, subs, budgetsList] = await Promise.all([
      db
        .select()
        .from(transaction)
        .where(
          and(
            eq(transaction.spaceId, sp.id),
            isNull(transaction.deletedAt),
            gte(transaction.date, start60),
          ),
        ),
      db.select().from(category).where(eq(category.spaceId, sp.id)),
      db.select().from(subscription).where(and(eq(subscription.spaceId, sp.id), isNull(subscription.deletedAt))),
      db
        .select()
        .from(budget)
        .where(and(eq(budget.spaceId, sp.id), or(eq(budget.yearMonth, 'recurring'), eq(budget.yearMonth, currentYm)))),
    ]);

    const catMap = new Map(cats.map((c) => [c.id, c.name]));
    const curCat = new Map<string, bigint>();
    const prevCat = new Map<string, bigint>();
    const monthCat = new Map<string, bigint>();

    for (const tx of txs) {
      if (tx.kind === 'transfer' || tx.kind === 'income') continue;
      const conv = convertMoneyMinor(
        tx.amountMinor,
        tx.currency as 'BRL' | 'USD' | 'EUR' | 'GBP' | 'BTC',
        spaceCurrency,
        rates,
      );
      const abs = conv < 0n ? -conv : conv;
      const catName = tx.categoryId ? catMap.get(tx.categoryId) ?? 'Outros' : 'Outros';
      if (tx.date >= start30) {
        curCat.set(catName, (curCat.get(catName) ?? 0n) + abs);
      } else {
        prevCat.set(catName, (prevCat.get(catName) ?? 0n) + abs);
      }
      if (tx.date.slice(0, 7) === currentYm && tx.categoryId) {
        monthCat.set(tx.categoryId, (monthCat.get(tx.categoryId) ?? 0n) + abs);
      }
    }

    let activeSubMonthly = 0n;
    let highestSub: { name: string; monthlyMinor: bigint } | null = null;
    for (const s of subs) {
      if (s.status !== 'active' && s.status !== 'trial') continue;
      const eff = applyIofMinor(s.amountMinor, s.includeIof, s.iofRateBps);
      const conv = convertMoneyMinor(
        eff,
        s.currency as 'BRL' | 'USD' | 'EUR' | 'GBP' | 'BTC',
        spaceCurrency,
        rates,
      );
      const m = normalizeSubscriptionMonthlyMinor(
        conv,
        s.billingCycle as 'weekly' | 'monthly' | 'quarterly' | 'yearly',
      );
      activeSubMonthly += m;
      if (!highestSub || m > highestSub.monthlyMinor) {
        highestSub = { name: s.name, monthlyMinor: m };
      }
    }

    const budgetsAtRisk: Array<{ categoryName: string; percentUsed: number }> = [];
    for (const b of budgetsList) {
      const spent = monthCat.get(b.categoryId) ?? 0n;
      const limit = convertMoneyMinor(
        b.limitMinor,
        b.currency as 'BRL' | 'USD' | 'EUR' | 'GBP' | 'BTC',
        spaceCurrency,
        rates,
      );
      const pct = limit > 0n ? Math.round((Number(spent) / Number(limit)) * 100) : 0;
      if (pct >= b.alertThresholdPct) {
        budgetsAtRisk.push({ categoryName: catMap.get(b.categoryId) ?? 'Categoria', percentUsed: pct });
      }
    }

    const generated = computeWeeklyFinancialInsights({
      todayIso: today,
      spaceCurrency,
      current30dExpensesByCategory: Array.from(curCat.entries()).map(([categoryName, amountMinor]) => ({
        categoryName,
        amountMinor,
      })),
      previous30dExpensesByCategory: Array.from(prevCat.entries()).map(([categoryName, amountMinor]) => ({
        categoryName,
        amountMinor,
      })),
      activeSubscriptionsMonthlyMinor: activeSubMonthly,
      highestSubscription: highestSub,
      budgetsAtRisk,
    });

    for (const g of generated) {
      await db
        .insert(aiInsight)
        .values({
          id: randomUUID(),
          spaceId: sp.id,
          periodKey,
          kind: g.kind,
          severity: g.severity,
          title: g.title,
          body: g.body,
          metricJson: g.metricJson,
        })
        .onConflictDoUpdate({
          target: [aiInsight.spaceId, aiInsight.periodKey, aiInsight.kind],
          set: {
            severity: g.severity,
            title: g.title,
            body: g.body,
            metricJson: g.metricJson,
          },
        });
      insightsSaved += 1;
    }
  }

  return { insightsSaved };
}

async function processTransactionEmbeddingsSync() {
  const ollamaUrl = process.env.OLLAMA_URL ?? 'http://localhost:11434';
  const embedModel = process.env.OLLAMA_EMBED_MODEL ?? 'nomic-embed-text';
  const ollama = new OllamaClient(ollamaUrl);

  const spaces = await db.select({ id: organization.id }).from(organization);
  let indexedCount = 0;

  for (const sp of spaces) {
    const [txs, cats, existing] = await Promise.all([
      db
        .select()
        .from(transaction)
        .where(and(eq(transaction.spaceId, sp.id), isNull(transaction.deletedAt)))
        .orderBy(desc(transaction.date))
        .limit(150),
      db.select().from(category).where(eq(category.spaceId, sp.id)),
      db
        .select({
          transactionId: transactionEmbedding.transactionId,
          contentHash: transactionEmbedding.contentHash,
        })
        .from(transactionEmbedding)
        .where(eq(transactionEmbedding.spaceId, sp.id)),
    ]);

    const catMap = new Map(cats.map((c) => [c.id, c.name]));
    const existingMap = new Map(existing.map((e) => [e.transactionId, e.contentHash]));

    for (const tx of txs) {
      const text = [tx.description, tx.merchantName ?? '', tx.categoryId ? catMap.get(tx.categoryId) ?? '' : '', tx.date]
        .filter(Boolean)
        .join(' ');
      const hash = createHash('sha256').update(text).digest('hex').slice(0, 24);
      if (existingMap.get(tx.id) === hash) continue;

      const remoteVec = await ollama.embed(embedModel, text);
      const vector =
        remoteVec && remoteVec.length >= 64
          ? normalizeEmbeddingVector(remoteVec, 768)
          : computeDeterministicTextEmbedding(text, 768);
      const modelUsed = remoteVec && remoteVec.length >= 64 ? embedModel : 'Upside-hash-768';

      await db
        .insert(transactionEmbedding)
        .values({
          id: randomUUID(),
          spaceId: sp.id,
          transactionId: tx.id,
          model: modelUsed,
          contentHash: hash,
          embedding: vector,
        })
        .onConflictDoUpdate({
          target: [transactionEmbedding.transactionId],
          set: {
            model: modelUsed,
            contentHash: hash,
            embedding: vector,
            updatedAt: new Date(),
          },
        });
      indexedCount += 1;
    }
  }

  return { indexedCount };
}

async function processWeeklyEmailDigests() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM ?? 'Upside <no-reply@Upside.app>';
  const resend = new ResendClient(apiKey, from, process.env.RESEND_API_URL);

  if (!resend.isConfigured) {
    return { skipped: true, reason: 'RESEND_API_KEY not configured' };
  }

  const today = new Date().toISOString().slice(0, 10);
  const periodKey = getIsoWeekKey(today);
  const start7 = addDaysIso(today, -7);

  const optedIn = await db
    .select({
      userId: user.id,
      email: user.email,
      name: user.name,
    })
    .from(user)
    .innerJoin(userPreferences, eq(user.id, userPreferences.userId))
    .where(eq(userPreferences.emailDigestEnabled, true));

  let sentCount = 0;

  for (const recipient of optedIn) {
    const dedupId = `weekly-digest:${recipient.userId}:${periodKey}`;
    const alreadySent = await db
      .select({ id: notificationItem.id })
      .from(notificationItem)
      .where(
        and(
          eq(notificationItem.userId, recipient.userId),
          eq(notificationItem.entityType, 'email_digest'),
          eq(notificationItem.entityId, dedupId),
        ),
      )
      .limit(1);

    if (alreadySent.length > 0) continue;

    const membership = await db
      .select({
        spaceId: organization.id,
        spaceName: organization.name,
        baseCurrency: spaceSettings.baseCurrency,
      })
      .from(member)
      .innerJoin(organization, eq(member.organizationId, organization.id))
      .leftJoin(spaceSettings, eq(organization.id, spaceSettings.organizationId))
      .where(eq(member.userId, recipient.userId))
      .limit(1);

    const sp = membership[0];
    if (!sp) continue;

    const currency = (sp.baseCurrency ?? 'BRL') as 'BRL' | 'USD' | 'EUR' | 'GBP' | 'BTC';

    const [txs, subs, insights] = await Promise.all([
      db
        .select({
          amountMinor: transaction.amountMinor,
          kind: transaction.kind,
        })
        .from(transaction)
        .where(
          and(
            eq(transaction.spaceId, sp.spaceId),
            isNull(transaction.deletedAt),
            gte(transaction.date, start7),
          ),
        ),
      db
        .select({ id: subscription.id })
        .from(subscription)
        .where(
          and(
            eq(subscription.spaceId, sp.spaceId),
            isNull(subscription.deletedAt),
            or(eq(subscription.status, 'active'), eq(subscription.status, 'trial')),
          ),
        ),
      db
        .select({ title: aiInsight.title })
        .from(aiInsight)
        .where(and(eq(aiInsight.spaceId, sp.spaceId), eq(aiInsight.periodKey, periodKey)))
        .limit(4),
    ]);

    let income = 0n;
    let expense = 0n;
    for (const t of txs) {
      if (t.kind === 'transfer') continue;
      if (t.kind === 'income' || t.amountMinor > 0n) {
        income += t.amountMinor > 0n ? t.amountMinor : -t.amountMinor;
      } else {
        expense += t.amountMinor < 0n ? -t.amountMinor : t.amountMinor;
      }
    }

    const html = buildWeeklyDigestEmailHtml({
      userName: recipient.name ?? 'Usuário',
      spaceName: sp.spaceName,
      netWorthFormatted: formatMoney(income - expense, currency),
      weekExpensesFormatted: formatMoney(expense, currency),
      upcomingCount: subs.length,
      insights: insights.map((i) => i.title),
    });

    const result = await resend.sendEmail({
      to: recipient.email,
      subject: `Upside · Resumo semanal (${periodKey}) — ${sp.spaceName}`,
      html,
    });

    if (result.delivered) {
      await db.insert(notificationItem).values({
        id: randomUUID(),
        spaceId: sp.spaceId,
        userId: recipient.userId,
        type: 'info',
        title: `Resumo semanal enviado (${periodKey})`,
        body: `Enviado para ${recipient.email}`,
        entityType: 'email_digest',
        entityId: dedupId,
      });
      sentCount += 1;
    }
  }

  return { sentCount };
}

const worker = new Worker(
  'maintenance',
  async (job) => {
    if (job.name === 'heartbeat') {
      console.log(`[upside-worker] heartbeat ok at ${new Date().toISOString()}`);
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
    if (job.name === 'budget-alerts') {
      return processBudgetAlerts();
    }
    if (job.name === 'pluggy-sync') {
      return checkPluggyCooldownQueue();
    }
    if (job.name === 'ai-weekly-insights') {
      return processWeeklyAiInsights();
    }
    if (job.name === 'ai-embeddings-sync') {
      return processTransactionEmbeddingsSync();
    }
    if (job.name === 'weekly-email-digest') {
      return processWeeklyEmailDigests();
    }
    return { ignored: job.name };
  },
  { connection },
);

worker.on('failed', (job, err) => {
  console.error(`[upside-worker] job ${job?.id ?? 'unknown'} failed:`, err);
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
    'daily-budget-alerts',
    { every: 12 * 60 * 60 * 1000 },
    { name: 'budget-alerts', data: {} },
  );
  await maintenanceQueue.upsertJobScheduler(
    'pluggy-sync-check',
    { every: 6 * 60 * 60 * 1000 },
    { name: 'pluggy-sync', data: {} },
  );
  await maintenanceQueue.upsertJobScheduler(
    'ai-weekly-insights',
    { every: 24 * 60 * 60 * 1000 },
    { name: 'ai-weekly-insights', data: {} },
  );
  await maintenanceQueue.upsertJobScheduler(
    'ai-embeddings-sync',
    { every: 6 * 60 * 60 * 1000 },
    { name: 'ai-embeddings-sync', data: {} },
  );
  await maintenanceQueue.upsertJobScheduler(
    'weekly-email-digest',
    { every: 24 * 60 * 60 * 1000 },
    { name: 'weekly-email-digest', data: {} },
  );
  console.log('[upside-worker] BullMQ worker running (maintenance + fx-sync + reminders + pluggy + ai + email)');
}

const shutdown = async () => {
  console.log('[upside-worker] shutting down...');
  await worker.close();
  await maintenanceQueue.close();
  await connection.quit();
  await sqlClient.end({ timeout: 5 });
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

start().catch((err) => {
  console.error('[upside-worker] failed to start:', err);
  process.exit(1);
});
