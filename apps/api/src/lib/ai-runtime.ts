import { createHash, randomUUID } from 'node:crypto';
import {
  addDaysIso,
  anonymizeTextForCloud,
  applyIofMinor,
  computeBudgetSummary,
  computeDeterministicTextEmbedding,
  computeWeeklyFinancialInsights,
  convertMoneyMinor,
  formatPgVectorLiteral,
  getIsoWeekKey,
  normalizeEmbeddingVector,
  normalizeSubscriptionMonthlyMinor,
  parseNaturalLanguageTransaction,
  type AiGenerativeWidget,
} from '@stater/core';
import { decryptSecret } from '@stater/core/crypto';
import {
  aiConversation,
  aiInsight,
  aiMessage,
  aiUserSettings,
  budget,
  category,
  financialAccount,
  subscription,
  transaction,
  transactionEmbedding,
  type AiToolTraceRecord,
  type Database,
} from '@stater/db';
import {
  OllamaClient,
  OpenAiClient,
  WhisperClient,
  routeLlmChat,
  type AiRouterConfig,
  type LlmChatMessage,
} from '@stater/integrations';
import type {
  AiCloudProvider,
  AiRoutingMode,
  BudgetBucket,
  Currency,
  SubscriptionCycle,
} from '@stater/validators';
import { and, asc, desc, eq, gte, isNull, lte, or, sql } from 'drizzle-orm';
import { env } from '../env';
import { executeFinancialTool, STATER_FINANCIAL_TOOLS } from './ai-tools';
import { getLatestRatesToBrl, getSpaceBaseCurrency, todayIsoDate } from './finance-helpers';

export interface ResolvedUserAiConfig {
  routingMode: AiRoutingMode;
  cloudProvider: AiCloudProvider;
  ollamaBaseUrl: string;
  ollamaChatModel: string;
  ollamaFastModel: string;
  ollamaVisionModel: string;
  ollamaEmbedModel: string;
  whisperUrl: string | null;
  openaiModel: string;
  geminiModel: string;
  openaiApiKey: string | null;
  geminiApiKey: string | null;
  anonymizeCloudData: boolean;
  autoCategorizeEnabled: boolean;
  weeklyInsightsEnabled: boolean;
  hasOpenaiKey: boolean;
  hasGeminiKey: boolean;
}

export async function loadUserAiConfig(
  db: Database,
  userId: string,
): Promise<ResolvedUserAiConfig> {
  const [row] = await db
    .select()
    .from(aiUserSettings)
    .where(eq(aiUserSettings.userId, userId))
    .limit(1);

  const openaiApiKey =
    (row?.encryptedOpenaiKey ? decryptSecret(row.encryptedOpenaiKey, env.APP_ENCRYPTION_KEY) : null) ??
    env.OPENAI_API_KEY ??
    null;
  const geminiApiKey =
    (row?.encryptedGeminiKey ? decryptSecret(row.encryptedGeminiKey, env.APP_ENCRYPTION_KEY) : null) ??
    env.GEMINI_API_KEY ??
    null;

  return {
    routingMode: (row?.routingMode as AiRoutingMode | undefined) ?? 'local_then_cloud',
    cloudProvider: (row?.cloudProvider as AiCloudProvider | undefined) ?? 'gemini',
    ollamaBaseUrl: row?.ollamaBaseUrl || env.OLLAMA_URL,
    ollamaChatModel: row?.ollamaChatModel || env.OLLAMA_CHAT_MODEL,
    ollamaFastModel: row?.ollamaFastModel || env.OLLAMA_FAST_MODEL,
    ollamaVisionModel: row?.ollamaVisionModel || env.OLLAMA_VISION_MODEL,
    ollamaEmbedModel: row?.ollamaEmbedModel || env.OLLAMA_EMBED_MODEL,
    whisperUrl: row?.whisperUrl || env.WHISPER_URL || null,
    openaiModel: row?.openaiModel || 'gpt-4.1-mini',
    geminiModel: row?.geminiModel || 'gemini-2.5-flash',
    openaiApiKey,
    geminiApiKey,
    anonymizeCloudData: row?.anonymizeCloudData ?? true,
    autoCategorizeEnabled: row?.autoCategorizeEnabled ?? true,
    weeklyInsightsEnabled: row?.weeklyInsightsEnabled ?? true,
    hasOpenaiKey: Boolean(openaiApiKey),
    hasGeminiKey: Boolean(geminiApiKey),
  };
}

