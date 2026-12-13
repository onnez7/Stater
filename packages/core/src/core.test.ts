import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret } from './crypto';
import { formatMoney, fromMinorUnits, toMinorUnits } from './money';
import { slugifySpaceName } from './spaces';

const TEST_MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

describe('money helpers', () => {
  it('converts major to minor units and back', () => {
    expect(toMinorUnits(149.9, 'BRL')).toBe(14990n);
    expect(fromMinorUnits(14990n, 'BRL')).toBe(149.9);
    expect(toMinorUnits(0.005, 'BTC')).toBe(500000n);
  });

  it('formats BRL, USD and EUR correctly', () => {
    const brl = formatMoney(123456n, 'BRL', { locale: 'pt-BR' });
    expect(brl).toContain('1.234,56');
    expect(brl).toContain('R$');

    const usd = formatMoney(9999n, 'USD', { locale: 'en-US' });
    expect(usd).toBe('$99.99');

    const eur = formatMoney(6899n, 'EUR', { locale: 'pt-BR' });
    expect(eur).toContain('68,99');
  });

  it('masks money in privacy mode', () => {
    expect(formatMoney(500000n, 'BRL', { hidden: true })).toBe('R$ •••••');
    expect(formatMoney(500000n, 'USD', { hidden: true })).toBe('US$ •••••');
  });
});

describe('AES-256-GCM secret encryption', () => {
  it('encrypts and decrypts secrets round-trip', () => {
    const secret = 'pluggy_secret_abc_123456';
    const encrypted = encryptSecret(secret, TEST_MASTER_KEY);
    expect(encrypted.startsWith('v1:')).toBe(true);
    expect(encrypted).not.toContain(secret);
    expect(decryptSecret(encrypted, TEST_MASTER_KEY)).toBe(secret);
  });

  it('rejects tampered ciphertext', () => {
    const encrypted = encryptSecret('binance-api-key', TEST_MASTER_KEY);
    const parts = encrypted.split(':');
    const lastChar = parts[3]!.slice(-1);
    const flipped = lastChar === '0' ? '1' : '0';
    parts[3] = parts[3]!.slice(0, -1) + flipped;
    expect(() => decryptSecret(parts.join(':'), TEST_MASTER_KEY)).toThrow();
  });
});

describe('space helpers', () => {
  it('slugifies accented Portuguese space names', () => {
    expect(slugifySpaceName('Minha Empresa (PJ)')).toBe('minha-empresa-pj');
    expect(slugifySpaceName('Finanças Pessoais')).toBe('financas-pessoais');
  });
});
