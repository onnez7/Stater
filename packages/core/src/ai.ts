import type { TransactionKind } from '@upside/validators';
import { addDaysIso } from './cards';
import { formatMoney } from './money';

export type AiGenerativeWidget =
  | {
      type: 'kpi_grid';
      title?: string;
      items: Array<{
        label: string;
        value: string;
        tone?: 'default' | 'positive' | 'negative' | 'accent';
      }>;
    }
  | {
      type: 'bar_chart';
      title: string;
      items: Array<{
        label: string;
        value: number;
        displayValue: string;
        color?: string;
      }>;
    }
  | {
      type: 'table';
      title: string;
      columns: string[];
      rows: string[][];
    };

export interface ParsedNaturalTransaction {
  description: string;
  amountMinor: bigint;
  kind: TransactionKind;
  date: string;
  merchantName: string | null;
  paymentHint: string | null;
  categoryHint: string | null;
}

const INCOME_VERBS = /\b(recebi|ganhei|entrou|salario|salário|reembolso|dividendos?|freela|pix recebido|received|earned|salary)\b/i;
const PAYMENT_HINTS: Array<{ regex: RegExp; label: string }> = [
  { regex: /\bno\s+d[eé]bito|\bd[eé]bito\b/i, label: 'Débito' },
  { regex: /\bno\s+cr[eé]dito|\bcr[eé]dito|\bcart[aã]o\b/i, label: 'Crédito' },
  { regex: /\bno\s+pix|\bpix\b/i, label: 'PIX' },
  { regex: /\bem\s+dinheiro|\bdinheiro\b/i, label: 'Dinheiro' },
  { regex: /\bboleto\b/i, label: 'Boleto' },
];

const CATEGORY_HINTS: Array<{ regex: RegExp; category: string }> = [
  { regex: /\b(almo[cç]o|jantar|caf[eé]|restaurante|ifood|lanche|mercado|supermercado|padaria|pizzaria)\b/i, category: 'Alimentação' },
  { regex: /\b(uber|99|t[aá]xi|gasolina|combust[ií]vel|estacionamento|metr[oô]|[oô]nibus|ped[aá]gio)\b/i, category: 'Transporte' },
  { regex: /\b(aluguel|condom[ií]nio|energia|luz|[aá]gua|internet|g[aá]s)\b/i, category: 'Moradia' },
  { regex: /\b(farm[aá]cia|m[eé]dico|consulta|exame|academia|dentista)\b/i, category: 'Saúde' },
  { regex: /\b(netflix|spotify|cinema|show|jogo|viagem|hotel|disney|prime)\b/i, category: 'Lazer' },
  { regex: /\b(sal[aá]rio|pr[oó]-labore|freela|b[oô]nus)\b/i, category: 'Salário' },
];

function parseBrazilianOrDotAmount(raw: string): number | null {
  const cleaned = raw.replace(/\s+/g, '').replace(/^R\$/i, '');
  if (/^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(cleaned)) {
    return Number(cleaned.replace(/\./g, '').replace(',', '.'));
  }
  if (/^\d+,\d{1,2}$/.test(cleaned)) {
    return Number(cleaned.replace(',', '.'));
  }
  if (/^\d{1,3}(,\d{3})*\.\d{1,2}$/.test(cleaned)) {
    return Number(cleaned.replace(/,/g, ''));
  }
  if (/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return Number(cleaned);
  }
  return null;
}