function toRouterConfig(cfg: ResolvedUserAiConfig, modelOverride?: string): AiRouterConfig {
  return {
    routingMode: cfg.routingMode,
    cloudProvider: cfg.cloudProvider,
    ollamaBaseUrl: cfg.ollamaBaseUrl,
    ollamaModel: modelOverride ?? cfg.ollamaChatModel,
    openaiApiUrl: env.OPENAI_API_URL,
    openaiApiKey: cfg.openaiApiKey,
    openaiModel: cfg.openaiModel,
    geminiApiUrl: env.GEMINI_API_URL,
    geminiApiKey: cfg.geminiApiKey,
    geminiModel: cfg.geminiModel,
  };
}

function selectHeuristicTool(message: string): {
  name: string;
  args: Record<string, unknown>;
} {
  const lower = message.toLowerCase();
  if (/patrim[oô]nio|net worth|bens|ativos/.test(lower)) {
    return { name: 'get_net_worth', args: { days: 30 } };
  }
  if (/assinatura|netflix|spotify|duolingo|recorr[eê]ncia/.test(lower)) {
    return { name: 'list_subscriptions', args: {} };
  }
  if (/or[cç]amento|meta|limite|50\/30\/20/.test(lower)) {
    return { name: 'get_budget_status', args: {} };
  }
  if (/invest|carteira|a[cç][oõ]es|fii|cripto|bitcoin|binance/.test(lower)) {
    return { name: 'get_portfolio', args: {} };
  }
  if (/pr[oó]xim|vencer|boleto|cobran[cç]a|up next/.test(lower)) {
    return { name: 'upcoming_charges', args: { days: 30 } };
  }
  if (/conta|banco|saldo|wise/.test(lower)) {
    return { name: 'list_accounts', args: {} };
  }
  return { name: 'spending_report', args: { days: 30 } };
}

