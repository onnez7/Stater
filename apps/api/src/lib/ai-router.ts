import { randomUUID } from 'node:crypto';
import { decryptSecret } from '@upside/core/crypto';
import { aiUsageDaily, globalIntegrationConfig, type Database } from '@upside/db';
import { and, eq, sql } from 'drizzle-orm';
import { env } from '../env';

export type AiTaskKind = 'chat' | 'categorize' | 'vision' | 'transcribe';
export type AiPolicyMode = 'local_first' | 'cloud_only' | 'local_only';

export interface AiRouteDecision {
  tier: 'local' | 'cloud';
  provider: 'ollama' | 'whisper' | 'openai' | 'gemini';
  reason: string;
}

// In-memory circuit breaker for local AI (Ollama / faster-whisper)
let consecutiveLocalFailures = 0;
let localCircuitOpenUntilMs = 0;
const CIRCUIT_OPEN_DURATION_MS = 60_000;
const CIRCUIT_FAILURE_THRESHOLD = 3;

export function recordLocalAiSuccess() {
  consecutiveLocalFailures = 0;
  localCircuitOpenUntilMs = 0;
}

export function recordLocalAiFailure() {
  consecutiveLocalFailures += 1;
  if (consecutiveLocalFailures >= CIRCUIT_FAILURE_THRESHOLD) {
    localCircuitOpenUntilMs = Date.now() + CIRCUIT_OPEN_DURATION_MS;
  }
}

export function isLocalAiCircuitOpen(): boolean {
  if (localCircuitOpenUntilMs === 0) return false;
  if (Date.now() >= localCircuitOpenUntilMs) {
    // Half-open: allow retest automatically
    localCircuitOpenUntilMs = 0;
    consecutiveLocalFailures = 0;
    return false;
  }
  return true;
}

export function getAiRouterHealth() {
  return {
    consecutiveLocalFailures,
    localCircuitOpen: isLocalAiCircuitOpen(),
    localCircuitOpenUntil:
      localCircuitOpenUntilMs > Date.now()
        ? new Date(localCircuitOpenUntilMs).toISOString()
        : null,
  };
}

export async function resolveAdminAiSecrets(db: Database): Promise<{
  openaiKey: string | null;
  geminiKey: string | null;
  ollamaBaseUrl: string;
  whisperBaseUrl: string | null;
}> {
  const rows = await db.select().from(globalIntegrationConfig);
  const byKey = new Map(rows.map((r) => [r.key, r]));

  const decryptField = (key: string, field: string): string | null => {
    const row = byKey.get(key);
    if (!row?.enabled || !row.encryptedPayload) return null;
    try {
      const parsed = JSON.parse(decryptSecret(row.encryptedPayload, env.APP_ENCRYPTION_KEY)) as Record<
        string,
        string
      >;
      return parsed[field]?.trim() || null;
    } catch {
      return null;
    }
  };

  const ollamaPublic = byKey.get('ai_ollama')?.publicConfig as { baseUrl?: string } | undefined;
  const whisperPublic = byKey.get('ai_whisper')?.publicConfig as { baseUrl?: string } | undefined;

  return {
    openaiKey: decryptField('ai_openai', 'apiKey') ?? env.OPENAI_API_KEY ?? null,
    geminiKey: decryptField('ai_gemini', 'apiKey') ?? env.GEMINI_API_KEY ?? null,
    ollamaBaseUrl: ollamaPublic?.baseUrl || env.OLLAMA_URL,
    whisperBaseUrl: whisperPublic?.baseUrl || null,
  };
}

export async function selectAiProviderForTask(
  db: Database,
  userId: string,
  task: AiTaskKind,
): Promise<AiRouteDecision> {
  const [policyRow] = await db
    .select()
    .from(globalIntegrationConfig)
    .where(eq(globalIntegrationConfig.key, 'ai_policy'))
    .limit(1);

  const cfg = (policyRow?.publicConfig ?? {}) as Record<string, unknown>;
  const mode = ((cfg[task] as AiPolicyMode) ?? 'local_first') as AiPolicyMode;
  const neverSendMediaToCloud = Boolean(cfg.neverSendMediaToCloud ?? false);
  const dailyCapCents = Number(cfg.dailyUserCostCapUsdCents ?? 50);

  const isMediaTask = task === 'vision' || task === 'transcribe';
  const localProvider: 'ollama' | 'whisper' = task === 'transcribe' ? 'whisper' : 'ollama';

  if (mode === 'local_only' || (isMediaTask && neverSendMediaToCloud)) {
    return {
      tier: 'local',
      provider: localProvider,
      reason:
        isMediaTask && neverSendMediaToCloud
          ? 'Política de privacidade: mídia nunca vai para a nuvem'
          : 'Política local_only',
    };
  }

  // Check daily cost cap for cloud usage
  const today = new Date().toISOString().slice(0, 10);
  const usageRows = await db
    .select({ cost: aiUsageDaily.estimatedCostUsdCents })
    .from(aiUsageDaily)
    .where(and(eq(aiUsageDaily.userId, userId), eq(aiUsageDaily.date, today)));
  const totalTodayCents = usageRows.reduce((acc, r) => acc + r.cost, 0);

  const secrets = await resolveAdminAiSecrets(db);
  const cloudProvider: 'openai' | 'gemini' | null = secrets.openaiKey
    ? 'openai'
    : secrets.geminiKey
      ? 'gemini'
      : null;

  if (mode === 'cloud_only' && cloudProvider && totalTodayCents < dailyCapCents) {
    return {
      tier: 'cloud',
      provider: cloudProvider,
      reason: 'Política cloud_only',
    };
  }

  if (!isLocalAiCircuitOpen()) {
    return {
      tier: 'local',
      provider: localProvider,
      reason: 'Local primeiro (saudável)',
    };
  }

  if (cloudProvider && totalTodayCents < dailyCapCents) {
    return {
      tier: 'cloud',
      provider: cloudProvider,
      reason: 'Fallback nuvem (circuit breaker local ativo)',
    };
  }

  return {
    tier: 'local',
    provider: localProvider,
    reason: 'Fallback local (sem chave de nuvem ou teto diário atingido)',
  };
}

export async function recordAiUsage(
  db: Database,
  params: {
    userId: string;
    provider: 'ollama' | 'whisper' | 'openai' | 'gemini';
    task: AiTaskKind;
    estimatedCostUsdCents: number;
  },
) {
  const today = new Date().toISOString().slice(0, 10);
  await db
    .insert(aiUsageDaily)
    .values({
      id: randomUUID(),
      userId: params.userId,
      date: today,
      provider: params.provider,
      task: params.task,
      requestsCount: 1,
      estimatedCostUsdCents: params.estimatedCostUsdCents,
    })
    .onConflictDoUpdate({
      target: [aiUsageDaily.userId, aiUsageDaily.date, aiUsageDaily.provider, aiUsageDaily.task],
      set: {
        requestsCount: sql`${aiUsageDaily.requestsCount} + 1`,
        estimatedCostUsdCents: sql`${aiUsageDaily.estimatedCostUsdCents} + ${params.estimatedCostUsdCents}`,
        updatedAt: new Date(),
      },
    });
}
