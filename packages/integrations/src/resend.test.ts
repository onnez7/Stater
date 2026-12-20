import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ResendClient,
  buildInviteEmailHtml,
  buildTestEmailHtml,
  buildWeeklyDigestEmailHtml,
} from './resend';

describe('Resend email integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses console fallback cleanly when RESEND_API_KEY is not set', async () => {
    const client = new ResendClient(undefined, 'Upside <noreply@Upside.app>');
    expect(client.isConfigured).toBe(false);
    const res = await client.sendEmail({
      to: 'user@example.com',
      subject: 'Teste',
      html: buildTestEmailHtml('Roni'),
    });
    expect(res.delivered).toBe(false);
    expect(res.mode).toBe('console_fallback');
  });

  it('posts formatted payload to Resend API when configured', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 're_12345' }), { status: 200 }),
    );

    const client = new ResendClient('re_test_key', 'Upside <noreply@Upside.app>', 'https://api.resend.com');
    const html = buildInviteEmailHtml({
      inviterName: 'Roni',
      inviteUrl: 'https://app.Upside.local/sign-up?invite=ABC123',
      code: 'ABC123',
    });
    const digest = buildWeeklyDigestEmailHtml({
      userName: 'Roni',
      spaceName: 'Pessoal',
      netWorthFormatted: 'R$ 10.000,00',
      weekExpensesFormatted: 'R$ 540,00',
      upcomingCount: 2,
      insights: ['Mercado subiu 15%'],
    });
    expect(digest).toContain('R$ 10.000,00');

    const res = await client.sendEmail({
      to: 'amigo@example.com',
      subject: 'Convite Upside',
      html,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(res.id).toBe('re_12345');
    expect(res.delivered).toBe(true);
    expect(res.mode).toBe('resend');
  });
});
