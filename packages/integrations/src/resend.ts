export interface ResendSendEmailInput {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  from?: string;
  replyTo?: string;
}

export interface ResendSendEmailResult {
  id: string;
  delivered: boolean;
  mode: 'resend' | 'console_fallback';
}

export class ResendClient {
  private readonly baseUrl: string;

  constructor(
    private readonly apiKey?: string | null,
    private readonly defaultFrom = 'Stater <noreply@stater.app>',
    baseUrl = 'https://api.resend.com',
  ) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  get isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey.trim().length > 0);
  }

  async sendEmail(input: ResendSendEmailInput): Promise<ResendSendEmailResult> {
    const toList = Array.isArray(input.to) ? input.to : [input.to];
    if (!this.isConfigured) {
      console.log(
        `[stater-email:dev] To=${toList.join(',')} Subject="${input.subject}" (RESEND_API_KEY ausente)`,
      );
      return {
        id: `dev_${Date.now()}`,
        delivered: false,
        mode: 'console_fallback',
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch(`${this.baseUrl}/emails`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey!.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: input.from ?? this.defaultFrom,
          to: toList,
          subject: input.subject,
          html: input.html,
          ...(input.text ? { text: input.text } : {}),
          ...(input.replyTo ? { reply_to: input.replyTo } : {}),
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Resend API (${res.status}): ${text || res.statusText}`);
      }

      const data = (await res.json()) as { id?: string };
      return {
        id: data.id ?? `resend_${Date.now()}`,
        delivered: true,
        mode: 'resend',
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wrapStaterEmail(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<body style="margin:0;padding:24px;background:#121212;color:#FFFFFF;font-family:Inter,system-ui,-apple-system,sans-serif;">
  <div style="max-width:520px;margin:0 auto;background:#1C1C1C;border:1px solid rgba(255,255,255,0.10);border-radius:24px;padding:28px;">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:20px;">
      <div style="width:32px;height:32px;border-radius:10px;background:#F26B21;color:#FFFFFF;font-weight:700;text-align:center;line-height:32px;">S</div>
      <span style="font-size:16px;font-weight:600;color:#FFFFFF;">Stater</span>
    </div>
    <h1 style="margin:0 0 12px;font-size:20px;font-weight:600;color:#FFFFFF;">${escapeHtml(title)}</h1>
    <div style="font-size:14px;line-height:1.6;color:#A6A6A6;">${bodyHtml}</div>
    <p style="margin:24px 0 0;padding-top:16px;border-top:1px solid rgba(255,255,255,0.06);font-size:12px;color:#6B6B6B;">
      Enviado pelo seu servidor Stater · Finanças pessoais e empresariais.
    </p>
  </div>
</body>
</html>`;
}

export function buildVerificationEmailHtml(params: { name: string; url: string }): string {
  return wrapStaterEmail(
    'Confirme seu e-mail no Stater',
    `<p>Olá, ${escapeHtml(params.name)}.</p>
     <p>Clique no botão abaixo para confirmar seu endereço de e-mail e ativar sua conta:</p>
     <p style="margin:20px 0;"><a href="${escapeHtml(params.url)}" style="display:inline-block;padding:12px 22px;border-radius:14px;background:#F26B21;color:#FFFFFF;font-weight:600;text-decoration:none;">Confirmar e-mail</a></p>`,
  );
}

export function buildResetPasswordEmailHtml(params: { name: string; url: string }): string {
  return wrapStaterEmail(
    'Redefinição de senha',
    `<p>Olá, ${escapeHtml(params.name)}.</p>
     <p>Recebemos uma solicitação para redefinir sua senha no Stater:</p>
     <p style="margin:20px 0;"><a href="${escapeHtml(params.url)}" style="display:inline-block;padding:12px 22px;border-radius:14px;background:#F26B21;color:#FFFFFF;font-weight:600;text-decoration:none;">Criar nova senha</a></p>
     <p style="font-size:12px;color:#6B6B6B;">Se você não solicitou isso, ignore esta mensagem.</p>`,
  );
}

export function buildInviteEmailHtml(params: {
  inviterName: string;
  inviteUrl: string;
  code: string;
}): string {
  return wrapStaterEmail(
    'Você foi convidado para o Stater',
    `<p><strong>${escapeHtml(params.inviterName)}</strong> enviou um convite privado para você criar sua conta no Stater.</p>
     <p>Código de convite: <strong style="color:#FFFFFF;">${escapeHtml(params.code)}</strong></p>
     <p style="margin:20px 0;"><a href="${escapeHtml(params.inviteUrl)}" style="display:inline-block;padding:12px 22px;border-radius:14px;background:#F26B21;color:#FFFFFF;font-weight:600;text-decoration:none;">Aceitar convite</a></p>`,
  );
}

export function buildWeeklyDigestEmailHtml(params: {
  userName: string;
  spaceName: string;
  netWorthFormatted: string;
  weekExpensesFormatted: string;
  upcomingCount: number;
  insights: string[];
}): string {
  const insightsHtml =
    params.insights.length > 0
      ? `<ul style="padding-left:18px;margin:12px 0;">${params.insights
          .map((i) => `<li style="margin-bottom:6px;">${escapeHtml(i)}</li>`)
          .join('')}</ul>`
      : '<p>Sem alertas pendentes nesta semana.</p>';

  return wrapStaterEmail(
    `Resumo semanal · ${params.spaceName}`,
    `<p>Olá, ${escapeHtml(params.userName)}.</p>
     <div style="background:#2A2A2A;border-radius:16px;padding:16px;margin:16px 0;">
       <div style="font-size:12px;color:#A6A6A6;">Patrimônio líquido</div>
       <div style="font-size:24px;font-weight:700;color:#FFFFFF;margin-top:4px;">${escapeHtml(params.netWorthFormatted)}</div>
       <div style="font-size:13px;color:#A6A6A6;margin-top:10px;">Gastos na semana: <strong style="color:#FFFFFF;">${escapeHtml(params.weekExpensesFormatted)}</strong> · Próximas cobranças: <strong style="color:#FFFFFF;">${params.upcomingCount}</strong></div>
     </div>
     <p style="font-weight:600;color:#FFFFFF;margin-bottom:6px;">Destaques da semana</p>
     ${insightsHtml}`,
  );
}

export function buildTestEmailHtml(userName: string): string {
  return wrapStaterEmail(
    'Resend conectado com sucesso!',
    `<p>Olá, ${escapeHtml(userName)}.</p>
     <p>Este e-mail confirma que a integração do <strong>Stater</strong> com o <strong>Resend</strong> está funcionando corretamente para verificações, recuperação de senha, convites e resumos semanais.</p>`,
  );
}
