import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { organization, user } from './auth';
import { category, financialAccount } from './finance';

export const exchangeConnection = pgTable(
  'exchange_connection',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(), // 'binance' | 'mercado_bitcoin' | 'wise'
    label: text('label').notNull(),
    encryptedApiKey: text('encrypted_api_key').notNull(),
    encryptedApiSecret: text('encrypted_api_secret'),
    linkedAccountId: text('linked_account_id').references(() => financialAccount.id, {
      onDelete: 'set null',
    }),
    status: text('status').notNull().default('connected'),
    readOnlyVerified: boolean('read_only_verified').notNull().default(false),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('exchange_conn_space_provider_idx').on(table.spaceId, table.provider)],
);

export const investmentPosition = pgTable(
  'investment_position',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    accountId: text('account_id').references(() => financialAccount.id, {
      onDelete: 'set null',
    }),
    exchangeConnectionId: text('exchange_connection_id').references(
      () => exchangeConnection.id,
      { onDelete: 'set null' },
    ),
    source: text('source').notNull().default('manual'), // 'manual' | 'pluggy' | 'binance' | 'mercado_bitcoin'
    externalId: text('external_id'),
    assetClass: text('asset_class').notNull().default('stock_br'),
    ticker: text('ticker').notNull(),
    name: text('name').notNull(),
    currency: text('currency').notNull().default('BRL'),
    country: text('country').notNull().default('BR'),
    quantity: doublePrecision('quantity').notNull().default(0),
    averagePriceMinor: bigint('average_price_minor', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    currentPriceMinor: bigint('current_price_minor', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    currentValueMinor: bigint('current_value_minor', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    priceUpdatedAt: timestamp('price_updated_at', { withTimezone: true }),
    notes: text('notes'),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('inv_pos_space_class_idx').on(table.spaceId, table.assetClass),
    index('inv_pos_space_ext_idx').on(table.spaceId, table.externalId),
  ],
);

export const investmentTransaction = pgTable(
  'investment_transaction',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    positionId: text('position_id')
      .notNull()
      .references(() => investmentPosition.id, { onDelete: 'cascade' }),
    type: text('type').notNull(), // 'buy' | 'sell' | 'dividend' | 'jcp' | 'staking_yield' | 'fee'
    date: text('date').notNull(),
    quantity: doublePrecision('quantity').notNull().default(0),
    unitPriceMinor: bigint('unit_price_minor', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    totalMinor: bigint('total_minor', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    feeMinor: bigint('fee_minor', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    realizedGainMinor: bigint('realized_gain_minor', { mode: 'bigint' }),
    currency: text('currency').notNull().default('BRL'),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('inv_tx_pos_date_idx').on(table.positionId, table.date),
    index('inv_tx_space_date_idx').on(table.spaceId, table.date),
  ],
);

export const budget = pgTable(
  'budget',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    categoryId: text('category_id')
      .notNull()
      .references(() => category.id, { onDelete: 'cascade' }),
    yearMonth: text('year_month').notNull().default('recurring'),
    limitMinor: bigint('limit_minor', { mode: 'bigint' }).notNull(),
    currency: text('currency').notNull().default('BRL'),
    rolloverEnabled: boolean('rollover_enabled').notNull().default(false),
    bucket: text('bucket').notNull().default('wants'), // 'needs' | 'wants' | 'savings'
    alertThresholdPct: integer('alert_threshold_pct').notNull().default(80),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('budget_space_cat_ym_idx').on(table.spaceId, table.categoryId, table.yearMonth),
  ],
);

export const savingsGoal = pgTable(
  'savings_goal',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    accountId: text('account_id').references(() => financialAccount.id, {
      onDelete: 'set null',
    }),
    name: text('name').notNull(),
    icon: text('icon').notNull().default('target'),
    color: text('color').notNull().default('#FF6A1A'),
    currency: text('currency').notNull().default('BRL'),
    targetAmountMinor: bigint('target_amount_minor', { mode: 'bigint' }).notNull(),
    currentAmountMinor: bigint('current_amount_minor', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    targetDate: text('target_date'),
    monthlyContributionMinor: bigint('monthly_contribution_minor', { mode: 'bigint' }),
    status: text('status').notNull().default('active'), // 'active' | 'paused' | 'completed'
    notes: text('notes'),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('savings_goal_space_status_idx').on(table.spaceId, table.status)],
);
