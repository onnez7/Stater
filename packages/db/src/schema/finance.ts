import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { organization } from './auth';

export interface RuleCondition {
  field: 'description' | 'merchantName' | 'amountMinor' | 'accountId' | 'kind';
  operator: 'contains' | 'starts_with' | 'equals' | 'regex' | 'gt' | 'lt';
  value: string;
}

export interface RuleActions {
  categoryId?: string | null;
  merchantName?: string | null;
  tagIds?: string[];
}

export const financialAccount = pgTable(
  'financial_account',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    type: text('type').notNull().default('checking'),
    classification: text('classification').notNull().default('asset'),
    currency: text('currency').notNull().default('BRL'),
    balanceMinor: bigint('balance_minor', { mode: 'bigint' }).notNull().default(sql`0`),
    pluggyBalanceMinor: bigint('pluggy_balance_minor', { mode: 'bigint' }),
    accountNumber: text('account_number'),
    ownerTaxId: text('owner_tax_id'),
    institution: text('institution'),
    logoUrl: text('logo_url'),
    color: text('color').notNull().default('#005AFF'),
    source: text('source').notNull().default('manual'),
    includeInNetWorth: boolean('include_in_net_worth').notNull().default(true),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('financial_account_space_idx').on(table.spaceId)],
);

export const balanceSnapshot = pgTable(
  'balance_snapshot',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    accountId: text('account_id')
      .notNull()
      .references(() => financialAccount.id, { onDelete: 'cascade' }),
    date: text('date').notNull(),
    balanceMinor: bigint('balance_minor', { mode: 'bigint' }).notNull(),
    currency: text('currency').notNull().default('BRL'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('balance_snapshot_account_date_idx').on(table.accountId, table.date)],
);

export const category = pgTable(
  'category',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    parentId: text('parent_id'),
    name: text('name').notNull(),
    kind: text('kind').notNull().default('expense'),
    icon: text('icon').notNull().default('IconTag'),
    iconColor: text('icon_color'),
    color: text('color').notNull().default('#F26B21'),
    isSystem: boolean('is_system').notNull().default(false),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('category_space_kind_idx').on(table.spaceId, table.kind)],
);

export const tag = pgTable(
  'tag',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    color: text('color').notNull().default('#2B6BFF'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex('tag_space_name_idx').on(table.spaceId, table.name)],
);

export const transaction = pgTable(
  'transaction',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    accountId: text('account_id')
      .notNull()
      .references(() => financialAccount.id, { onDelete: 'cascade' }),
    categoryId: text('category_id').references(() => category.id, { onDelete: 'set null' }),
    date: text('date').notNull(),
    description: text('description').notNull(),
    merchantName: text('merchant_name'),
    amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
    currency: text('currency').notNull().default('BRL'),
    kind: text('kind').notNull().default('expense'),
    status: text('status').notNull().default('posted'),
    origin: text('origin').notNull().default('manual'),
    reviewStatus: text('review_status').notNull().default('confirmed'),
    mergedIntoId: text('merged_into_id'),
    transferGroupId: text('transfer_group_id'),
    transferIgnore: boolean('transfer_ignore').notNull().default(false),
    notes: text('notes'),
    externalId: text('external_id'),
    receiptUrl: text('receipt_url'),
    merchantCnpj: text('merchant_cnpj'),
    extractedItems: jsonb('extracted_items').$type<
      Array<{ name: string; qty?: number; priceMinor?: number }>
    >(),
    installmentPlanId: text('installment_plan_id'),
    installmentNumber: integer('installment_number'),
    installmentTotal: integer('installment_total'),
    statementMonth: text('statement_month'),
    connectionId: text('connection_id'),
    subscriptionId: text('subscription_id'),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('tx_space_date_idx').on(table.spaceId, table.date),
    index('tx_account_date_idx').on(table.accountId, table.date),
    uniqueIndex('tx_space_external_unique_idx').on(table.spaceId, table.externalId)
      .where(sql`${table.externalId} is not null and ${table.deletedAt} is null`),
    index('tx_account_external_idx').on(table.accountId, table.externalId),
    index('tx_transfer_group_idx').on(table.transferGroupId),
  ],
);

export const transactionSplit = pgTable('transaction_split', {
  id: text('id').primaryKey(),
  spaceId: text('space_id')
    .notNull()
    .references(() => organization.id, { onDelete: 'cascade' }),
  transactionId: text('transaction_id')
    .notNull()
    .references(() => transaction.id, { onDelete: 'cascade' }),
  categoryId: text('category_id').references(() => category.id, { onDelete: 'set null' }),
  amountMinor: bigint('amount_minor', { mode: 'bigint' }).notNull(),
  notes: text('notes'),
});

export const transactionTag = pgTable(
  'transaction_tag',
  {
    transactionId: text('transaction_id')
      .notNull()
      .references(() => transaction.id, { onDelete: 'cascade' }),
    tagId: text('tag_id')
      .notNull()
      .references(() => tag.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.transactionId, table.tagId] })],
);

export const rule = pgTable('rule', {
  id: text('id').primaryKey(),
  spaceId: text('space_id')
    .notNull()
    .references(() => organization.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  priority: integer('priority').notNull().default(100),
  enabled: boolean('enabled').notNull().default(true),
  conditions: jsonb('conditions').$type<RuleCondition[]>().notNull(),
  actions: jsonb('actions').$type<RuleActions>().notNull(),
  matchCount: integer('match_count').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const exchangeRate = pgTable(
  'exchange_rate',
  {
    id: text('id').primaryKey(),
    baseCurrency: text('base_currency').notNull(),
    quoteCurrency: text('quote_currency').notNull(),
    date: text('date').notNull(),
    rate: doublePrecision('rate').notNull(),
    source: text('source').notNull().default('manual'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('exchange_rate_pair_date_idx').on(
      table.baseCurrency,
      table.quoteCurrency,
      table.date,
    ),
  ],
);

// Journal survives actor deletion. Store only identifiers and integrity checks.
export const financialRecovery = pgTable('financial_recovery', {
 id:text('id').primaryKey(),
 spaceId:text('space_id').notNull().references(()=>organization.id,{onDelete:'cascade'}),
 actorId:text('actor_id').notNull(),
 keepId:text('keep_id').notNull(),
 archiveId:text('archive_id').notNull(),
 action:text('action').notNull(),
 changes:jsonb('changes').$type<{links:Record<string,string[]>;pairs:{keep:string;archive:string}[];proof:string}>().notNull(),
 createdAt:timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),
 undoneAt:timestamp('undone_at',{withTimezone:true}),
 undoneBy:text('undone_by')
},t=>[index('recovery_space_idx').on(t.spaceId,t.createdAt)]);
