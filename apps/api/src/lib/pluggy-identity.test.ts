import { describe, expect, it } from 'vitest';
import { possibleMirror } from './pluggy-identity';

const base = {
  type: 'checking',
  institution: 'Banco exemplo',
  currency: 'BRL',
  ownerTaxId: '123.456.789-01',
  accountNumber: '000345-1',
};

describe('triagem de contas espelhadas', () => {
  it.each([
    { institution: ' BANCO EXEMPLO ', ownerTaxId: '12345678901', accountNumber: '0003451' },
    { ownerTaxId: null, accountNumber: null },
    { accountNumber: '****3451' },
  ])('solicita revisão sem fundir %o', (changes) => {
    expect(possibleMirror(base, { ...base, ...changes })).toBe(true);
  });
  it.each([
    { ownerTaxId: '12.345.678/0001-95' },
    { accountNumber: '000345-2' },
    { institution: 'Outro banco' },
    { currency: 'USD' },
    { type: 'credit_card' },
  ])('preserva identidades distintas %o', (changes) => {
    expect(possibleMirror(base, { ...base, ...changes })).toBe(false);
  });
});
