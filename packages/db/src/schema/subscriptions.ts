import {
  bigint,
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { organization } from './auth';
import { category, financialAccount } from './finance';

export const subscription = pgTable(
  'subscription',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    accountId: text('account_id').references(() => financialAccount.id, {
      onDelete: 'set null',
    }),
    categoryId: text('category_id').references(() => category.id, {
      onDelete: 'set null',
    }),
    catalogSlug: text('catalog_slug'),
    name: text('name').notNull(),
    logoUrl: text('logo_url'),
    brandColor: text('brand_color').notNull().default('#FF6A1A'),
    billingCycle: text('billing_cycle').notNull().default('monthly'),
    amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
    currency: text('currency').notNull().default('BRL'),
    includeIof: boolean('include_iof').notNull().default(false),
    iofRateBps: integer('iof_rate_bps').notNull().default(350),
    status: text('status').notNull().default('active'),
    nextRenewalDate: text('next_renewal_date').notNull(),
    lastPaidAt: timestamp('last_paid_at', { withTimezone: true }),
    lastPaidCycle: text('last_paid_cycle'),
    lastPaidTransactionId: text('last_paid_transaction_id'),
    trialEndsAt: text('trial_ends_at'),
    reminderEnabled: boolean('reminder_enabled').notNull().default(true),
    reminderDaysBefore: integer('reminder_days_before').notNull().default(3),
    lastKnownAmountMinor: bigint('last_known_amount_minor', { mode: 'bigint' }),
    priceChangedAt: timestamp('price_changed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    notes: text('notes'),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('subscription_space_status_idx').on(table.spaceId, table.status),
    index('subscription_space_renewal_idx').on(table.spaceId, table.nextRenewalDate),
  ],
);

export const subscriptionPriceHistory = pgTable(
  'subscription_price_history',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    subscriptionId: text('subscription_id')
      .notNull()
      .references(() => subscription.id, { onDelete: 'cascade' }),
    previousAmountMinor: bigint('previous_amount_minor', { mode: 'bigint' }).notNull(),
    newAmountMinor: bigint('new_amount_minor', { mode: 'bigint' }).notNull(),
    currency: text('currency').notNull().default('BRL'),
    source: text('source').notNull().default('manual'),
    detectedAt: timestamp('detected_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('sub_price_history_sub_date_idx').on(table.subscriptionId, table.detectedAt),
  ],
);

export const subscriptionDismissedCandidate = pgTable(
  'subscription_dismissed_candidate',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    fingerprint: text('fingerprint').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('sub_dismissed_space_fp_idx').on(table.spaceId, table.fingerprint),
  ],
);
