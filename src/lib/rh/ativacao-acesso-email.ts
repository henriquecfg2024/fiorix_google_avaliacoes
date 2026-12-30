import nodemailer from 'nodemailer';
import { getAlertConfig } from '@/lib/alerts/alert-storage';

export interface EmailTransactionalResult {
  success: boolean;
  provider: 'resend' | 'smtp' | 'none';
  errorMessage: string | null;
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSafeBaseUrl(): string {
  const candidates = [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.AUTH_URL,
    process.env.NEXTAUTH_URL,
  ];
  for (const raw of candidates) {
    const trimmed = String(raw ?? '').trim().replace(/\/+$/, '');
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // ignora URL inválida
    }
  }
  return 'https://fiorix.app';
}

function formatExpirationBrt(isoOrDate: Date | string): string {
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return '24 horas';
  return d.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildInstitutionalShell(params: {
  serventiaNome: string;
  badgeText: string;
  badgeBg: string;
  badgeColor: string;
  title: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote: string;
}): string {
  const ctaBlock =
    params.ctaLabel && params.ctaUrl
      ? `<div style="margin:24px 0;">
          <a href="${escapeHtml(params.ctaUrl)}" style="display:inline-block;padding:12px 24px;border-radius:10px;background:#4f46e5;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;">
            ${escapeHtml(params.ctaLabel)}
          </a>
        </div>
        <p style="margin:0 0 16px 0;font-size:12px;color:#64748b;word-break:break-all;">
          Se o botão não abrir, copie e cole este link no navegador:<br />
          <a href="${escapeHtml(params.ctaUrl)}" style="color:#4f46e5;">${escapeHtml(params.ctaUrl)}</a>
        </p>`
      : '';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.title)}</title>
</head>
<body style="margin:0;padding:24px;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
    <tr>
      <td style="padding:22px 24px;background:linear-gradient(135deg,#0f172a 0%,#312e81 100%);color:#ffffff;">
        <div style="font-size:18px;font-weight:800;letter-spacing:-0.3px;">FIORIX</div>
        <div style="font-size:12px;color:#c7d2fe;margin-top:2px;">${escapeHtml(params.serventiaNome)}</div>
        <div style="margin-top:12px;">
          <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${params.badgeBg};color:${params.badgeColor};font-size:11px;font-weight:700;">
            ${escapeHtml(params.badgeText)}
          </span>
        </div>
      </td>
    </tr>
    <tr>
      <td style="padding:26px 24px;">
        <h1 style="margin:0 0 12px 0;font-size:19px;font-weight:700;color:#0f172a;">${escapeHtml(params.title)}</h1>
        ${params.bodyHtml}
        ${ctaBlock}
        <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0 14px 0;" />
        <p style="margin:0;font-size:11px;color:#64748b;line-height:1.5;">
          ${escapeHtml(params.footerNote)}
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

