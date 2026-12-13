export interface WiseProfile {
  id: number;
  type: 'PERSONAL' | 'BUSINESS' | string;
}

export interface WiseBalance {
  id: number;
  currency: string;
  name: string;
  amount: number;
}

export class WiseClient {
  private readonly baseUrl: string;

  constructor(baseUrl = 'https://api.wise.com') {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  private async request<T>(path: string, token: string): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12_000);
    try {
      const res = await fetch(`${this.baseUrl}${path}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Wise ${path} (${res.status}): ${text || res.statusText}`);
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  async listProfiles(token: string): Promise<WiseProfile[]> {
    return this.request<WiseProfile[]>('/v2/profiles', token);
  }

  async listBalances(token: string, profileId: number): Promise<WiseBalance[]> {
    const rows = await this.request<
      Array<{
        id: number;
        currency: string;
        name?: string;
        amount?: { value?: number; currency?: string };
      }>
    >(`/v4/profiles/${profileId}/balances?types=STANDARD,SAVINGS`, token);

    return rows.map((r) => ({
      id: r.id,
      currency: (r.amount?.currency ?? r.currency ?? 'USD').toUpperCase(),
      name: r.name || `Wise ${r.currency}`,
      amount: r.amount?.value ?? 0,
    }));
  }
}
