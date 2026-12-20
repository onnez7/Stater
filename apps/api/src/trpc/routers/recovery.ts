import { createHash, randomUUID } from 'node:crypto';
import { TRPCError } from '@trpc/server';
import { and, eq, inArray, isNull, sql, desc, asc } from 'drizzle-orm';
import { z } from 'zod';
import {
  financialAccount as account,
  financialRecovery as journal,
  transaction as entry,
  bankConnection,
  bankConnectionAccountMap as mapping,
  rule,
  withSpaceContext,
  type Database,
} from '@upside/db';
import { spaceProcedure } from '../init';
import { possibleMirror } from '../../lib/pluggy-identity';

const owner = spaceProcedure.use(({ ctx, next }) => {
  if (ctx.spaceRole !== 'owner') throw new TRPCError({ code: 'FORBIDDEN' });
  return next({ ctx });
});
const ids = z.object({ keepId: z.string().min(1), archiveId: z.string().min(1) });
type Ids = z.infer<typeof ids>;
type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
type Changes = (typeof journal.$inferSelect)['changes'];
function conflict(message = 'Os dados mudaram. Gere uma nova prévia.'): never {
  throw new TRPCError({ code: 'CONFLICT', message });
}
const hash = (v: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x)))
    .digest('hex');
const lock = (tx: Tx, space: string) =>
  tx.execute(
    sql`select set_config('app.current_space_id', ${space}, true), pg_advisory_xact_lock(hashtextextended(${space},22))`,
  );

// Fixed list of relationships. Existing transaction IDs keep their splits, tags and transfers.
const references = [
  ['transaction', 'account_id'],
  ['installment_plan', 'account_id'],
  ['card_statement', 'account_id'],
  ['subscription', 'account_id'],
  ['scheduled_bill', 'account_id'],
  ['savings_goal', 'account_id'],
  ['investment_position', 'account_id'],
  ['exchange_connection', 'linked_account_id'],
  ['balance_snapshot', 'account_id'],
  ['credit_card_profile', 'default_payment_account_id', 'account_id'],
  ['credit_card_profile', 'account_id', 'account_id'],
] as const;

