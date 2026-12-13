import { describe, expect, it } from 'vitest';
import {
  anonymizeTextForCloud,
  computeDeterministicTextEmbedding,
  computeWeeklyFinancialInsights,
  formatPgVectorLiteral,
  getIsoWeekKey,
  normalizeEmbeddingVector,
  parseNaturalLanguageTransaction,
} from './ai';

function cosine(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    sum += (a[i] ?? 0) * (b[i] ?? 0);
  }
  return sum;
}

describe('AI core engine', () => {
  it('parses natural-language PT-BR expense and income phrases', () => {
    const expense = parseNaturalLanguageTransaction(
      'gastei 45,90 no almoço no débito ontem',
      '2026-12-13',
    );
    expect(expense).not.toBeNull();
    expect(expense?.kind).toBe('expense');
    expect(expense?.amountMinor).toBe(-4590n);
    expect(expense?.date).toBe('2026-12-12');
    expect(expense?.paymentHint).toBe('Débito');
    expect(expense?.categoryHint).toBe('Alimentação');

    const income = parseNaturalLanguageTransaction('recebi R$ 2.500,00 de freela hoje', '2026-12-13');
    expect(income?.kind).toBe('income');
    expect(income?.amountMinor).toBe(250000n);
    expect(income?.date).toBe('2026-12-13');
  });

  it('normalizes vectors and keeps deterministic cosine similarity higher for related phrases', () => {
    const norm = normalizeEmbeddingVector([3, 4], 4);
    expect(norm[0]).toBeCloseTo(0.6, 5);
    expect(norm[1]).toBeCloseTo(0.8, 5);

    const q = computeDeterministicTextEmbedding('Uber aeroporto trabalho');
    const match = computeDeterministicTextEmbedding('Corrida Uber Aeroporto Congonhas');
    const unrelated = computeDeterministicTextEmbedding('Supermercado Pao de Acucar leite');

    expect(q.length).toBe(768);
    expect(cosine(q, match)).toBeGreaterThan(cosine(q, unrelated));
    expect(formatPgVectorLiteral([0.5, -0.25])).toBe('[0.5000000,-0.2500000]');
  });

  it('redacts sensitive Brazilian identifiers before cloud routing', () => {
    const sanitized = anonymizeTextForCloud(
      'CPF 123.456.789-00 CNPJ 12.345.678/0001-99 email cliente@teste.com cartao 4111 2222 3333 4444',
    );
    expect(sanitized).toContain('[CPF_OCULTO]');
    expect(sanitized).toContain('[CNPJ_OCULTO]');
    expect(sanitized).toContain('[EMAIL_OCULTO]');
    expect(sanitized).toContain('[NUMERO_OCULTO]');
    expect(sanitized).not.toContain('123.456.789-00');
  });

  it('computes weekly proactive insights for spikes, budgets, and subscriptions', () => {
    const insights = computeWeeklyFinancialInsights({
      todayIso: '2026-12-13',
      spaceCurrency: 'BRL',
      current30dExpensesByCategory: [
        { categoryName: 'Mercado', amountMinor: 122000n },
        { categoryName: 'Transporte', amountMinor: 30000n },
      ],
      previous30dExpensesByCategory: [
        { categoryName: 'Mercado', amountMinor: 100000n },
        { categoryName: 'Transporte', amountMinor: 32000n },
      ],
      activeSubscriptionsMonthlyMinor: 15990n,
      highestSubscription: { name: 'Adobe CC', monthlyMinor: 12000n },
      budgetsAtRisk: [{ categoryName: 'Mercado', percentUsed: 92 }],
    });

    const spike = insights.find((i) => i.kind === 'spending_spike');
    expect(spike?.title).toContain('subiram 22%');
    expect(insights.some((i) => i.kind === 'budget_risk' && i.severity === 'warning')).toBe(true);
    expect(insights.some((i) => i.kind === 'subscription_saving')).toBe(true);
    expect(insights.some((i) => i.kind === 'weekly_summary')).toBe(true);
  });

  it('formats ISO week keys deterministically', () => {
    expect(getIsoWeekKey('2026-12-13')).toMatch(/^2026-W\d{2}$/);
  });

  it('returns null when no valid monetary value is present', () => {
    expect(parseNaturalLanguageTransaction('apenas texto sem valor')).toBeNull();
  });
});