async function dispatchTransactionalEmail(params: {
  tenantId: string;
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<EmailTransactionalResult> {
  const tenantAlertCfg = params.tenantId
    ? await getAlertConfig(params.tenantId).catch(() => null)
    : null;
  const tenantEmailCfg = tenantAlertCfg?.emailConfig;

  const tenantPrefersResend =
    tenantAlertCfg?.emailProvider === 'resend' ||
    Boolean(tenantEmailCfg?.resendApiKey?.trim());
  const tenantHasSmtp = Boolean(
    tenantEmailCfg?.host?.trim() &&
      tenantEmailCfg?.user?.trim() &&
      tenantEmailCfg?.pass?.trim(),
  );

  const resendKey = tenantPrefersResend
    ? tenantEmailCfg?.resendApiKey?.trim() || process.env.RESEND_API_KEY?.trim()
    : !tenantHasSmtp
      ? process.env.RESEND_API_KEY?.trim()
      : undefined;

  const fromEmail =
    tenantEmailCfg?.from?.trim() ||
    process.env.SMTP_FROM?.trim() ||
    tenantEmailCfg?.user?.trim() ||
    process.env.SMTP_USER?.trim() ||
    'acesso@fiorix.app';

  if (resendKey) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: `FIORIX Acesso <${fromEmail}>`,
          to: [params.to],
          subject: params.subject,
          html: params.html,
          text: params.text,
        }),
      });
      if (!res.ok) {
        const bodyErr = await res.text().catch(() => '');
        return {
          success: false,
          provider: 'resend',
          errorMessage: `Falha no envio via Resend (HTTP ${res.status}): ${bodyErr.slice(0, 160)}`,
        };
      }
      return { success: true, provider: 'resend', errorMessage: null };
    } catch (err) {
      return {
        success: false,
        provider: 'resend',
        errorMessage: err instanceof Error ? err.message : 'Erro ao conectar ao provedor Resend.',
      };
    }
  }

  const host = tenantEmailCfg?.host?.trim() || process.env.SMTP_HOST?.trim();
  const port = Number(tenantEmailCfg?.port || process.env.SMTP_PORT || 587);
  const user = tenantEmailCfg?.user?.trim() || process.env.SMTP_USER?.trim();
  const pass = tenantEmailCfg?.pass?.trim() || process.env.SMTP_PASS?.trim();
  const secure = tenantEmailCfg?.secure ?? port === 465;

  if (!host || !user || !pass) {
    return {
      success: false,
      provider: 'none',
      errorMessage:
        'Provedor SMTP/Resend não configurado na Central de Operações nem nas variáveis do servidor.',
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
      tls: {
        rejectUnauthorized: false,
      },
    });
    const info = await transporter.sendMail({
      from: `FIORIX Acesso <${fromEmail}>`,
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
    });
    const rejected = Array.isArray(info.rejected) ? info.rejected : [];
    const accepted = Array.isArray(info.accepted) ? info.accepted : [];
    if (rejected.length > 0 || (Array.isArray(info.accepted) && accepted.length === 0)) {
      return {
        success: false,
        provider: 'smtp',
        errorMessage: 'Destinatário rejeitado pelo servidor de e-mail.',
      };
    }
    return { success: true, provider: 'smtp', errorMessage: null };
  } catch (err) {
    return {
      success: false,
      provider: 'smtp',
      errorMessage: err instanceof Error ? err.message : 'Falha no envio SMTP.',
    };
  }
}

export async function enviarEmailConviteAtivacao(params: {
  tenantId: string;
  serventiaNome: string;
  destinatarioNome: string;
  destinatarioEmail: string;
  rawToken: string;
  exigeCpf: boolean;
  expiraEm: Date;
}): Promise<EmailTransactionalResult> {
  const baseUrl = getSafeBaseUrl();
  const activationUrl = `${baseUrl}/ativar-acesso?token=${encodeURIComponent(params.rawToken)}`;
  const validadeLabel = formatExpirationBrt(params.expiraEm);
  const nome = params.destinatarioNome.trim() || 'Colaborador';

  const subject = `FIORIX | Ative seu acesso — ${params.serventiaNome}`;
  const html = buildInstitutionalShell({
    serventiaNome: params.serventiaNome,
    badgeText: 'ATIVAÇÃO DE ACESSO',
    badgeBg: 'rgba(16,185,129,0.2)',
    badgeColor: '#a7f3d0',
    title: `Olá, ${nome}!`,
    bodyHtml: `
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
        Seu cadastro de acesso ao <strong>FIORIX</strong> na serventia <strong>${escapeHtml(params.serventiaNome)}</strong> está pronto para ativação.
      </p>
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
        Clique no botão abaixo para definir sua senha pessoal${params.exigeCpf ? ' (será solicitada a confirmação do seu CPF cadastrado para sua segurança)' : ''}.
      </p>
      <p style="margin:0;font-size:12px;color:#475569;">
        <strong>Validade deste link:</strong> até ${escapeHtml(validadeLabel)} (horário de Brasília) · uso único.
      </p>
    `,
    ctaLabel: 'Ativar meu acesso',
    ctaUrl: activationUrl,
    footerNote:
      'Se você não reconhece este convite ou não trabalha nesta serventia, ignore esta mensagem e não informe nenhum dado pessoal. Convites anteriores foram automaticamente invalidados.',
  });

  const text = [
    `Olá, ${nome}!`,
    '',
    `Seu acesso ao FIORIX (${params.serventiaNome}) está pronto para ativação.`,
    params.exigeCpf
      ? 'Ao abrir o link, confirme seu CPF cadastrado e defina sua senha pessoal.'
      : 'Ao abrir o link, defina sua senha pessoal.',
    '',
    `Ativar acesso: ${activationUrl}`,
    `Validade: até ${validadeLabel} (horário de Brasília) — uso único.`,
    '',
    'Se você não reconhece este convite, ignore esta mensagem.',
  ].join('\n');

  return dispatchTransactionalEmail({
    tenantId: params.tenantId,
    to: params.destinatarioEmail,
    subject,
    html,
    text,
  });
}

