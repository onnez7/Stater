import { createHmac, timingSafeEqual } from 'node:crypto';

export function verifyWhatsAppSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  appSecret: string,
): boolean {
  if (!signatureHeader || !appSecret) return false;
  const prefix = 'sha256=';
  if (!signatureHeader.startsWith(prefix)) return false;
  const receivedHex = signatureHeader.slice(prefix.length).trim().toLowerCase();
  if (!receivedHex) return false;

  const expectedHex = createHmac('sha256', appSecret).update(rawBody).digest('hex');
  const a = Buffer.from(receivedHex, 'utf8');
  const b = Buffer.from(expectedHex, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export interface WhatsAppClientConfig {
  phoneNumberId: string;
  accessToken: string;
  apiVersion?: string;
}

export class WhatsAppCloudClient {
  private readonly baseUrl: string;
  private readonly accessToken: string;

  constructor(cfg: WhatsAppClientConfig) {
    const version = cfg.apiVersion ?? 'v21.0';
    this.baseUrl = `https://graph.facebook.com/${version}/${cfg.phoneNumberId}`;
    this.accessToken = cfg.accessToken;
  }

  async sendText(toE164: string, body: string): Promise<{ messageId?: string }> {
    const res = await fetch(`${this.baseUrl}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: toE164.replace(/^\+/, ''),
        type: 'text',
        text: { body },
      }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`WhatsApp sendText failed (${res.status}): ${txt}`);
    }
    const data = (await res.json()) as { messages?: Array<{ id?: string }> };
    return { messageId: data.messages?.[0]?.id };
  }

  async sendInteractiveButtons(
    toE164: string,
    bodyText: string,
    buttons: Array<{ id: string; title: string }>,
  ): Promise<{ messageId?: string }> {
    const res = await fetch(`${this.baseUrl}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: toE164.replace(/^\+/, ''),
        type: 'interactive',
        interactive: {
          type: 'button',
          body: { text: bodyText },
          action: {
            buttons: buttons.slice(0, 3).map((b) => ({
              type: 'reply',
              reply: { id: b.id, title: b.title.slice(0, 20) },
            })),
          },
        },
      }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`WhatsApp sendInteractiveButtons failed (${res.status}): ${txt}`);
    }
    const data = (await res.json()) as { messages?: Array<{ id?: string }> };
    return { messageId: data.messages?.[0]?.id };
  }

  async sendTemplate(
    toE164: string,
    templateName: string,
    languageCode = 'pt_BR',
    bodyParams: string[] = [],
  ): Promise<{ messageId?: string }> {
    const res = await fetch(`${this.baseUrl}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: toE164.replace(/^\+/, ''),
        type: 'template',
        template: {
          name: templateName,
          language: { code: languageCode },
          ...(bodyParams.length > 0
            ? {
                components: [
                  {
                    type: 'body',
                    parameters: bodyParams.map((text) => ({ type: 'text', text })),
                  },
                ],
              }
            : {}),
        },
      }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`WhatsApp sendTemplate failed (${res.status}): ${txt}`);
    }
    const data = (await res.json()) as { messages?: Array<{ id?: string }> };
    return { messageId: data.messages?.[0]?.id };
  }
}
