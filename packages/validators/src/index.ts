import { z } from 'zod';

export const spaceKindSchema = z.enum(['personal', 'work', 'business']);
export type SpaceKind = z.infer<typeof spaceKindSchema>;

export const currencySchema = z.enum(['BRL', 'USD', 'EUR', 'GBP', 'BTC']);
export type Currency = z.infer<typeof currencySchema>;

export const spaceRoleSchema = z.enum(['owner', 'admin', 'editor', 'viewer']);
export type SpaceRole = z.infer<typeof spaceRoleSchema>;

export const themeSchema = z.enum(['dark', 'light', 'system']);
export type ThemePreference = z.infer<typeof themeSchema>;

export const localeSchema = z.enum(['pt-BR', 'en-US']);
export type LocalePreference = z.infer<typeof localeSchema>;

export const aiProviderModeSchema = z.enum(['local', 'hybrid', 'cloud']);
export type AiProviderMode = z.infer<typeof aiProviderModeSchema>;

const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Cor deve estar no formato #RRGGBB');

const optionalCnpjSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/\D/g, ''))
  .refine((v) => v.length === 0 || v.length === 14, {
    message: 'CNPJ deve ter 14 digitos',
  })
  .transform((v) => (v.length === 0 ? null : v))
  .nullable()
  .optional();

export const createSpaceSchema = z.object({
  name: z.string().trim().min(2, 'Nome muito curto').max(48, 'Nome muito longo'),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Slug deve conter apenas letras minusculas, numeros e hifens')
    .min(2)
    .max(48)
    .optional(),
  kind: spaceKindSchema.default('personal'),
  baseCurrency: currencySchema.default('BRL'),
  accentColor: hexColorSchema.default('#FF6A1A'),
  cnpj: optionalCnpjSchema,
});
export type CreateSpaceInput = z.infer<typeof createSpaceSchema>;

export const updateSpaceSchema = z.object({
  spaceId: z.string().min(1),
  name: z.string().trim().min(2).max(48).optional(),
  kind: spaceKindSchema.optional(),
  baseCurrency: currencySchema.optional(),
  accentColor: hexColorSchema.optional(),
  cnpj: optionalCnpjSchema,
});
export type UpdateSpaceInput = z.infer<typeof updateSpaceSchema>;

export const userPreferencesSchema = z.object({
  theme: themeSchema.optional(),
  locale: localeSchema.optional(),
  privacyMode: z.boolean().optional(),
  baseCurrency: currencySchema.optional(),
  aiProviderMode: aiProviderModeSchema.optional(),
});
export type UpdateUserPreferencesInput = z.infer<typeof userPreferencesSchema>;

export const createInviteSchema = z.object({
  email: z
    .string()
    .trim()
    .email('E-mail invalido')
    .optional()
    .or(z.literal(''))
    .transform((v) => (v && v.length > 0 ? v.toLowerCase() : undefined)),
  maxUses: z.number().int().min(1).max(100).default(1),
  expiresInDays: z.number().int().min(1).max(90).default(7),
});
export type CreateInviteInput = z.infer<typeof createInviteSchema>;

export const signUpWithInviteSchema = z.object({
  name: z.string().trim().min(2, 'Informe seu nome').max(80),
  email: z.string().trim().email('E-mail invalido').toLowerCase(),
  password: z.string().min(8, 'Senha deve ter ao menos 8 caracteres').max(128),
  inviteCode: z.string().trim().optional(),
});
export type SignUpWithInviteInput = z.infer<typeof signUpWithInviteSchema>;

// --- Fase 1: Nucleo Financeiro ---

export const minorAmountSchema = z.union([
  z.bigint(),
  z
    .number()
    .int('Valor deve ser inteiro em menor unidade')
    .transform((n) => BigInt(n)),
  z
    .string()
    .trim()
    .regex(/^-?\d+$/, 'Valor inteiro invalido')
    .transform((s) => BigInt(s)),
]);

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data deve estar no formato YYYY-MM-DD');

export const accountTypeSchema = z.enum([
  'checking',
  'savings',
  'credit_card',
  'investment',
  'crypto',
  'cash',
  'property',
  'vehicle',
  'loan',
  'other_asset',
  'other_liability',
]);
export type AccountType = z.infer<typeof accountTypeSchema>;

export const accountClassificationSchema = z.enum(['asset', 'liability']);
export type AccountClassification = z.infer<typeof accountClassificationSchema>;