export async function runFinancialChatAgent(
  db: Database,
  params: {
    spaceId: string;
    userId: string;
    conversationId?: string;
    message: string;
    contextScreen?: string;
  },
) {
  const cfg = await loadUserAiConfig(db, params.userId);

  let convId = params.conversationId;
  if (convId) {
    const [existing] = await db
      .select({ id: aiConversation.id })
      .from(aiConversation)
      .where(
        and(
          eq(aiConversation.id, convId),
          eq(aiConversation.spaceId, params.spaceId),
          eq(aiConversation.userId, params.userId),
        ),
      )
      .limit(1);
    if (!existing) convId = undefined;
  }

  if (!convId) {
    convId = randomUUID();
    await db.insert(aiConversation).values({
      id: convId,
      spaceId: params.spaceId,
      userId: params.userId,
      title: params.message.trim().slice(0, 60) || 'Nova conversa',
      contextScreen: params.contextScreen ?? null,
    });
  } else {
    await db
      .update(aiConversation)
      .set({
        updatedAt: new Date(),
        ...(params.contextScreen ? { contextScreen: params.contextScreen } : {}),
      })
      .where(eq(aiConversation.id, convId));
  }

  const history = await db
    .select()
    .from(aiMessage)
    .where(eq(aiMessage.conversationId, convId))
    .orderBy(asc(aiMessage.createdAt))
    .limit(12);

  await db.insert(aiMessage).values({
    id: randomUUID(),
    spaceId: params.spaceId,
    conversationId: convId,
    role: 'user',
    content: params.message,
  });

  const systemPrompt = [
    'Você é o assistente financeiro do Stater.',
    'Responda sempre em português brasileiro claro, conciso e objetivo.',
    'Use as tools disponíveis para obter números reais antes de responder. Nunca invente valores.',
    params.contextScreen ? `O usuário está atualmente na tela: ${params.contextScreen}.` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const sanitizeIfCloud = cfg.anonymizeCloudData && cfg.routingMode === 'cloud_only';
  const prepareText = (txt: string) => (sanitizeIfCloud ? anonymizeTextForCloud(txt) : txt);

  const messages: LlmChatMessage[] = [
    { role: 'system', content: systemPrompt },
    ...history.map((h) => ({
      role: h.role as 'user' | 'assistant',
      content: prepareText(h.content),
    })),
    { role: 'user', content: prepareText(params.message) },
  ];

  const toolsDef = STATER_FINANCIAL_TOOLS.map((t) => ({
    type: t.type,
    function: t.function,
  }));

  const executedTraces: AiToolTraceRecord[] = [];
  const collectedWidgets: AiGenerativeWidget[] = [];
  let finalContent = '';
  let finalProvider = 'local_fallback';
  let finalLocality: 'local' | 'cloud' = 'local';
  let finalModel = 'deterministic-fallback';

  try {
    for (let round = 0; round < 5; round += 1) {
      const llmRes = await routeLlmChat(toRouterConfig(cfg), {
        messages,
        tools: toolsDef,
      });

      finalProvider = llmRes.provider;
      finalLocality = llmRes.locality;
      finalModel = llmRes.model;

      if (llmRes.toolCalls.length === 0) {
        finalContent = llmRes.content;
        break;
      }

      messages.push({
        role: 'assistant',
        content: llmRes.content,
        tool_calls: llmRes.toolCalls,
      });

      for (const tc of llmRes.toolCalls) {
        let parsedArgs: Record<string, unknown> = {};
        try {
          parsedArgs = JSON.parse(tc.function.arguments || '{}') as Record<string, unknown>;
        } catch {
          parsedArgs = {};
        }

        try {
          const toolOut = await executeFinancialTool(
            { db, spaceId: params.spaceId, userId: params.userId },
            tc.function.name,
            parsedArgs,
          );
          executedTraces.push({
            name: tc.function.name,
            argumentsJson: tc.function.arguments,
            ok: true,
            summary: toolOut.summary,
          });
          collectedWidgets.push(...toolOut.widgets);

          const rawJson = JSON.stringify(toolOut.data);
          messages.push({
            role: 'tool',
            name: tc.function.name,
            tool_call_id: tc.id,
            content: cfg.anonymizeCloudData ? anonymizeTextForCloud(rawJson) : rawJson,
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Falha na tool';
          executedTraces.push({
            name: tc.function.name,
            argumentsJson: tc.function.arguments,
            ok: false,
            summary: msg,
          });
          messages.push({
            role: 'tool',
            name: tc.function.name,
            tool_call_id: tc.id,
            content: JSON.stringify({ error: msg }),
          });
        }
      }
    }

    if (!finalContent && executedTraces.length > 0) {
      finalContent = executedTraces
        .map((t) => t.summary)
        .filter(Boolean)
        .join(' · ');
    }
  } catch {
    // Graceful deterministic fallback when neither Ollama nor Cloud keys are available
    const pick = selectHeuristicTool(params.message);
    const toolOut = await executeFinancialTool(
      { db, spaceId: params.spaceId, userId: params.userId },
      pick.name,
      pick.args,
    );
    executedTraces.push({
      name: pick.name,
      argumentsJson: JSON.stringify(pick.args),
      ok: true,
      summary: toolOut.summary,
    });
    collectedWidgets.push(...toolOut.widgets);
    finalContent = `${toolOut.summary}. (Modo determinístico local — conecte o Ollama ou uma chave GPT/Gemini para respostas conversacionais completas.)`;
  }

  const assistantMsgId = randomUUID();
  await db.insert(aiMessage).values({
    id: assistantMsgId,
    spaceId: params.spaceId,
    conversationId: convId,
    role: 'assistant',
    content: finalContent || 'Consulta concluída.',
    provider: finalProvider,
    locality: finalLocality,
    model: finalModel,
    toolCalls: executedTraces,
    widgets: collectedWidgets,
  });

  return {
    conversationId: convId,
    message: {
      id: assistantMsgId,
      role: 'assistant' as const,
      content: finalContent || 'Consulta concluída.',
      provider: finalProvider,
      locality: finalLocality,
      model: finalModel,
      toolCalls: executedTraces,
      widgets: collectedWidgets,
    },
  };
}

async function computeEmbeddingForText(
  cfg: ResolvedUserAiConfig,
  text: string,
): Promise<{ vector: number[]; model: string }> {
  if (cfg.routingMode !== 'cloud_only') {
    const ollama = new OllamaClient(cfg.ollamaBaseUrl);
    const raw = await ollama.embed(cfg.ollamaEmbedModel, text);
    if (raw && raw.length >= 64) {
      return {
        vector: normalizeEmbeddingVector(raw, 768),
        model: cfg.ollamaEmbedModel,
      };
    }
  }
  return {
    vector: computeDeterministicTextEmbedding(text, 768),
    model: 'stater-hash-768',
  };
}

export async function reindexSpaceTransactionEmbeddings(
  db: Database,
  spaceId: string,
  userId?: string,
) {
  const cfg = userId
    ? await loadUserAiConfig(db, userId)
    : {
        routingMode: 'local_only' as const,
        cloudProvider: 'gemini' as const,
        ollamaBaseUrl: env.OLLAMA_URL,
        ollamaChatModel: env.OLLAMA_CHAT_MODEL,
        ollamaFastModel: env.OLLAMA_FAST_MODEL,
        ollamaVisionModel: env.OLLAMA_VISION_MODEL,
        ollamaEmbedModel: env.OLLAMA_EMBED_MODEL,
        whisperUrl: null,
        openaiModel: 'gpt-4.1-mini',
        geminiModel: 'gemini-2.5-flash',
        openaiApiKey: null,
        geminiApiKey: null,
        anonymizeCloudData: true,
        autoCategorizeEnabled: true,
        weeklyInsightsEnabled: true,
        hasOpenaiKey: false,
        hasGeminiKey: false,
      };

  const [txRows, catRows, existingRows] = await Promise.all([
    db
      .select()
      .from(transaction)
      .where(and(eq(transaction.spaceId, spaceId), isNull(transaction.deletedAt)))
      .orderBy(desc(transaction.date))
      .limit(300),
    db.select().from(category).where(eq(category.spaceId, spaceId)),
    db
      .select({
        transactionId: transactionEmbedding.transactionId,
        contentHash: transactionEmbedding.contentHash,
      })
      .from(transactionEmbedding)
      .where(eq(transactionEmbedding.spaceId, spaceId)),
  ]);

  const catMap = new Map(catRows.map((c) => [c.id, c.name]));
  const existingHash = new Map(existingRows.map((e) => [e.transactionId, e.contentHash]));

  let indexedCount = 0;
  for (const tx of txRows) {
    const catName = tx.categoryId ? catMap.get(tx.categoryId) ?? '' : '';
    const content = [tx.description, tx.merchantName ?? '', catName, tx.notes ?? '', tx.date]
      .filter(Boolean)
      .join(' ');
    const contentHash = createHash('sha256').update(content).digest('hex').slice(0, 24);
    if (existingHash.get(tx.id) === contentHash) continue;

    const { vector, model } = await computeEmbeddingForText(cfg, content);
    await db
      .insert(transactionEmbedding)
      .values({
        id: randomUUID(),
        spaceId,
        transactionId: tx.id,
        model,
        contentHash,
        embedding: vector,
      })
      .onConflictDoUpdate({
        target: [transactionEmbedding.transactionId],
        set: {
          model,
          contentHash,
          embedding: vector,
          updatedAt: new Date(),
        },
      });
    indexedCount += 1;
  }

  return { totalChecked: txRows.length, indexedCount };
}

export async function semanticSearchSpaceTransactions(
  db: Database,
  spaceId: string,
  userId: string,
  query: string,
  limit = 10,
) {
  await reindexSpaceTransactionEmbeddings(db, spaceId, userId);
  const cfg = await loadUserAiConfig(db, userId);
  const { vector } = await computeEmbeddingForText(cfg, query);
  const vecLit = formatPgVectorLiteral(vector);

  const rows = await db
    .select({
      transactionId: transactionEmbedding.transactionId,
      model: transactionEmbedding.model,
      similarity: sql<number>`1 - (${transactionEmbedding.embedding} <=> ${vecLit}::vector)`,
      date: transaction.date,
      description: transaction.description,
      merchantName: transaction.merchantName,
      amountMinor: transaction.amountMinor,
      currency: transaction.currency,
      kind: transaction.kind,
      categoryId: transaction.categoryId,
    })
    .from(transactionEmbedding)
    .innerJoin(transaction, eq(transactionEmbedding.transactionId, transaction.id))
    .where(and(eq(transactionEmbedding.spaceId, spaceId), isNull(transaction.deletedAt)))
    .orderBy(sql`${transactionEmbedding.embedding} <=> ${vecLit}::vector`)
    .limit(limit);

  const cats = await db.select().from(category).where(eq(category.spaceId, spaceId));
  const catMap = new Map(cats.map((c) => [c.id, c.name]));

  return rows.map((r) => ({
    ...r,
    similarity: Number(Number(r.similarity).toFixed(4)),
    categoryName: r.categoryId ? catMap.get(r.categoryId) ?? null : null,
  }));
}

export async function categorizeUncategorizedBatch(
  db: Database,
  spaceId: string,
  userId: string,
  opts: { limit: number; apply: boolean },
) {
  const [uncategorized, cats] = await Promise.all([
    db
      .select()
      .from(transaction)
      .where(
        and(
          eq(transaction.spaceId, spaceId),
          isNull(transaction.deletedAt),
          isNull(transaction.categoryId),
        ),
      )
      .orderBy(desc(transaction.date))
      .limit(opts.limit),
    db
      .select()
      .from(category)
      .where(and(eq(category.spaceId, spaceId), isNull(category.deletedAt))),
  ]);

  if (uncategorized.length === 0 || cats.length === 0) {
    return { checked: uncategorized.length, applied: 0, suggestions: [] };
  }

  const cfg = await loadUserAiConfig(db, userId);
  const catNames = cats.map((c) => `${c.name} (${c.kind})`).join(', ');
  let llmMapping = new Map<string, string>();
  let providerUsed = 'deterministic';

  try {
    const promptList = uncategorized
      .slice(0, 25)
      .map((t) => `${t.id}: "${t.description}" (${t.kind})`)
      .join('\n');
    const res = await routeLlmChat(toRouterConfig(cfg, cfg.ollamaFastModel), {
      messages: [
        {
          role: 'system',
          content:
            'Classifique cada transação em uma das categorias listadas. Retorne JSON puro {"items":[{"id":"...","categoryName":"..."}]}.',
        },
        {
          role: 'user',
          content: `Categorias: ${catNames}\n\nTransações:\n${
            cfg.anonymizeCloudData ? anonymizeTextForCloud(promptList) : promptList
          }`,
        },
      ],
      temperature: 0.1,
    });
    providerUsed = `${res.provider}:${res.model}`;
    const jsonMatch = res.content.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as {
        items?: Array<{ id?: string; categoryName?: string }>;
      };
      for (const item of parsed.items ?? []) {
        if (item.id && item.categoryName) {
          llmMapping.set(item.id, item.categoryName);
        }
      }
    }
  } catch {
    // Fallback to deterministic keyword hints
  }

  const suggestions: Array<{
    transactionId: string;
    description: string;
    suggestedCategoryId: string;
    suggestedCategoryName: string;
    source: string;
  }> = [];

  for (const tx of uncategorized) {
    const llmCatName = llmMapping.get(tx.id);
    let matched = llmCatName
      ? cats.find(
          (c) =>
            c.name.toLowerCase() === llmCatName.toLowerCase() ||
            llmCatName.toLowerCase().includes(c.name.toLowerCase()),
        )
      : undefined;

    let source = matched ? providerUsed : 'heuristic';
    if (!matched) {
      const nl = parseNaturalLanguageTransaction(`${tx.description} 10,00`);
      if (nl?.categoryHint) {
        matched = cats.find((c) =>
          c.name.toLowerCase().includes(nl.categoryHint!.toLowerCase().slice(0, 5)),
        );
      }
      if (!matched) {
        matched = cats.find((c) => c.kind === (tx.kind === 'income' ? 'income' : 'expense'));
      }
    }

    if (matched) {
      suggestions.push({
        transactionId: tx.id,
        description: tx.description,
        suggestedCategoryId: matched.id,
        suggestedCategoryName: matched.name,
        source,
      });
    }
  }

  let applied = 0;
  if (opts.apply) {
    for (const s of suggestions) {
      await db
        .update(transaction)
        .set({ categoryId: s.suggestedCategoryId, updatedAt: new Date() })
        .where(and(eq(transaction.id, s.transactionId), eq(transaction.spaceId, spaceId)));
      applied += 1;
    }
  }

  return { checked: uncategorized.length, applied, suggestions };
}

export async function extractTransactionsFromDocument(
  db: Database,
  spaceId: string,
  userId: string,
  input: {
    filename: string;
    mimeType: string;
    base64Data?: string;
    rawText?: string;
    accountId?: string;
    autoCreate: boolean;
  },
) {
  const cfg = await loadUserAiConfig(db, userId);
  const today = todayIsoDate();
  let extracted: Array<{
    description: string;
    amount: number;
    kind: 'expense' | 'income';
    date: string;
  }> = [];
  let provider = 'deterministic';

  const decodedText =
    input.rawText?.trim() ||
    (input.base64Data && (input.mimeType.startsWith('text/') || input.filename.endsWith('.txt'))
      ? Buffer.from(input.base64Data, 'base64').toString('utf8')
      : '');

  try {
    if (input.base64Data || decodedText) {
      const res = await routeLlmChat(toRouterConfig(cfg, cfg.ollamaVisionModel), {
        messages: [
          {
            role: 'system',
            content:
              'Extraia lançamentos financeiros deste recibo/fatura. Responda apenas JSON {"items":[{"description":"...","amount":123.45,"kind":"expense","date":"YYYY-MM-DD"}]}.',
          },
          {
            role: 'user',
            content: decodedText
              ? `Arquivo ${input.filename}:\n${decodedText.slice(0, 6000)}`
              : `Extraia os lançamentos do documento ${input.filename}.`,
            ...(input.base64Data
              ? { attachments: [{ mimeType: input.mimeType, base64Data: input.base64Data }] }
              : {}),
          },
        ],
        temperature: 0.1,
      });
      provider = `${res.provider}:${res.model}`;
      const jsonMatch = res.content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]) as {
          items?: Array<{ description?: string; amount?: number; kind?: string; date?: string }>;
        };
        for (const item of parsed.items ?? []) {
          if (item.description && typeof item.amount === 'number' && item.amount > 0) {
            extracted.push({
              description: item.description.trim().slice(0, 140),
              amount: item.amount,
              kind: item.kind === 'income' ? 'income' : 'expense',
              date:
                item.date && /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : today,
            });
          }
        }
      }
    }
  } catch {
    // Fallback to deterministic line extraction
  }

  if (extracted.length === 0 && decodedText) {
    for (const line of decodedText.split(/\r?\n/)) {
      const nl = parseNaturalLanguageTransaction(line, today);
      if (nl) {
        extracted.push({
          description: nl.description,
          amount: Math.abs(Number(nl.amountMinor)) / 100,
          kind: nl.kind === 'income' ? 'income' : 'expense',
          date: nl.date,
        });
      }
    }
  }

  const createdIds: string[] = [];
  if (input.autoCreate && extracted.length > 0) {
    for (const item of extracted) {
      const out = await executeFinancialTool({ db, spaceId, userId }, 'create_transaction', {
        description: item.description,
        amount: item.amount,
        kind: item.kind,
        date: item.date,
        ...(input.accountId ? { accountId: input.accountId } : {}),
      });
      if (typeof out.data.id === 'string') createdIds.push(out.data.id);
    }
  }

  return { provider, items: extracted, createdIds };
}

