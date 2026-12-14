import { describe, expect, it } from 'vitest';
import { isInvestmentAccountHint, matchInstitutionByText } from './banks';

describe('Financial institutions catalog & investment hints', () => {
  it('resolves Brazilian banks and brokerages with official colors and logos', () => {
    const btg = matchInstitutionByText('BTG Investimentos');
    expect(btg?.name).toBe('BTG Pactual');
    expect(btg?.logoUrl).toContain('btgpactual.com');

    const c6 = matchInstitutionByText('C6 BANK');
    expect(c6?.name).toBe('C6 Bank');

    const inter = matchInstitutionByText('BANCO INTER');
    expect(inter?.name).toBe('Banco Inter');
    expect(inter?.primaryColor).toBe('#FF7A00');

    const avenue = matchInstitutionByText('Avenue Securities');
    expect(avenue?.name).toBe('Avenue');
    expect(avenue?.isBrokerage).toBe(true);

    const wise = matchInstitutionByText('Wise USD');
    expect(wise?.name).toBe('Wise');
  });

  it('distinguishes investment accounts from checking accounts accurately', () => {
    expect(isInvestmentAccountHint('BTG Investimentos', 'BTG Pactual')).toBe(true);
    expect(isInvestmentAccountHint('BTG Banking', 'BTG Pactual')).toBe(false);
    expect(isInvestmentAccountHint('C6 Bank - Investimentos', 'C6 Bank')).toBe(true);
    expect(isInvestmentAccountHint('C6 BANK', 'C6 Bank')).toBe(false);
    expect(isInvestmentAccountHint('Conta USD', 'Avenue')).toBe(true);
    expect(isInvestmentAccountHint('BANCO INTER', 'Banco Inter')).toBe(false);
  });
});