export const createAccountSchema = z.object({
  name: z.string().trim().min(2, 'Nome muito curto').max(64),
  type: accountTypeSchema.default('checking'),
  classification: accountClassificationSchema.optional(),
  currency: currencySchema.default('BRL'),
  balanceMinor: minorAmountSchema.default(0n),
  institution: z.string().trim().max(64).optional().nullable(),
  color: hexColorSchema.default('#FF6A1A'),
  includeInNetWorth: z.boolean().default(true),
});
export type CreateAccountInput = z.infer<typeof createAccountSchema>;

export const updateAccountSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(64).optional(),
  type: accountTypeSchema.optional(),
  classification: accountClassificationSchema.optional(),
  institution: z.string().trim().max(64).optional().nullable(),
  color: hexColorSchema.optional(),
  includeInNetWorth: z.boolean().optional(),
});
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

export const adjustBalanceSchema = z.object({
  accountId: z.string().min(1),
  newBalanceMinor: minorAmountSchema,
  createAdjustmentTransaction: z.boolean().default(false),
  note: z.string().trim().max(160).optional(),
});
export type AdjustBalanceInput = z.infer<typeof adjustBalanceSchema>;

export const categoryKindSchema = z.enum(['expense', 'income', 'transfer']);
export type CategoryKind = z.infer<typeof categoryKindSchema>;

export const createCategorySchema = z.object({
  name: z.string().trim().min(2).max(48),
  kind: categoryKindSchema.default('expense'),
  parentId: z.string().min(1).optional().nullable(),
  icon: z.string().trim().min(1).max(32).default('tag'),
  color: hexColorSchema.default('#FF6A1A'),
});
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(48).optional(),
  icon: z.string().trim().min(1).max(32).optional(),
  color: hexColorSchema.optional(),
});
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export const createTagSchema = z.object({
  name: z.string().trim().min(1).max(32),
  color: hexColorSchema.default('#2B6BFF'),
});
export type CreateTagInput = z.infer<typeof createTagSchema>;

export const transactionKindSchema = z.enum(['expense', 'income', 'transfer']);
export type TransactionKind = z.infer<typeof transactionKindSchema>;

export const transactionStatusSchema = z.enum(['posted', 'pending']);
export type TransactionStatus = z.infer<typeof transactionStatusSchema>;

export const transactionSplitInputSchema = z.object({
  categoryId: z.string().min(1).nullable(),
  amountMinor: minorAmountSchema,
  notes: z.string().trim().max(160).optional().nullable(),
});
export type TransactionSplitInput = z.infer<typeof transactionSplitInputSchema>;

export const createTransactionSchema = z.object({
  accountId: z.string().min(1),
  categoryId: z.string().min(1).optional().nullable(),
  date: isoDateSchema,
  description: z.string().trim().min(1, 'Informe a descricao').max(160),
  merchantName: z.string().trim().max(80).optional().nullable(),
  amountMinor: minorAmountSchema,
  kind: transactionKindSchema.default('expense'),
  status: transactionStatusSchema.default('posted'),
  notes: z.string().trim().max(500).optional().nullable(),
  tagIds: z.array(z.string().min(1)).optional(),
  splits: z.array(transactionSplitInputSchema).optional(),
});
export type CreateTransactionInput = z.infer<typeof createTransactionSchema>;

export const updateTransactionSchema = z.object({
  id: z.string().min(1),
  accountId: z.string().min(1).optional(),
  categoryId: z.string().min(1).optional().nullable(),
  date: isoDateSchema.optional(),
  description: z.string().trim().min(1).max(160).optional(),
  merchantName: z.string().trim().max(80).optional().nullable(),
  amountMinor: minorAmountSchema.optional(),
  kind: transactionKindSchema.optional(),
  status: transactionStatusSchema.optional(),
  notes: z.string().trim().max(500).optional().nullable(),
  tagIds: z.array(z.string().min(1)).optional(),
  splits: z.array(transactionSplitInputSchema).optional(),
});
export type UpdateTransactionInput = z.infer<typeof updateTransactionSchema>;

export const createTransferSchema = z.object({
  fromAccountId: z.string().min(1),
  toAccountId: z.string().min(1),
  amountMinor: minorAmountSchema,
  destinationAmountMinor: minorAmountSchema.optional(),
  date: isoDateSchema,
  description: z.string().trim().min(1).max(160).default('Transferência entre contas'),
  notes: z.string().trim().max(500).optional().nullable(),
});
export type CreateTransferInput = z.infer<typeof createTransferSchema>;

