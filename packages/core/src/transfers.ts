export interface TransferCandidateTx {
  id: string;
  accountId: string;
  accountType?: string; // 'checking' | 'savings' | 'credit_card' | 'investment' | ...
  date: string; // YYYY-MM-DD
  description: string;
  merchantName?: string | null;
  amountMinor: bigint;
  currency: string;
  kind: string;
  transferGroupId?: string | null;
  transferIgnore?: boolean;
}

export interface TransferPairResult {
  outTxId: string;
  inTxId: string;
  confidence: 'auto' | 'suggestion';
  reason: string;
}

const TRANSFER_KEYWORDS = [
  'pix enviado',
  'pix recebido',
  'transferencia',
  'transf ',
  'ted ',
  'ted-',
  'doc ',
  'doc-',
  'resgate',
  'aplicacao',
  'pagamento fatura',
  'pagamento de fatura',
  'pagto fatura',
  'fatura cartao',
  'deposito entre contas',
];

const CARD_PAYMENT_KEYWORDS = [
  'fatura',
  'pagamento efetuado',
  'pagamento recebido',
  'pagto cartao',
  'credito em fatura',
  'bill payment',
];

export function normalizeTextTokens(input: string): string[] {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !['de', 'da', 'do', 'das', 'dos', 'em', 'para', 'por', 'pix'].includes(t));
}

function normalizePlain(input: string): string {
  return input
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

function hasOwnerNameMatch(desc: string, ownerAliases: string[]): boolean {
  if (ownerAliases.length === 0) return false;
  const descTokens = new Set(normalizeTextTokens(desc));
  for (const alias of ownerAliases) {
    const aliasTokens = normalizeTextTokens(alias);
    if (aliasTokens.length === 0) continue;
    const matched = aliasTokens.filter((t) => descTokens.has(t));
    // Match if at least 2 tokens match (e.g. first + last name) or all tokens for single-word alias >= 4 chars
    if (matched.length >= 2 || (aliasTokens.length === 1 && aliasTokens[0]!.length >= 4 && matched.length === 1)) {
      return true;
    }
  }
  return false;
}

function hasTransferKeyword(desc: string): boolean {
  const plain = normalizePlain(desc);
  return TRANSFER_KEYWORDS.some((kw) => plain.includes(kw));
}

function isCardBillPaymentPair(outTx: TransferCandidateTx, inTx: TransferCandidateTx): boolean {
  const outIsBank = outTx.accountType !== 'credit_card';
  const inIsCard = inTx.accountType === 'credit_card';
  if (!outIsBank || !inIsCard) return false;
  const combined = `${normalizePlain(outTx.description)} ${normalizePlain(inTx.description)}`;
  return CARD_PAYMENT_KEYWORDS.some((kw) => combined.includes(kw));
}

export function detectInternalTransferPairs(
  transactions: TransferCandidateTx[],
  options?: {
    ownerAliases?: string[];
    maxDaysApart?: number;
    distinctPairs?: Set<string>; // sorted `${idA}::${idB}`
  },
): TransferPairResult[] {
  const maxDays = options?.maxDaysApart ?? 2;
  const ownerAliases = options?.ownerAliases ?? [];
  const distinctPairs = options?.distinctPairs ?? new Set<string>();

  const eligible = transactions.filter(
    (tx) =>
      tx.kind !== 'transfer' &&
      !tx.transferGroupId &&
      !tx.transferIgnore &&
      tx.amountMinor !== 0n,
  );

  const outflows = eligible.filter((tx) => tx.amountMinor < 0n);
  const inflows = eligible.filter((tx) => tx.amountMinor > 0n);

  const results: TransferPairResult[] = [];
  const usedOut = new Set<string>();
  const usedIn = new Set<string>();

  for (const outTx of outflows) {
    if (usedOut.has(outTx.id)) continue;

    const absOut = -outTx.amountMinor;
    const candidates = inflows.filter((inTx) => {
      if (usedIn.has(inTx.id)) return false;
      if (inTx.accountId === outTx.accountId) return false;
      if (inTx.currency !== outTx.currency) return false;
      if (inTx.amountMinor !== absOut) return false;
      if (diffDays(outTx.date, inTx.date) > maxDays) return false;
      const pairKey = [outTx.id, inTx.id].sort().join('::');
      if (distinctPairs.has(pairKey)) return false;
      return true;
    });

    if (candidates.length === 0) continue;

    // Score each candidate
    const scored = candidates.map((inTx) => {
      const cardBill = isCardBillPaymentPair(outTx, inTx);
      const outOwner = hasOwnerNameMatch(outTx.description, ownerAliases);
      const inOwner = hasOwnerNameMatch(inTx.description, ownerAliases);
      const outKw = hasTransferKeyword(outTx.description);
      const inKw = hasTransferKeyword(inTx.description);

      let strongSignal = false;
      let reason = 'Valor oposto na mesma janela de data';

      if (cardBill) {
        strongSignal = true;
        reason = 'Pagamento de fatura de cartão entre conta e cartão';
      } else if (outOwner && inOwner) {
        strongSignal = true;
        reason = 'Mesmo titular identificado nas duas contas';
      } else if ((outKw && inKw) && (outOwner || inOwner || diffDays(outTx.date, inTx.date) === 0)) {
        strongSignal = true;
        reason = 'Transferência/Pix identificada nas duas contas';
      } else if (outKw || inKw || outOwner || inOwner) {
        strongSignal = false;
        reason = 'Possível transferência interna (revisar)';
      }

      return { inTx, strongSignal, reason, days: diffDays(outTx.date, inTx.date) };
    });

    // Conservative rule: ambiguous candidates NEVER auto-pair
    const strongMatches = scored.filter((s) => s.strongSignal);
    if (strongMatches.length === 1 && scored.length === 1) {
      const chosen = strongMatches[0]!;
      usedOut.add(outTx.id);
      usedIn.add(chosen.inTx.id);
      results.push({
        outTxId: outTx.id,
        inTxId: chosen.inTx.id,
        confidence: 'auto',
        reason: chosen.reason,
      });
    } else {
      // Pick closest date as suggestion only
      scored.sort((a, b) => a.days - b.days);
      const best = scored[0]!;
      usedOut.add(outTx.id);
      usedIn.add(best.inTx.id);
      results.push({
        outTxId: outTx.id,
        inTxId: best.inTx.id,
        confidence: 'suggestion',
        reason:
          scored.length > 1
            ? 'Múltiplos candidatos com o mesmo valor (revisão manual necessária)'
            : best.reason,
      });
    }
  }

  return results;
}