export async function enviarEmailConfirmacaoTrocaEmail(params: {
  tenantId: string;
  serventiaNome: string;
  destinatarioNome: string;
  novoEmail: string;
  emailAnterior: string;
  rawToken: string;
  exigeCpf: boolean;
  expiraEm: Date;
}): Promise<EmailTransactionalResult> {
  const baseUrl = getSafeBaseUrl();
  const confirmUrl = `${baseUrl}/confirmar-email?token=${encodeURIComponent(params.rawToken)}`;
  const validadeLabel = formatExpirationBrt(params.expiraEm);
  const nome = params.destinatarioNome.trim() || 'Colaborador';

  const subject = `FIORIX | Confirme seu novo e-mail de acesso — ${params.serventiaNome}`;
  const html = buildInstitutionalShell({
    serventiaNome: params.serventiaNome,
    badgeText: 'CONFIRMAÇÃO DE E-MAIL',
    badgeBg: 'rgba(99,102,241,0.25)',
    badgeColor: '#c7d2fe',
    title: 'Confirme a atualização do seu e-mail',
    bodyHtml: `
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
        Olá, <strong>${escapeHtml(nome)}</strong>. A administração da serventia <strong>${escapeHtml(params.serventiaNome)}</strong> autorizou a alteração do seu e-mail de acesso ao FIORIX para este endereço.
      </p>
      <p style="margin:0 0 12px 0;font-size:13px;line-height:1.6;color:#475569;">
        Ao confirmar${params.exigeCpf ? ' (mediante conferência do seu CPF)' : ''}, todas as sessões abertas serão encerradas por segurança e seu 2FA (TOTP) permanecerá preservado.
      </p>
      <p style="margin:0;font-size:12px;color:#475569;">
        <strong>Validade deste link:</strong> até ${escapeHtml(validadeLabel)} (horário de Brasília) · uso único.
      </p>
    `,
    ctaLabel: 'Confirmar novo e-mail',
    ctaUrl: confirmUrl,
    footerNote:
      'Se você não solicitou esta atualização, não clique no link e comunique imediatamente a administração do cartório.',
  });

  const text = [
    `Olá, ${nome}.`,
    '',
    `A administração da serventia ${params.serventiaNome} autorizou a alteração do seu e-mail de acesso ao FIORIX para este endereço.`,
    `Para concluir a alteração, acesse: ${confirmUrl}`,
    `Validade: até ${validadeLabel} (horário de Brasília) — uso único.`,
    '',
    'Por segurança, todas as sessões ativas serão encerradas e seu 2FA será mantido.',
    'Se você não reconhece esta solicitação, ignore este e-mail e avise a administração.',
  ].join('\n');

  return dispatchTransactionalEmail({
    tenantId: params.tenantId,
    to: params.novoEmail,
    subject,
    html,
    text,
  });
}

