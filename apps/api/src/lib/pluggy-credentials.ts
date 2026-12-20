import { createHmac } from 'node:crypto';
import { decryptSecret } from '@upside/core/crypto';
import { pluggyCredential, type Database } from '@upside/db';
import { eq } from 'drizzle-orm';
import { env } from '../env';

export interface ResolvedPluggyCredentials {
  spaceId: string;
  clientId: string | null;
  clientSecret: string | null;
  credentialsSource: 'space' | 'env_dev' | 'none';
  webhookSigningSecret: string | null;
  webhookSigningSecrets: string[]; // current + previous for zero-downtime rotation
  webhookSigningSource: 'space' | 'env_dev' | 'none';
  webhookKey: string;
  credRow: typeof pluggyCredential.$inferSelect | null;
}

export function getPublicWebhookBaseUrl(): string {
  return (env.PLUGGY_PUBLIC_WEBHOOK_URL || env.BETTER_AUTH_URL).replace(/\/$/, '');
}

export function deriveWebhookKeyForSpace(spaceId: string): string {
  return createHmac('sha256', env.APP_ENCRYPTION_KEY)
    .update(`pluggy-space-webhook:${spaceId}`)
    .digest('hex')
    .slice(0, 32);
}

export function maskSecret(secret: string | null | undefined): string | null {
  if (!secret || secret.length < 4) return null;
  return `••••${secret.slice(-4)}`;
}

export async function resolvePluggyCredentials(
  db: Database,
  spaceId: string,
): Promise<ResolvedPluggyCredentials> {
  const [credRow] = await db
    .select()
    .from(pluggyCredential)
    .where(eq(pluggyCredential.spaceId, spaceId))
    .limit(1);

  let clientId: string | null = null;
  let clientSecret: string | null = null;
  let credentialsSource: 'space' | 'env_dev' | 'none' = 'none';

  const uiHasKeys =
    Boolean(credRow?.encryptedClientId) && Boolean(credRow?.encryptedClientSecret);

  if (uiHasKeys && credRow) {
    clientId = decryptSecret(credRow.encryptedClientId, env.APP_ENCRYPTION_KEY);
    clientSecret = decryptSecret(credRow.encryptedClientSecret, env.APP_ENCRYPTION_KEY);
    credentialsSource = 'space';
  } else if (
    env.NODE_ENV !== 'production' &&
    env.PLUGGY_CLIENT_ID?.trim() &&
    env.PLUGGY_CLIENT_SECRET?.trim()
  ) {
    // Fallback .env existe apenas em desenvolvimento local
    clientId = env.PLUGGY_CLIENT_ID.trim();
    clientSecret = env.PLUGGY_CLIENT_SECRET.trim();
    credentialsSource = 'env_dev';
  }

  const webhookSigningSecrets: string[] = [];
  let webhookSigningSecret: string | null = null;
  let webhookSigningSource: 'space' | 'env_dev' | 'none' = 'none';

  if (credRow?.encryptedWebhookSigningSecret) {
    const current = decryptSecret(credRow.encryptedWebhookSigningSecret, env.APP_ENCRYPTION_KEY);
    webhookSigningSecret = current;
    webhookSigningSecrets.push(current);
    webhookSigningSource = 'space';
    if (credRow.encryptedPreviousWebhookSigningSecret) {
      const prev = decryptSecret(
        credRow.encryptedPreviousWebhookSigningSecret,
        env.APP_ENCRYPTION_KEY,
      );
      if (prev) webhookSigningSecrets.push(prev);
    }
  } else if (env.NODE_ENV !== 'production' && env.PLUGGY_WEBHOOK_SECRET?.trim()) {
    webhookSigningSecret = env.PLUGGY_WEBHOOK_SECRET.trim();
    webhookSigningSecrets.push(webhookSigningSecret);
    webhookSigningSource = 'env_dev';
  }

  return {
    spaceId,
    clientId,
    clientSecret,
    credentialsSource,
    webhookSigningSecret,
    webhookSigningSecrets,
    webhookSigningSource,
    webhookKey: credRow?.webhookKey || deriveWebhookKeyForSpace(spaceId),
    credRow: credRow ?? null,
  };
}