export const listTransactionsFilterSchema = z.object({
  search: z.string().trim().optional(),
  accountId: z.string().min(1).optional(),
  categoryId: z.string().min(1).optional(),
  tagId: z.string().min(1).optional(),
  kind: transactionKindSchema.optional(),
  dateFrom: isoDateSchema.optional(),
  dateTo: isoDateSchema.optional(),
  limit: z.number().int().min(1).max(200).default(50),
  offset: z.number().int().min(0).default(0),
});
export type ListTransactionsFilter = z.infer<typeof listTransactionsFilterSchema>;

export const bulkUpdateTransactionsSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(200),
  categoryId: z.string().min(1).nullable().optional(),
  addTagIds: z.array(z.string().min(1)).optional(),
  delete: z.boolean().optional(),
});
export type BulkUpdateTransactionsInput = z.infer<typeof bulkUpdateTransactionsSchema>;

export const ruleFieldSchema = z.enum([
  'description',
  'merchantName',
  'amountMinor',
  'accountId',
  'kind',
]);
export type RuleField = z.infer<typeof ruleFieldSchema>;

export const ruleOperatorSchema = z.enum([
  'contains',
  'starts_with',
  'equals',
  'regex',
  'gt',
  'lt',
]);
export type RuleOperator = z.infer<typeof ruleOperatorSchema>;

export const ruleConditionSchema = z.object({
  field: ruleFieldSchema,
  operator: ruleOperatorSchema,
  value: z.string().trim().min(1),
});
export type RuleConditionInput = z.infer<typeof ruleConditionSchema>;

export const ruleActionSchema = z.object({
  categoryId: z.string().min(1).optional().nullable(),
  merchantName: z.string().trim().max(80).optional().nullable(),
  tagIds: z.array(z.string().min(1)).optional(),
});
export type RuleActionInput = z.infer<typeof ruleActionSchema>;

export const createRuleSchema = z.object({
  name: z.string().trim().min(2).max(80),
  priority: z.number().int().min(1).max(1000).default(100),
  enabled: z.boolean().default(true),
  conditions: z.array(ruleConditionSchema).min(1),
  actions: ruleActionSchema,
});
export type CreateRuleInput = z.infer<typeof createRuleSchema>;

export const updateRuleSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(80).optional(),
  priority: z.number().int().min(1).max(1000).optional(),
  enabled: z.boolean().optional(),
  conditions: z.array(ruleConditionSchema).min(1).optional(),
  actions: ruleActionSchema.optional(),
});
export type UpdateRuleInput = z.infer<typeof updateRuleSchema>;

export const importFormatSchema = z.enum(['csv', 'ofx']);
export type ImportFormat = z.infer<typeof importFormatSchema>;

export const csvColumnMappingSchema = z.object({
  dateColumn: z.string().min(1),
  descriptionColumn: z.string().min(1),
  amountColumn: z.string().min(1),
  invertSign: z.boolean().default(false),
});
export type CsvColumnMapping = z.infer<typeof csvColumnMappingSchema>;

export const previewImportSchema = z.object({
  accountId: z.string().min(1),
  format: importFormatSchema,
  content: z.string().min(1).max(5_000_000),
  mapping: csvColumnMappingSchema.optional(),
});
export type PreviewImportInput = z.infer<typeof previewImportSchema>;

export const commitImportSchema = z.object({
  accountId: z.string().min(1),
  format: importFormatSchema,
  content: z.string().min(1).max(5_000_000),
  mapping: csvColumnMappingSchema.optional(),
  skipDuplicates: z.boolean().default(true),
});
export type CommitImportInput = z.infer<typeof commitImportSchema>;

export const upsertExchangeRateSchema = z.object({
  baseCurrency: currencySchema,
  quoteCurrency: currencySchema.default('BRL'),
  rate: z.number().positive(),
  date: isoDateSchema.optional(),
});
export type UpsertExchangeRateInput = z.infer<typeof upsertExchangeRateSchema>;

// --- Fase 2: Cartoes, Faturas, Contas a Pagar/Receber, Pluggy & Push ---

export const cardBrandSchema = z.enum([
  'visa',
  'mastercard',
  'elo',
  'amex',
  'hipercard',
  'other',
]);
export type CardBrand = z.infer<typeof cardBrandSchema>;

