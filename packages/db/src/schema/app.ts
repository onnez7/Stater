import { boolean, integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { organization, user } from './auth';

export const spaceSettings = pgTable('space_settings', {
  organizationId: text('organization_id')
    .primaryKey()
    .references(() => organization.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull().default('personal'),
  baseCurrency: text('base_currency').notNull().default('BRL'),
  accentColor: text('accent_color').notNull().default('#FF6A1A'),
  cnpj: text('cnpj'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export interface DashboardWidgetRecord {
  id:
    | 'net_worth'
    | 'monthly_flow'
    | 'category_spending'
    | 'subscriptions_budgets'
    | 'investments_crypto'
    | 'recent_transactions';
  visible: boolean;
  span: 'full' | 'half';
  order: number;
}

export const userPreferences = pgTable('user_preferences', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  theme: text('theme').notNull().default('orange'),
  locale: text('locale').notNull().default('pt-BR'),
  privacyMode: boolean('privacy_mode').notNull().default(false),
  baseCurrency: text('base_currency').notNull().default('BRL'),
  aiProviderMode: text('ai_provider_mode').notNull().default('local'),
  emailDigestEnabled: boolean('email_digest_enabled').notNull().default(false),
  emailAlertsEnabled: boolean('email_alerts_enabled').notNull().default(true),
  dashboardLayout: jsonb('dashboard_layout').$type<DashboardWidgetRecord[] | null>(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const appInvite = pgTable('app_invite', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  createdByUserId: text('created_by_user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  email: text('email'),
  maxUses: integer('max_uses').notNull().default(1),
  usedCount: integer('used_count').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const auditLog = pgTable('audit_log', {
  id: text('id').primaryKey(),
  spaceId: text('space_id').references(() => organization.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  metadata: jsonb('metadata').$type<Record<string, unknown>>(),
  ipAddress: text('ip_address'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
