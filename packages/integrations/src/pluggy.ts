import { createHmac, timingSafeEqual } from 'node:crypto';
import { toMinorUnits } from '@stater/core';
import type { AccountClassification, AccountType, Currency, TransactionKind } from '@stater/validators';

export function signPluggyWebhookPayload(
  rawBody: string,
  signingSecret: string,
  timestampSeconds = Math.floor(Date.now() / 1000),
): string {
  const sig = createHmac('sha256', signingSecret)
    .update(`${timestampSeconds}.${rawBody}`)
    .digest('hex');
  return `t=${timestampSeconds},v1=${sig}`;
}

export function verifyPluggyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null | undefined,
  signingSecret: string,
  opts: { toleranceSeconds?: number; nowSeconds?: number } = {},
): boolean {
  if (!signatureHeader || !signingSecret) return false;

  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const part of signatureHeader.split(',')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key === 't') {
      const parsed = Number.parseInt(val, 10);
      if (Number.isFinite(parsed)) timestamp = parsed;
    } else if (key === 'v1' && val.length > 0) {
      signatures.push(val.toLowerCase());
    }
  }

  if (timestamp === null || signatures.length === 0) return false;

  const tolerance = opts.toleranceSeconds ?? 300;
  const nowSeconds = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - timestamp) > tolerance) return false;

  const expectedHex = createHmac('sha256', signingSecret)
    .update(`${timestamp}.${rawBody}`)
    .digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'utf8');

  return signatures.some((sig) => {
    const candidateBuf = Buffer.from(sig, 'utf8');
    if (candidateBuf.length !== expectedBuf.length) return false;
    return timingSafeEqual(candidateBuf, expectedBuf);
  });
}

export interface PluggyItem {
  id: string;
  status: string;
  executionStatus?: string;
  connector?: {
    id: number;
    name: string;
    imageUrl?: string;
    primaryColor?: string;
  };
  error?: {
    code?: string;
    message?: string;
  } | null;
}

export interface PluggyAccount {
  id: string;
  type: 'BANK' | 'CREDIT';
  subtype?: string;
  name: string;
  balance: number;
  currencyCode?: string;
  creditData?: {
    creditLimit?: number;
    availableCreditLimit?: number;
    balanceCloseDate?: string;
    balanceDueDate?: string;
  };
}

export interface PluggyTransaction {
  id: string;
  description: string;
  amount: number;
  date: string;
  type: 'DEBIT' | 'CREDIT';
  status?: string;
  currencyCode?: string;
  merchant?: {
    name?: string;
    businessName?: string;
  } | null;
}

export class PluggyClient {
  private readonly baseUrl: string;
  private apiKey: string | null = null;

  constructor(baseUrl = 'https://api.pluggy.ai') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const headers = new Headers(init.headers);
      if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
      if (this.apiKey) headers.set('X-API-KEY', this.apiKey);