export function parseNaturalLanguageTransaction(
  text: string,
  todayIso = new Date().toISOString().slice(0, 10),
): ParsedNaturalTransaction | null {
  const normalized = text.trim();
  if (!normalized) return null;

  // Match currency / decimal / integer value
  const amountMatches = Array.from(
    normalized.matchAll(/(?:R\$\s*)?(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)/gi),
  );

  let parsedValue: number | null = null;
  let matchedRaw = '';
  for (const m of amountMatches) {
    const candidate = m[1] ?? '';
    // Avoid capturing standalone day/year like 2026 or single number inside "99" taxi if another decimal exists
    const full = m[0] ?? '';
    if (full.length === 4 && Number(candidate) >= 1990 && Number(candidate) <= 2100) {
      continue;
    }
    const val = parseBrazilianOrDotAmount(full);
    if (val !== null && val > 0) {
      parsedValue = val;
      matchedRaw = full;
      break;
    }
  }

  if (parsedValue === null || parsedValue <= 0) return null;

  const isIncome = INCOME_VERBS.test(normalized);
  const kind: TransactionKind = isIncome ? 'income' : 'expense';
  const absMinor = BigInt(Math.round(parsedValue * 100));
  const amountMinor = kind === 'income' ? absMinor : -absMinor;

  let date = todayIso;
  if (/\bontem\b|\byesterday\b/i.test(normalized)) {
    date = addDaysIso(todayIso, -1);
  } else if (/\banteontem\b/i.test(normalized)) {
    date = addDaysIso(todayIso, -2);
  } else {
    const brDateMatch = normalized.match(/\b(\d{2})\/(\d{2})(?:\/(\d{4}))?\b/);
    const isoMatch = normalized.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    if (isoMatch?.[1]) {
      date = isoMatch[1];
    } else if (brDateMatch) {
      const dd = brDateMatch[1]!;
      const mm = brDateMatch[2]!;
      const yyyy = brDateMatch[3] ?? todayIso.slice(0, 4);
      date = `${yyyy}-${mm}-${dd}`;
    }
  }

  let paymentHint: string | null = null;
  for (const hint of PAYMENT_HINTS) {
    if (hint.regex.test(normalized)) {
      paymentHint = hint.label;
      break;
    }
  }

  let categoryHint: string | null = null;
  for (const ch of CATEGORY_HINTS) {
    if (ch.regex.test(normalized)) {
      categoryHint = ch.category;
      break;
    }
  }

  // Extract clean description by stripping leading verbs, currency token, and payment/date fillers
  let desc = normalized
    .replace(matchedRaw, ' ')
    .replace(
      /\b(gastei|paguei|comprei|recebi|ganhei|entrou|hoje|ontem|anteontem|reais|real|brl|usd|eur|no|na|em|com|de|do|da|d[eé]bito|cr[eé]dito|pix|dinheiro|cart[aã]o)\b/gi,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();

  if (desc.length < 2) {
    desc = categoryHint ?? (kind === 'income' ? 'Receita rápida' : 'Despesa rápida');
  } else {
    desc = desc.charAt(0).toUpperCase() + desc.slice(1);
  }

  const merchantMatch = normalized.match(/\b(?:em|na|no)\s+([A-ZÀ-Ú][\wÀ-ú'&-]{1,30})/);
  const merchantName = merchantMatch?.[1] ?? null;

  return {
    description: desc.slice(0, 140),
    amountMinor,
    kind,
    date,
    merchantName,
    paymentHint,
    categoryHint,
  };
}

export function normalizeEmbeddingVector(values: number[], dimensions = 768): number[] {
  const out = new Array<number>(dimensions).fill(0);
  const copyLen = Math.min(values.length, dimensions);
  let sqSum = 0;
  for (let i = 0; i < copyLen; i += 1) {
    const v = Number.isFinite(values[i]) ? values[i]! : 0;
    out[i] = v;
    sqSum += v * v;
  }
  const norm = Math.sqrt(sqSum);
  if (norm > 0) {
    for (let i = 0; i < dimensions; i += 1) {
      out[i] = Number((out[i]! / norm).toFixed(7));
    }
  }
  return out;
}

function fnv1a32(input: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export function computeDeterministicTextEmbedding(text: string, dimensions = 768): number[] {
  const clean = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const vec = new Array<number>(dimensions).fill(0);
  if (!clean) {
    vec[0] = 1;
    return vec;
  }

  const tokens = clean.split(' ').filter(Boolean);
  for (const tok of tokens) {
    const idx = fnv1a32(`tok:${tok}`) % dimensions;
    const sign = (fnv1a32(`sign:${tok}`, 0x9e3779b9) & 1) === 0 ? 1 : -1;
    vec[idx] = (vec[idx] ?? 0) + sign * 2;

    if (tok.length >= 3) {
      for (let i = 0; i <= tok.length - 3; i += 1) {
        const tri = tok.slice(i, i + 3);
        const triIdx = fnv1a32(`tri:${tri}`) % dimensions;
        const triSign = (fnv1a32(`tsign:${tri}`, 0x517cc1b7) & 1) === 0 ? 1 : -1;
        vec[triIdx] = (vec[triIdx] ?? 0) + triSign * 0.7;
      }
    }
  }

  return normalizeEmbeddingVector(vec, dimensions);
}

export function formatPgVectorLiteral(vec: number[]): string {
  return `[${vec.map((n) => (Number.isFinite(n) ? n.toFixed(7) : '0')).join(',')}]`;
}

export function anonymizeTextForCloud(text: string): string {
  return text
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[CPF_OCULTO]')
    .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, '[CNPJ_OCULTO]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[EMAIL_OCULTO]')
    .replace(/\b(?:\d[ -]?){11,19}\b/g, '[NUMERO_OCULTO]');
}

export function getIsoWeekKey(dateIso: string): string {
  const d = new Date(`${dateIso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return `${dateIso.slice(0, 7)}`;
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export interface WeeklyInsightInput {
  todayIso: string;
  spaceCurrency: 'BRL' | 'USD' | 'EUR' | 'GBP' | 'BTC';
  current30dExpensesByCategory: Array<{ categoryName: string; amountMinor: bigint }>;
  previous30dExpensesByCategory: Array<{ categoryName: string; amountMinor: bigint }>;
  activeSubscriptionsMonthlyMinor: bigint;
  highestSubscription?: { name: string; monthlyMinor: bigint } | null;
  budgetsAtRisk: Array<{ categoryName: string; percentUsed: number }>;
}

export interface GeneratedWeeklyInsight {
  kind: 'spending_spike' | 'subscription_saving' | 'budget_risk' | 'weekly_summary';
  severity: 'info' | 'warning' | 'critical';
  title: string;
  body: string;
  metricJson: Record<string, unknown>;
}

export function computeWeeklyFinancialInsights(
  input: WeeklyInsightInput,
): GeneratedWeeklyInsight[] {
  const insights: GeneratedWeeklyInsight[] = [];

  const prevMap = new Map<string, bigint>();
  let prevTotal = 0n;
  for (const row of input.previous30dExpensesByCategory) {
    prevMap.set(row.categoryName, row.amountMinor);
    prevTotal += row.amountMinor;
  }

  let curTotal = 0n;
  let biggestSpike: { categoryName: string; pctChange: number; curMinor: bigint } | null = null;

  for (const row of input.current30dExpensesByCategory) {
    curTotal += row.amountMinor;
    const prev = prevMap.get(row.categoryName) ?? 0n;
    if (prev > 0n && row.amountMinor > prev) {
      const pctChange = Math.round((Number(row.amountMinor - prev) / Number(prev)) * 100);
      if (pctChange >= 15 && (!biggestSpike || pctChange > biggestSpike.pctChange)) {
        biggestSpike = { categoryName: row.categoryName, pctChange, curMinor: row.amountMinor };
      }
    }
  }

  if (biggestSpike) {
    insights.push({
      kind: 'spending_spike',
      severity: biggestSpike.pctChange >= 35 ? 'warning' : 'info',
      title: `Seus gastos com ${biggestSpike.categoryName} subiram ${biggestSpike.pctChange}%`,
      body: `Nos últimos 30 dias, ${biggestSpike.categoryName} somou ${formatMoney(biggestSpike.curMinor, input.spaceCurrency)} frente ao período anterior.`,
      metricJson: {
        category: biggestSpike.categoryName,
        pctChange: biggestSpike.pctChange,
        currentMinor: biggestSpike.curMinor.toString(),
      },
    });
  }

  if (input.budgetsAtRisk.length > 0) {
    const top = [...input.budgetsAtRisk].sort((a, b) => b.percentUsed - a.percentUsed)[0]!;
    insights.push({
      kind: 'budget_risk',
      severity: top.percentUsed >= 100 ? 'critical' : 'warning',
      title: `${top.categoryName} atingiu ${top.percentUsed}% do orçamento`,
      body:
        input.budgetsAtRisk.length > 1
          ? `Mais ${input.budgetsAtRisk.length - 1} categoria(s) também estão próximas ou acima do limite do mês.`
          : 'Acompanhe os próximos lançamentos para fechar o mês dentro da meta.',
      metricJson: {
        category: top.categoryName,
        percentUsed: top.percentUsed,
        count: input.budgetsAtRisk.length,
      },
    });
  }

  if (input.highestSubscription && input.highestSubscription.monthlyMinor > 0n) {
    const annualSaving = input.highestSubscription.monthlyMinor * 12n;
    insights.push({
      kind: 'subscription_saving',
      severity: 'info',
      title: `Economia potencial com ${input.highestSubscription.name}`,
      body: `Cancelar ou revisar ${input.highestSubscription.name} liberaria ${formatMoney(annualSaving, input.spaceCurrency)}/ano. Total atual em assinaturas: ${formatMoney(input.activeSubscriptionsMonthlyMinor, input.spaceCurrency)}/mês.`,
      metricJson: {
        subscription: input.highestSubscription.name,
        annualSavingMinor: annualSaving.toString(),
      },
    });
  }

  insights.push({
    kind: 'weekly_summary',
    severity: 'info',
    title: 'Resumo financeiro dos últimos 30 dias',
    body: `Saídas totais de ${formatMoney(curTotal, input.spaceCurrency)} nos últimos 30 dias (período anterior: ${formatMoney(prevTotal, input.spaceCurrency)}).`,
    metricJson: {
      current30dMinor: curTotal.toString(),
      previous30dMinor: prevTotal.toString(),
      asOf: input.todayIso,
    },
  });

  return insights;
}
