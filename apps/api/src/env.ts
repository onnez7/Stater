import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

for (const candidate of ['.env', '../../.env']) {
  const fullPath = resolve(process.cwd(), candidate);
  if (existsSync(fullPath)) {
    try {
      process.loadEnvFile?.(fullPath);
    } catch {
      // Ignore unreadable env file
    }
  }
}

const emptyToUndefined = (v: unknown) =>
  typeof v === 'string' && v.trim() === '' ? undefined : v;

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://stater:stater_dev@localhost:5432/stater'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32)
    .default('Upside-dev-secret-change-me-in-production-32bytes'),
  BETTER_AUTH_URL: z.string().url().default('http://localhost:3001'),
  APP_URL: z.string().url().default('http://localhost:5173'),
  TRUSTED_ORIGINS: z
    .string()
    .default('http://localhost:5173,http://localhost:3001,http://localhost:8081,upside://'),
  APP_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/)
    .default('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'),
  INVITE_ONLY: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  MAX_USERS: z.coerce.number().int().min(1).max(100).default(10),
  REQUIRE_EMAIL_VERIFICATION: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  PASSKEY_RP_ID: z.string().default('localhost'),
  PASSKEY_RP_NAME: z.string().default('Upside'),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  APPLE_CLIENT_ID: z.string().optional(),
  APPLE_CLIENT_SECRET: z.string().optional(),
  PLUGGY_API_URL: z.preprocess(
    emptyToUndefined,
    z.string().url().default('https://api.pluggy.ai'),
  ),
  PLUGGY_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().optional()),
  PLUGGY_CLIENT_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
  PLUGGY_WEBHOOK_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
  PLUGGY_PUBLIC_WEBHOOK_URL: z.preprocess(
    emptyToUndefined,
    z.string().url().optional(),
  ),
  PLUGGY_INCLUDE_INVESTMENTS: z.preprocess(
    emptyToUndefined,
    z
      .enum(['true', 'false'])
      .default('true')
      .transform((v) => v === 'true'),
  ),
  BINANCE_API_URL: z.preprocess(
    emptyToUndefined,
    z.string().url().default('https://api.binance.com'),
  ),
  MERCADO_BITCOIN_API_URL: z.preprocess(
    emptyToUndefined,
    z.string().url().default('https://api.mercadobitcoin.net/api/v4'),
  ),
  BRAPI_API_URL: z.preprocess(
    emptyToUndefined,
    z.string().url().default('https://brapi.dev/api'),
  ),
  BRAPI_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
  COINGECKO_API_URL: z.preprocess(
    emptyToUndefined,
    z.string().url().default('https://api.coingecko.com/api/v3'),
  ),
  RESEND_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  RESEND_API_URL: z.preprocess(
    emptyToUndefined,
    z.string().url().default('https://api.resend.com'),
  ),
  EMAIL_FROM: z.preprocess(
    emptyToUndefined,
    z.string().default('Upside <noreply@Upside.app>'),
  ),
  OLLAMA_URL: z.preprocess(
    emptyToUndefined,
    z.string().url().default('http://localhost:11434'),
  ),
  OLLAMA_CHAT_MODEL: z.preprocess(emptyToUndefined, z.string().default('qwen3:14b')),
  OLLAMA_FAST_MODEL: z.preprocess(emptyToUndefined, z.string().default('qwen3:8b')),
  OLLAMA_VISION_MODEL: z.preprocess(emptyToUndefined, z.string().default('qwen2.5vl:7b')),
  OLLAMA_EMBED_MODEL: z.preprocess(emptyToUndefined, z.string().default('nomic-embed-text')),
  WHISPER_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
  OPENAI_API_URL: z.preprocess(
    emptyToUndefined,
    z.string().url().default('https://api.openai.com/v1'),
  ),
  GEMINI_API_URL: z.preprocess(
    emptyToUndefined,
    z.string().url().default('https://generativelanguage.googleapis.com'),
  ),
  OPENAI_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
  GEMINI_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
});

export type ApiEnv = z.infer<typeof envSchema>;

export const env: ApiEnv = envSchema.parse(process.env);

if (env.NODE_ENV === 'production' && (
  env.BETTER_AUTH_SECRET === 'Upside-dev-secret-change-me-in-production-32bytes' ||
  env.APP_ENCRYPTION_KEY.toLowerCase() === '0123456789abcdef'.repeat(4)
)) throw new Error('Configure segredos exclusivos antes de iniciar em produção.');

export const trustedOriginsList = env.TRUSTED_ORIGINS.split(',')
  .map((item) => item.trim())
  .filter(Boolean);

const PRIVATE_LAN_ORIGIN_RE =
  /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})(:\d+)?$/i;

export function isOriginAllowed(origin: string | null | undefined): boolean {
  if (!origin) return true;
  if (trustedOriginsList.includes(origin)) return true;
  if (origin.toLowerCase().startsWith('upside://') || (env.NODE_ENV !== 'production' && origin.startsWith('exp://'))) return true;
  if (env.NODE_ENV !== 'production' && PRIVATE_LAN_ORIGIN_RE.test(origin)) return true;
  return false;
}
