import { randomUUID } from 'node:crypto';
import { parseQuickExpense } from '@upside/core';
import { decryptSecret } from '@upside/core/crypto';
import {
  financialAccount,
  globalIntegrationConfig,
  user,
  member,
  organization,
  transaction,
  whatsappLink,
  whatsappLinkCode,
  whatsappMessageLog,
} from '@upside/db';
import { verifyWhatsAppSignature, WhatsAppCloudClient } from '@upside/integrations';
import { and, asc, eq, gt, isNull } from 'drizzle-orm';
import type { Context } from 'hono';
import { getDb } from '../db';
import { env } from '../env';
import { todayIsoDate } from './finance-helpers';
import { syncBus } from './sync-bus';

interface WhatsAppMetaSecrets {
  wabaId?: string;
  phoneNumberId?: string;
  accessToken?: string;
  appSecret?: string;
  verifyToken?: string;
}

async function resolveWhatsAppConfig(): Promise<WhatsAppMetaSecrets | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(globalIntegrationConfig)
    .where(eq(globalIntegrationConfig.key, 'whatsapp_meta'))
    .limit(1);

  if (!row?.enabled || !row.encryptedPayload) return null;
  try {
    return JSON.parse(
      decryptSecret(row.encryptedPayload, env.APP_ENCRYPTION_KEY),
    ) as WhatsAppMetaSecrets;
  } catch {
    return null;
  }
}

export async function handleWhatsAppVerify(c: Context) {
  const mode = c.req.query('hub.mode');
  const token = c.req.query('hub.verify_token');
  const challenge = c.req.query('hub.challenge');

  const cfg = await resolveWhatsAppConfig();
  if (mode === 'subscribe' && cfg?.verifyToken && token === cfg.verifyToken && challenge) {
    return c.text(challenge, 200);
  }
  return c.text('Forbidden', 403);
}

