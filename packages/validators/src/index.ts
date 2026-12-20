import { z } from 'zod';

export const spaceKindSchema = z.enum(['personal', 'work', 'business']);
export type SpaceKind = z.infer<typeof spaceKindSchema>;

export const currencySchema = z.enum(['BRL', 'USD', 'EUR', 'GBP', 'BTC']);
export type Currency = z.infer<typeof currencySchema>;

export const spaceRoleSchema = z.enum(['owner', 'admin', 'editor', 'viewer']);
export type SpaceRole = z.infer<typeof spaceRoleSchema>;

export const themeSchema = z.enum([
  'orange',
  'lime-neon',
  'lime-soft',
  'light-blue',
  'red',
  'dark',
  'light',
  'system',
]);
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
  emailDigestEnabled: z.boolean().optional(),
  emailAlertsEnabled: z.boolean().optional(),
});
export type UpdateUserPreferencesInput = z.infer<typeof userPreferencesSchema>;

export const updateUserAvatarSchema = z.object({
  image: z
    .string()
    .trim()
    .max(600_000, 'Imagem muito grande (máx. ~450 KB)')
    .refine(
      (v) => v === '' || v.startsWith('https://') || v.startsWith('http://') || v.startsWith('data:image/'),
      'Informe uma URL válida ou imagem',
    )
    .nullable(),
});
export type UpdateUserAvatarInput = z.infer<typeof updateUserAvatarSchema>;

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
  logoUrl: z.string().trim().max(600_000).optional().nullable(),
  color: hexColorSchema.default('#F26B21'),
  includeInNetWorth: z.boolean().default(true),
});
export type CreateAccountInput = z.infer<typeof createAccountSchema>;

export const updateAccountSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(64).optional(),
  type: accountTypeSchema.optional(),
  classification: accountClassificationSchema.optional(),
  institution: z.string().trim().max(64).optional().nullable(),
  logoUrl: z.string().trim().max(600_000).optional().nullable(),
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
  icon: z.string().trim().min(1).max(48).default('IconTag'),
  iconColor: hexColorSchema.optional().nullable(),
  color: hexColorSchema.default('#F26B21'),
});
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(2).max(48).optional(),
  icon: z.string().trim().min(1).max(48).optional(),
  iconColor: hexColorSchema.optional().nullable(),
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
  afterId: z.string().min(1).optional(),
  origin: z.enum(['pluggy','manual','whatsapp','import']).optional(),
  reviewStatus: z.enum(['pending_review','confirmed','provisional']).optional(),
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
  expectedRenewalDate: isoDateSchema.optional(),
  id: z.string().min(1),
  paidDate: isoDateSchema.optional(),
  createTransaction: z.boolean().default(true),
});
export type RenewSubscriptionInput = z.infer<typeof renewSubscriptionSchema>;

export const dismissCandidateSchema = z.object({
  fingerprint: z.string().trim().min(1).max(160),
});
export type DismissCandidateInput = z.infer<typeof dismissCandidateSchema>;

// --- Fase 4: Investimentos, Cripto, Exterior, Orçamentos & Metas ---

export const assetClassSchema = z.enum([
  'fixed_income',
  'stock_br',
  'fii',
  'stock_us',
  'etf',
  'fund',
  'crypto',
  'other',
]);
export type AssetClass = z.infer<typeof assetClassSchema>;

export const assetCountrySchema = z.enum(['BR', 'US', 'EU', 'GLOBAL']);
export type AssetCountry = z.infer<typeof assetCountrySchema>;

export const exchangeProviderSchema = z.enum(['binance', 'mercado_bitcoin']);
export type ExchangeProvider = z.infer<typeof exchangeProviderSchema>;

export const investmentTxTypeSchema = z.enum([
  'buy',
  'sell',
  'dividend',
  'jcp',
  'staking_yield',
  'fee',
]);
export type InvestmentTxType = z.infer<typeof investmentTxTypeSchema>;

