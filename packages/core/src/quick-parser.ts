export interface QuickExpenseParsed {
  description: string;
  amountMinor: bigint; // negative for expense, positive for income
  kind: 'expense' | 'income';
  spaceHint: string | null; // e.g. 'empresa' when prefixed with "empresa: ..."
  accountHint: string | null;
}

const INCOME_PREFIXES = ['recebi', 'ganhei', 'entrada', 'salario', 'salário', 'pix recebido', 'prolabore', 'pró-labore'];

/**
 * Local fast parser for quick expense/income messages like:
 * - "mercado 184"
 * - "uber 23,50 nubank"
 * - "empresa: almoço 45,90"
 * - "recebi salario 5000"
 */
export function parseQuickExpense(rawInput: string): QuickExpenseParsed | null {
  let text = rawInput.trim();
  if (!text) return null;

  let spaceHint: string | null = null;
  const colonMatch = text.match(/^([a-zA-ZÀ-ÿ0-9_-]{2,24})\s*:\s*(.+)$/);
  if (colonMatch) {
    spaceHint = colonMatch[1]!.toLowerCase();
    text = colonMatch[2]!.trim();
  }

  // Extract numeric value (supports 184, 184.50, 184,50, 1.250,90, R$ 45,00)
  const amountRegex = /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})|\d+(?:[.,]\d{1,2})?)/i;
  const amountMatch = text.match(amountRegex);
  if (!amountMatch) return null;

  const rawNum = amountMatch[1]!;
  let normalizedNum: string;
  if (rawNum.includes(',')) {
    normalizedNum = rawNum.replace(/\./g, '').replace(',', '.');
  } else {
    normalizedNum = rawNum;
  }

  const parsedFloat = Number.parseFloat(normalizedNum);
  if (!Number.isFinite(parsedFloat) || parsedFloat <= 0) return null;

  const absMinor = BigInt(Math.round(parsedFloat * 100));

  // Remove matched amount from description
  const before = text.slice(0, amountMatch.index ?? 0).trim();
  const after = text.slice((amountMatch.index ?? 0) + amountMatch[0].length).trim();

  const lowerAll = text.toLowerCase();
  const isIncome = INCOME_PREFIXES.some((p) => lowerAll.startsWith(p));

  let description = before;
  let accountHint: string | null = null;

  if (!description && after) {
    description = after;
  } else if (after) {
    // Trailing single/short phrase after amount often indicates account/card (e.g. "uber 23,50 nubank")
    const cleanedAfter = after.replace(/^(no|na|pelo|pela|via|com)\s+/i, '').trim();
    if (cleanedAfter.length > 0 && cleanedAfter.length <= 30) {
      accountHint = cleanedAfter;
    } else if (cleanedAfter) {
      description = `${description} ${cleanedAfter}`.trim();
    }
  }

  description = description.replace(/^(gastei|paguei|comprei|recebi|ganhei)\s+/i, '').trim();
  if (!description) {
    description = isIncome ? 'Receita rápida' : 'Gasto rápido';
  }
  description = description.charAt(0).toUpperCase() + description.slice(1);

  return {
    description,
    amountMinor: isIncome ? absMinor : -absMinor,
    kind: isIncome ? 'income' : 'expense',
    spaceHint,
    accountHint,
  };
}