export async function enviarEmailAlertaSegurancaTrocaEmail(params: {
  tenantId: string;
  serventiaNome: string;
  destinatarioNome: string;
  emailAnterior: string;
  novoEmailMascarado: string;
  solicitanteNome: string;
  aprovadorNome: string;
}): Promise<EmailTransactionalResult> {
  const nome = params.destinatarioNome.trim() || 'Colaborador';
  const subject = `FIORIX | Alerta de segurança: alteração de e-mail autorizada`;
  const html = buildInstitutionalShell({
    serventiaNome: params.serventiaNome,
    badgeText: 'ALERTA DE SEGURANÇA',
    badgeBg: 'rgba(245,158,11,0.25)',
    badgeColor: '#fde68a',
    title: 'Alteração de e-mail em andamento',
    bodyHtml: `
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
        Olá, <strong>${escapeHtml(nome)}</strong>. Informamos que foi autorizada uma solicitação de alteração do e-mail da sua conta no <strong>FIORIX</strong> (${escapeHtml(params.serventiaNome)}).
      </p>
      <table width="100%" border="0" cellspacing="0" cellpadding="8" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;font-size:13px;color:#334155;margin-bottom:14px;">
        <tr><td width="40%" style="font-weight:600;border-bottom:1px solid #e2e8f0;">Novo e-mail:</td><td style="border-bottom:1px solid #e2e8f0;">${escapeHtml(params.novoEmailMascarado)}</td></tr>
        <tr><td style="font-weight:600;border-bottom:1px solid #e2e8f0;">Solicitado por:</td><td style="border-bottom:1px solid #e2e8f0;">${escapeHtml(params.solicitanteNome)}</td></tr>
        <tr><td style="font-weight:600;">Autorizado por:</td><td>${escapeHtml(params.aprovadorNome)}</td></tr>
      </table>
      <p style="margin:0;font-size:13px;line-height:1.6;color:#92400e;">
        Caso você <strong>não reconheça</strong> esta solicitação, procure imediatamente a administração do cartório para cancelar o link de confirmação.
      </p>
    `,
    footerNote:
      'A alteração somente será efetivada após a confirmação no novo endereço. Ao concluir, suas sessões abertas serão encerradas e o 2FA será preservado.',
  });

  const text = [
    `Olá, ${nome}.`,
    '',
    `Foi autorizada uma solicitação de alteração do e-mail da sua conta no FIORIX (${params.serventiaNome}).`,
    `Novo e-mail: ${params.novoEmailMascarado}`,
    `Solicitado por: ${params.solicitanteNome}`,
    `Autorizado por: ${params.aprovadorNome}`,
    '',
    'Se você não reconhece esta solicitação, avise imediatamente a administração do cartório.',
  ].join('\n');

  return dispatchTransactionalEmail({
    tenantId: params.tenantId,
    to: params.emailAnterior,
    subject,
    html,
    text,
  });
}

export async function enviarEmailRecuperacaoSenha(params: {
  tenantId: string;
  serventiaNome: string;
  destinatarioNome: string;
  destinatarioEmail: string;
  rawToken: string;
  exigeCpf: boolean;
  expiraEm: Date;
  solicitadoPorNome: string;
}): Promise<EmailTransactionalResult> {
  const baseUrl = getSafeBaseUrl();
  const resetUrl = `${baseUrl}/recuperar-senha?token=${encodeURIComponent(params.rawToken)}`;
  const validadeLabel = formatExpirationBrt(params.expiraEm);
  const nome = params.destinatarioNome.trim() || 'Colaborador';

  const subject = `FIORIX | Redefinição de senha — ${params.serventiaNome}`;
  const html = buildInstitutionalShell({
    serventiaNome: params.serventiaNome,
    badgeText: 'RECUPERAÇÃO DE SENHA',
    badgeBg: 'rgba(99,102,241,0.25)',
    badgeColor: '#c7d2fe',
    title: `Redefina sua senha, ${nome}`,
    bodyHtml: `
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
        O setor autorizado (${escapeHtml(params.solicitadoPorNome)}) enviou um link de redefinição de senha para o seu acesso ao <strong>FIORIX</strong> (${escapeHtml(params.serventiaNome)}).
      </p>
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
        Clique no botão abaixo para cadastrar uma nova senha pessoal${params.exigeCpf ? ' (mediante confirmação do seu CPF cadastrado)' : ''}. Por segurança, todas as sessões abertas serão encerradas e seu 2FA (TOTP) permanecerá preservado.
      </p>
      <p style="margin:0;font-size:12px;color:#475569;">
        <strong>Validade deste link:</strong> até ${escapeHtml(validadeLabel)} (horário de Brasília) · uso único.
      </p>
    `,
    ctaLabel: 'Redefinir minha senha',
    ctaUrl: resetUrl,
    footerNote:
      'Nenhuma senha é enviada por e-mail. Se você não solicitou a recuperação de senha, ignore esta mensagem e comunique imediatamente o RH ou a administração da serventia.',
  });

  const text = [
    `Olá, ${nome}!`,
    '',
    `Foi enviado um link para redefinição da sua senha no FIORIX (${params.serventiaNome}) por ${params.solicitadoPorNome}.`,
    params.exigeCpf
      ? 'Ao abrir o link, confirme seu CPF cadastrado e defina uma nova senha pessoal.'
      : 'Ao abrir o link, defina uma nova senha pessoal.',
    '',
    `Redefinir senha: ${resetUrl}`,
    `Validade: até ${validadeLabel} (horário de Brasília) — uso único.`,
    '',
    'Por segurança, todas as sessões abertas serão encerradas e seu 2FA (TOTP) será preservado.',
    'Se você não solicitou esta redefinição, ignore esta mensagem e avise o RH ou a administração.',
  ].join('\n');

  return dispatchTransactionalEmail({
    tenantId: params.tenantId,
    to: params.destinatarioEmail,
    subject,
    html,
    text,
  });
}

