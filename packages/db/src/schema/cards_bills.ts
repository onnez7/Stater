import { sql } from 'drizzle-orm';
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
import { organization, user } from './auth';
import { category, financialAccount } from './finance';

export const creditCardProfile = pgTable(
  'credit_card_profile',
  {
    accountId: text('account_id')
      .primaryKey()
      .references(() => financialAccount.id, { onDelete: 'cascade' }),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    closingDay: integer('closing_day').notNull().default(25),
    dueDay: integer('due_day').notNull().default(5),
    creditLimitMinor: bigint('credit_limit_minor', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    availableLimitMinor: bigint('available_limit_minor', { mode: 'bigint' }),
    spendingLimitMinor: bigint('spending_limit_minor', { mode: 'bigint' }),
    brand: text('brand').notNull().default('mastercard'),
    level: text('level').notNull().default('standard'),
    lastFourDigits: text('last_four_digits'),
    color: text('color').notNull().default('#005AFF'),
    logoUrl: text('logo_url'),
    defaultPaymentAccountId: text('default_payment_account_id').references(
      () => financialAccount.id,
      { onDelete: 'set null' },
    ),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('credit_card_profile_space_idx').on(table.spaceId)],
);

export const installmentPlan = pgTable(
  'installment_plan',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    accountId: text('account_id')
      .notNull()
      .references(() => financialAccount.id, { onDelete: 'cascade' }),
    categoryId: text('category_id').references(() => category.id, { onDelete: 'set null' }),
    description: text('description').notNull(),
    totalAmountMinor: bigint('total_amount_minor', { mode: 'bigint' }).notNull(),
    installmentCount: integer('installment_count').notNull(),
    firstDate: text('first_date').notNull(),
    currency: text('currency').notNull().default('BRL'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('installment_plan_space_idx').on(table.spaceId)],
);

export const cardStatement = pgTable(
  'card_statement',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    accountId: text('account_id')
      .notNull()
      .references(() => financialAccount.id, { onDelete: 'cascade' }),
    referenceMonth: text('reference_month').notNull(),
    periodStart: text('period_start').notNull(),
    periodEnd: text('period_end').notNull(),
    closingDate: text('closing_date').notNull(),
    dueDate: text('due_date').notNull(),
    status: text('status').notNull().default('open'),
    paidMinor: bigint('paid_minor', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    paymentTransferGroupId: text('payment_transfer_group_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('card_statement_account_month_idx').on(table.accountId, table.referenceMonth),
    index('card_statement_space_due_idx').on(table.spaceId, table.dueDate),
  ],
);

export const scheduledBill = pgTable(
  'scheduled_bill',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    accountId: text('account_id').references(() => financialAccount.id, { onDelete: 'set null' }),
    categoryId: text('category_id').references(() => category.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    kind: text('kind').notNull().default('payable'),
    amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
    currency: text('currency').notNull().default('BRL'),
    dueDate: text('due_date').notNull(),
    recurrence: text('recurrence').notNull().default('once'),
    status: text('status').notNull().default('pending'),
    reminderDaysBefore: integer('reminder_days_before').notNull().default(3),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    paidTransactionId: text('paid_transaction_id'),
    notes: text('notes'),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('scheduled_bill_space_due_idx').on(table.spaceId, table.dueDate)],
);

export const pluggyCredential = pgTable('pluggy_credential', {
  spaceId: text('space_id')
    .primaryKey()
    .references(() => organization.id, { onDelete: 'cascade' }),
  updatedByUserId: text('updated_by_user_id').references(() => user.id, {
    onDelete: 'set null',
  }),
  encryptedClientId: text('encrypted_client_id').notNull(),
  encryptedClientSecret: text('encrypted_client_secret').notNull(),
  encryptedWebhookSigningSecret: text('encrypted_webhook_signing_secret'),
  encryptedPreviousWebhookSigningSecret: text('encrypted_previous_webhook_signing_secret'),
  webhookKey: text('webhook_key').notNull().unique(),
  status: text('status').notNull().default('configured'),
  lastTestedAt: timestamp('last_tested_at', { withTimezone: true }),
  rotatedAt: timestamp('rotated_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const bankConnection = pgTable(
  'bank_connection',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull().default('pluggy'),
    externalItemId: text('external_item_id').notNull(),
    institutionName: text('institution_name').notNull(),
    institutionLogo: text('institution_logo'),
    status: text('status').notNull().default('connected'),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    lastError: text('last_error'),
    syncCooldownMinutes: integer('sync_cooldown_minutes').notNull().default(360),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('bank_connection_space_provider_item_idx').on(
      table.spaceId,
      table.provider,
      table.externalItemId,
    ),
  ],
);

export const bankConnectionAccountMap = pgTable(
  'bank_connection_account_map',
  {
    id: text('id').primaryKey(),
    connectionId: text('connection_id')
      .notNull()
      .references(() => bankConnection.id, { onDelete: 'cascade' }),
    externalAccountId: text('external_account_id').notNull(),
    financialAccountId: text('financial_account_id')
      .notNull()
      .references(() => financialAccount.id, { onDelete: 'cascade' }),
    lastTxSyncedAt: timestamp('last_tx_synced_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('bank_conn_acct_map_idx').on(table.connectionId, table.externalAccountId),
  ],
);

export const pushToken = pgTable('push_token', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  platform: text('platform').notNull().default('ios'),
  deviceName: text('device_name'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }).notNull().defaultNow(),
});

export const notificationItem = pgTable(
  'notification_item',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    type: text('type').notNull().default('info'),
    title: text('title').notNull(),
    body: text('body').notNull(),
    entityType: text('entity_type'),
    entityId: text('entity_id'),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('notification_item_user_created_idx').on(table.userId, table.createdAt)],
);

export const pluggyWebhookEvent = pgTable(
  'pluggy_webhook_event',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
    event: text('event').notNull(),
    itemId: text('item_id'),
    eventId: text('event_id'),
    verified: boolean('verified').notNull().default(false),
    error: text('error'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('pluggy_webhook_event_received_idx').on(table.receivedAt)],
);
