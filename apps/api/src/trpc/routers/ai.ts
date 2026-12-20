import { randomUUID } from 'node:crypto';
import { parseNaturalLanguageTransaction } from '@upside/core';
import { encryptSecret } from '@upside/core/crypto';
import {
  aiConversation,
  aiInsight,
  aiMessage,
  aiUserSettings,
  mcpAccessToken,
  userPreferences,
} from '@upside/db';
import {
  OllamaClient,
  generateOpaqueToken,
  hashOpaqueToken,
} from '@upside/integrations';
import {
  aiCategorizeBatchSchema,
  aiChatMessageInputSchema,
  aiExtractDocumentSchema,
  aiParseNaturalTxSchema,
  aiSemanticSearchSchema,
  aiTranscribeVoiceSchema,
  createMcpTokenSchema,
  updateAiSettingsSchema,
  type AiLocality,
  type McpScope,
} from '@upside/validators';
import { TRPCError } from '@trpc/server';
import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { env } from '../../env';
import {
  categorizeUncategorizedBatch,
  extractTransactionsFromDocument,
  generateAndSaveWeeklyInsights,
  loadUserAiConfig,
  reindexSpaceTransactionEmbeddings,
  runFinancialChatAgent,
  semanticSearchSpaceTransactions,
  transcribeVoiceToTransaction,
} from '../../lib/ai-runtime';
import { executeFinancialTool } from '../../lib/ai-tools';
import { todayIsoDate } from '../../lib/finance-helpers';
import { createTRPCRouter, protectedProcedure, spaceProcedure } from '../init';