export async function enviarEmailAvisoStatusAcesso(params: {
  tenantId: string;
  serventiaNome: string;
  destinatarioNome: string;
  destinatarioEmail: string;
  acao: 'SUSPENDER' | 'REVOGAR' | 'RESTABELECER';
}): Promise<EmailTransactionalResult> {
  const nome = params.destinatarioNome.trim() || 'Colaborador';

  const meta =
    params.acao === 'SUSPENDER'
      ? {
          subject: `FIORIX | Aviso de suspensão temporária de acesso — ${params.serventiaNome}`,
          badgeText: 'ACESSO SUSPENSO',
          badgeBg: 'rgba(245,158,11,0.25)',
          badgeColor: '#fde68a',
          title: 'Seu acesso ao FIORIX foi suspenso temporariamente',
          body: `Informamos que seu acesso ao <strong>FIORIX</strong> na serventia <strong>${escapeHtml(params.serventiaNome)}</strong> foi temporariamente suspenso pela equipe autorizada. Eventuais sessões abertas foram encerradas por segurança.`,
          textLine: `Seu acesso ao FIORIX (${params.serventiaNome}) foi suspenso temporariamente.`,
        }
      : params.acao === 'REVOGAR'
        ? {
            subject: `FIORIX | Aviso de revogação de acesso — ${params.serventiaNome}`,
            badgeText: 'ACESSO REVOGADO',
            badgeBg: 'rgba(244,63,94,0.25)',
            badgeColor: '#fecdd3',
            title: 'Seu acesso ao FIORIX foi revogado',
            body: `Informamos que seu acesso ao <strong>FIORIX</strong> na serventia <strong>${escapeHtml(params.serventiaNome)}</strong> foi revogado pela equipe autorizada. Todas as sessões ativas e links pendentes foram encerrados por segurança.`,
            textLine: `Seu acesso ao FIORIX (${params.serventiaNome}) foi revogado.`,
          }
        : {
            subject: `FIORIX | Acesso restabelecido — ${params.serventiaNome}`,
            badgeText: 'ACESSO RESTABELECIDO',
            badgeBg: 'rgba(16,185,129,0.2)',
            badgeColor: '#a7f3d0',
            title: 'Seu acesso ao FIORIX foi restabelecido',
            body: `Informamos que seu acesso ao <strong>FIORIX</strong> na serventia <strong>${escapeHtml(params.serventiaNome)}</strong> foi restabelecido pela equipe autorizada. Caso ainda não tenha ativado sua senha ou precise redefini-la, procure o RH.`,
            textLine: `Seu acesso ao FIORIX (${params.serventiaNome}) foi restabelecido.`,
          };

  const html = buildInstitutionalShell({
    serventiaNome: params.serventiaNome,
    badgeText: meta.badgeText,
    badgeBg: meta.badgeBg,
    badgeColor: meta.badgeColor,
    title: meta.title,
    bodyHtml: `
      <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#334155;">
        Olá, <strong>${escapeHtml(nome)}</strong>.
      </p>
      <p style="margin:0;font-size:14px;line-height:1.6;color:#334155;">
        ${meta.body}
      </p>
    `,
    footerNote:
      'Em caso de dúvida, entre em contato com o setor de Recursos Humanos ou a administração da serventia.',
  });

  const text = [
    `Olá, ${nome}.`,
    '',
    meta.textLine,
    '',
    'Em caso de dúvida, procure o RH ou a administração da serventia.',
  ].join('\n');

  return dispatchTransactionalEmail({
    tenantId: params.tenantId,
    to: params.destinatarioEmail,
    subject: meta.subject,
    html,
    text,
  });
}