async function inspect(tx: Tx, space: string, { keepId, archiveId }: Ids) {
  const both = [keepId, archiveId];
  const accounts = await tx
    .select()
    .from(account)
    .where(
      and(
        eq(account.spaceId, space),
        inArray(account.id, both),
        eq(account.source, 'pluggy'),
        isNull(account.deletedAt),
        isNull(account.archivedAt),
      ),
    )
    .orderBy(asc(account.id))
    .for('update');
  const keep = accounts.find((a) => a.id === keepId),
    archive = accounts.find((a) => a.id === archiveId);
  if (
    !keep ||
    !archive ||
    !possibleMirror(keep, archive) ||
    keep.classification !== archive.classification
  )
    conflict('Selecione contas compatíveis do mesmo espaço.');
  const single = keepId === archiveId;
  const maps = await tx
    .select({ id: mapping.id, account: mapping.financialAccountId, status: bankConnection.status })
    .from(mapping)
    .innerJoin(bankConnection, eq(mapping.connectionId, bankConnection.id))
    .where(and(eq(bankConnection.spaceId, space), inArray(mapping.financialAccountId, both)))
    .orderBy(asc(mapping.id))
    .for('update');
  const decisions = await tx
    .select({ id: journal.id, changes: journal.changes })
    .from(journal)
    .where(
      and(
        eq(journal.spaceId, space),
        eq(journal.action, 'separate'),
        inArray(journal.keepId, both),
        inArray(journal.archiveId, both),
        isNull(journal.undoneAt),
        single ? eq(journal.keepId, journal.archiveId) : sql`${journal.keepId} <> ${journal.archiveId}`,
      ),
    )
    .orderBy(asc(journal.id));
  if (!single && decisions.length)
    conflict(
      'As contas foram mantidas separadas. Desfaça essa decisão antes de compará-las novamente.',
    );
  const dismissed = new Set(
    decisions.flatMap((d) => d.changes.pairs.map((p) => JSON.stringify([p.keep, p.archive]))),
  );
  const blocks: string[] = [];
  const links: Record<string, string[]> = {};
  const state: string[] = [];
  if (!single) {
    if (maps.some((m) => m.account === archiveId && m.status !== 'disconnected'))
      blocks.push('Desconecte a origem antiga mantendo os dados ou inverta as contas.');
    const rules = await tx.select().from(rule).where(eq(rule.spaceId, space)).for('update');
    if (rules.some((r) => r.conditions.some((c) => c.field === 'accountId' && c.value === archiveId)))
      blocks.push('Atualize as regras que apontam para a conta antiga.');
    for (const [name, col, pk = 'id'] of references) {
      const field = sql.identifier(col);
      const rows = await tx
        .select({
          id: sql<string>`r.${sql.identifier(pk)}`,
          account: sql<string>`r.${field}`,
          body: sql<string>`to_jsonb(r)::text`,
        })
        .from(sql`${sql.identifier(name)} r`)
        .where(sql`r.space_id=${space} and r.${field} in (${keepId},${archiveId})`)
        .orderBy(sql`1`)
        .for('update');
      const old = rows.filter((r) => r.account === archiveId),
        current = rows.filter((r) => r.account === keepId);
      state.push(hash(rows));
      const dates = new Set(current.map((c) => JSON.parse(c.body).date));
      const months = new Set(current.map((c) => JSON.parse(c.body).reference_month));
      const movable = old.filter((row) => {
        const data = JSON.parse(row.body);
        if (name === 'transaction' && data.deleted_at) return false;
        if (name === 'balance_snapshot' && dates.has(data.date)) return false;
        if (name === 'card_statement' && months.has(data.reference_month))
          blocks.push('Há faturas no mesmo mês. Concilie as faturas antes de continuar.');
        if (name === 'credit_card_profile' && col === 'account_id' && current.length)
          blocks.push('Ambas as contas têm configuração de cartão. Revise os perfis primeiro.');
        if (name === 'investment_position' && current.length)
          blocks.push('Revise posições nas duas contas antes de consolidar investimentos.');
        return true;
      });
      if (
        name === 'credit_card_profile' &&
        col === 'default_payment_account_id' &&
        movable.some((r) => r.id === archiveId)
      )
        blocks.push('Corrija a conta padrão de pagamento do cartão antes de mesclar.');
      if (movable.length) links[name + '.' + col] = movable.map((r) => r.id);
    }
  }
  const rows = await tx
    .select()
    .from(entry)
    .where(and(eq(entry.spaceId, space), inArray(entry.accountId, both), isNull(entry.deletedAt)))
    .orderBy(asc(entry.id))
    .for('update');
  const protectedIds = await tx
    .select({ id: sql<string>`p.id` })
    .from(
      sql`(
 select paid_transaction_id as id from scheduled_bill where space_id=${space}
 union select last_paid_transaction_id from subscription where space_id=${space}
 union select merged_into_id from "transaction" where space_id=${space}
 ) p`,
    )
    .where(sql`p.id is not null`)
    .orderBy(sql`1`);
  const protectedSet = new Set(protectedIds.map((p) => p.id));
  const key = (e: typeof entry.$inferSelect) =>
    JSON.stringify([
      e.date,
      e.amountMinor.toString(),
      e.currency,
      e.kind,
      e.description.trim().toLowerCase(),
    ]);
  const groups = new Map<string, typeof rows>();
  for (const e of rows) {
    if (
      e.origin !== 'pluggy' ||
      e.status !== 'posted' ||
      e.transferGroupId ||
      e.mergedIntoId ||
      e.subscriptionId ||
      e.installmentPlanId ||
      protectedSet.has(e.id)
    )
      continue;
    const k = key(e);
    const group = groups.get(k) ?? [];
    group.push(e);
    groups.set(k, group);
  }
  const pairs = [...groups.values()].flatMap((group) => {
    const left = group.filter((e) => e.accountId === keepId);
    const right = group.filter((e) => e.accountId === archiveId);
    if (!left.length || !right.length) return [];
    return right.slice(single ? 1 : 0).map((e, i) => {
      const other = left[single ? 0 : i % left.length]!;
      return {
        keep: other.id,
        archive: e.id,
        date: e.date,
        description: e.description,
        amount: e.amountMinor,
        currency: e.currency,
        kind: e.kind,
        keepRef: other.externalId?.slice(-6),
        archiveRef: e.externalId?.slice(-6),
        ambiguous: group.length > 2,
      };
    });
  });
  const display = (a: typeof keep) => ({
    id: a.id,
    name: a.name,
    currency: a.currency,
    balance: a.balanceMinor,
    count: rows.filter((e) => e.accountId === a.id).length,
  });
  return {
    keep: display(keep),
    archive: display(archive),
    balanceDelta: single ? 0n : -archive.balanceMinor,
    blocks: [...new Set(blocks)],
    links,
    pairs: pairs.filter((p) => !dismissed.has(JSON.stringify([p.keep, p.archive]))),
    token: hash([decisions, space, keepId, archiveId, accounts, maps, state, rows, protectedIds]),
  };
}

