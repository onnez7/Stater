import { describe, expect, it } from 'vitest';
import {
  computeSafeToSpend,
  computeSpendingPace,
  detectInternalTransferPairs,
  extractCnpjFromNfceKey,
  findProvisionalPluggyMatches,
  matchSubscriptionPayment,
  parseQuickExpense,
} from './index';

describe('V2.1 Core — detectInternalTransferPairs', () => {
  it('auto-pairs Pix between Inter and C6 with same owner name', () => {
    const pairs = detectInternalTransferPairs(
      [
        {
          id: 'tx-out',
          accountId: 'acc-inter',
          accountType: 'checking',
          date: '2026-11-29',
          description: 'Pix enviado - Ranieli Evanilson Damaceno',
          amountMinor: -50n,
          currency: 'BRL',
          kind: 'expense',
        },
        {
          id: 'tx-in',
          accountId: 'acc-c6',
          accountType: 'checking',
          date: '2026-11-29',
          description: 'Pix recebido de RANIELI EVANILSON DAMACENO',
          amountMinor: 50n,
          currency: 'BRL',
          kind: 'income',
        },
      ],
      { ownerAliases: ['Ranieli Evanilson Damaceno'] },
    );

    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.confidence).toBe('auto');
    expect(pairs[0]?.outTxId).toBe('tx-out');
    expect(pairs[0]?.inTxId).toBe('tx-in');
  });

  it('auto-pairs credit card bill payment between checking and credit_card', () => {
    const pairs = detectInternalTransferPairs([
      {
        id: 'tx-out',
        accountId: 'acc-inter',
        accountType: 'checking',
        date: '2026-12-05',
        description: 'Pagamento de fatura cartao Gold',
        amountMinor: -125000n,
        currency: 'BRL',
        kind: 'expense',
      },
      {
        id: 'tx-in',
        accountId: 'acc-card',
        accountType: 'credit_card',
        date: '2026-12-05',
        description: 'Pagamento recebido fatura',
        amountMinor: 125000n,
        currency: 'BRL',
        kind: 'income',
      },
    ]);

    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.confidence).toBe('auto');
  });

  it('never auto-pairs when there is no extra signal or ambiguous candidates', () => {
    const pairs = detectInternalTransferPairs([
      {
        id: 'tx-out',
        accountId: 'acc-1',
        date: '2026-12-01',
        description: 'Compra loja X',
        amountMinor: -5000n,
        currency: 'BRL',
        kind: 'expense',
      },
      {
        id: 'tx-in-1',
        accountId: 'acc-2',
        date: '2026-12-01',
        description: 'Reembolso amigo',
        amountMinor: 5000n,
        currency: 'BRL',
        kind: 'income',
      },
    ]);

    expect(pairs).toHaveLength(1);
    expect(pairs[0]?.confidence).toBe('suggestion');
  });

  it('respects transferIgnore and distinctPairs', () => {
    const pairs = detectInternalTransferPairs(
      [
        {
          id: 'a',
          accountId: 'acc-1',
          date: '2026-11-29',
          description: 'Pix enviado - Ranieli',
          amountMinor: -50n,
          currency: 'BRL',
          kind: 'expense',
        },
        {
          id: 'b',
          accountId: 'acc-2',
          date: '2026-11-29',
          description: 'Pix recebido - Ranieli',
          amountMinor: 50n,
          currency: 'BRL',
          kind: 'income',
        },
      ],
      { distinctPairs: new Set(['a::b']) },
    );

    expect(pairs).toHaveLength(0);
  });
});

