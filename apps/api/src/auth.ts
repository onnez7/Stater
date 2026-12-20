import { randomUUID } from 'node:crypto';
import { DEFAULT_SPACES_PRESETS, slugifySpaceName } from '@upside/core';
import { auditLog, member, organization, spaceSettings, userPreferences } from '@upside/db';
import {
  ResendClient,
  buildResetPasswordEmailHtml,
  buildVerificationEmailHtml,
} from '@upside/integrations';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { organization as organizationPlugin, twoFactor } from 'better-auth/plugins';
import { expo } from '@better-auth/expo';
import { passkey } from '@better-auth/passkey';
import * as schema from '@upside/db/schema';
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
  appName: 'Upside',
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  session: {
    expiresIn: 60 * 60 * 24 * 30, // 30 dias
    updateAge: 60 * 60 * 24, // renova a cada 1 dia
    cookieCache: {
      enabled: false,
    },
  },
  advanced: {
    useSecureCookies: env.BETTER_AUTH_URL.startsWith('https://'),
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
    },
  },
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
      try {
        await resend.sendEmail({
          to: user.email,
          subject: 'Redefinição de senha · Upside',
          html: buildResetPasswordEmailHtml({ name: user.name, url }),
        });
      } catch (err) {
        console.error('[upside-auth] failed to send reset password email:', err);
        throw err;
      }
    },
  },
  emailVerification: {
    async sendVerificationEmail({ user, url }) {
      const resend = new ResendClient(env.RESEND_API_KEY, env.EMAIL_FROM, env.RESEND_API_URL);
      await resend.sendEmail({
        to: user.email,
        subject: 'Confirme seu e-mail · Upside',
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
      issuer: 'Upside',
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
          // Admin dedicado nao recebe espaco financeiro
          if ((createdUser as { role?: string }).role === 'admin') {
            return;
          }

          const defaultSpace = DEFAULT_SPACES_PRESETS[0]!;
          const orgId = randomUUID();
          const slug = `${slugifySpaceName(defaultSpace.name)}-${createdUser.id.slice(0, 6).toLowerCase()}`;

          await db.transaction(async (tx) => {
            await tx
              .insert(userPreferences)
              .values({
                userId: createdUser.id,
                theme: 'dark',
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
