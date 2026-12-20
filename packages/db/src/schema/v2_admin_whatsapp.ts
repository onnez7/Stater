import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { organization, user } from './auth';
import { category, transaction } from './finance';

export const globalIntegrationConfig = pgTable('global_integration_config', {
  key: text('key').primaryKey(), // 'ai_openai' | 'ai_gemini' | 'ai_ollama' | 'ai_whisper' | 'whatsapp_meta' | 'resend' | 'ai_policy' | 'system_flags'
  encryptedPayload: text('encrypted_payload'),
  publicConfig: jsonb('public_config').$type<Record<string, unknown>>(),
  maskedHint: text('masked_hint'),
  enabled: boolean('enabled').notNull().default(false),
  updatedByUserId: text('updated_by_user_id').references(() => user.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const adminAuditLog = pgTable(
  'admin_audit_log',
  {
    id: text('id').primaryKey(),
    adminUserId: text('admin_user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    action: text('action').notNull(),
    targetType: text('target_type'),
    targetId: text('target_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('admin_audit_log_created_idx').on(table.createdAt)],
);

export const distinctTransactionPair = pgTable(
  'distinct_transaction_pair',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    txIdA: text('tx_id_a')
      .notNull()
      .references(() => transaction.id, { onDelete: 'cascade' }),
    txIdB: text('tx_id_b')
      .notNull()
      .references(() => transaction.id, { onDelete: 'cascade' }),
    reason: text('reason').notNull().default('not_duplicate'), // 'not_duplicate' | 'not_transfer'
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('distinct_tx_pair_unique_idx').on(table.spaceId, table.txIdA, table.txIdB),
  ],
);

export const merchantAlias = pgTable(
  'merchant_alias',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    matchType: text('match_type').notNull().default('name'), // 'cnpj' | 'name'
    matchKey: text('match_key').notNull(),
    displayName: text('display_name').notNull(),
    categoryId: text('category_id').references(() => category.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('merchant_alias_space_key_idx').on(table.spaceId, table.matchType, table.matchKey),
  ],
);

export const whatsappLink = pgTable(
  'whatsapp_link',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    defaultSpaceId: text('default_space_id').references(() => organization.id, {
      onDelete: 'set null',
    }),
    phoneE164: text('phone_e164').notNull().unique(),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    optOutAt: timestamp('opt_out_at', { withTimezone: true }),
    proactiveEnabled: boolean('proactive_enabled').notNull().default(true),
    autoMergeEnabled: boolean('auto_merge_enabled').notNull().default(false),
    consentAcceptedAt: timestamp('consent_accepted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('whatsapp_link_user_idx').on(table.userId)],
);

export const whatsappLinkCode = pgTable(
  'whatsapp_link_code',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    code: text('code').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('whatsapp_link_code_user_idx').on(table.userId)],
);

export const whatsappMessageLog = pgTable(
  'whatsapp_message_log',
  {
    id: text('id').primaryKey(),
    metaMessageId: text('meta_message_id').notNull().unique(),
    phoneE164: text('phone_e164').notNull(),
    userId: text('user_id').references(() => user.id, { onDelete: 'set null' }),
    spaceId: text('space_id').references(() => organization.id, { onDelete: 'set null' }),
    direction: text('direction').notNull().default('inbound'), // 'inbound' | 'outbound'
    messageType: text('message_type').notNull().default('text'),
    status: text('status').notNull().default('received'), // 'received' | 'queued' | 'processed' | 'failed'
    mediaObjectKey: text('media_object_key'),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('whatsapp_msg_log_phone_idx').on(table.phoneE164, table.createdAt)],
);

export const aiUsageDaily = pgTable(
  'ai_usage_daily',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    date: text('date').notNull(), // YYYY-MM-DD
    provider: text('provider').notNull(), // 'ollama' | 'whisper' | 'openai' | 'gemini'
    task: text('task').notNull(), // 'chat' | 'categorize' | 'vision' | 'transcribe'
    requestsCount: integer('requests_count').notNull().default(0),
    estimatedCostUsdCents: integer('estimated_cost_usd_cents').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('ai_usage_daily_unique_idx').on(table.userId, table.date, table.provider, table.task),
  ],
);