describe('V2.1 Core — matchSubscriptionPayment', () => {
  it('matches Ebn *spotify against Spotify subscription and advances renewal', () => {
    const match = matchSubscriptionPayment(
      {
        id: 'tx-spot',
        date: '2026-11-19',
        description: 'Compra no débito - Ebn *spotify Curitiba Bra',
        amountMinor: -1290n,
        currency: 'BRL',
      },
      [
        {
          id: 'sub-spot',
          name: 'Spotify',
          catalogSlug: 'spotify',
          amountMinor: 1290n,
          currency: 'BRL',
          billingCycle: 'monthly',
          nextRenewalDate: '2026-11-19',
        },
      ],
    );

    expect(match).not.toBeNull();
    expect(match?.subscriptionId).toBe('sub-spot');
    expect(match?.cycleKey).toBe('2026-11');
    expect(match?.nextRenewalDate).toBe('2026-12-19');
  });

  it('does not falsely match broad vendor Google without complementary term', () => {
    const match = matchSubscriptionPayment(
      {
        id: 'tx-g',
        date: '2026-12-02',
        description: 'GOOGLE *PLAY APP',
        amountMinor: -990n,
        currency: 'BRL',
      },
      [
        {
          id: 'sub-g1',
          name: 'Google One',
          catalogSlug: 'google_one',
          amountMinor: 990n,
          currency: 'BRL',
          billingCycle: 'monthly',
          nextRenewalDate: '2026-12-02',
        },
      ],
    );

    expect(match).toBeNull();
  });

  it('allows up to 20% tolerance for foreign currency (FX + IOF) and rejects >10% in BRL', () => {
    const fxMatch = matchSubscriptionPayment(
      {
        id: 'tx-fx',
        date: '2026-12-05',
        description: 'OPENAI CHATGPT',
        amountMinor: -11500n,
        currency: 'BRL',
      },
      [
        {
          id: 'sub-gpt',
          name: 'ChatGPT Plus',
          catalogSlug: 'chatgpt',
          amountMinor: 10000n,
          currency: 'USD',
          billingCycle: 'monthly',
          nextRenewalDate: '2026-12-05',
        },
      ],
    );
    expect(fxMatch).not.toBeNull();
    expect(fxMatch?.priceChanged).toBe(true);

    const brlReject = matchSubscriptionPayment(
      {
        id: 'tx-brl',
        date: '2026-12-05',
        description: 'NETFLIX.COM',
        amountMinor: -5000n,
        currency: 'BRL',
      },
      [
        {
          id: 'sub-nf',
          name: 'Netflix',
          catalogSlug: 'netflix',
          amountMinor: 3990n,
          currency: 'BRL',
          billingCycle: 'monthly',
          nextRenewalDate: '2026-12-05',
        },
      ],
    );
    expect(brlReject).toBeNull();
  });
});

