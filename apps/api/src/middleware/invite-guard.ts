import { appInvite, user } from '@upside/db';
import { and, count, eq, gt, isNull, lt, ne, sql } from 'drizzle-orm';
import type { MiddlewareHandler } from 'hono';
import { getDb } from '../db';
import { env } from '../env';

export interface InviteValidationResult {
  valid: boolean;
  reason?: string;
}

export async function getNonAdminUserCount(): Promise<number> {
  const db = getDb();
  const [row] = await db
    .select({ total: count() })
    .from(user)
    .where(ne(user.role, 'admin'));
  return Number(row?.total ?? 0);
}

export async function validateInviteCode(
  code: string | undefined,
  email?: string,
): Promise<InviteValidationResult> {
  const trimmed = code?.trim();
  if (!trimmed) {
    return { valid: false, reason: 'Código de convite obrigatório.' };
  }

  const currentUsers = await getNonAdminUserCount();
  if (currentUsers >= env.MAX_USERS) {
    return {
      valid: false,
      reason: `Limite máximo de ${env.MAX_USERS} usuários atingido neste servidor.`,
    };
  }

  const db = getDb();
  const now = new Date();
  const [invite] = await db
    .select()
    .from(appInvite)
    .where(
      and(
        eq(appInvite.code, trimmed),
        isNull(appInvite.revokedAt),
        gt(appInvite.expiresAt, now),
        lt(appInvite.usedCount, appInvite.maxUses),
      ),
    )
    .limit(1);

  if (!invite) {
    return { valid: false, reason: 'Convite inválido, expirado ou esgotado.' };
  }

  if (invite.email && email && invite.email.toLowerCase() !== email.trim().toLowerCase()) {
    return { valid: false, reason: 'Este convite pertence a outro e-mail.' };
  }

  return { valid: true };
}

export const inviteGuardMiddleware: MiddlewareHandler = async (c, next) => {
  if (c.req.method !== 'POST') {
    return next();
  }

  // Cadastro público desligado no servidor quando INVITE_ONLY=true (padrão)
  if (!env.INVITE_ONLY) {
    const currentUsers = await getNonAdminUserCount();
    if (currentUsers >= env.MAX_USERS) {
      return c.json(
        {
          code: 'MAX_USERS_REACHED',
          message: `Limite máximo de ${env.MAX_USERS} usuários atingido.`,
        },
        403,
      );
    }
    return next();
  }

  let bodyEmail: string | undefined;
  let bodyCode: string | undefined;
  try {
    const cloned = c.req.raw.clone();
    const json = (await cloned.json()) as { email?: string; inviteCode?: string };
    bodyEmail = json.email;
    bodyCode = json.inviteCode;
  } catch {
    // Ignore invalid JSON; Better Auth will validate body
  }

  const inviteCode = c.req.header('x-invite-code') ?? bodyCode;
  const check = await validateInviteCode(inviteCode, bodyEmail);
  if (!check.valid) {
    return c.json(
      {
        code: 'INVITE_REQUIRED',
        message: check.reason ?? 'Cadastro permitido somente com convite.',
      },
      403,
    );
  }

  await next();

  if (inviteCode && c.res.status >= 200 && c.res.status < 300) {
    const db = getDb();
    await db
      .update(appInvite)
      .set({ usedCount: sql`${appInvite.usedCount} + 1` })
      .where(
        and(
          eq(appInvite.code, inviteCode.trim()),
          lt(appInvite.usedCount, appInvite.maxUses),
        ),
      );
  }
};