// Verify only touched rows so later unrelated imports never have to be rolled back.
async function move(
  tx: Tx,
  space: string,
  ids: Ids,
  changes: Changes,
  mode: 'apply' | 'undo' | 'verify',
) {
  const undo = mode === 'undo';
  const from = undo ? ids.keepId : ids.archiveId,
    to = undo ? ids.archiveId : ids.keepId;
  const proofs: string[] = [];
  const refs = undo ? [...references].reverse() : references;
  for (const [name, col, pk = 'id'] of refs) {
    const keys = changes.links[name + '.' + col];
    if (!keys?.length) continue;
    const field = sql.identifier(col),
      table = sql.identifier(name),
      id = sql.identifier(pk);
    const match = sql`space_id=${space} and ${field}=${mode === 'verify' ? ids.keepId : from} and ${id} in (select jsonb_array_elements_text(${JSON.stringify(pk === col && mode !== 'apply' ? [ids.keepId] : keys)}::jsonb))`;
    if (mode === 'verify') {
      const result = await tx
        .select({ body: sql<string>`to_jsonb(r)::text` })
        .from(sql`${table} r`)
        .where(match)
        .orderBy(sql`${id}`)
        .for('update');
      if (result.length !== keys.length) conflict();
      proofs.push(hash(result));
    } else {
      const result = await tx
        .select({ id: sql<string>`changed.id` })
        .from(sql`(select ${id} as id from ${table} where ${match} for update) changed`);
      if (result.length !== keys.length) conflict();
      await tx.execute(sql`update ${table} set ${field}=${to} where ${match}`);
    }
  }
  return proofs;
}
async function proof(tx: Tx, space: string, ids: Ids, changes: Changes) {
  const refs = await move(tx, space, ids, changes, 'verify');
  const archived =
    ids.keepId === ids.archiveId
      ? []
      : await tx
          .select()
          .from(account)
          .where(and(eq(account.spaceId, space), eq(account.id, ids.archiveId)))
          .for('update');
  const pairIds = changes.pairs.flatMap((p) => [p.keep, p.archive]);
  const rows = pairIds.length
    ? await tx
        .select()
        .from(entry)
        .where(and(eq(entry.spaceId, space), inArray(entry.id, pairIds)))
        .orderBy(asc(entry.id))
        .for('update')
    : [];
  return hash([refs, archived, rows]);
}
export const recoveryProcedures = {
  historyReview: owner.query(async ({ ctx }) => {
    const list = await ctx.db
      .select()
      .from(account)
      .where(
        and(
          eq(account.spaceId, ctx.spaceId),
          eq(account.source, 'pluggy'),
          isNull(account.deletedAt),
          isNull(account.archivedAt),
        ),
      )
      .orderBy(desc(account.updatedAt), asc(account.id));
    const batches = await withSpaceContext(ctx.db, ctx.spaceId, (db) =>
      db
        .select({
          id: journal.id,
          keepId: journal.keepId,
          archiveId: journal.archiveId,
          action: journal.action,
          createdAt: journal.createdAt,
        })
        .from(journal)
        .where(and(eq(journal.spaceId, ctx.spaceId), isNull(journal.undoneAt)))
        .orderBy(desc(journal.createdAt)),
    );
    const skipped = new Set(
      batches
        .filter((b) => b.action === 'separate')
        .map((b) => JSON.stringify([b.keepId, b.archiveId].sort())),
    );
    const candidates = list.flatMap((a, i) =>
      list
        .slice(i + 1)
        .filter((b) => possibleMirror(a, b) && !skipped.has(JSON.stringify([a.id, b.id].sort())))
        .map((b) => ({ keepId: a.id, archiveId: b.id, first: a.name, second: b.name })),
    );
    return { candidates, batches, accounts: list.map((a) => ({ id: a.id, name: a.name })) };
  }),
  previewHistory: owner.input(ids).mutation(({ ctx, input }) =>
    ctx.db.transaction(async (tx) => {
      await lock(tx, ctx.spaceId);
      const { links, ...view } = await inspect(tx, ctx.spaceId, input);
      return {
        ...view,
        counts: Object.entries(links).map(([type, keys]) => ({ type, count: keys.length })),
      };
    }),
  ),
  applyHistory: owner
    .input(
      ids.extend({
        token: z.string().length(64),
        action: z.enum(['merge', 'separate']),
        pairs: z.array(z.object({ keep: z.string(), archive: z.string() })).max(1000),
      }),
    )
    .mutation(({ ctx, input }) =>
      ctx.db.transaction(async (tx) => {
        const space = ctx.spaceId;
        await lock(tx, space);
        const view = await inspect(tx, space, input);
        if (input.token !== view.token) conflict();
        const single = input.archiveId === input.keepId;
        const merge = input.action === 'merge';
        if (single && !input.pairs.length) conflict();
        if (!single && !merge && input.pairs.length) conflict();
        if (merge && view.blocks.length) conflict(view.blocks[0]);
        const changes: Changes = { links: merge ? view.links : {}, pairs: input.pairs, proof: '' };
        {
          const used = new Set<string>();
          for (const pair of input.pairs) {
            if (
              !view.pairs.some((p) => p.keep === pair.keep && p.archive === pair.archive) ||
              used.has(pair.archive) ||
              (!single && used.has(pair.keep))
            )
              conflict();
            used.add(pair.archive);
            used.add(pair.keep);
          }
        }
        if (merge) {
          await move(tx, space, input, changes, 'apply');
          for (const pair of input.pairs) {
            await tx
              .update(entry)
              .set({ deletedAt: sql`now()`, mergedIntoId: pair.keep })
              .where(and(eq(entry.spaceId, space), eq(entry.id, pair.archive)));
          }
          if (!single)
            await tx
              .update(account)
              .set({ deletedAt: sql`now()`, archivedAt: sql`now()` })
              .where(and(eq(account.spaceId, space), eq(account.id, input.archiveId)));
          changes.proof = await proof(tx, space, input, changes);
        }
        const id = randomUUID();
        await tx.insert(journal).values({
          id,
          spaceId: space,
          actorId: ctx.user.id,
          action: input.action,
          keepId: input.keepId,
          archiveId: input.archiveId,
          changes,
        });
        return { id };
      }),
    ),
  undoHistory: owner.input(z.object({ id: z.string() })).mutation(({ ctx, input }) =>
    ctx.db.transaction(async (tx) => {
      const space = ctx.spaceId;
      await lock(tx, space);
      const [batch] = await tx
        .select()
        .from(journal)
        .where(and(eq(journal.spaceId, space), eq(journal.id, input.id), isNull(journal.undoneAt)))
        .for('update');
      if (!batch) conflict();
      if (batch.action === 'merge') {
        const [live] = await tx
          .select()
          .from(account)
          .where(
            and(eq(account.spaceId, space), eq(account.id, batch.keepId), isNull(account.deletedAt)),
          )
          .for('update');
        if (!live || batch.changes.proof !== (await proof(tx, space, batch, batch.changes)))
          conflict('Registros alterados após a mesclagem. Nenhuma alteração foi desfeita.');
        if (batch.archiveId !== batch.keepId)
          await tx
            .update(account)
            .set({ deletedAt: null, archivedAt: null })
            .where(and(eq(account.spaceId, space), eq(account.id, batch.archiveId)));
        for (const pair of batch.changes.pairs)
          await tx
            .update(entry)
            .set({ deletedAt: null, mergedIntoId: null })
            .where(and(eq(entry.spaceId, space), eq(entry.id, pair.archive)));
        await move(tx, space, batch, batch.changes, 'undo');
      }
      await tx
        .update(journal)
        .set({ undoneAt: new Date(), undoneBy: ctx.user.id })
        .where(eq(journal.id, batch.id));
      return { ok: true };
    }),
  ),
};