export const aiRouter = createTRPCRouter({
  getSettings: protectedProcedure.query(async ({ ctx }) => {
    const cfg = await loadUserAiConfig(ctx.db, ctx.user.id);
    return {
      routingMode: cfg.routingMode,
      cloudProvider: cfg.cloudProvider,
      ollamaBaseUrl: cfg.ollamaBaseUrl,
      ollamaChatModel: cfg.ollamaChatModel,
      ollamaFastModel: cfg.ollamaFastModel,
      ollamaVisionModel: cfg.ollamaVisionModel,
      ollamaEmbedModel: cfg.ollamaEmbedModel,
      whisperUrl: cfg.whisperUrl,
      openaiModel: cfg.openaiModel,
      geminiModel: cfg.geminiModel,
      anonymizeCloudData: cfg.anonymizeCloudData,
      autoCategorizeEnabled: cfg.autoCategorizeEnabled,
      weeklyInsightsEnabled: cfg.weeklyInsightsEnabled,
      hasOpenaiKey: cfg.hasOpenaiKey,
      hasGeminiKey: cfg.hasGeminiKey,
    };
  }),

  updateSettings: protectedProcedure
    .input(updateAiSettingsSchema)
    .mutation(async ({ ctx, input }) => {
      const [existing] = await ctx.db
        .select()
        .from(aiUserSettings)
        .where(eq(aiUserSettings.userId, ctx.user.id))
        .limit(1);

      const nextOpenai =
        input.openaiApiKey === undefined
          ? existing?.encryptedOpenaiKey ?? null
          : input.openaiApiKey && input.openaiApiKey.trim().length > 0
            ? encryptSecret(input.openaiApiKey.trim(), env.APP_ENCRYPTION_KEY)
            : null;

      const nextGemini =
        input.geminiApiKey === undefined
          ? existing?.encryptedGeminiKey ?? null
          : input.geminiApiKey && input.geminiApiKey.trim().length > 0
            ? encryptSecret(input.geminiApiKey.trim(), env.APP_ENCRYPTION_KEY)
            : null;

      if (!existing) {
        await ctx.db.insert(aiUserSettings).values({
          id: randomUUID(),
          userId: ctx.user.id,
          routingMode: input.routingMode ?? 'local_then_cloud',
          cloudProvider: input.cloudProvider ?? 'gemini',
          ollamaBaseUrl: input.ollamaBaseUrl || null,
          ollamaChatModel: input.ollamaChatModel ?? env.OLLAMA_CHAT_MODEL,
          ollamaFastModel: input.ollamaFastModel ?? env.OLLAMA_FAST_MODEL,
          ollamaVisionModel: input.ollamaVisionModel ?? env.OLLAMA_VISION_MODEL,
          ollamaEmbedModel: input.ollamaEmbedModel ?? env.OLLAMA_EMBED_MODEL,
          whisperUrl: input.whisperUrl || null,
          openaiModel: input.openaiModel ?? 'gpt-4.1-mini',
          geminiModel: input.geminiModel ?? 'gemini-2.5-flash',
          encryptedOpenaiKey: nextOpenai,
          encryptedGeminiKey: nextGemini,
          anonymizeCloudData: input.anonymizeCloudData ?? true,
          autoCategorizeEnabled: input.autoCategorizeEnabled ?? true,
          weeklyInsightsEnabled: input.weeklyInsightsEnabled ?? true,
        });
      } else {
        await ctx.db
          .update(aiUserSettings)
          .set({
            ...(input.routingMode !== undefined ? { routingMode: input.routingMode } : {}),
            ...(input.cloudProvider !== undefined ? { cloudProvider: input.cloudProvider } : {}),
            ...(input.ollamaBaseUrl !== undefined
              ? { ollamaBaseUrl: input.ollamaBaseUrl || null }
              : {}),
            ...(input.ollamaChatModel !== undefined
              ? { ollamaChatModel: input.ollamaChatModel }
              : {}),
            ...(input.ollamaFastModel !== undefined
              ? { ollamaFastModel: input.ollamaFastModel }
              : {}),
            ...(input.ollamaVisionModel !== undefined
              ? { ollamaVisionModel: input.ollamaVisionModel }
              : {}),
            ...(input.ollamaEmbedModel !== undefined
              ? { ollamaEmbedModel: input.ollamaEmbedModel }
              : {}),
            ...(input.whisperUrl !== undefined ? { whisperUrl: input.whisperUrl || null } : {}),
            ...(input.openaiModel !== undefined ? { openaiModel: input.openaiModel } : {}),
            ...(input.geminiModel !== undefined ? { geminiModel: input.geminiModel } : {}),
            encryptedOpenaiKey: nextOpenai,
            encryptedGeminiKey: nextGemini,
            ...(input.anonymizeCloudData !== undefined
              ? { anonymizeCloudData: input.anonymizeCloudData }
              : {}),
            ...(input.autoCategorizeEnabled !== undefined
              ? { autoCategorizeEnabled: input.autoCategorizeEnabled }
              : {}),
            ...(input.weeklyInsightsEnabled !== undefined
              ? { weeklyInsightsEnabled: input.weeklyInsightsEnabled }
              : {}),
            updatedAt: new Date(),
          })
          .where(eq(aiUserSettings.userId, ctx.user.id));
      }

      if (input.routingMode) {
        const legacyMode =
          input.routingMode === 'local_only'
            ? 'local'
            : input.routingMode === 'cloud_only'
              ? 'cloud'
              : 'auto';
        await ctx.db
          .update(userPreferences)
          .set({ aiProviderMode: legacyMode, updatedAt: new Date() })
          .where(eq(userPreferences.userId, ctx.user.id));
      }

      const cfg = await loadUserAiConfig(ctx.db, ctx.user.id);
      return {
        routingMode: cfg.routingMode,
        cloudProvider: cfg.cloudProvider,
        ollamaBaseUrl: cfg.ollamaBaseUrl,
        ollamaChatModel: cfg.ollamaChatModel,
        ollamaFastModel: cfg.ollamaFastModel,
        ollamaVisionModel: cfg.ollamaVisionModel,
        ollamaEmbedModel: cfg.ollamaEmbedModel,
        whisperUrl: cfg.whisperUrl,
        openaiModel: cfg.openaiModel,
        geminiModel: cfg.geminiModel,
        anonymizeCloudData: cfg.anonymizeCloudData,
        autoCategorizeEnabled: cfg.autoCategorizeEnabled,
        weeklyInsightsEnabled: cfg.weeklyInsightsEnabled,
        hasOpenaiKey: cfg.hasOpenaiKey,
        hasGeminiKey: cfg.hasGeminiKey,
      };
    }),

  checkOllamaHealth: protectedProcedure.query(async ({ ctx }) => {
    const cfg = await loadUserAiConfig(ctx.db, ctx.user.id);
    const client = new OllamaClient(cfg.ollamaBaseUrl);
    try {
      const models = await client.listModels();
      return {
        online: true,
        url: cfg.ollamaBaseUrl,
        models: models.map((m) => m.name),
      };
    } catch (err) {
      return {
        online: false,
        url: cfg.ollamaBaseUrl,
        models: [] as string[],
        error: err instanceof Error ? err.message : 'Ollama indisponível',
      };
    }
  }),

  listConversations: spaceProcedure.query(async ({ ctx }) => {
    return ctx.db
      .select()
      .from(aiConversation)
      .where(
        and(eq(aiConversation.spaceId, ctx.spaceId), eq(aiConversation.userId, ctx.user.id)),
      )
      .orderBy(desc(aiConversation.updatedAt))
      .limit(30);
  }),

  getConversation: spaceProcedure
    .input(z.object({ conversationId: z.string().min(1) }))
    .query(async ({ ctx, input }) => {
      const [conv] = await ctx.db
        .select()
        .from(aiConversation)
        .where(
          and(
            eq(aiConversation.id, input.conversationId),
            eq(aiConversation.spaceId, ctx.spaceId),
            eq(aiConversation.userId, ctx.user.id),
          ),
        )
        .limit(1);

      if (!conv) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Conversa não encontrada.' });
      }

      const msgs = await ctx.db
        .select()
        .from(aiMessage)
        .where(eq(aiMessage.conversationId, conv.id))
        .orderBy(asc(aiMessage.createdAt));

      return {
        conversation: conv,
        messages: msgs.map((m) => ({
          ...m,
          locality: (m.locality as AiLocality | null) ?? null,
        })),
      };
    }),

  deleteConversation: spaceProcedure
    .input(z.object({ conversationId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .delete(aiConversation)
        .where(
          and(
            eq(aiConversation.id, input.conversationId),
            eq(aiConversation.spaceId, ctx.spaceId),
            eq(aiConversation.userId, ctx.user.id),
          ),
        );
      return { ok: true };
    }),

  sendMessage: spaceProcedure
    .input(aiChatMessageInputSchema)
    .mutation(async ({ ctx, input }) => {
      return runFinancialChatAgent(ctx.db, {
        spaceId: ctx.spaceId,
        userId: ctx.user.id,
        conversationId: input.conversationId,
        message: input.message,
        contextScreen: input.contextScreen,
      });
    }),

  parseNaturalTransaction: spaceProcedure
    .input(aiParseNaturalTxSchema)
    .mutation(async ({ ctx, input }) => {
      const parsed = parseNaturalLanguageTransaction(input.text, todayIsoDate());
      if (!parsed) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Não identifiquei um valor monetário válido na frase.',
        });
      }

      let createdId: string | null = null;
      if (input.autoCreate) {
        const out = await executeFinancialTool(
          { db: ctx.db, spaceId: ctx.spaceId, userId: ctx.user.id },
          'create_transaction',
          {
            description: parsed.description,
            amount: Math.abs(Number(parsed.amountMinor)) / 100,
            kind: parsed.kind === 'income' ? 'income' : 'expense',
            date: parsed.date,
            categoryName: parsed.categoryHint ?? undefined,
            merchantName: parsed.merchantName ?? undefined,
            ...(input.accountId ? { accountId: input.accountId } : {}),
          },
        );
        createdId = typeof out.data.id === 'string' ? out.data.id : null;
      }

      return {
        parsed,
        createdId,
      };
    }),

  extractDocument: spaceProcedure
    .input(aiExtractDocumentSchema)
    .mutation(async ({ ctx, input }) => {
      return extractTransactionsFromDocument(ctx.db, ctx.spaceId, ctx.user.id, input);
    }),

  transcribeVoice: spaceProcedure
    .input(aiTranscribeVoiceSchema)
    .mutation(async ({ ctx, input }) => {
      try {
        return await transcribeVoiceToTransaction(ctx.db, ctx.spaceId, ctx.user.id, input);
      } catch (err) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: err instanceof Error ? err.message : 'Falha na transcrição de voz.',
        });
      }
    }),

  reindexEmbeddings: spaceProcedure.mutation(async ({ ctx }) => {
    return reindexSpaceTransactionEmbeddings(ctx.db, ctx.spaceId, ctx.user.id);
  }),

  semanticSearch: spaceProcedure
    .input(aiSemanticSearchSchema)
    .query(async ({ ctx, input }) => {
      return semanticSearchSpaceTransactions(
        ctx.db,
        ctx.spaceId,
        ctx.user.id,
        input.query,
        input.limit,
      );
    }),

  categorizeBatch: spaceProcedure
    .input(aiCategorizeBatchSchema)
    .mutation(async ({ ctx, input }) => {
      return categorizeUncategorizedBatch(ctx.db, ctx.spaceId, ctx.user.id, {
        limit: input.limit,
        apply: input.apply,
      });
    }),

  listInsights: spaceProcedure.query(async ({ ctx }) => {
    return ctx.db
      .select()
      .from(aiInsight)
      .where(and(eq(aiInsight.spaceId, ctx.spaceId), isNull(aiInsight.dismissedAt)))
      .orderBy(desc(aiInsight.createdAt))
      .limit(20);
  }),

  refreshInsights: spaceProcedure.mutation(async ({ ctx }) => {
    const generated = await generateAndSaveWeeklyInsights(ctx.db, ctx.spaceId);
    const rows = await ctx.db
      .select()
      .from(aiInsight)
      .where(and(eq(aiInsight.spaceId, ctx.spaceId), isNull(aiInsight.dismissedAt)))
      .orderBy(desc(aiInsight.createdAt))
      .limit(20);
    return { generatedCount: generated.length, items: rows };
  }),

  dismissInsight: spaceProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(aiInsight)
        .set({ dismissedAt: new Date() })
        .where(and(eq(aiInsight.id, input.id), eq(aiInsight.spaceId, ctx.spaceId)));
      return { ok: true };
    }),

  listMcpTokens: spaceProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db
      .select({
        id: mcpAccessToken.id,
        label: mcpAccessToken.label,
        tokenPrefix: mcpAccessToken.tokenPrefix,
        scopes: mcpAccessToken.scopes,
        expiresAt: mcpAccessToken.expiresAt,
        lastUsedAt: mcpAccessToken.lastUsedAt,
        revokedAt: mcpAccessToken.revokedAt,
        createdAt: mcpAccessToken.createdAt,
      })
      .from(mcpAccessToken)
      .where(
        and(eq(mcpAccessToken.spaceId, ctx.spaceId), eq(mcpAccessToken.userId, ctx.user.id)),
      )
      .orderBy(desc(mcpAccessToken.createdAt));

    return rows.map((r) => ({
      ...r,
      scopes: r.scopes as McpScope[],
    }));
  }),

  createMcpToken: spaceProcedure
    .input(createMcpTokenSchema)
    .mutation(async ({ ctx, input }) => {
      const rawToken = generateOpaqueToken('st_mcp_');
      const tokenHash = hashOpaqueToken(rawToken);
      const tokenPrefix = rawToken.slice(0, 14);
      const expiresAt = input.expiresInDays
        ? new Date(Date.now() + input.expiresInDays * 86_400_000)
        : null;
      const id = randomUUID();

      await ctx.db.insert(mcpAccessToken).values({
        id,
        spaceId: ctx.spaceId,
        userId: ctx.user.id,
        label: input.label,
        tokenHash,
        tokenPrefix,
        scopes: input.scopes,
        expiresAt,
      });

      return {
        id,
        label: input.label,
        tokenPrefix,
        scopes: input.scopes,
        expiresAt,
        rawToken,
      };
    }),

  revokeMcpToken: spaceProcedure
    .input(z.object({ id: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db
        .update(mcpAccessToken)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(mcpAccessToken.id, input.id),
            eq(mcpAccessToken.spaceId, ctx.spaceId),
            eq(mcpAccessToken.userId, ctx.user.id),
          ),
        );
      return { ok: true };
    }),
});
