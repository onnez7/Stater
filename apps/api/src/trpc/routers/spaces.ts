import { randomUUID } from 'node:crypto';
import { slugifySpaceName } from '@stater/core';
import { auditLog, member, organization, session, spaceSettings, user } from '@stater/db';
import { createSpaceSchema, updateSpaceSchema } from '@stater/validators';
import { TRPCError } from '@trpc/server';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { createTRPCRouter, protectedProcedure, spaceProcedure } from '../init';

export const spacesRouter = createTRPCRouter({
  list: protectedProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db
      .select({
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
        createdAt: organization.createdAt,
        role: member.role,
        kind: spaceSettings.kind,
        baseCurrency: spaceSettings.baseCurrency,
        accentColor: spaceSettings.accentColor,
        cnpj: spaceSettings.cnpj,
      })
      .from(member)
      .innerJoin(organization, eq(member.organizationId, organization.id))
      .leftJoin(spaceSettings, eq(organization.id, spaceSettings.organizationId))
      .where(eq(member.userId, ctx.user.id));

    return rows.map((row) => ({
      ...row,
      kind: (row.kind ?? 'personal') as 'personal' | 'work' | 'business',
      baseCurrency: (row.baseCurrency ?? 'BRL') as 'BRL' | 'USD' | 'EUR' | 'GBP' | 'BTC',
      accentColor: row.accentColor ?? '#FF6A1A',
    }));
  }),

  create: protectedProcedure.input(createSpaceSchema).mutation(async ({ ctx, input }) => {
    const orgId = randomUUID();
    const baseSlug = input.slug ?? slugifySpaceName(input.name);
    const slug = `${baseSlug}-${orgId.slice(0, 6)}`;

    await ctx.db.transaction(async (tx) => {
      await tx.insert(organization).values({
        id: orgId,
        name: input.name,
        slug,
        createdAt: new Date(),
      });

      await tx.insert(member).values({
        id: randomUUID(),
        organizationId: orgId,
        userId: ctx.user.id,
        role: 'owner',
        createdAt: new Date(),
      });

      await tx.insert(spaceSettings).values({
        organizationId: orgId,
        kind: input.kind,
        baseCurrency: input.baseCurrency,
        accentColor: input.accentColor,
        cnpj: input.cnpj ?? null,
      });

      await tx
        .update(session)
        .set({ activeOrganizationId: orgId, updatedAt: new Date() })
        .where(eq(session.id, ctx.session.id));

      await tx.insert(auditLog).values({
        id: randomUUID(),
        spaceId: orgId,
        userId: ctx.user.id,
        action: 'space.created',
        entityType: 'space',
        entityId: orgId,
        metadata: { name: input.name, kind: input.kind },
      });
    });

    return {
      id: orgId,
      name: input.name,
      slug,
      kind: input.kind,
      baseCurrency: input.baseCurrency,
      accentColor: input.accentColor,
      cnpj: input.cnpj ?? null,
      role: 'owner',
    };
  }),

  update: protectedProcedure.input(updateSpaceSchema).mutation(async ({ ctx, input }) => {
    const [membership] = await ctx.db
      .select()
      .from(member)
      .where(and(eq(member.organizationId, input.spaceId), eq(member.userId, ctx.user.id)))
      .limit(1);

    if (!membership || (membership.role !== 'owner' && membership.role !== 'admin')) {
      throw new TRPCError({
        code: 'FORBIDDEN',
        message: 'Apenas donos ou administradores podem editar este espaco.',
      });
    }

    await ctx.db.transaction(async (tx) => {
      if (input.name) {
        await tx
          .update(organization)
          .set({ name: input.name })
          .where(eq(organization.id, input.spaceId));
      }

      await tx
        .update(spaceSettings)
        .set({
          ...(input.kind ? { kind: input.kind } : {}),
          ...(input.baseCurrency ? { baseCurrency: input.baseCurrency } : {}),
          ...(input.accentColor ? { accentColor: input.accentColor } : {}),
          ...(input.cnpj !== undefined ? { cnpj: input.cnpj } : {}),
          updatedAt: new Date(),
        })
        .where(eq(spaceSettings.organizationId, input.spaceId));

      await tx.insert(auditLog).values({
        id: randomUUID(),
        spaceId: input.spaceId,
        userId: ctx.user.id,
        action: 'space.updated',
        entityType: 'space',
        entityId: input.spaceId,
      });
    });

    return { ok: true };
  }),

  setActive: protectedProcedure
    .input(z.object({ spaceId: z.string().min(1) }))
    .mutation(async ({ ctx, input }) => {
      const [membership] = await ctx.db
        .select()
        .from(member)
        .where(and(eq(member.organizationId, input.spaceId), eq(member.userId, ctx.user.id)))
        .limit(1);

      if (!membership) {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: 'Voce nao pertence a este espaco.',
        });
      }

      await ctx.db
        .update(session)
        .set({ activeOrganizationId: input.spaceId, updatedAt: new Date() })
        .where(eq(session.id, ctx.session.id));

      return { activeSpaceId: input.spaceId };
    }),

  members: spaceProcedure.query(async ({ ctx }) => {
    return ctx.db
      .select({
        id: member.id,
        userId: member.userId,
        role: member.role,
        createdAt: member.createdAt,
        name: user.name,
        email: user.email,
      })
      .from(member)
      .innerJoin(user, eq(member.userId, user.id))
      .where(eq(member.organizationId, ctx.spaceId));
  }),
});