describe('V2.1 Core — findProvisionalPluggyMatches (WhatsApp x Pluggy)', () => {
  it('pairs exact CNPJ + amount + date and asks by default (auto-merge only when enabled)', () => {
    const txs = [
      {
        id: 'wa-1',
        spaceId: 'sp-1',
        accountId: 'acc-1',
        origin: 'whatsapp' as const,
        reviewStatus: 'provisional' as const,
        date: '2026-12-10',
        amountMinor: -4500n,
        currency: 'BRL',
        description: 'Supermercado X',
        merchantName: 'Supermercado X',
        merchantCnpj: '12.345.678/0001-90',
        paymentMethod: 'pix',
      },
      {
        id: 'pl-1',
        spaceId: 'sp-1',
        accountId: 'acc-1',
        origin: 'pluggy' as const,
        reviewStatus: 'confirmed' as const,
        date: '2026-12-10',
        amountMinor: -4500n,
        currency: 'BRL',
        description: 'Pix enviado - EMPRESA X LTDA',
        merchantCnpj: '12345678000190',
      },
    ];

    const askDefault = findProvisionalPluggyMatches(txs);
    expect(askDefault).toHaveLength(1);
    expect(askDefault[0]?.decision).toBe('ask_user');
    expect(askDefault[0]?.confidence).toBe('high');

    const autoEnabled = findProvisionalPluggyMatches(txs, { autoMergeEnabled: true });
    expect(autoEnabled[0]?.decision).toBe('auto_merge');
  });

  it('pairs two identical R$ 12,90 purchases on the same day 1:1 without auto-merging when ambiguous', () => {
    const txs = [
      {
        id: 'wa-1',
        spaceId: 'sp-1',
        accountId: 'acc-1',
        origin: 'whatsapp' as const,
        reviewStatus: 'provisional' as const,
        date: '2026-12-10',
        amountMinor: -1290n,
        currency: 'BRL',
        description: 'Café',
      },
      {
        id: 'wa-2',
        spaceId: 'sp-1',
        accountId: 'acc-1',
        origin: 'whatsapp' as const,
        reviewStatus: 'provisional' as const,
        date: '2026-12-10',
        amountMinor: -1290n,
        currency: 'BRL',
        description: 'Café',
      },
      {
        id: 'pl-1',
        spaceId: 'sp-1',
        accountId: 'acc-1',
        origin: 'pluggy' as const,
        reviewStatus: 'confirmed' as const,
        date: '2026-12-10',
        amountMinor: -1290n,
        currency: 'BRL',
        description: 'Pix enviado Padaria',
      },
      {
        id: 'pl-2',
        spaceId: 'sp-1',
        accountId: 'acc-1',
        origin: 'pluggy' as const,
        reviewStatus: 'confirmed' as const,
        date: '2026-12-10',
        amountMinor: -1290n,
        currency: 'BRL',
        description: 'Pix enviado Padaria',
      },
    ];

    const matches = findProvisionalPluggyMatches(txs, { autoMergeEnabled: true });
    expect(matches).toHaveLength(2);
    expect(new Set(matches.map((m) => m.pluggyTxId)).size).toBe(2);
    expect(matches[0]?.decision).toBe('ask_user');
  });

  it('extracts CNPJ and yearMonth from 44-digit NFC-e access key', () => {
    const key = '35261212345678000190650010000012341000012345';
    const res = extractCnpjFromNfceKey(key);
    expect(res).toEqual({ cnpj: '12345678000190', yearMonth: '2026-12' });
  });
});

describe('V2.1 Core — parseQuickExpense ("mercado 184")', () => {
  it('parses simple expense, Brazilian decimals, space prefix and account hint', () => {
    expect(parseQuickExpense('mercado 184')).toEqual({
      description: 'Mercado',
      amountMinor: -18400n,
      kind: 'expense',
      spaceHint: null,
      accountHint: null,
    });

    expect(parseQuickExpense('empresa: almoço 45,90 nubank')).toEqual({
      description: 'Almoço',
      amountMinor: -4590n,
      kind: 'expense',
      spaceHint: 'empresa',
      accountHint: 'nubank',
    });

    expect(parseQuickExpense('recebi salario 5000')).toEqual({
      description: 'Salario',
      amountMinor: 500000n,
      kind: 'income',
      spaceHint: null,
      accountHint: null,
    });
  });
});

describe('V2.1 Core — Safe to spend & spending pace', () => {
  it('computes safe-to-spend today/month and pace vs previous month', () => {
    const safe = computeSafeToSpend({
      expectedIncomeMinor: 500000n,
      fixedBillsRemainingMinor: 150000n,
      subscriptionsRemainingMinor: 20000n,
      installmentsAndCardDueMinor: 80000n,
      goalsContributionMinor: 50000n,
      spentSoFarThisMonthMinor: 100000n,
      daysRemainingInMonth: 10,
    });
    expect(safe.safeToSpendMonthMinor).toBe(100000n);
    expect(safe.safeToSpendTodayMinor).toBe(10000n);
    expect(safe.status).toBe('healthy');

    const pace = computeSpendingPace(120000n, 100000n);
    expect(pace.deltaPercent).toBe(20);
    expect(pace.trend).toBe('faster');
  });
});
