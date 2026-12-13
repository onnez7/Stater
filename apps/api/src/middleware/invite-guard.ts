import { appInvite, user } from '@stater/db';
import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import type { MiddlewareHandler } from 'hono';
import { getDb } from '../db';
import { env } from '../env';

export interface InviteValidationResult {
  valid: boolean;
  reason?: string;
}

export async function validateInviteCode(
  code: string | undefined,
  email?: string,
): Promise<InviteValidationResult> {
  const trimmed = code?.trim();
  if (!trimmed) {
    return { valid: false, reason: 'Codigo de convite obrigatorio' };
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
    return { valid: false, reason: 'Convite invalido, expirado ou esgotado' };
  }

  if (invite.email && email && invite.email.toLowerCase() !== email.trim().toLowerCase()) {
    return { valid: false, reason: 'Este convite pertence a outro e-mail' };
  }

  return { valid: true };
}

export const inviteGuardMiddleware: MiddlewareHandler = async (c, next) => {
  if (!env.INVITE_ONLY || c.req.method !== 'POST') {
    return next();
  }

  const db = getDb();
  const existingUsers = await db.select({ id: user.id }).from(user).limit(1);
  if (existingUsers.length === 0) {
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
        message: check.reason ?? 'Convite invalido',
      },
      403,
    );
  }

  await next();

  if (inviteCode && c.res.status >= 200 && c.res.status < 300) {
    await db
      .update(appInvite)
      .set({ usedCount: sql`${appInvite.usedCount} + 1` })
      .where(eq(appInvite.code, inviteCode.trim()));
  }
};
