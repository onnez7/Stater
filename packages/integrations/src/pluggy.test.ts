import { describe, expect, it } from 'vitest';
import { signPluggyWebhookPayload, verifyPluggyWebhookSignature } from './pluggy';

describe('Pluggy webhook HMAC-SHA256 verification', () => {
  const secret = 'whsec_test_pluggy_secret_987654321';
  const rawBody = JSON.stringify({ event: 'item/created', itemId: 'item-123' });

  it('accepts valid signature within tolerance window', () => {
    const now = 1_750_000_000;
    const header = signPluggyWebhookPayload(rawBody, secret, now - 30);
    expect(verifyPluggyWebhookSignature(rawBody, header, secret, { nowSeconds: now })).toBe(true);
  });

  it('supports multiple v1 entries for secret rotation', () => {
    const now = 1_750_000_000;
    const valid = signPluggyWebhookPayload(rawBody, secret, now);
    const sigPart = valid.split(',')[1]!;
    const header = `t=${now},v1=deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef,${sigPart}`;
    expect(verifyPluggyWebhookSignature(rawBody, header, secret, { nowSeconds: now })).toBe(true);
  });

  it('rejects wrong secret or tampered body', () => {
    const now = 1_750_000_000;
    const header = signPluggyWebhookPayload(rawBody, secret, now);
    expect(verifyPluggyWebhookSignature(rawBody, header, 'whsec_wrong', { nowSeconds: now })).toBe(false);
    expect(
      verifyPluggyWebhookSignature(`${rawBody} `, header, secret, { nowSeconds: now }),
    ).toBe(false);
  });

  it('rejects expired timestamp outside tolerance window', () => {
    const now = 1_750_000_000;
    const header = signPluggyWebhookPayload(rawBody, secret, now - 301);
    expect(verifyPluggyWebhookSignature(rawBody, header, secret, { nowSeconds: now })).toBe(false);
  });

  it('rejects malformed or missing signature header', () => {
    expect(verifyPluggyWebhookSignature(rawBody, undefined, secret)).toBe(false);
    expect(verifyPluggyWebhookSignature(rawBody, 'invalid-format', secret)).toBe(false);
    expect(verifyPluggyWebhookSignature(rawBody, 't=notanumber,v1=abcd', secret)).toBe(false);
  });
});
