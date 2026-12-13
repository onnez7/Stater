import { createHmac } from 'node:crypto';

export interface BinanceBalance {
  asset: string;
  free: number;
  locked: number;
  total: number;
  source: 'spot' | 'earn';
}

export interface BinanceApiRestrictions {
  enableWithdrawals: boolean;
  enableSpotAndMarginTrading: boolean;
  enableFutures: boolean;
  readOnlySafe: boolean;
}

export function signBinanceQuery(
  params: Record<string, string | number>,
  apiSecret: string,
): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    qs.set(k, String(v));
  }
  const query = qs.toString();
  const signature = createHmac('sha256', apiSecret).update(query).digest('hex');
  return `${query}&signature=${signature}`;
}

export function isBinanceKeyReadOnlySafe(restrictions: {
  enableWithdrawals?: boolean;
}): boolean {
  return !Boolean(restrictions.enableWithdrawals);
}

export class BinanceClient {
  private readonly baseUrl: string;

  constructor(baseUrl = 'https://api.binance.com') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  private async request<T>(
    path: string,
    opts: { apiKey?: string; apiSecret?: string; params?: Record<string, string | number> } = {},
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      let query = '';
      if (opts.apiSecret) {
        const signedParams = {
          ...(opts.params ?? {}),
          timestamp: Date.now(),
          recvWindow: 10_000,
        };
        query = `?${signBinanceQuery(signedParams, opts.apiSecret)}`;
      } else if (opts.params) {
        const qs = new URLSearchParams();
        for (const [k, v] of Object.entries(opts.params)) qs.set(k, String(v));
        query = `?${qs.toString()}`;
      }

      const headers = new Headers();
      if (opts.apiKey) headers.set('X-MBX-APIKEY', opts.apiKey);

      const res = await fetch(`${this.baseUrl}${path}${query}`, {
        headers,
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Binance ${path} (${res.status}): ${text || res.statusText}`);
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  async checkApiRestrictions(
    apiKey: string,
    apiSecret: string,
  ): Promise<BinanceApiRestrictions> {
    const data = await this.request<{
      enableWithdrawals?: boolean;
      enableSpotAndMarginTrading?: boolean;
      enableFutures?: boolean;
    }>('/sapi/v1/account/apiRestrictions', { apiKey, apiSecret });

    const enableWithdrawals = Boolean(data.enableWithdrawals);
    return {
      enableWithdrawals,
      enableSpotAndMarginTrading: Boolean(data.enableSpotAndMarginTrading),
      enableFutures: Boolean(data.enableFutures),
      readOnlySafe: isBinanceKeyReadOnlySafe(data),
    };
  }

  async getSpotBalances(apiKey: string, apiSecret: string): Promise<BinanceBalance[]> {
    const data = await this.request<{
      balances?: Array<{ asset: string; free: string; locked: string }>;
    }>('/api/v3/account', { apiKey, apiSecret });

    const results: BinanceBalance[] = [];
    for (const b of data.balances ?? []) {
      const free = Number.parseFloat(b.free) || 0;
      const locked = Number.parseFloat(b.locked) || 0;
      const total = free + locked;
      if (total > 0) {
        results.push({ asset: b.asset.toUpperCase(), free, locked, total, source: 'spot' });
      }
    }
    return results;
  }

  async getSimpleEarnBalances(apiKey: string, apiSecret: string): Promise<BinanceBalance[]> {
    try {
      const data = await this.request<{
        rows?: Array<{ asset: string; totalAmount: string }>;
      }>('/sapi/v1/simple-earn/flexible/position', {
        apiKey,
        apiSecret,
        params: { size: 100 },
      });

      const results: BinanceBalance[] = [];
      for (const r of data.rows ?? []) {
        const total = Number.parseFloat(r.totalAmount) || 0;
        if (total > 0) {
          results.push({
            asset: r.asset.toUpperCase(),
            free: total,
            locked: 0,
            total,
            source: 'earn',
          });
        }
      }
      return results;
    } catch {
      return [];
    }
  }

  async getTickerPrices(): Promise<Record<string, number>> {
    const data = await this.request<Array<{ symbol: string; price: string }>>(
      '/api/v3/ticker/price',
    );
    const out: Record<string, number> = {};
    for (const row of data) {
      const price = Number.parseFloat(row.price);
      if (Number.isFinite(price) && price > 0) {
        out[row.symbol.toUpperCase()] = price;
      }
    }
    return out;
  }
}

export function resolveBinanceAssetUsdPrice(
  asset: string,
  prices: Record<string, number>,
): number {
  const sym = asset.toUpperCase();
  if (sym === 'USD' || sym === 'USDT' || sym === 'USDC' || sym === 'BUSD' || sym === 'FDUSD') {
    return 1;
  }
  if (sym === 'BRL') {
    const usdtBrl = prices.USDTBRL;
    return usdtBrl && usdtBrl > 0 ? 1 / usdtBrl : 0.18;
  }
  return prices[`${sym}USDT`] ?? prices[`${sym}USDC`] ?? prices[`${sym}BUSD`] ?? 0;
}
