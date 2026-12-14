import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { eq } from 'drizzle-orm';
import { createDb } from './index';
import {
  category,
  financialAccount,
  investmentPosition,
  member,
  organization,
  spaceSettings,
  subscription,
  transaction,
  user,
  userPreferences,
} from './schema';

for (const candidate of ['.env', '../../.env']) {
  const fullPath = resolve(process.cwd(), candidate);
  if (existsSync(fullPath)) {
    try {
      process.loadEnvFile?.(fullPath);
    } catch {
      // ignore unreadable env
    }
  }
}

const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://stater:stater_dev@localhost:5432/stater';
const DEMO_EMAIL = process.env.DEMO_EMAIL ?? 'demo@stater.app';

async function main() {
  const { db, client } = createDb(DATABASE_URL);
  try {
    const existingUsers = await db
      .select()
      .from(user)
      .where(eq(user.email, DEMO_EMAIL))
      .limit(1);

    let userId: string;
    if (existingUsers[0]) {
      userId = existingUsers[0].id;
      console.log(`[seed-demo] Found existing user ${DEMO_EMAIL} (${userId})`);
    } else {
      userId = randomUUID();
      await db.insert(user).values({
        id: userId,
        name: 'Conta Demo Apple Review',
        email: DEMO_EMAIL,
        emailVerified: true,
      });
      await db
        .insert(userPreferences)
        .values({
          userId,
          theme: 'orange',
          locale: 'pt-BR',
          baseCurrency: 'BRL',
          privacyMode: false,
        })
        .onConflictDoNothing();
      console.log(`[seed-demo] Created demo user ${DEMO_EMAIL}`);
    }

    const existingMembership = await db
      .select()
      .from(member)
      .where(eq(member.userId, userId))
      .limit(1);

    let spaceId: string;
    if (existingMembership[0]) {
      spaceId = existingMembership[0].organizationId;
    } else {
      spaceId = randomUUID();
      await db.insert(organization).values({
        id: spaceId,
        name: 'Pessoal Demo',
        slug: `pessoal-demo-${spaceId.slice(0, 6)}`,
      });
      await db.insert(member).values({
        id: randomUUID(),
        organizationId: spaceId,
        userId,
        role: 'owner',
      });
      await db.insert(spaceSettings).values({
        organizationId: spaceId,
        kind: 'personal',
        baseCurrency: 'BRL',
        accentColor: '#F26B21',
      });
    }

    const existingAccounts = await db
      .select({ id: financialAccount.id })
      .from(financialAccount)
      .where(eq(financialAccount.spaceId, spaceId))
      .limit(1);

    if (existingAccounts.length > 0) {
      console.log('[seed-demo] Space already seeded, skipping duplicate seed.');
      return;
    }

    const checkingId = randomUUID();
    const btgInvId = randomUUID();
    const avenueId = randomUUID();
    const cardId = randomUUID();

    await db.insert(financialAccount).values([
      {
        id: checkingId,
        spaceId,
        name: 'Nubank Conta',
        type: 'checking',
        classification: 'asset',
        currency: 'BRL',
        balanceMinor: 842_550n,
        institution: 'Nubank',
        color: '#820AD1',
        logoUrl: 'https://www.google.com/s2/favicons?domain=nubank.com.br&sz=128',
      },
      {
        id: btgInvId,
        spaceId,
        name: 'BTG Investimentos',
        type: 'investment',
        classification: 'asset',
        currency: 'BRL',
        balanceMinor: 4_520_000n,
        institution: 'BTG Pactual',
        color: '#001E62',
        logoUrl: 'https://www.google.com/s2/favicons?domain=btgpactual.com&sz=128',
      },
      {
        id: avenueId,
        spaceId,
        name: 'Avenue Securities',
        type: 'investment',
        classification: 'asset',
        currency: 'USD',
        balanceMinor: 315_000n,
        institution: 'Avenue',
        color: '#00A859',
        logoUrl: 'https://www.google.com/s2/favicons?domain=avenue.us&sz=128',
      },
      {
        id: cardId,
        spaceId,
        name: 'Inter Black',
        type: 'credit_card',
        classification: 'liability',
        currency: 'BRL',
        balanceMinor: -185_490n,
        institution: 'Banco Inter',
        color: '#FF7A00',
        logoUrl: 'https://www.google.com/s2/favicons?domain=inter.co&sz=128',
      },
    ]);

    const catIncomeId = randomUUID();
    const catFoodId = randomUUID();
    const catSubId = randomUUID();

    await db.insert(category).values([
      {
        id: catIncomeId,
        spaceId,
        name: 'Salário',
        kind: 'income',
        icon: 'IconCash',
        iconColor: '#2BD97C',
        color: '#2BD97C',
      },
      {
        id: catFoodId,
        spaceId,
        name: 'Alimentação',
        kind: 'expense',
        icon: 'IconToolsKitchen2',
        iconColor: '#F26B21',
        color: '#F26B21',
      },
      {
        id: catSubId,
        spaceId,
        name: 'Assinaturas',
        kind: 'expense',
        icon: 'IconRepeat',
        iconColor: '#2F7BE0',
        color: '#2F7BE0',
      },
    ]);

    const today = new Date().toISOString().slice(0, 10);
    const ym = today.slice(0, 7);

    await db.insert(transaction).values([
      {
        id: randomUUID(),
        spaceId,
        accountId: checkingId,
        categoryId: catIncomeId,
        date: `${ym}-05`,
        description: 'Salário Mensal',
        merchantName: 'Empresa Demo',
        amountMinor: 1_250_000n,
        currency: 'BRL',
        kind: 'income',
      },
      {
        id: randomUUID(),
        spaceId,
        accountId: cardId,
        categoryId: catFoodId,
        date: `${ym}-08`,
        description: 'Supermercado Pão de Açúcar',
        merchantName: 'Pão de Açúcar',
        amountMinor: -64_250n,
        currency: 'BRL',
        kind: 'expense',
      },
      {
        id: randomUUID(),
        spaceId,
        accountId: cardId,
        categoryId: catSubId,
        date: `${ym}-10`,
        description: 'Netflix 4K',
        merchantName: 'Netflix',
        amountMinor: -5_990n,
        currency: 'BRL',
        kind: 'expense',
      },
    ]);

    await db.insert(subscription).values([
      {
        id: randomUUID(),
        spaceId,
        accountId: cardId,
        categoryId: catSubId,
        name: 'Netflix',
        catalogSlug: 'netflix',
        brandColor: '#E50914',
        amountMinor: 5_990n,
        currency: 'BRL',
        billingCycle: 'monthly',
        nextRenewalDate: today,
        status: 'active',
      },
      {
        id: randomUUID(),
        spaceId,
        accountId: cardId,
        categoryId: catSubId,
        name: 'Spotify Duo',
        catalogSlug: 'spotify',
        brandColor: '#1DB954',
        amountMinor: 2_790n,
        currency: 'BRL',
        billingCycle: 'monthly',
        nextRenewalDate: today,
        status: 'active',
      },
    ]);

    await db.insert(investmentPosition).values([
      {
        id: randomUUID(),
        spaceId,
        accountId: btgInvId,
        assetClass: 'fii',
        ticker: 'HGLG11',
        name: 'CSHG Logística FII',
        currency: 'BRL',
        country: 'BR',
        quantity: 120,
        averagePriceMinor: 15_800n,
        currentPriceMinor: 16_350n,
        currentValueMinor: 1_962_000n,
        source: 'manual',
      },
      {
        id: randomUUID(),
        spaceId,
        accountId: avenueId,
        assetClass: 'stock_us',
        ticker: 'VOO',
        name: 'Vanguard S&P 500 ETF',
        currency: 'USD',
        country: 'US',
        quantity: 6,
        averagePriceMinor: 48_000n,
        currentPriceMinor: 52_500n,
        currentValueMinor: 315_000n,
        source: 'manual',
      },
    ]);

    console.log('[seed-demo] Demo workspace seeded successfully!');
  } finally {
    await client.end({ timeout: 5 });
  }
}

main().catch((err) => {
  console.error('[seed-demo] Failed:', err);
  process.exit(1);
});