export const upsertCardProfileSchema = z.object({
  accountId: z.string().min(1),
  closingDay: z.number().int().min(1).max(31),
  dueDay: z.number().int().min(1).max(31),
  creditLimitMinor: minorAmountSchema,
  spendingLimitMinor: minorAmountSchema.nullable().optional(),
  brand: cardBrandSchema.default('mastercard'),
  lastFourDigits: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'Informe 4 digitos')
    .nullable()
    .optional()
    .or(z.literal('').transform(() => null)),
  defaultPaymentAccountId: z.string().min(1).nullable().optional(),
});
export type UpsertCardProfileInput = z.infer<typeof upsertCardProfileSchema>;

export const createCardWithAccountSchema = z.object({
  name: z.string().trim().min(2).max(64),
  institution: z.string().trim().max(64).optional().nullable(),
  currency: currencySchema.default('BRL'),
  color: hexColorSchema.default('#FF6A1A'),
  closingDay: z.number().int().min(1).max(31).default(25),
  dueDay: z.number().int().min(1).max(31).default(5),
  creditLimitMinor: minorAmountSchema.default(0n),
  spendingLimitMinor: minorAmountSchema.nullable().optional(),
  brand: cardBrandSchema.default('mastercard'),
  lastFourDigits: z
    .string()
    .trim()
    .regex(/^\d{4}$/)
    .nullable()
    .optional()
    .or(z.literal('').transform(() => null)),
  defaultPaymentAccountId: z.string().min(1).nullable().optional(),
});
export type CreateCardWithAccountInput = z.infer<typeof createCardWithAccountSchema>;

export const createInstallmentPurchaseSchema = z.object({
  accountId: z.string().min(1),
  categoryId: z.string().min(1).nullable().optional(),
  description: z.string().trim().min(1).max(160),
  merchantName: z.string().trim().max(80).nullable().optional(),
  totalAmountMinor: minorAmountSchema,
  installmentCount: z.number().int().min(1).max(48),
  firstDate: isoDateSchema,
  notes: z.string().trim().max(500).nullable().optional(),
});
export type CreateInstallmentPurchaseInput = z.infer<typeof createInstallmentPurchaseSchema>;

export const payStatementSchema = z.object({
  cardAccountId: z.string().min(1),
  referenceMonth: z.string().regex(/^\d{4}-\d{2}$/),
  fromAccountId: z.string().min(1),
  amountMinor: minorAmountSchema.optional(),
  paidDate: isoDateSchema.optional(),
});
export type PayStatementInput = z.infer<typeof payStatementSchema>;

export const billKindSchema = z.enum(['payable', 'receivable']);
export type BillKind = z.infer<typeof billKindSchema>;

export const billRecurrenceSchema = z.enum(['once', 'weekly', 'monthly', 'yearly']);
export type BillRecurrence = z.infer<typeof billRecurrenceSchema>;

export const billStatusSchema = z.enum(['pending', 'paid', 'overdue', 'cancelled']);
export type BillStatus = z.infer<typeof billStatusSchema>;