export const createPositionSchema = z.object({
  accountId: z.string().min(1).nullable().optional(),
  assetClass: assetClassSchema.default('stock_br'),
  ticker: z.string().trim().min(1).max(32),
  name: z.string().trim().min(1).max(100),
  currency: currencySchema.default('BRL'),
  country: assetCountrySchema.default('BR'),
  quantity: z.number().nonnegative().default(0),
  averagePriceMinor: minorAmountSchema.default(0n),
  currentPriceMinor: minorAmountSchema.optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type CreatePositionInput = z.infer<typeof createPositionSchema>;

export const updatePositionSchema = z.object({
  id: z.string().min(1),
  accountId: z.string().min(1).nullable().optional(),
  assetClass: assetClassSchema.optional(),
  ticker: z.string().trim().min(1).max(32).optional(),
  name: z.string().trim().min(1).max(100).optional(),
  currency: currencySchema.optional(),
  country: assetCountrySchema.optional(),
  quantity: z.number().nonnegative().optional(),
  averagePriceMinor: minorAmountSchema.optional(),
  currentPriceMinor: minorAmountSchema.optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type UpdatePositionInput = z.infer<typeof updatePositionSchema>;

export const recordInvestmentTxSchema = z.object({
  positionId: z.string().min(1),
  type: investmentTxTypeSchema,
  date: isoDateSchema,
  quantity: z.number().nonnegative().default(0),
  unitPriceMinor: minorAmountSchema.default(0n),
  totalMinor: minorAmountSchema.optional(),
  feeMinor: minorAmountSchema.default(0n),
  currency: currencySchema.optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type RecordInvestmentTxInput = z.infer<typeof recordInvestmentTxSchema>;

export const connectExchangeSchema = z.object({
  provider: exchangeProviderSchema,
  label: z.string().trim().min(1).max(80).optional(),
  apiKey: z.string().trim().min(4, 'Informe a chave / token de acesso'),
  apiSecret: z.string().trim().optional().nullable(),
});
export type ConnectExchangeInput = z.infer<typeof connectExchangeSchema>;

export const budgetBucketSchema = z.enum(['needs', 'wants', 'savings']);
export type BudgetBucket = z.infer<typeof budgetBucketSchema>;

export const upsertBudgetSchema = z.object({
  categoryId: z.string().min(1),
  yearMonth: z
    .string()
    .regex(/^(\d{4}-\d{2}|recurring)$/)
    .default('recurring'),
  limitMinor: minorAmountSchema,
  currency: currencySchema.default('BRL'),
  rolloverEnabled: z.boolean().default(false),
  bucket: budgetBucketSchema.default('wants'),
  alertThresholdPct: z.number().int().min(10).max(100).default(80),
});
export type UpsertBudgetInput = z.infer<typeof upsertBudgetSchema>;

export const goalStatusSchema = z.enum(['active', 'paused', 'completed']);
export type GoalStatus = z.infer<typeof goalStatusSchema>;

export const createGoalSchema = z.object({
  accountId: z.string().min(1).nullable().optional(),
  name: z.string().trim().min(2).max(80),
  icon: z.string().trim().min(1).max(32).default('target'),
  color: hexColorSchema.default('#FF6A1A'),
  currency: currencySchema.default('BRL'),
  targetAmountMinor: minorAmountSchema,
  currentAmountMinor: minorAmountSchema.default(0n),
  targetDate: isoDateSchema.nullable().optional(),
  monthlyContributionMinor: minorAmountSchema.nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type CreateGoalInput = z.infer<typeof createGoalSchema>;

export const updateGoalSchema = z.object({
  id: z.string().min(1),
  accountId: z.string().min(1).nullable().optional(),
  name: z.string().trim().min(2).max(80).optional(),
  color: hexColorSchema.optional(),
  targetAmountMinor: minorAmountSchema.optional(),
  currentAmountMinor: minorAmountSchema.optional(),
  targetDate: isoDateSchema.nullable().optional(),
  monthlyContributionMinor: minorAmountSchema.nullable().optional(),
  status: goalStatusSchema.optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type UpdateGoalInput = z.infer<typeof updateGoalSchema>;

export const contributeGoalSchema = z.object({
  id: z.string().min(1),
  amountMinor: minorAmountSchema,
});
export type ContributeGoalInput = z.infer<typeof contributeGoalSchema>;

// --- Fase 5: IA e Servidor MCP ---

export const aiRoutingModeSchema = z.enum(['local_only', 'local_then_cloud', 'cloud_only']);
export type AiRoutingMode = z.infer<typeof aiRoutingModeSchema>;

export const aiCloudProviderSchema = z.enum(['openai', 'gemini']);
export type AiCloudProvider = z.infer<typeof aiCloudProviderSchema>;

export const aiLocalitySchema = z.enum(['local', 'cloud']);
export type AiLocality = z.infer<typeof aiLocalitySchema>;

export const mcpScopeSchema = z.enum(['mcp:read', 'mcp:write']);
export type McpScope = z.infer<typeof mcpScopeSchema>;

const optionalUrlOrEmpty = z
  .string()
  .trim()
  .optional()
  .nullable()
  .refine((v) => !v || /^https?:\/\/.+/.test(v), 'URL invalida');

export const updateAiSettingsSchema = z.object({
  routingMode: aiRoutingModeSchema.optional(),
  cloudProvider: aiCloudProviderSchema.optional(),
  ollamaBaseUrl: optionalUrlOrEmpty,
  ollamaChatModel: z.string().trim().min(1).max(120).optional(),
  ollamaFastModel: z.string().trim().min(1).max(120).optional(),
  ollamaVisionModel: z.string().trim().min(1).max(120).optional(),
  ollamaEmbedModel: z.string().trim().min(1).max(120).optional(),
  whisperUrl: optionalUrlOrEmpty,
  openaiModel: z.string().trim().min(1).max(120).optional(),
  geminiModel: z.string().trim().min(1).max(120).optional(),
  openaiApiKey: z.string().trim().max(300).optional().nullable(),
  geminiApiKey: z.string().trim().max(300).optional().nullable(),
  anonymizeCloudData: z.boolean().optional(),
  autoCategorizeEnabled: z.boolean().optional(),
  weeklyInsightsEnabled: z.boolean().optional(),
});
export type UpdateAiSettingsInput = z.infer<typeof updateAiSettingsSchema>;

export const aiChatMessageInputSchema = z.object({
  conversationId: z.string().min(1).optional(),
  message: z.string().trim().min(1, 'Digite uma mensagem').max(4000),
  contextScreen: z.string().trim().max(120).optional(),
});
export type AiChatMessageInput = z.infer<typeof aiChatMessageInputSchema>;

export const aiParseNaturalTxSchema = z.object({
  text: z.string().trim().min(2).max(1000),
  accountId: z.string().min(1).optional(),
  autoCreate: z.boolean().default(false),
});
export type AiParseNaturalTxInput = z.infer<typeof aiParseNaturalTxSchema>;

export const aiExtractDocumentSchema = z.object({
  filename: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().min(1).max(120),
  base64Data: z.string().max(15_000_000).optional(),
  rawText: z.string().max(200_000).optional(),
  accountId: z.string().min(1).optional(),
  autoCreate: z.boolean().default(false),
});
export type AiExtractDocumentInput = z.infer<typeof aiExtractDocumentSchema>;

export const aiTranscribeVoiceSchema = z.object({
  filename: z.string().trim().min(1).max(200).default('audio.webm'),
  mimeType: z.string().trim().min(1).max(120).default('audio/webm'),
  base64Audio: z.string().min(4).max(15_000_000),
  accountId: z.string().min(1).optional(),
  autoCreate: z.boolean().default(false),
});
export type AiTranscribeVoiceInput = z.infer<typeof aiTranscribeVoiceSchema>;

export const aiSemanticSearchSchema = z.object({
  query: z.string().trim().min(1).max(300),
  limit: z.number().int().min(1).max(30).default(10),
});
export type AiSemanticSearchInput = z.infer<typeof aiSemanticSearchSchema>;

export const aiCategorizeBatchSchema = z.object({
  limit: z.number().int().min(1).max(100).default(30),
  apply: z.boolean().default(false),
});
export type AiCategorizeBatchInput = z.infer<typeof aiCategorizeBatchSchema>;

export const createMcpTokenSchema = z.object({
  label: z.string().trim().min(2, 'Informe um nome').max(80),
  scopes: z.array(mcpScopeSchema).min(1).default(['mcp:read']),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});
export type CreateMcpTokenInput = z.infer<typeof createMcpTokenSchema>;

// --- Fase 6: Web Avançado, Relatórios & App Desktop ---

export const dashboardWidgetIdSchema = z.enum([
  'net_worth',
  'monthly_flow',
  'category_spending',
  'subscriptions_budgets',
  'investments_crypto',
  'recent_transactions',
]);
export type DashboardWidgetId = z.infer<typeof dashboardWidgetIdSchema>;

export const dashboardWidgetConfigSchema = z.object({
  id: dashboardWidgetIdSchema,
  visible: z.boolean(),
  span: z.enum(['full', 'half']),
  order: z.number().int().min(0).max(20),
});
export type DashboardWidgetConfig = z.infer<typeof dashboardWidgetConfigSchema>;

export const updateDashboardLayoutSchema = z.object({
  widgets: z.array(dashboardWidgetConfigSchema).min(1).max(12),
});
export type UpdateDashboardLayoutInput = z.infer<typeof updateDashboardLayoutSchema>;

export const reportsAdvancedInputSchema = z.object({
  months: z.number().int().min(3).max(24).default(6),
  year: z.number().int().min(2000).max(2100).optional(),
});
export type ReportsAdvancedInput = z.infer<typeof reportsAdvancedInputSchema>;

export const scenarioSimulationInputSchema = z.object({
  initialAmountMinor: minorAmountSchema.default(0n),
  monthlyContributionMinor: minorAmountSchema.default(0n),
  cancelledSubscriptionMonthlyMinor: minorAmountSchema.default(0n),
  extraSavingsMinor: minorAmountSchema.default(0n),
  annualReturnPct: z.number().min(0).max(100).default(10.5),
  months: z.number().int().min(1).max(360).default(36),
});
export type ScenarioSimulationInput = z.infer<typeof scenarioSimulationInputSchema>;

export const accountantExportInputSchema = z.object({
  dateFrom: isoDateSchema.optional(),
  dateTo: isoDateSchema.optional(),
});
export type AccountantExportInput = z.infer<typeof accountantExportInputSchema>;
