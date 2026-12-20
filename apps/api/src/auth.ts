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

import { APIError, createAuthMiddleware } from 'better-auth/api';
import { and, count, eq, gt, isNull, lt, ne, sql } from 'drizzle-orm';
import { registrationInvite } from './middleware/invite-guard';

const db = getDb();
const adapterOptions = { provider: 'pg', schema } as const;
const baseAdapter = drizzleAdapter(db, adapterOptions);

// Serialize admission at the actual insert, including social sign-ups.
const guardedAdapter: typeof baseAdapter = (options) => {
  const adapter = baseAdapter(options);
  return {
    ...adapter,
    // Drizzle's default transaction callback otherwise receives the unguarded adapter.
    transaction(callback) {
      return callback(this);
    },
    async create(args) {
      if (args.model !== 'user') return adapter.create(args);
      return db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(74221301)`);
        const [row] = await tx
          .select({ total: count() })
          .from(schema.user)
          .where(ne(schema.user.role, 'admin'));
        if (!row || row.total >= env.MAX_USERS) throw new APIError('FORBIDDEN');
        if (env.INVITE_ONLY) {
          const code = registrationInvite.getStore();
          if (!code)
            throw new APIError('FORBIDDEN', { message: 'Cadastre-se com o convite por e-mail.' });
          const i = schema.appInvite;
          const [used] = await tx
            .update(i)
            .set({ usedCount: sql`${i.usedCount} + 1` })
            .where(
              and(
                eq(i.code, code),
                isNull(i.revokedAt),
                gt(i.expiresAt, new Date()),
                lt(i.usedCount, i.maxUses),
                sql`(${i.email} is null or lower(${i.email}) = ${String(args.data.email).trim().toLowerCase()})`,
              ),
            )
            .returning({ id: i.id });
          if (!used) throw new APIError('FORBIDDEN');
        }
        return drizzleAdapter(tx, adapterOptions)(options).create(args);
      });
    },
  };
};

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
    const origins = new Set<string>([...trustedOriginsList, 'upside://', 'stater://']);
    const headerOrigin = request?.headers?.get('origin');
    const expoOrigin = request?.headers?.get('expo-origin');
    if (headerOrigin && isOriginAllowed(headerOrigin)) {
      origins.add(headerOrigin);
    }
    if (expoOrigin && isOriginAllowed(expoOrigin)) {
      origins.add(expoOrigin);
    }
    return Array.from(origins);
  },
  database: guardedAdapter,
  hooks: {
    after: createAuthMiddleware(async (ctx) => {
      const result = ctx.context.returned as { token?: string; user?: { id?: string } } | undefined;
      const id = result?.user?.id;
      if (!id) return;
      if (
        ctx.path === '/change-password' &&
        ctx.context.session?.user.id === id &&
        ctx.body.currentPassword !== ctx.body.newPassword
      ) {
        await db.update(schema.user).set({ mustChangePassword: false }).where(eq(schema.user.id, id));
      }
      if (
        ['/two-factor/verify-totp', '/two-factor/verify-backup-code'].includes(ctx.path) &&
        result?.token
      ) {
        const [session] = await db
          .select()
          .from(schema.session)
          .where(
            and(
              eq(schema.session.token, ctx.context.newSession?.session.token ?? result.token),
              eq(schema.session.userId, id),
            ),
          );
        if (!session) return;
        await db.insert(schema.verification).values({
          id: randomUUID(),
          identifier: 'admin-mfa:' + session.id,
          value: id,
          expiresAt: new Date(session.createdAt.getTime() + 8 * 3600_000),
        });
      }
    }),
  },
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
    additionalFields: {
      role: { type: 'string', input: false, defaultValue: 'user' },
      suspended: { type: 'boolean', input: false, defaultValue: false },
      mustChangePassword: { type: 'boolean', input: false, defaultValue: false },
    },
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
    session: {
      create: {
        before: async (session) => {
          const [owner] = await db
            .select({ suspended: schema.user.suspended })
            .from(schema.user)
            .where(eq(schema.user.id, session.userId));
          if (!owner || owner.suspended) throw new APIError('FORBIDDEN');
        },
      },
    },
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