      const res = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers,
        signal: controller.signal,
      });

      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`Pluggy API ${path} (${res.status}): ${body || res.statusText}`);
      }

      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  async authenticate(clientId: string, clientSecret: string): Promise<string> {
    const data = await this.request<{ apiKey: string }>('/auth', {
      method: 'POST',
      body: JSON.stringify({ clientId, clientSecret }),
    });
    this.apiKey = data.apiKey;
    return data.apiKey;
  }

  async createConnectToken(params: {
    itemId?: string;
    webhookUrl?: string;
    clientUserId?: string;
  }): Promise<{ accessToken: string }> {
    return this.request<{ accessToken: string }>('/connect_token', {
      method: 'POST',
      body: JSON.stringify({
        ...(params.itemId ? { itemId: params.itemId } : {}),
        options: {
          ...(params.webhookUrl ? { webhookUrl: params.webhookUrl } : {}),
          ...(params.clientUserId ? { clientUserId: params.clientUserId } : {}),
        },
      }),
    });
  }

  async getItem(itemId: string): Promise<PluggyItem> {
    return this.request<PluggyItem>(`/items/${encodeURIComponent(itemId)}`);
  }

  async listItems(
    opts: { clientUserId?: string; page?: number; pageSize?: number } = {},
  ): Promise<{ results: PluggyItem[]; totalPages: number; listItemsBlocked?: boolean }> {
    const qs = new URLSearchParams();
    if (opts.clientUserId) qs.set('clientUserId', opts.clientUserId);
    if (opts.page) qs.set('page', String(opts.page));
    qs.set('pageSize', String(opts.pageSize ?? 50));

    try {
      const data = await this.request<{ results?: PluggyItem[]; totalPages?: number }>(
        `/v2/items?${qs.toString()}`,
      );
      return {
        results: data.results ?? [],
        totalPages: data.totalPages ?? 1,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('(403)') || msg.includes('LIST_ITEMS_FEATURE_NOT_ENABLED')) {
        return { results: [], totalPages: 0, listItemsBlocked: true };
      }
      throw err;
    }
  }

  async listWebhooks(): Promise<
    Array<{ id: string; event: string; url: string; disabledAt?: string | null }>
  > {
    const data = await this.request<{
      results?: Array<{ id: string; event: string; url: string; disabledAt?: string | null }>;
    }>('/webhooks?page=1&pageSize=50');
    return data.results ?? [];
  }

  async createWebhook(params: {
    url: string;
    event?: string;
    headers?: Record<string, string>;
  }): Promise<{ id: string; url: string; event: string }> {
    return this.request<{ id: string; url: string; event: string }>('/webhooks', {
      method: 'POST',
      body: JSON.stringify({
        url: params.url,
        event: params.event ?? 'all',
        ...(params.headers ? { headers: params.headers } : {}),
      }),
    });
  }

  async triggerItemUpdate(itemId: string): Promise<PluggyItem> {
    return this.request<PluggyItem>(`/items/${encodeURIComponent(itemId)}`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
  }

  async listAccounts(itemId: string): Promise<PluggyAccount[]> {
    const data = await this.request<{ results?: PluggyAccount[] }>(
      `/accounts?itemId=${encodeURIComponent(itemId)}`,
    );
    return data.results ?? [];
  }

  async listTransactions(
    accountId: string,
    opts: { from?: string; to?: string; page?: number; pageSize?: number } = {},
  ): Promise<{ results: PluggyTransaction[]; totalPages: number }> {
    const qs = new URLSearchParams({ accountId });
    if (opts.from) qs.set('from', opts.from);
    if (opts.to) qs.set('to', opts.to);
    if (opts.page) qs.set('page', String(opts.page));
    qs.set('pageSize', String(opts.pageSize ?? 200));

    const data = await this.request<{
      results?: PluggyTransaction[];
      totalPages?: number;
    }>(`/transactions?${qs.toString()}`);

    return {
      results: data.results ?? [],
      totalPages: data.totalPages ?? 1,
    };
  }
}

export function mapPluggyAccountType(acc: PluggyAccount): {
  type: AccountType;
  classification: AccountClassification;
} {
  if (acc.type === 'CREDIT' || acc.subtype === 'CREDIT_CARD') {
    return { type: 'credit_card', classification: 'liability' };
  }
  if (acc.subtype === 'SAVINGS_ACCOUNT') {
    return { type: 'savings', classification: 'asset' };
  }
  return { type: 'checking', classification: 'asset' };
}

export function normalizePluggyCurrency(code?: string): Currency {
  if (code === 'USD' || code === 'EUR' || code === 'GBP' || code === 'BTC') {
    return code;
  }
  return 'BRL';
}

export function mapPluggyTransaction(
  tx: PluggyTransaction,
  accountType: AccountType,
): {
  amountMinor: bigint;
  kind: TransactionKind;
  date: string;
  currency: Currency;
  merchantName: string | null;
} {
  const currency = normalizePluggyCurrency(tx.currencyCode);
  const absMinor = toMinorUnits(Math.abs(tx.amount), currency);
  const isCredit = tx.type === 'CREDIT' || (accountType !== 'credit_card' && tx.amount > 0);
  const kind: TransactionKind = isCredit ? 'income' : 'expense';
  const amountMinor = kind === 'expense' ? -absMinor : absMinor;

  return {
    amountMinor,
    kind,
    date: tx.date.slice(0, 10),
    currency,
    merchantName: tx.merchant?.businessName ?? tx.merchant?.name ?? null,
  };
}