export async function handleWhatsAppWebhook(c: Context) {
  const rawBody = await c.req.text();
  const sigHeader = c.req.header('x-hub-signature-256');
  const cfg = await resolveWhatsAppConfig();

  if (!cfg?.appSecret || !verifyWhatsAppSignature(rawBody, sigHeader, cfg.appSecret)) {
    return c.json({ ok: false, error: 'Invalid X-Hub-Signature-256' }, 401);
  }

  let payload: {
    entry?: Array<{
      changes?: Array<{
        value?: {
          messages?: Array<{
            id?: string;
            from?: string;
            type?: string;
            text?: { body?: string };
            interactive?: { button_reply?: { id?: string; title?: string } };
          }>;
        };
      }>;
    }>;
  } = {};
  try {
    payload = JSON.parse(rawBody) as typeof payload;
  } catch {
    return c.json({ ok: false, error: 'Invalid JSON' }, 400);
  }

  const db = getDb();
  const waClient =
    cfg.phoneNumberId && cfg.accessToken
      ? new WhatsAppCloudClient({
          phoneNumberId: cfg.phoneNumberId,
          accessToken: cfg.accessToken,
        })
      : null;

  const messages =
    payload.entry?.flatMap((e) => e.changes?.flatMap((ch) => ch.value?.messages ?? []) ?? []) ?? [];

  for (const msg of messages) {
    const metaId = msg.id?.trim();
    const rawFrom = msg.from?.trim();
    if (!metaId || !rawFrom) continue;
    const phoneE164 = rawFrom.startsWith('+') ? rawFrom : `+${rawFrom}`;

    // Idempotencia por metaMessageId
    const [existingLog] = await db
      .select({ id: whatsappMessageLog.id })
      .from(whatsappMessageLog)
      .where(eq(whatsappMessageLog.metaMessageId, metaId))
      .limit(1);
    if (existingLog) continue;

    const textBody = (msg.text?.body ?? msg.interactive?.button_reply?.title ?? '').trim();

    // 1. Verificar se e codigo de vinculo de 6 digitos
    if (/^\d{6}$/.test(textBody)) {
      const [codeRow] = await db
        .select()
        .from(whatsappLinkCode)
        .where(
          and(
            eq(whatsappLinkCode.code, textBody),
            isNull(whatsappLinkCode.usedAt),
            gt(whatsappLinkCode.expiresAt, new Date()),
          ),
        )
        .limit(1);

      if (codeRow) {
        const claimed = await db.transaction(async (tx) => {
          const [access] = await tx
            .select({ id: user.id })
            .from(user)
            .innerJoin(member, eq(member.userId, user.id))
            .where(
              and(
                eq(user.id, codeRow.userId),
                eq(user.role, 'user'),
                eq(user.suspended, false),
                eq(member.organizationId, codeRow.spaceId),
              ),
            )
            .limit(1);
          if (!access) return false;
          const [used] = await tx
            .update(whatsappLinkCode)
            .set({ usedAt: new Date() })
            .where(
              and(
                eq(whatsappLinkCode.id, codeRow.id),
                isNull(whatsappLinkCode.usedAt),
                gt(whatsappLinkCode.expiresAt, new Date()),
              ),
            )
            .returning({ id: whatsappLinkCode.id });
          if (!used) return false;

          await tx
            .insert(whatsappLink)
            .values({
              id: randomUUID(),
              userId: codeRow.userId,
              defaultSpaceId: codeRow.spaceId,
              phoneE164,
              verifiedAt: new Date(),
              consentAcceptedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: whatsappLink.phoneE164,
              set: {
                userId: codeRow.userId,
                defaultSpaceId: codeRow.spaceId,
                verifiedAt: new Date(),
                optOutAt: null,
                updatedAt: new Date(),
              },
            });
          await tx.insert(whatsappMessageLog).values({
            id: randomUUID(),
            metaMessageId: metaId,
            phoneE164,
            userId: codeRow.userId,
            spaceId: codeRow.spaceId,
            direction: 'inbound',
            messageType: msg.type ?? 'text',
            status: 'processed',
          });
          return true;
        });
        if (!claimed) continue;

        await waClient
          ?.sendText(
            phoneE164,
            'Número vinculado ao Upside! Envie gastos como "mercado 184" ou "empresa: almoço 45". Responda PARAR para desativar avisos.',
          )
          .catch(() => undefined);
        continue;
      }
    }

    // 2. Buscar vinculo do usuario
    const [link] = await db
      .select()
      .from(whatsappLink)
      .where(and(eq(whatsappLink.phoneE164, phoneE164), isNull(whatsappLink.optOutAt)))
      .limit(1);

    if (!link) {
      await db.insert(whatsappMessageLog).values({
        id: randomUUID(),
        metaMessageId: metaId,
        phoneE164,
        direction: 'inbound',
        messageType: msg.type ?? 'text',
        status: 'processed',
      });
      // Numero desconhecido recebe apenas instrucoes de vinculo, nunca dados
      await waClient
        ?.sendText(
          phoneE164,
          'Este número ainda não está vinculado a uma conta Upside. Acesse Configurações → WhatsApp no app para gerar seu código de 6 dígitos.',
        )
        .catch(() => undefined);
      continue;
    }

    // 3. Opt-out com PARAR
    if (textBody.toUpperCase() === 'PARAR') {
      await db
        .update(whatsappLink)
        .set({ proactiveEnabled: false, optOutAt: new Date(), updatedAt: new Date() })
        .where(eq(whatsappLink.id, link.id));
      await waClient
        ?.sendText(
          phoneE164,
          'Mensagens proativas desativadas. Você pode reativar em Configurações → WhatsApp.',
        )
        .catch(() => undefined);
      continue;
    }

    // 4. Parser local rapido ("mercado 184", "empresa: almoço 45")
    const parsed = parseQuickExpense(textBody);
    let targetSpaceId = link.defaultSpaceId;

    if (parsed?.spaceHint) {
      const userSpaces = await db
        .select({ id: organization.id, name: organization.name })
        .from(member)
        .innerJoin(organization, eq(member.organizationId, organization.id))
        .where(eq(member.userId, link.userId));
      const matchedSpace = userSpaces.find((s) => s.name.toLowerCase().includes(parsed.spaceHint!));
      if (!matchedSpace) continue;
      targetSpaceId = matchedSpace.id;
    }

    if (parsed && targetSpaceId) {
      const [access] = await db
        .select({ id: user.id })
        .from(user)
        .innerJoin(member, eq(member.userId, user.id))
        .where(
          and(
            eq(user.id, link.userId),
            eq(user.role, 'user'),
            eq(user.suspended, false),
            eq(member.organizationId, targetSpaceId),
          ),
        )
        .limit(1);
      if (!access) continue;
      const accounts = await db
        .select()
        .from(financialAccount)
        .where(and(eq(financialAccount.spaceId, targetSpaceId), isNull(financialAccount.deletedAt)))
        .orderBy(asc(financialAccount.createdAt));

      const matchedAcc = parsed.accountHint
        ? accounts.find((a) => a.name.toLowerCase().includes(parsed.accountHint!.toLowerCase()))
        : accounts[0];
      const chosenAcc = matchedAcc ?? accounts[0];

      if (chosenAcc) {
        const txId = randomUUID();
        const recorded = await db.transaction(async (tx) => {
          const [claim] = await tx
            .insert(whatsappMessageLog)
            .values({
              id: randomUUID(),
              metaMessageId: metaId,
              phoneE164,
              userId: link.userId,
              spaceId: targetSpaceId,
              messageType: msg.type ?? 'text',
              status: 'processed',
            })
            .onConflictDoNothing()
            .returning({ id: whatsappMessageLog.id });
          if (!claim) return false;
          await tx.insert(transaction).values({
            id: txId,
            spaceId: chosenAcc.spaceId,
            accountId: chosenAcc.id,
            date: todayIsoDate(),
            description: parsed.description,
            merchantName: parsed.description,
            amountMinor: parsed.amountMinor,
            currency: chosenAcc.currency,
            kind: parsed.kind,
            origin: 'whatsapp',
            reviewStatus: 'provisional',
          });
          return true;
        });
        if (!recorded) continue;

        syncBus.publish({
          userId: link.userId,
          spaceId: targetSpaceId,
          source: 'whatsapp.provisional_tx',
        });

        const brl = (Number(parsed.amountMinor < 0n ? -parsed.amountMinor : parsed.amountMinor) / 100)
          .toFixed(2)
          .replace('.', ',');
        await waClient
          ?.sendInteractiveButtons(
            phoneE164,
            `Lançamento provisório registrado: ${parsed.description} — R$ ${brl} (${chosenAcc.name}). Quando a Pluggy sincronizar, avisaremos para mesclar sem duplicar.`,
            [
              { id: `wa_ok:${txId}`, title: 'Confirmar' },
              { id: `wa_del:${txId}`, title: 'Cancelar' },
            ],
          )
          .catch(() => undefined);
        continue;
      }
    }

    await db.insert(whatsappMessageLog).values({
      id: randomUUID(),
      metaMessageId: metaId,
      phoneE164,
      userId: link.userId,
      spaceId: targetSpaceId ?? null,
      direction: 'inbound',
      messageType: msg.type ?? 'text',
      status: 'processed',
    });
  }

  return c.json({ ok: true });
}
