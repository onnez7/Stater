import { describe, expect, it } from 'vitest';
import {
  applyRulesToTransaction,
  calculateNetWorthSummary,
  convertMoneyMinor,
  normalizeCsvTransactions,
  parseOfxTransactions,
} from './index';

describe('multi-currency FX conversion', () => {
  it('converts USD and BTC to BRL accurately in minor units', () => {
    const usdInBrl = convertMoneyMinor(10000n, 'USD', 'BRL', { USD: 5.5, BRL: 1 });
    expect(usdInBrl).toBe(55000n);

    // 0.01 BTC = 1_000_000 satoshis at R$ 500.000/BTC = R$ 5.000,00 = 500_000 cents
    const btcInBrl = convertMoneyMinor(1_000_000n, 'BTC', 'BRL', { BTC: 500_000, BRL: 1 });
    expect(btcInBrl).toBe(500_000n);
  });
});

describe('automatic rules engine', () => {
  it('matches by priority and returns category, merchant, and tags', () => {
    const result = applyRulesToTransaction(
      {
        description: 'UBER *TRIP SAO PAULO',
        amountMinor: -3490n,
        accountId: 'acc-1',
        kind: 'expense',
      },
      [
        {
          id: 'rule-low',
          priority: 200,
          enabled: true,
          conditions: [{ field: 'description', operator: 'contains', value: 'UBER' }],
          actions: { categoryId: 'cat-other' },
        },
        {
          id: 'rule-high',
          priority: 10,
          enabled: true,
          conditions: [{ field: 'description', operator: 'starts_with', value: 'UBER' }],
          actions: { categoryId: 'cat-transport', merchantName: 'Uber', tagIds: ['tag-work'] },
        },
      ],
    );

    expect(result.matchedRuleId).toBe('rule-high');
    expect(result.categoryId).toBe('cat-transport');
    expect(result.merchantName).toBe('Uber');
    expect(result.tagIds).toEqual(['tag-work']);
  });
});

describe('CSV and OFX importers', () => {
  it('parses Brazilian semicolon CSV with BOM and comma decimals', () => {
    const csv = `\uFEFFData;Descrição;Valor
10/12/2026;Padaria Central;-24,50
11/12/2026;Salário Empresa;8.500,00`;

    const preview = normalizeCsvTransactions(csv, 'BRL');
    expect(preview.rows).toHaveLength(2);
    expect(preview.rows[0]?.date).toBe('2026-12-10');
    expect(preview.rows[0]?.amountMinor).toBe(-2450n);
    expect(preview.rows[0]?.kind).toBe('expense');
    expect(preview.rows[1]?.amountMinor).toBe(850000n);
    expect(preview.rows[1]?.kind).toBe('income');
    expect(preview.rows[0]?.externalId.startsWith('csv:')).toBe(true);
  });

  it('parses OFX 1.x SGML bank statement', () => {
    const ofx = `<OFX>
<BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261205120000[-3:BRT]
<TRNAMT>-49.90
<FITID>20261205001
<MEMO>NETFLIX.COM
</STMTTRN>
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20261206
<TRNAMT>1200.00
<FITID>20261206002
<NAME>PIX RECEBIDO
</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

    const rows = parseOfxTransactions(ofx, 'BRL');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      date: '2026-12-05',
      description: 'NETFLIX.COM',
      amountMinor: -4990n,
      kind: 'expense',
      externalId: 'ofx:20261205001',
    });
    expect(rows[1]).toMatchObject({
      date: '2026-12-06',
      description: 'PIX RECEBIDO',
      amountMinor: 120000n,
      kind: 'income',
      externalId: 'ofx:20261206002',
    });
  });
});

describe('net worth summary', () => {
  it('computes assets, liabilities, and net worth across currencies', () => {
    const summary = calculateNetWorthSummary(
      [
        {
          id: '1',
          type: 'checking',
          classification: 'asset',
          currency: 'BRL',
          balanceMinor: 1_000_000n,
          includeInNetWorth: true,
        },
        {
          id: '2',
          type: 'credit_card',
          classification: 'liability',
          currency: 'BRL',
          balanceMinor: -150_000n,
          includeInNetWorth: true,
        },
        {
          id: '3',
          type: 'checking',
          classification: 'asset',
          currency: 'USD',
          balanceMinor: 50_000n, // $500 * 6.0 = R$ 3.000,00 = 300_000 cents
          includeInNetWorth: true,
        },
      ],
      'BRL',
      { BRL: 1, USD: 6 },
    );

    expect(summary.totalAssetsMinor).toBe(1_300_000n);
    expect(summary.totalLiabilitiesMinor).toBe(150_000n);
    expect(summary.netWorthMinor).toBe(1_150_000n);
  });
});
