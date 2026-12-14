import { member } from '@stater/db';
import { TRPCError, initTRPC } from '@trpc/server';
import { and, asc, eq } from 'drizzle-orm';
import superjson from 'superjson';
import { auth } from '../auth';
import { getDb } from '../db';
import { syncBus } from '../lib/sync-bus';

export async function createTRPCContext(opts: { req: Request }) {
  const db = getDb();
  let sessionResult: Awaited<ReturnType<typeof auth.api.getSession>> | null = null;
  try {
    sessionResult = await auth.api.getSession({
      headers: opts.req.headers,
    });
  } catch (err) {
    const e = err as { code?: string; name?: string } | null;
    if (e?.code === 'SCHEMA_MISMATCH' || e?.name === 'SchemaMismatchError') {
      throw err;
    }
    console.error('[stater-api] getSession failed:', err);
    sessionResult = null;
  }

  const user = sessionResult?.user ?? null;
  const session = sessionResult?.session ?? null;

  let activeSpaceId: string | null =
    opts.req.headers.get('x-space-id') ??
    (session as { activeOrganizationId?: string | null } | null)?.activeOrganizationId ??
    null;

  if (user && !activeSpaceId) {
    const [firstMembership] = await db
      .select({ organizationId: member.organizationId })
      .from(member)
      .where(eq(member.userId, user.id))
      .orderBy(asc(member.createdAt))
      .limit(1);
    activeSpaceId = firstMembership?.organizationId ?? null;
  }

  return {
    db,
    req: opts.req,
    user,
    session,
    activeSpaceId,
  };
}

export type TRPCContext = Awaited<ReturnType<typeof createTRPCContext>>;

const t = initTRPC.context<TRPCContext>().create({
  transformer: superjson,
});

export const createTRPCRouter = t.router;
export const publicProcedure = t.procedure;

export const protectedProcedure = t.procedure.use(async ({ ctx, next, type, path }) => {
  if (!ctx.user || !ctx.session) {
    throw new TRPCError({
      code: 'UNAUTHORIZED',
      message: 'Sessao expirada ou usuario nao autenticado.',
    });
  }

  const result = await next({
    ctx: {
      ...ctx,
      user: ctx.user,
      session: ctx.session,
    },
  });

  if (type === 'mutation' && result.ok) {
    syncBus.publish({
      userId: ctx.user.id,
      spaceId: ctx.activeSpaceId,
      source: path,
    });
  }

  return result;
});

export const spaceProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  if (!ctx.activeSpaceId) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'Nenhum espaco selecionado.',
    });
  }

  const [membership] = await ctx.db
    .select()
    .from(member)
    .where(and(eq(member.organizationId, ctx.activeSpaceId), eq(member.userId, ctx.user.id)))
    .limit(1);

  if (!membership) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'Voce nao tem acesso a este espaco.',
    });
  }

  return next({
    ctx: {
      ...ctx,
      spaceId: ctx.activeSpaceId,
      spaceRole: membership.role,
    },
  });
});
