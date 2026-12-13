import {
  boolean,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  vector,
} from 'drizzle-orm/pg-core';
import { organization, user } from './auth';
import { transaction } from './finance';

export interface AiToolTraceRecord {
  name: string;
  argumentsJson?: string;
  ok: boolean;
  summary?: string;
}

export type AiGenerativeWidgetRecord =
  | {
      type: 'kpi_grid';
      title?: string;
      items: Array<{
        label: string;
        value: string;
        tone?: 'default' | 'positive' | 'negative' | 'accent';
      }>;
    }
  | {
      type: 'bar_chart';
      title: string;
      items: Array<{
        label: string;
        value: number;
        displayValue: string;
        color?: string;
      }>;
    }
  | {
      type: 'table';
      title: string;
      columns: string[];
      rows: string[][];
    };

export const aiUserSettings = pgTable('ai_user_settings', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: 'cascade' }),
  routingMode: text('routing_mode').notNull().default('local_then_cloud'),
  cloudProvider: text('cloud_provider').notNull().default('gemini'),
  ollamaBaseUrl: text('ollama_base_url'),
  ollamaChatModel: text('ollama_chat_model').notNull().default('qwen3:14b'),
  ollamaFastModel: text('ollama_fast_model').notNull().default('qwen3:8b'),
  ollamaVisionModel: text('ollama_vision_model').notNull().default('qwen2.5vl:7b'),
  ollamaEmbedModel: text('ollama_embed_model').notNull().default('nomic-embed-text'),
  whisperUrl: text('whisper_url'),
  openaiModel: text('openai_model').notNull().default('gpt-4.1-mini'),
  geminiModel: text('gemini_model').notNull().default('gemini-2.5-flash'),
  encryptedOpenaiKey: text('encrypted_openai_key'),
  encryptedGeminiKey: text('encrypted_gemini_key'),
  anonymizeCloudData: boolean('anonymize_cloud_data').notNull().default(true),
  autoCategorizeEnabled: boolean('auto_categorize_enabled').notNull().default(true),
  weeklyInsightsEnabled: boolean('weekly_insights_enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const aiConversation = pgTable(
  'ai_conversation',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    title: text('title').notNull().default('Nova conversa'),
    contextScreen: text('context_screen'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('ai_conversation_space_user_updated_idx').on(
      table.spaceId,
      table.userId,
      table.updatedAt,
    ),
  ],
);

export const aiMessage = pgTable(
  'ai_message',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => aiConversation.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    content: text('content').notNull(),
    provider: text('provider'),
    locality: text('locality'),
    model: text('model'),
    toolCalls: jsonb('tool_calls').$type<AiToolTraceRecord[] | null>(),
    widgets: jsonb('widgets').$type<AiGenerativeWidgetRecord[] | null>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('ai_message_conv_created_idx').on(table.conversationId, table.createdAt)],
);

export const aiInsight = pgTable(
  'ai_insight',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    periodKey: text('period_key').notNull(),
    kind: text('kind').notNull(),
    severity: text('severity').notNull().default('info'),
    title: text('title').notNull(),
    body: text('body').notNull(),
    metricJson: jsonb('metric_json').$type<Record<string, unknown> | null>(),
    dismissedAt: timestamp('dismissed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('ai_insight_space_period_kind_idx').on(
      table.spaceId,
      table.periodKey,
      table.kind,
    ),
  ],
);

export const transactionEmbedding = pgTable(
  'transaction_embedding',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    transactionId: text('transaction_id')
      .notNull()
      .unique()
      .references(() => transaction.id, { onDelete: 'cascade' }),
    model: text('model').notNull(),
    contentHash: text('content_hash').notNull(),
    embedding: vector('embedding', { dimensions: 768 }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('transaction_embedding_space_idx').on(table.spaceId)],
);

export const mcpOauthClient = pgTable('mcp_oauth_client', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  redirectUris: jsonb('redirect_uris').$type<string[]>().notNull(),
  grantTypes: jsonb('grant_types').$type<string[]>().notNull(),
  tokenEndpointAuthMethod: text('token_endpoint_auth_method').notNull().default('none'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const mcpOauthCode = pgTable('mcp_oauth_code', {
  codeHash: text('code_hash').primaryKey(),
  clientId: text('client_id')
    .notNull()
    .references(() => mcpOauthClient.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  spaceId: text('space_id')
    .notNull()
    .references(() => organization.id, { onDelete: 'cascade' }),
  redirectUri: text('redirect_uri').notNull(),
  scope: text('scope').notNull(),
  codeChallenge: text('code_challenge').notNull(),
  codeChallengeMethod: text('code_challenge_method').notNull().default('S256'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const mcpAccessToken = pgTable(
  'mcp_access_token',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    clientId: text('client_id').references(() => mcpOauthClient.id, { onDelete: 'set null' }),
    label: text('label').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    tokenPrefix: text('token_prefix').notNull(),
    scopes: jsonb('scopes').$type<string[]>().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('mcp_access_token_space_user_idx').on(table.spaceId, table.userId)],
);
