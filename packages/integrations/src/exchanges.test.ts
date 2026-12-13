import { describe, expect, it } from 'vitest';
import {
  isBinanceKeyReadOnlySafe,
  resolveBinanceAssetUsdPrice,
  signBinanceQuery,
} from './binance';

describe('Binance exchange client helpers', () => {
  it('signs query string deterministically with HMAC-SHA256', () => {
    const signed = signBinanceQuery(
      { timestamp: 1700000000000, recvWindow: 5000 },
      'test_secret_key',
    );
    expect(signed).toContain('timestamp=1700000000000&recvWindow=5000&signature=');
    const sig = signed.split('signature=')[1];
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
  });

  it('rejects API keys with withdrawals enabled and accepts read-only keys', () => {
    expect(isBinanceKeyReadOnlySafe({ enableWithdrawals: true })).toBe(false);
    expect(isBinanceKeyReadOnlySafe({ enableWithdrawals: false })).toBe(true);
    expect(isBinanceKeyReadOnlySafe({})).toBe(true);
  });

  it('resolves stablecoins, BRL, and USDT trading pairs', () => {
    const prices = { BTCUSDT: 95000, ETHUSDT: 3400, USDTBRL: 5.8 };
    expect(resolveBinanceAssetUsdPrice('USDT', prices)).toBe(1);
    expect(resolveBinanceAssetUsdPrice('BTC', prices)).toBe(95000);
    expect(resolveBinanceAssetUsdPrice('BRL', prices)).toBeCloseTo(1 / 5.8, 5);
  });
});
