import { toMinorUnits } from '@stater/core';
import type { AccountClassification, AccountType, Currency, TransactionKind } from '@stater/validators';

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