export const createBillSchema = z.object({
  title: z.string().trim().min(2).max(120),
  kind: billKindSchema.default('payable'),
  amountMinor: minorAmountSchema,
  currency: currencySchema.default('BRL'),
  dueDate: isoDateSchema,
  recurrence: billRecurrenceSchema.default('once'),
  accountId: z.string().min(1).nullable().optional(),
  categoryId: z.string().min(1).nullable().optional(),
  reminderDaysBefore: z.number().int().min(0).max(30).default(3),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type CreateBillInput = z.infer<typeof createBillSchema>;

export const updateBillSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(2).max(120).optional(),
  kind: billKindSchema.optional(),
  amountMinor: minorAmountSchema.optional(),
  dueDate: isoDateSchema.optional(),
  recurrence: billRecurrenceSchema.optional(),
  accountId: z.string().min(1).nullable().optional(),
  categoryId: z.string().min(1).nullable().optional(),
  reminderDaysBefore: z.number().int().min(0).max(30).optional(),
  status: billStatusSchema.optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type UpdateBillInput = z.infer<typeof updateBillSchema>;

export const markBillPaidSchema = z.object({
  id: z.string().min(1),
  accountId: z.string().min(1).optional(),
  paidDate: isoDateSchema.optional(),
  createTransaction: z.boolean().default(true),
});
export type MarkBillPaidInput = z.infer<typeof markBillPaidSchema>;

export const savePluggyCredentialsSchema = z.object({
  clientId: z.string().trim().min(4, 'Informe o Client ID da Pluggy').optional(),
  clientSecret: z.string().trim().min(4, 'Informe o Client Secret da Pluggy').optional(),
  webhookSigningSecret: z.string().trim().max(256).optional().nullable(),
  testConnection: z.boolean().default(true),
});
export type SavePluggyCredentialsInput = z.infer<typeof savePluggyCredentialsSchema>;

export const savePluggyWebhookSecretSchema = z.object({
  webhookSigningSecret: z.string().trim().max(256).nullable(),
});
export type SavePluggyWebhookSecretInput = z.infer<typeof savePluggyWebhookSecretSchema>;

export const connectPluggyItemSchema = z.object({
  itemId: z.string().trim().min(4),
  institutionName: z.string().trim().min(1).max(80).optional(),
});
export type ConnectPluggyItemInput = z.infer<typeof connectPluggyItemSchema>;

export const registerPushTokenSchema = z.object({
  token: z.string().trim().min(10),
  platform: z.enum(['ios', 'android', 'web']).default('ios'),
  deviceName: z.string().trim().max(80).optional(),
});
export type RegisterPushTokenInput = z.infer<typeof registerPushTokenSchema>;

// --- Fase 3: Assinaturas ---

export const subscriptionCycleSchema = z.enum([
  'weekly',
  'monthly',
  'quarterly',
  'semiannual',
  'yearly',
]);
export type SubscriptionCycle = z.infer<typeof subscriptionCycleSchema>;

export const subscriptionStatusSchema = z.enum([
  'active',
  'trial',
  'paused',
  'cancelled',
]);
export type SubscriptionStatus = z.infer<typeof subscriptionStatusSchema>;

export const createSubscriptionSchema = z.object({
  catalogSlug: z.string().trim().max(64).nullable().optional(),
  name: z.string().trim().min(1, 'Informe o nome do serviço').max(80),
  logoUrl: z.string().trim().max(500).nullable().optional(),
  brandColor: hexColorSchema.default('#FF6A1A'),
  billingCycle: subscriptionCycleSchema.default('monthly'),
  amountMinor: minorAmountSchema,
  currency: currencySchema.default('BRL'),
  includeIof: z.boolean().default(false),
  iofRateBps: z.number().int().min(0).max(2000).default(350),
  status: subscriptionStatusSchema.default('active'),
  nextRenewalDate: isoDateSchema,
  trialEndsAt: isoDateSchema.nullable().optional(),
  accountId: z.string().min(1).nullable().optional(),
  categoryId: z.string().min(1).nullable().optional(),
  reminderEnabled: z.boolean().default(true),
  reminderDaysBefore: z.number().int().min(0).max(30).default(3),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type CreateSubscriptionInput = z.infer<typeof createSubscriptionSchema>;

export const updateSubscriptionSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80).optional(),
  logoUrl: z.string().trim().max(500).nullable().optional(),
  brandColor: hexColorSchema.optional(),
  billingCycle: subscriptionCycleSchema.optional(),
  amountMinor: minorAmountSchema.optional(),
  currency: currencySchema.optional(),
  includeIof: z.boolean().optional(),
  iofRateBps: z.number().int().min(0).max(2000).optional(),
  status: subscriptionStatusSchema.optional(),
  nextRenewalDate: isoDateSchema.optional(),
  trialEndsAt: isoDateSchema.nullable().optional(),
  accountId: z.string().min(1).nullable().optional(),
  categoryId: z.string().min(1).nullable().optional(),
  reminderEnabled: z.boolean().optional(),
  reminderDaysBefore: z.number().int().min(0).max(30).optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type UpdateSubscriptionInput = z.infer<typeof updateSubscriptionSchema>;

export const renewSubscriptionSchema = z.object({
  id: z.string().min(1),
  paidDate: isoDateSchema.optional(),
  createTransaction: z.boolean().default(true),
});
export type RenewSubscriptionInput = z.infer<typeof renewSubscriptionSchema>;

export const dismissCandidateSchema = z.object({
  fingerprint: z.string().trim().min(1).max(160),
});
export type DismissCandidateInput = z.infer<typeof dismissCandidateSchema>;