export async function transcribeVoiceToTransaction(
  db: Database,
  spaceId: string,
  userId: string,
  input: {
    filename: string;
    mimeType: string;
    base64Audio: string;
    accountId?: string;
    autoCreate: boolean;
  },
) {
  const cfg = await loadUserAiConfig(db, userId);
  const audioBytes = Buffer.from(input.base64Audio, 'base64');

  let transcript = '';
  let engine = 'none';
  if (cfg.whisperUrl) {
    const whisper = new WhisperClient(cfg.whisperUrl);
    transcript = await whisper.transcribeAudio({
      buffer: audioBytes,
      filename: input.filename,
      mimeType: input.mimeType,
    });
    engine = 'faster-whisper';
  } else if (cfg.openaiApiKey && cfg.routingMode !== 'local_only') {
    const openai = new OpenAiClient(cfg.openaiApiKey, env.OPENAI_API_URL);
    transcript = await openai.transcribeAudio({
      buffer: audioBytes,
      filename: input.filename,
      mimeType: input.mimeType,
    });
    engine = 'openai-whisper';
  } else {
    throw new Error(
      'Serviço Whisper não configurado. Defina a URL do faster-whisper em Configurações IA.',
    );
  }

  const parsed = parseNaturalLanguageTransaction(transcript, todayIsoDate());
  let createdId: string | null = null;
  if (input.autoCreate && parsed) {
    const out = await executeFinancialTool({ db, spaceId, userId }, 'create_transaction', {
      description: parsed.description,
      amount: Math.abs(Number(parsed.amountMinor)) / 100,
      kind: parsed.kind === 'income' ? 'income' : 'expense',
      date: parsed.date,
      categoryName: parsed.categoryHint ?? undefined,
      merchantName: parsed.merchantName ?? undefined,
      ...(input.accountId ? { accountId: input.accountId } : {}),
    });
    createdId = typeof out.data.id === 'string' ? out.data.id : null;
  }

  return {
    engine,
    transcript,
    parsed: parsed
      ? {
          ...parsed,
          amountMinor: parsed.amountMinor.toString(),
        }
      : null,
    createdId,
  };
}

