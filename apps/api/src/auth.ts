import { randomUUID } from 'node:crypto';
import { DEFAULT_SPACES_PRESETS, slugifySpaceName } from '@stater/core';
import { auditLog, member, organization, spaceSettings, userPreferences } from '@stater/db';
import {
  ResendClient,
  buildResetPasswordEmailHtml,
  buildVerificationEmailHtml,
} from '@stater/integrations';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { organization as organizationPlugin, twoFactor } from 'better-auth/plugins';
import { expo } from '@better-auth/expo';
import { passkey } from '@better-auth/passkey';
import * as schema from '@stater/db/schema';
import { getDb } from './db';
import { env, isOriginAllowed, trustedOriginsList } from './env';

const db = getDb();

const socialProviders: Record<string, { clientId: string; clientSecret: string }> = {};

if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
  socialProviders.google = {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
  };
}

if (env.APPLE_CLIENT_ID && env.APPLE_CLIENT_SECRET) {
  socialProviders.apple = {
    clientId: env.APPLE_CLIENT_ID,
    clientSecret: env.APPLE_CLIENT_SECRET,
  };
}

export const auth = betterAuth({
  appName: 'Stater',
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: (request) => {
    const origin = request?.headers?.get('origin');
    if (origin && isOriginAllowed(origin)) {
      return [...trustedOriginsList, origin];
    }
    return trustedOriginsList;
  },
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema,
  }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: env.REQUIRE_EMAIL_VERIFICATION,
    async sendResetPassword({ user, url }) {
      const resend = new ResendClient(env.RESEND_API_KEY, env.EMAIL_FROM, env.RESEND_API_URL);
      await resend.sendEmail({
        to: user.email,
        subject: 'Redefinição de senha · Stater',
        html: buildResetPasswordEmailHtml({ name: user.name, url }),
      });
    },
  },
  emailVerification: {
    async sendVerificationEmail({ user, url }) {
      const resend = new ResendClient(env.RESEND_API_KEY, env.EMAIL_FROM, env.RESEND_API_URL);
      await resend.sendEmail({
        to: user.email,
        subject: 'Confirme seu e-mail · Stater',
        html: buildVerificationEmailHtml({ name: user.name, url }),
      });
    },
  },
  user: {
    deleteUser: {
      enabled: true,
    },
  },
  socialProviders: Object.keys(socialProviders).length > 0 ? socialProviders : undefined,
  plugins: [
    organizationPlugin({
      allowUserToCreateOrganization: true,
    }),
    twoFactor({
      issuer: 'Stater',
    }),
    passkey({
      rpID: env.PASSKEY_RP_ID,
      rpName: env.PASSKEY_RP_NAME,
      origin: env.APP_URL,
    }),
    expo(),
  ],
  databaseHooks: {
    user: {
      create: {
        after: async (createdUser) => {
          const defaultSpace = DEFAULT_SPACES_PRESETS[0]!;
          const orgId = randomUUID();
          const slug = `${slugifySpaceName(defaultSpace.name)}-${createdUser.id.slice(0, 6).toLowerCase()}`;

          await db.transaction(async (tx) => {
            await tx
              .insert(userPreferences)
              .values({
                userId: createdUser.id,
                theme: 'orange',
                locale: 'pt-BR',
                privacyMode: false,
                baseCurrency: defaultSpace.baseCurrency,
                aiProviderMode: 'local',
              })
              .onConflictDoNothing();

            await tx.insert(organization).values({
              id: orgId,
              name: defaultSpace.name,
              slug,
              createdAt: new Date(),
            });

            await tx.insert(member).values({
              id: randomUUID(),
              organizationId: orgId,
              userId: createdUser.id,
              role: 'owner',
              createdAt: new Date(),
            });

            await tx.insert(spaceSettings).values({
              organizationId: orgId,
              kind: defaultSpace.kind,
              baseCurrency: defaultSpace.baseCurrency,
              accentColor: defaultSpace.accentColor,
            });

            await tx.insert(auditLog).values({
              id: randomUUID(),
              spaceId: orgId,
              userId: createdUser.id,
              action: 'space.created_default',
              entityType: 'space',
              entityId: orgId,
              metadata: { kind: defaultSpace.kind },
            });
          });
        },
      },
    },
  },
});

export type AuthInstance = typeof auth;
