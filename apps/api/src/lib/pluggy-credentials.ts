import { createHmac } from 'node:crypto';
import { decryptSecret } from '@stater/core/crypto';
import { pluggyCredential, type Database } from '@stater/db';
import { eq } from 'drizzle-orm';
import { env } from '../env';

export interface ResolvedPluggyCredentials {
  clientId: string | null;
  clientSecret: string | null;
  credentialsSource: 'ui' | 'env' | 'none';
  webhookSigningSecret: string | null;
  webhookSigningSource: 'ui' | 'env' | 'none';
  webhookSecretToken: string;
  credRow: typeof pluggyCredential.$inferSelect | null;
}

export function getPublicWebhookBaseUrl(): string {
  return (env.PLUGGY_PUBLIC_WEBHOOK_URL || env.BETTER_AUTH_URL).replace(/\/$/, '');
}

export function deriveWebhookTokenForUser(userId: string): string {
  return createHmac('sha256', env.APP_ENCRYPTION_KEY)
    .update(`pluggy-webhook:${userId}`)
    .digest('hex')
    .slice(0, 32);
}

export async function resolvePluggyCredentials(
  db: Database,
  userId: string,
): Promise<ResolvedPluggyCredentials> {
  const [credRow] = await db
    .select()
    .from(pluggyCredential)
    .where(eq(pluggyCredential.userId, userId))
    .limit(1);

  let clientId: string | null = null;
  let clientSecret: string | null = null;
  let credentialsSource: 'ui' | 'env' | 'none' = 'none';

  const uiHasKeys =
    Boolean(credRow?.encryptedClientId) && Boolean(credRow?.encryptedClientSecret);

  if (uiHasKeys && credRow) {
    clientId = decryptSecret(credRow.encryptedClientId, env.APP_ENCRYPTION_KEY);
    clientSecret = decryptSecret(credRow.encryptedClientSecret, env.APP_ENCRYPTION_KEY);
    credentialsSource = 'ui';
  } else if (env.PLUGGY_CLIENT_ID?.trim() && env.PLUGGY_CLIENT_SECRET?.trim()) {
    clientId = env.PLUGGY_CLIENT_ID.trim();
    clientSecret = env.PLUGGY_CLIENT_SECRET.trim();
    credentialsSource = 'env';
  }

  let webhookSigningSecret: string | null = null;
  let webhookSigningSource: 'ui' | 'env' | 'none' = 'none';
  if (credRow?.encryptedWebhookSigningSecret) {
    webhookSigningSecret = decryptSecret(
      credRow.encryptedWebhookSigningSecret,
      env.APP_ENCRYPTION_KEY,
    );
    webhookSigningSource = 'ui';
  } else if (env.PLUGGY_WEBHOOK_SECRET?.trim()) {
    webhookSigningSecret = env.PLUGGY_WEBHOOK_SECRET.trim();
    webhookSigningSource = 'env';
  }

  return {
    clientId,
    clientSecret,
    credentialsSource,
    webhookSigningSecret,
    webhookSigningSource,
    webhookSecretToken: credRow?.webhookSecret || deriveWebhookTokenForUser(userId),
    credRow: credRow ?? null,
  };
}