export async function generateAndSaveWeeklyInsights(db: Database, spaceId: string) {
  const today = todayIsoDate();
  const periodKey = getIsoWeekKey(today);
  const start60 = addDaysIso(today, -60);
  const start30 = addDaysIso(today, -30);
  const currentYm = today.slice(0, 7);

  const spaceCurrency = await getSpaceBaseCurrency(db, spaceId);
  const { rates } = await getLatestRatesToBrl(db);

  const [txRows, catRows, subRows, budgetRows] = await Promise.all([
    db
      .select()
      .from(transaction)
      .where(
        and(
          eq(transaction.spaceId, spaceId),
          isNull(transaction.deletedAt),
          gte(transaction.date, start60),
        ),
      ),
    db
      .select()
      .from(category)
      .where(and(eq(category.spaceId, spaceId), isNull(category.deletedAt))),
    db
      .select()
      .from(subscription)
      .where(and(eq(subscription.spaceId, spaceId), isNull(subscription.deletedAt))),
    db
      .select()
      .from(budget)
      .where(
        and(
          eq(budget.spaceId, spaceId),
          or(eq(budget.yearMonth, 'recurring'), eq(budget.yearMonth, currentYm)),
        ),
      ),
  ]);

  const catMap = new Map(catRows.map((c) => [c.id, c]));
  const curCat = new Map<string, bigint>();
  const prevCat = new Map<string, bigint>();
  const monthCat = new Map<string, bigint>();
  let monthlyIncome = 0n;

  for (const tx of txRows) {
    if (tx.kind === 'transfer') continue;
    const conv = convertMoneyMinor(tx.amountMinor, tx.currency as Currency, spaceCurrency, rates);
    if (tx.kind === 'income' || conv > 0n) {
      if (tx.date.slice(0, 7) === currentYm) {
        monthlyIncome += conv > 0n ? conv : -conv;
      }
      continue;
    }

    const abs = conv < 0n ? -conv : conv;
    const catName = tx.categoryId ? catMap.get(tx.categoryId)?.name ?? 'Outros' : 'Outros';
    if (tx.date >= start30) {
      curCat.set(catName, (curCat.get(catName) ?? 0n) + abs);
    } else {
      prevCat.set(catName, (prevCat.get(catName) ?? 0n) + abs);
    }
    if (tx.date.slice(0, 7) === currentYm && tx.categoryId) {
      monthCat.set(tx.categoryId, (monthCat.get(tx.categoryId) ?? 0n) + abs);
    }
  }

  let activeSubMonthly = 0n;
  let highestSub: { name: string; monthlyMinor: bigint } | null = null;
  for (const s of subRows) {
    if (s.status !== 'active' && s.status !== 'trial') continue;
    const eff = applyIofMinor(s.amountMinor, s.includeIof, s.iofRateBps);
    const conv = convertMoneyMinor(eff, s.currency as Currency, spaceCurrency, rates);
    const monthly = normalizeSubscriptionMonthlyMinor(
      conv,
      s.billingCycle as SubscriptionCycle,
    );
    activeSubMonthly += monthly;
    if (!highestSub || monthly > highestSub.monthlyMinor) {
      highestSub = { name: s.name, monthlyMinor: monthly };
    }
  }

  const budgetSummary = computeBudgetSummary({
    monthlyIncomeMinor: monthlyIncome,
    expensesByCategory: monthCat,
    prevMonthExpensesByCategory: new Map(),
    budgets: budgetRows.map((b) => ({
      id: b.id,
      categoryId: b.categoryId,
      categoryName: catMap.get(b.categoryId)?.name ?? 'Categoria',
      categoryColor: catMap.get(b.categoryId)?.color ?? '#FF6A1A',
      limitMinor: convertMoneyMinor(b.limitMinor, b.currency as Currency, spaceCurrency, rates),
      rolloverEnabled: b.rolloverEnabled,
      bucket: b.bucket as BudgetBucket,
      alertThresholdPct: b.alertThresholdPct,
    })),
  });

  const generated = computeWeeklyFinancialInsights({
    todayIso: today,
    spaceCurrency,
    current30dExpensesByCategory: Array.from(curCat.entries()).map(([categoryName, amountMinor]) => ({
      categoryName,
      amountMinor,
    })),
    previous30dExpensesByCategory: Array.from(prevCat.entries()).map(
      ([categoryName, amountMinor]) => ({ categoryName, amountMinor }),
    ),
    activeSubscriptionsMonthlyMinor: activeSubMonthly,
    highestSubscription: highestSub,
    budgetsAtRisk: budgetSummary.items
      .filter((i) => i.status !== 'ok')
      .map((i) => ({ categoryName: i.categoryName, percentUsed: i.percentUsed })),
  });

  for (const g of generated) {
    await db
      .insert(aiInsight)
      .values({
        id: randomUUID(),
        spaceId,
        periodKey,
        kind: g.kind,
        severity: g.severity,
        title: g.title,
        body: g.body,
        metricJson: g.metricJson,
      })
      .onConflictDoUpdate({
        target: [aiInsight.spaceId, aiInsight.periodKey, aiInsight.kind],
        set: {
          severity: g.severity,
          title: g.title,
          body: g.body,
          metricJson: g.metricJson,
        },
      });
  }

  return generated;
}
