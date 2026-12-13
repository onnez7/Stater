export interface MercadoBitcoinBalance {
  symbol: string;
  total: number;
  available: number;
}

export class MercadoBitcoinClient {
  private readonly baseUrl: string;

  constructor(baseUrl = 'https://api.mercadobitcoin.net/api/v4') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  private async request<T>(
    path: string,
    init: RequestInit = {},
    token?: string,
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      const headers = new Headers(init.headers);
      if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
      if (token) headers.set('Authorization', `Bearer ${token}`);

      const res = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        headers,
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Mercado Bitcoin ${path} (${res.status}): ${text || res.statusText}`);
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  async authorize(login: string, password: string): Promise<string> {
    const data = await this.request<{ access_token: string }>('/authorize', {
      method: 'POST',
      body: JSON.stringify({ login, password }),
    });
    return data.access_token;
  }

  async listAccounts(token: string): Promise<Array<{ id: string; name?: string; type?: string }>> {
    const data = await this.request<
      Array<{ id: string; name?: string; type?: string }> | { accounts?: Array<{ id: string }> }
    >('/accounts', {}, token);
    return Array.isArray(data) ? data : (data.accounts ?? []);
  }

  async getBalances(token: string, accountId: string): Promise<MercadoBitcoinBalance[]> {
    const data = await this.request<
      Array<{ symbol: string; total: string | number; available: string | number }>
    >(`/accounts/${encodeURIComponent(accountId)}/balances`, {}, token);

    const out: MercadoBitcoinBalance[] = [];
    for (const row of data) {
      const total = Number(row.total) || 0;
      const available = Number(row.available) || 0;
      if (total > 0) {
        out.push({ symbol: row.symbol.toUpperCase(), total, available });
      }
    }
    return out;
  }

  async getTickers(symbols: string[]): Promise<Record<string, number>> {
    if (symbols.length === 0) return {};
    const pairs = symbols
      .filter((s) => s.toUpperCase() !== 'BRL')
      .map((s) => `${s.toUpperCase()}-BRL`);
    if (pairs.length === 0) return { BRL: 1 };

    const data = await this.request<Array<{ pair: string; last: string | number }>>(
      `/tickers?symbols=${encodeURIComponent(pairs.join(','))}`,
    );

    const prices: Record<string, number> = { BRL: 1 };
    for (const t of data) {
      const base = t.pair.split('-')[0]?.toUpperCase();
      const last = Number(t.last);
      if (base && Number.isFinite(last) && last > 0) {
        prices[base] = last;
      }
    }
    return prices;
  }
}
