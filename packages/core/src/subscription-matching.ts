export interface SubscriptionMatchTarget {
  id: string;
  name: string;
  catalogSlug?: string | null;
  amountMinor: bigint;
  currency: string;
  billingCycle: string;
  nextRenewalDate: string; // YYYY-MM-DD
  lastPaidCycle?: string | null;
}

export interface SubscriptionTxCandidate {
  id: string;
  date: string; // YYYY-MM-DD
  description: string;
  merchantName?: string | null;
  amountMinor: bigint; // negative for outflow
  currency: string;
  subscriptionId?: string | null;
}

export interface SubscriptionMatchResult {
  subscriptionId: string;
  transactionId: string;
  cycleKey: string; // YYYY-MM
  priceChanged: boolean;
  newAmountMinor: bigint;
  nextRenewalDate: string;
}

const SPECIFIC_ALIASES: Record<string, string[]> = {
  spotify: ['spotify', 'ebn *spotify', 'ebn*spotify'],
  netflix: ['netflix', 'netflix.com'],
  prime_video: ['amazon prime', 'prime video', 'amzn prime', 'amazonprime'],
  disney_plus: ['disney+', 'disney plus', 'disneyplus'],
  hbo_max: ['hbo max', 'max.com', 'warnermedia'],
  duolingo: ['duolingo'],
  adobe: ['adobe', 'pagamento adobe', 'adobe creative'],
  chatgpt: ['openai', 'chatgpt'],
  claude: ['anthropic', 'claude.ai'],
  github: ['github'],
  figma: ['figma'],
  notion: ['notion labs', 'notion.so'],
  icloud: ['icloud', 'apple.com/bill icloud', 'apple icloud'],
  apple_tv: ['apple tv', 'apple.com/bill tv'],
  apple_music: ['apple music'],
  apple_one: ['apple one'],
  youtube_premium: ['youtube', 'google *youtube', 'google youtube'],
  google_one: ['google one', 'google *google one', 'google storage'],
  meli_mais: ['meli+', 'meli mais', 'mercado livre meli'],
  globoplay: ['globoplay'],
  xbox_game_pass: ['xbox', 'microsoft*xbox'],
  playstation_plus: ['playstation', 'psn', 'sony interactive'],
  wellhub: ['wellhub', 'gympass'],
  totalpass: ['totalpass'],
};

const BROAD_VENDORS = new Set(['google', 'apple', 'amazon', 'microsoft', 'mercado']);

function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function diffDays(dateA: string, dateB: string): number {
  const a = Date.parse(`${dateA}T00:00:00Z`);
  const b = Date.parse(`${dateB}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 999;
  return Math.abs(Math.round((a - b) / 86_400_000));
}

export function advanceRenewalDate(currentDate: string, billingCycle: string): string {
  const d = new Date(`${currentDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return currentDate;

  switch (billingCycle) {
    case 'weekly':
      d.setUTCDate(d.getUTCDate() + 7);
      break;
    case 'quarterly':
      d.setUTCMonth(d.getUTCMonth() + 3);
      break;
    case 'semiannual':
      d.setUTCMonth(d.getUTCMonth() + 6);
      break;
    case 'yearly':
    case 'annual':
      d.setUTCFullYear(d.getUTCFullYear() + 1);
      break;
    default:
      d.setUTCMonth(d.getUTCMonth() + 1);
      break;
  }
  return d.toISOString().slice(0, 10);
}

function descriptionMatchesSubscription(desc: string, sub: SubscriptionMatchTarget): boolean {
  const text = norm(desc);
  if (!text) return false;

  const slug = sub.catalogSlug ? norm(sub.catalogSlug) : null;
  if (slug && SPECIFIC_ALIASES[slug]) {
    if (SPECIFIC_ALIASES[slug]!.some((alias) => text.includes(norm(alias)))) {
      return true;
    }
  }

  const subName = norm(sub.name);
  if (!subName) return false;

  // Broad vendor protection: e.g., "Google" or "Apple" alone cannot match generic "Google" / "Apple"
  const tokens = subName.split(/\s+/).filter((t) => t.length >= 2);
  if (tokens.length === 1 && BROAD_VENDORS.has(tokens[0]!)) {
    return false;
  }

  if (tokens.length >= 2 && BROAD_VENDORS.has(tokens[0]!)) {
    // Require BOTH vendor AND complementary term (e.g. "google" + "one", "apple" + "icloud")
    return tokens.every((t) => text.includes(t));
  }

  return text.includes(subName);
}

export function matchSubscriptionPayment(
  tx: SubscriptionTxCandidate,
  subscriptions: SubscriptionMatchTarget[],
  options?: { dateWindowDays?: number },
): SubscriptionMatchResult | null {
  if (tx.subscriptionId || tx.amountMinor >= 0n) return null;

  const absTx = -tx.amountMinor;
  const cycleKey = tx.date.slice(0, 7);
  const maxDateDiff = options?.dateWindowDays ?? 20;
  const fullDesc = `${tx.description} ${tx.merchantName ?? ''}`;

  for (const sub of subscriptions) {
    if (sub.lastPaidCycle === cycleKey) continue;
    if (!descriptionMatchesSubscription(fullDesc, sub)) continue;

    // Tolerance: ±10% in BRL, ±20% in foreign currency (FX + IOF)
    const isForeign = sub.currency !== 'BRL' || tx.currency !== 'BRL';
    const toleranceBps = isForeign ? 2000n : 1000n; // 20% or 10%
    const subAmt = sub.amountMinor < 0n ? -sub.amountMinor : sub.amountMinor;

    if (subAmt > 0n) {
      const diff = absTx > subAmt ? absTx - subAmt : subAmt - absTx;
      const maxDiff = (subAmt * toleranceBps) / 10000n;
      if (diff > maxDiff) continue;
    }

    // Date window around nextRenewalDate (or same month)
    const days = diffDays(tx.date, sub.nextRenewalDate);
    const sameMonth = tx.date.slice(0, 7) === sub.nextRenewalDate.slice(0, 7);
    if (days > maxDateDiff && !sameMonth) continue;

    const priceChanged = subAmt > 0n && absTx !== subAmt;
    let nextDate = sub.nextRenewalDate;
    if (tx.date >= sub.nextRenewalDate || days <= 10) {
      nextDate = advanceRenewalDate(sub.nextRenewalDate, sub.billingCycle);
    }

    return {
      subscriptionId: sub.id,
      transactionId: tx.id,
      cycleKey,
      priceChanged,
      newAmountMinor: absTx,
      nextRenewalDate: nextDate,
    };
  }

  return null;
}
