import { randomUUID } from 'node:crypto';
import { DEFAULT_CATEGORIES, FALLBACK_RATES_TO_BRL, type RatesToBrl } from '@stater/core';
import {
  balanceSnapshot,
  category,
  exchangeRate,
  spaceSettings,
  type Database,
} from '@stater/db';
import type { Currency } from '@stater/validators';
import { desc, eq } from 'drizzle-orm';

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function getSpaceBaseCurrency(db: Database, spaceId: string): Promise<Currency> {
  const [settings] = await db
    .select({ baseCurrency: spaceSettings.baseCurrency })
    .from(spaceSettings)
    .where(eq(spaceSettings.organizationId, spaceId))
    .limit(1);

  return (settings?.baseCurrency as Currency | undefined) ?? 'BRL';
}

export async function getLatestRatesToBrl(db: Database): Promise<{
  rates: RatesToBrl;
  lastUpdated: string | null;
}> {
  const rows = await db
    .select()
    .from(exchangeRate)
    .where(eq(exchangeRate.quoteCurrency, 'BRL'))
    .orderBy(desc(exchangeRate.date));

  const rates: RatesToBrl = { ...FALLBACK_RATES_TO_BRL };
  const seen = new Set<string>();
  let lastUpdated: string | null = null;

  for (const row of rows) {
    if (!seen.has(row.baseCurrency) && row.baseCurrency in rates) {
      rates[row.baseCurrency as Currency] = row.rate;
      seen.add(row.baseCurrency);
      if (!lastUpdated || row.date > lastUpdated) {
        lastUpdated = row.date;
      }
    }
  }

  return { rates, lastUpdated };
}

export async function ensureDefaultCategories(db: Database, spaceId: string): Promise<void> {
  const existing = await db
    .select({ id: category.id })
    .from(category)
    .where(eq(category.spaceId, spaceId))
    .limit(1);

  if (existing.length > 0) return;

  await db.insert(category).values(
    DEFAULT_CATEGORIES.map((item) => ({
      id: randomUUID(),
      spaceId,
      name: item.name,
      kind: item.kind,
      icon: item.icon,
      color: item.color,
      isSystem: true,
    })),
  );
}

export async function upsertAccountSnapshot(
  db: Database,
  params: {
    spaceId: string;
    accountId: string;
    date?: string;
    balanceMinor: bigint;
    currency: string;
  },
): Promise<void> {
  const date = params.date ?? todayIsoDate();
  await db
    .insert(balanceSnapshot)
    .values({
      id: randomUUID(),
      spaceId: params.spaceId,
      accountId: params.accountId,
      date,
      balanceMinor: params.balanceMinor,
      currency: params.currency,
    })
    .onConflictDoUpdate({
      target: [balanceSnapshot.accountId, balanceSnapshot.date],
      set: {
        balanceMinor: params.balanceMinor,
        currency: params.currency,
      },
    });
}
