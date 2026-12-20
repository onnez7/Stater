export interface ReconciliationTx {
  id: string;
  spaceId: string;
  accountId: string;
  origin: 'pluggy' | 'whatsapp' | 'manual' | 'import';
  reviewStatus: 'confirmed' | 'pending_review' | 'provisional';
  date: string; // YYYY-MM-DD
  amountMinor: bigint; // negative for outflow
  currency: string;
  description: string;
  merchantName?: string | null;
  merchantCnpj?: string | null;
  paymentMethod?: string | null; // 'pix' | 'card' | 'cash' | ...
  mergedIntoId?: string | null;
}

export interface ReconciliationCandidate {
  provisionalTxId: string;
  pluggyTxId: string;
  score: number;
  confidence: 'high' | 'medium';
  decision: 'auto_merge' | 'ask_user';
  reasons: string[];
}

function cleanCnpj(cnpj?: string | null): string {
  return (cnpj ?? '').replace(/\D/g, '');
}

function normalizeName(input?: string | null): string[] {
  return (input ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(
      (t) =>
        t.length >= 2 &&
        !['ltda', 'me', 'epp', 'eireli', 'sa', 'pix', 'enviado', 'recebido', 'pagamento', 'compra', 'debito'].includes(t),
    );
}

function nameSimilarity(a?: string | null, b?: string | null): number {
  const tokensA = normalizeName(a);
  const tokensB = normalizeName(b);
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const setB = new Set(tokensB);
  const intersection = tokensA.filter((t) => setB.has(t)).length;
  const union = new Set([...tokensA, ...tokensB]).size;
  return union === 0 ? 0 : intersection / union;
}

function diffDays(dateA: string, dateB: string): number {
  const a = Date.parse(`${dateA}T00:00:00Z`);
  const b = Date.parse(`${dateB}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 999;
  return Math.abs(Math.round((a - b) / 86_400_000));
}

export function extractCnpjFromNfceKey(accessKey44: string): { cnpj: string; yearMonth: string } | null {
  const digits = accessKey44.replace(/\D/g, '');
  if (digits.length !== 44) return null;
  // Layout chave de acesso NF-e/NFC-e: UF(2) + AAMM(4) + CNPJ(14) + ...
  const aamm = digits.slice(2, 6);
  const cnpj = digits.slice(6, 20);
  const year = `20${aamm.slice(0, 2)}`;
  const month = aamm.slice(2, 4);
  if (Number(month) < 1 || Number(month) > 12) return null;
  return { cnpj, yearMonth: `${year}-${month}` };
}

export function findProvisionalPluggyMatches(
  transactions: ReconciliationTx[],
  options?: {
    autoMergeEnabled?: boolean;
    distinctPairs?: Set<string>;
    maxDaysApart?: number;
  },
): ReconciliationCandidate[] {
  const autoMergeEnabled = options?.autoMergeEnabled ?? false;
  const distinctPairs = options?.distinctPairs ?? new Set<string>();
  const maxDays = options?.maxDaysApart ?? 2;

  const provisionals = transactions.filter(
    (t) => (t.origin === 'whatsapp' || t.origin === 'manual') && t.reviewStatus === 'provisional' && !t.mergedIntoId,
  );
  const pluggies = transactions.filter(
    (t) => t.origin === 'pluggy' && !t.mergedIntoId,
  );

  // Build candidate matrix first
  const candidatesByProv = new Map<
    string,
    Array<{ pluggy: ReconciliationTx; score: number; reasons: string[]; days: number }>
  >();

  for (const prov of provisionals) {
    const matches: Array<{ pluggy: ReconciliationTx; score: number; reasons: string[]; days: number }> = [];

    for (const plug of pluggies) {
      if (prov.spaceId !== plug.spaceId) continue;
      if (prov.currency !== plug.currency) continue;
      // Same sign (both outflows or both inflows)
      if ((prov.amountMinor < 0n) !== (plug.amountMinor < 0n)) continue;

      const absDiff =
        prov.amountMinor > plug.amountMinor
          ? prov.amountMinor - plug.amountMinor
          : plug.amountMinor - prov.amountMinor;
      if (absDiff > 1n) continue; // up to R$ 0,01 tolerance

      const days = diffDays(prov.date, plug.date);
      if (days > maxDays) continue;

      const pairKey = [prov.id, plug.id].sort().join('::');
      if (distinctPairs.has(pairKey)) continue;

      let score = 40; // Base: amount + date window
      const reasons = ['Mesmo valor e data compatível'];

      if (days === 0) {
        score += 10;
        reasons.push('Mesmo dia');
      }

      const provCnpj = cleanCnpj(prov.merchantCnpj);
      const plugCnpj = cleanCnpj(plug.merchantCnpj);
      if (provCnpj.length === 14 && plugCnpj.length === 14 && provCnpj === plugCnpj) {
        score += 40;
        reasons.push('CNPJ idêntico');
      }

      const sim = Math.max(
        nameSimilarity(prov.merchantName, plug.description),
        nameSimilarity(prov.description, plug.description),
        nameSimilarity(prov.merchantName, plug.merchantName),
      );
      if (sim >= 0.5) {
        score += 25;
        reasons.push('Nome do estabelecimento semelhante');
      } else if (sim >= 0.25) {
        score += 12;
        reasons.push('Similaridade parcial de nome');
      }

      const isPix =
        prov.paymentMethod === 'pix' ||
        plug.description.toLowerCase().includes('pix');
      if (isPix) {
        score += 5;
        reasons.push('Pagamento via Pix');
      }

      if (score >= 45) {
        matches.push({ pluggy: plug, score, reasons, days });
      }
    }

    matches.sort((a, b) => b.score - a.score || a.days - b.days);
    if (matches.length > 0) {
      candidatesByProv.set(prov.id, matches);
    }
  }

  // Greedy 1:1 assignment prioritizing highest scores so two identical R$ 12,90 purchases pair 1:1
  const usedPluggy = new Set<string>();
  const results: ReconciliationCandidate[] = [];

  const orderedProvs = [...candidatesByProv.entries()].sort(
    (a, b) => (b[1][0]?.score ?? 0) - (a[1][0]?.score ?? 0),
  );

  for (const [provId, matches] of orderedProvs) {
    const available = matches.filter((m) => !usedPluggy.has(m.pluggy.id));
    if (available.length === 0) continue;

    const top = available[0]!;
    const multipleCandidates = available.length > 1;
    const confidence: 'high' | 'medium' = top.score >= 80 ? 'high' : 'medium';
    const decision: 'auto_merge' | 'ask_user' =
      autoMergeEnabled && confidence === 'high' && !multipleCandidates
        ? 'auto_merge'
        : 'ask_user';

    usedPluggy.add(top.pluggy.id);
    results.push({
      provisionalTxId: provId,
      pluggyTxId: top.pluggy.id,
      score: top.score,
      confidence,
      decision,
      reasons: top.reasons,
    });
  }

  return results;
}
