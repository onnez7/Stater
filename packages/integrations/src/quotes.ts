export interface QuoteResult {
  price: number;
  currency: string;
}

export async function fetchBrapiQuotes(
  tickers: string[],
  opts: { token?: string; baseUrl?: string } = {},
): Promise<Record<string, QuoteResult>> {
  const unique = Array.from(new Set(tickers.map((t) => t.trim().toUpperCase()).filter(Boolean)));
  if (unique.length === 0) return {};

  const base = (opts.baseUrl ?? 'https://brapi.dev/api').replace(/\/$/, '');
  const qs = new URLSearchParams();
  if (opts.token) qs.set('token', opts.token);

  const out: Record<string, QuoteResult> = {};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const url = `${base}/quote/${encodeURIComponent(unique.join(','))}${qs.toString() ? `?${qs.toString()}` : ''}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return out;
    const data = (await res.json()) as {
      results?: Array<{ symbol?: string; regularMarketPrice?: number; currency?: string }>;
    };
    for (const item of data.results ?? []) {
      if (item.symbol && typeof item.regularMarketPrice === 'number' && item.regularMarketPrice > 0) {
        out[item.symbol.toUpperCase()] = {
          price: item.regularMarketPrice,
          currency: (item.currency ?? 'BRL').toUpperCase(),
        };
      }
    }
  } catch {
    // Graceful degradation on offline / rate limit
  } finally {
    clearTimeout(timer);
  }
  return out;
}

export async function fetchYahooQuote(
  symbol: string,
  opts: { baseUrl?: string } = {},
): Promise<QuoteResult | null> {
  const base = (opts.baseUrl ?? 'https://query1.finance.yahoo.com').replace(/\/$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(
      `${base}/v8/finance/chart/${encodeURIComponent(symbol.trim())}?interval=1d&range=1d`,
      { signal: controller.signal },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      chart?: {
        result?: Array<{ meta?: { regularMarketPrice?: number; currency?: string } }>;
      };
    };
    const meta = data.chart?.result?.[0]?.meta;
    if (meta && typeof meta.regularMarketPrice === 'number' && meta.regularMarketPrice > 0) {
      return {
        price: meta.regularMarketPrice,
        currency: (meta.currency ?? 'USD').toUpperCase(),
      };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const COINGECKO_SYMBOL_IDS: Record<string, string> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  SOL: 'solana',
  USDT: 'tether',
  USDC: 'usd-coin',
  BNB: 'binancecoin',
  XRP: 'ripple',
  ADA: 'cardano',
  AVAX: 'avalanche-2',
  DOT: 'polkadot',
  LINK: 'chainlink',
  DOGE: 'dogecoin',
  MATIC: 'matic-network',
  POL: 'polygon-ecosystem-token',
};

export async function fetchCoinGeckoPrices(
  symbols: string[],
  opts: { baseUrl?: string } = {},
): Promise<Record<string, { brl: number; usd: number }>> {
  const ids: string[] = [];
  const symbolById = new Map<string, string[]>();

  for (const raw of symbols) {
    const sym = raw.trim().toUpperCase();
    const id = COINGECKO_SYMBOL_IDS[sym];
    if (!id) continue;
    if (!ids.includes(id)) ids.push(id);
    const list = symbolById.get(id) ?? [];
    list.push(sym);
    symbolById.set(id, list);
  }

  if (ids.length === 0) return {};

  const base = (opts.baseUrl ?? 'https://api.coingecko.com/api/v3').replace(/\/$/, '');
  const out: Record<string, { brl: number; usd: number }> = {};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const res = await fetch(
      `${base}/simple/price?ids=${encodeURIComponent(ids.join(','))}&vs_currencies=brl,usd`,
      { signal: controller.signal },
    );
    if (!res.ok) return out;
    const data = (await res.json()) as Record<string, { brl?: number; usd?: number }>;
    for (const [id, vals] of Object.entries(data)) {
      const syms = symbolById.get(id) ?? [];
      for (const s of syms) {
        if (vals.brl || vals.usd) {
          out[s] = { brl: vals.brl ?? 0, usd: vals.usd ?? 0 };
        }
      }
    }
  } catch {
    // Graceful fallback
  } finally {
    clearTimeout(timer);
  }
  return out;
}
