import nodemailer from 'nodemailer';
import { getAlertConfig } from '@/lib/alerts/alert-storage';

export interface EmailTransactionalResult {
  success: boolean;
  provider: 'resend' | 'smtp' | 'none';
  errorMessage: string | null;
}

const EMAIL_FONT = "'Segoe UI', Tahoma, Arial, Helvetica, sans-serif";
const CANONICAL_APP_URL = 'https://fiorix.app';

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function resolverBaseUrlEmailTransacional(
  env: Record<string, string | undefined> = process.env,
): string {
  const isPreview = String(env.VERCEL_ENV ?? '').trim().toLowerCase() === 'preview';
  const candidates = [
    env.FIORIX_PUBLIC_APP_URL,
    env.NEXT_PUBLIC_APP_URL,
    env.AUTH_URL,
    env.NEXTAUTH_URL,
  ];
  for (const raw of candidates) {
    const trimmed = String(raw ?? '').trim().replace(/\/+$/, '');
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        continue;
      }
      if (parsed.hostname.toLowerCase().endsWith('.vercel.app') && !isPreview) {
        continue;
      }
      return parsed.origin;
    } catch {
      // ignora URL inválida
    }
  }
  return CANONICAL_APP_URL;
}

function getSafeBaseUrl(): string {
  return resolverBaseUrlEmailTransacional(process.env);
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

function buildInfoCardRow(params: {
  label: string;
  valueHtml: string;
  isLast?: boolean;
}): string {
  const borderStyle = params.isLast ? '' : 'border-bottom:1px solid #e2e8f0;';
  return `<tr>
    <td width="38%" valign="top" style="padding:10px 14px;${borderStyle}font-family:${EMAIL_FONT};font-size:12.5px;font-weight:700;color:#475569;line-height:1.45;">
      ${escapeHtml(params.label)}
    </td>
    <td width="62%" valign="top" style="padding:10px 14px;${borderStyle}font-family:${EMAIL_FONT};font-size:13px;color:#0f172a;line-height:1.45;word-break:break-word;">
      ${params.valueHtml}
    </td>
  </tr>`;
}

function buildSecurityStepRow(params: {
  accentColor: string;
  title: string;
  descriptionHtml: string;
  isLast?: boolean;
}): string {
  const spacingBottom = params.isLast ? '0' : '12px';
  return `<tr>
    <td style="padding:0 0 ${spacingBottom} 0;font-family:${EMAIL_FONT};">
      <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
        <tr>
          <td width="4" bgcolor="${params.accentColor}" style="width:4px;background-color:${params.accentColor};font-size:1px;line-height:1px;">&nbsp;</td>
          <td style="padding:2px 0 2px 12px;font-family:${EMAIL_FONT};">
            <div style="font-family:${EMAIL_FONT};font-size:13px;font-weight:700;color:#0f172a;line-height:1.4;margin-bottom:2px;">
              ${escapeHtml(params.title)}
            </div>
            <div style="font-family:${EMAIL_FONT};font-size:12.5px;color:#475569;line-height:1.5;">
              ${params.descriptionHtml}
            </div>
          </td>
        </tr>
      </table>
    </td>
  </tr>`;
}

function buildCtaBlock(ctaLabel: string, ctaUrl: string): {
  buttonHtml: string;
  fallbackCardHtml: string;
} {
  const safeLabel = escapeHtml(ctaLabel);
  const safeUrl = escapeHtml(ctaUrl);

  const buttonHtml = `<table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="margin:24px 0 22px 0;">
    <tr>
      <td align="left" style="font-family:${EMAIL_FONT};">
        <!--[if mso]>
        <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${safeUrl}" style="height:46px;v-text-anchor:middle;width:260px;" arcsize="20%" strokecolor="#4338ca" fillcolor="#4f46e5">
          <w:anchorlock/>
          <center style="color:#ffffff;font-family:'Segoe UI',Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;">${safeLabel}</center>
        </v:roundrect>
        <![endif]-->
        <!--[if !mso]><!-->
        <table role="presentation" border="0" cellspacing="0" cellpadding="0">
          <tr>
            <td align="center" bgcolor="#4f46e5" style="background-color:#4f46e5;border:1px solid #4338ca;border-radius:10px;font-family:${EMAIL_FONT};">
              <a href="${safeUrl}" target="_blank" style="display:inline-block;padding:13px 32px;font-family:${EMAIL_FONT};font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;mso-line-height-rule:exactly;line-height:20px;">
                ${safeLabel}
              </a>
            </td>
          </tr>
        </table>
        <!--<![endif]-->
      </td>
    </tr>
  </table>`;

  const fallbackCardHtml = `<table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#f8fafc" style="margin:20px 0 0 0;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
    <tr>
      <td style="padding:12px 16px;font-family:${EMAIL_FONT};font-size:12px;color:#475569;line-height:1.55;word-break:break-all;">
        <span style="font-family:${EMAIL_FONT};font-weight:700;color:#334155;">Botão não abriu?</span> Copie e cole o endereço abaixo no seu navegador:<br />
        <a href="${safeUrl}" target="_blank" style="font-family:${EMAIL_FONT};color:#4338ca;text-decoration:underline;word-break:break-all;">${safeUrl}</a>
      </td>
    </tr>
  </table>`;

  return { buttonHtml, fallbackCardHtml };
}

function buildInstitutionalShell(params: {
  serventiaNome: string;
  preheader?: string;
  badgeText: string;
  badgeBg: string;
  badgeBorder: string;
  badgeColor: string;
  title: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  afterCtaHtml?: string;
  footerNote: string;
}): string {
  const cta =
    params.ctaLabel && params.ctaUrl
      ? buildCtaBlock(params.ctaLabel, params.ctaUrl)
      : null;

  const preheaderBlock = params.preheader
    ? `<div style="display:none;font-size:1px;color:#eef2f7;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;mso-hide:all;">${escapeHtml(params.preheader)}&#847; &#847; &#847; &#847; &#847; &#847;</div>`
    : '';

  return `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" lang="pt-BR">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="x-apple-disable-message-reformatting" />
  <title>${escapeHtml(params.title)}</title>
  <!--[if mso]>
  <xml>
    <o:OfficeDocumentSettings>
      <o:AllowPNG/>
      <o:PixelsPerInch>96</o:PixelsPerInch>
    </o:OfficeDocumentSettings>
  </xml>
  <style type="text/css">
    body, table, td, p, a, span, div, h1, h2, h3 {
      font-family: 'Segoe UI', Tahoma, Arial, Helvetica, sans-serif !important;
    }
    table { border-collapse: collapse; mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
  </style>
  <![endif]-->
</head>
<body style="margin:0;padding:0;background-color:#eef2f7;font-family:${EMAIL_FONT};color:#0f172a;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  ${preheaderBlock}
  <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#eef2f7" style="background-color:#eef2f7;width:100%;">
    <tr>
      <td align="center" style="padding:28px 14px;font-family:${EMAIL_FONT};">
        <!--[if mso]>
        <table role="presentation" width="600" align="center" border="0" cellspacing="0" cellpadding="0">
          <tr>
            <td>
        <![endif]-->
        <table role="presentation" width="100%" align="center" border="0" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="max-width:600px;width:100%;margin:0 auto;background-color:#ffffff;border:1px solid #cbd5e1;border-radius:14px;overflow:hidden;">
          <tr>
            <td height="5" bgcolor="#4f46e5" style="height:5px;background-color:#4f46e5;font-size:1px;line-height:1px;">&nbsp;</td>
          </tr>
          <tr>
            <td bgcolor="#0f172a" style="background-color:#0f172a;padding:24px 28px;font-family:${EMAIL_FONT};">
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="font-family:${EMAIL_FONT};vertical-align:middle;">
                    <span style="font-family:${EMAIL_FONT};font-size:22px;font-weight:800;color:#ffffff;letter-spacing:0.3px;">FIORIX</span>
                    <span style="font-family:${EMAIL_FONT};font-size:14px;color:#475569;padding:0 8px;">|</span>
                    <span style="font-family:${EMAIL_FONT};font-size:10.5px;font-weight:700;color:#94a3b8;letter-spacing:1px;text-transform:uppercase;">GESTÃO DE QUALIDADE</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding-top:6px;font-family:${EMAIL_FONT};font-size:13px;font-weight:600;color:#e2e8f0;line-height:1.4;">
                    ${escapeHtml(params.serventiaNome)}
                  </td>
                </tr>
                <tr>
                  <td style="padding-top:14px;font-family:${EMAIL_FONT};">
                    <table role="presentation" border="0" cellspacing="0" cellpadding="0">
                      <tr>
                        <td bgcolor="${params.badgeBg}" style="background-color:${params.badgeBg};border:1px solid ${params.badgeBorder};border-radius:999px;padding:4px 12px;font-family:${EMAIL_FONT};font-size:10.5px;font-weight:700;color:${params.badgeColor};letter-spacing:0.6px;text-transform:uppercase;">
                          ${escapeHtml(params.badgeText)}
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td bgcolor="#ffffff" style="background-color:#ffffff;padding:28px 28px 24px 28px;font-family:${EMAIL_FONT};color:#0f172a;">
              <h1 style="margin:0 0 14px 0;font-family:${EMAIL_FONT};font-size:21px;font-weight:800;color:#0f172a;line-height:1.3;">
                ${escapeHtml(params.title)}
              </h1>
              ${params.bodyHtml}
              ${cta ? cta.buttonHtml : ''}
              ${params.afterCtaHtml ?? ''}
              ${cta ? cta.fallbackCardHtml : ''}
            </td>
          </tr>
          <tr>
            <td bgcolor="#f8fafc" style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:18px 28px;font-family:${EMAIL_FONT};">
              <p style="margin:0 0 4px 0;font-family:${EMAIL_FONT};font-size:12.5px;font-weight:600;color:#334155;line-height:1.5;">
                Em caso de dúvida, procure o setor de Recursos Humanos ou a equipe de TI.
              </p>
              <p style="margin:0;font-family:${EMAIL_FONT};font-size:12px;color:#475569;line-height:1.5;">
                Recursos Humanos &middot; ${escapeHtml(params.serventiaNome)}
              </p>
              <p style="margin:12px 0 0 0;padding-top:10px;border-top:1px solid #e2e8f0;font-family:${EMAIL_FONT};font-size:11px;color:#64748b;line-height:1.5;">
                ${escapeHtml(params.footerNote)}
              </p>
            </td>
          </tr>
        </table>
        <!--[if mso]>
            </td>
          </tr>
        </table>
        <![endif]-->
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

export function renderEmailConviteAtivacaoHtml(params: {
  serventiaNome: string;
  destinatarioNome: string;
  destinatarioEmail: string;
  baseUrl: string;
  activationUrl: string;
  exigeCpf: boolean;
  validadeLabel: string;
}): string {
  const nome = params.destinatarioNome.trim() || 'Colaborador';
  const safeBaseUrl = escapeHtml(params.baseUrl);
  const safeEmail = escapeHtml(params.destinatarioEmail);
  const safeValidade = escapeHtml(params.validadeLabel);

  const bodyHtml = `
    <p style="margin:0 0 18px 0;font-family:${EMAIL_FONT};font-size:14.5px;line-height:1.65;color:#334155;">
      A serventia <strong style="color:#0f172a;">${escapeHtml(params.serventiaNome)}</strong> disponibilizou o seu acesso oficial ao <strong style="color:#0f172a;">FIORIX</strong> para consulta de comunicados internos, documentos e recursos da equipe.
    </p>
    <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#f8fafc" style="background-color:#f8fafc;border:1px solid #cbd5e1;border-left:4px solid #4f46e5;border-radius:10px;">
      <tr>
        <td style="padding:12px 14px 6px 14px;border-bottom:1px solid #e2e8f0;font-family:${EMAIL_FONT};font-size:11px;font-weight:800;color:#4338ca;letter-spacing:0.8px;text-transform:uppercase;">
          DADOS DO SEU ACESSO
        </td>
      </tr>
      <tr>
        <td style="padding:0;">
          <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
            ${buildInfoCardRow({
              label: 'Login (e-mail)',
              valueHtml: `<strong style="color:#0f172a;font-family:${EMAIL_FONT};">${safeEmail}</strong>`,
            })}
            ${buildInfoCardRow({
              label: 'Portal oficial',
              valueHtml: `<a href="${safeBaseUrl}" target="_blank" style="color:#4338ca;font-weight:700;text-decoration:none;font-family:${EMAIL_FONT};">${safeBaseUrl}</a>`,
            })}
            ${buildInfoCardRow({
              label: 'Validade do link',
              valueHtml: `até <strong style="color:#0f172a;font-family:${EMAIL_FONT};">${safeValidade}</strong> (horário de Brasília) &middot; uso único`,
              isLast: true,
            })}
          </table>
        </td>
      </tr>
    </table>
  `;

  const afterCtaHtml = `
    <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="background-color:#ffffff;border:1px solid #e2e8f0;border-radius:10px;">
      <tr>
        <td style="padding:14px 16px 10px 16px;border-bottom:1px solid #f1f5f9;font-family:${EMAIL_FONT};font-size:11px;font-weight:800;color:#0f172a;letter-spacing:0.8px;text-transform:uppercase;">
          COMO FUNCIONA A ATIVAÇÃO
        </td>
      </tr>
      <tr>
        <td style="padding:14px 16px;">
          <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
            ${buildSecurityStepRow({
              accentColor: '#0d9488',
              title: '1. Seguro e individual',
              descriptionHtml: `Link exclusivo de uso único para o seu e-mail institucional${
                params.exigeCpf ? ', com confirmação do seu CPF cadastrado' : ''
              }.`,
            })}
            ${buildSecurityStepRow({
              accentColor: '#4f46e5',
              title: '2. Senha pessoal criada por você',
              descriptionHtml:
                'Defina sua própria senha no primeiro acesso (mínimo de 8 caracteres com letras e números). <em>Nenhuma senha é enviada por e-mail.</em>',
            })}
            ${buildSecurityStepRow({
              accentColor: '#0f766e',
              title: '3. Prazo de ativação (24 horas)',
              descriptionHtml:
                'Para reduzir a exposição, este link expira em 24 horas. Se expirar, solicite um novo convite ao RH.',
              isLast: true,
            })}
          </table>
        </td>
      </tr>
    </table>
  `;

  return buildInstitutionalShell({
    serventiaNome: params.serventiaNome,
    preheader: `Seu acesso oficial ao FIORIX (${params.serventiaNome}) está pronto. Link individual válido por 24 horas.`,
    badgeText: 'PRIMEIRO ACESSO · ATIVAÇÃO',
    badgeBg: '#064e3b',
    badgeBorder: '#10b981',
    badgeColor: '#d1fae5',
    title: `Olá, ${nome}!`,
    bodyHtml,
    ctaLabel: 'Ativar meu acesso',
    ctaUrl: params.activationUrl,
    afterCtaHtml,
    footerNote:
      'Se você não reconhece este convite ou não integra a equipe desta serventia, ignore esta mensagem e não informe nenhum dado pessoal. Eventuais convites anteriores foram automaticamente invalidados.',
  });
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
  const html = renderEmailConviteAtivacaoHtml({
    serventiaNome: params.serventiaNome,
    destinatarioNome: nome,
    destinatarioEmail: params.destinatarioEmail,
    baseUrl,
    activationUrl,
    exigeCpf: params.exigeCpf,
    validadeLabel,
  });

  const text = [
    `FIORIX — ${params.serventiaNome}`,
    '',
    `Olá, ${nome}!`,
    '',
    `A serventia ${params.serventiaNome} disponibilizou o seu acesso oficial ao FIORIX para consulta de comunicados internos, documentos e recursos da equipe.`,
    '',
    'DADOS DO SEU ACESSO',
    `- Login (e-mail): ${params.destinatarioEmail}`,
    `- Portal oficial: ${baseUrl}`,
    `- Validade do link: até ${validadeLabel} (horário de Brasília) — uso único`,
    '',
    `Ativar meu acesso: ${activationUrl}`,
    '',
    'COMO FUNCIONA A ATIVAÇÃO',
    `1. Seguro e individual: link exclusivo de uso único${params.exigeCpf ? ', com confirmação do seu CPF cadastrado' : ''}.`,
    '2. Senha pessoal criada por você: mínimo de 8 caracteres com letras e números. Nenhuma senha é enviada por e-mail.',
    '3. Prazo de ativação: válido por 24 horas. Se expirar, solicite um novo convite ao RH.',
    '',
    'Em caso de dúvida, procure o setor de Recursos Humanos ou a equipe de TI.',
    `Recursos Humanos · ${params.serventiaNome}`,
    '',
    'Se você não reconhece este convite, ignore esta mensagem. Convites anteriores foram automaticamente invalidados.',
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
    preheader: `Confirme a atualização do seu e-mail de acesso ao FIORIX (${params.serventiaNome}).`,
    badgeText: 'CONFIRMAÇÃO DE E-MAIL',
    badgeBg: '#312e81',
    badgeBorder: '#818cf8',
    badgeColor: '#e0e7ff',
    title: 'Confirme a atualização do seu e-mail',
    bodyHtml: `
      <p style="margin:0 0 18px 0;font-family:${EMAIL_FONT};font-size:14.5px;line-height:1.65;color:#334155;">
        Olá, <strong style="color:#0f172a;">${escapeHtml(nome)}</strong>. A administração da serventia <strong style="color:#0f172a;">${escapeHtml(params.serventiaNome)}</strong> autorizou a alteração do seu e-mail de acesso ao FIORIX para este endereço.
      </p>
      <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#f8fafc" style="background-color:#f8fafc;border:1px solid #cbd5e1;border-left:4px solid #4f46e5;border-radius:10px;">
        <tr>
          <td style="padding:12px 14px 6px 14px;border-bottom:1px solid #e2e8f0;font-family:${EMAIL_FONT};font-size:11px;font-weight:800;color:#4338ca;letter-spacing:0.8px;text-transform:uppercase;">
            RESUMO DA ALTERAÇÃO
          </td>
        </tr>
        <tr>
          <td style="padding:0;">
            <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
              ${buildInfoCardRow({
                label: 'Novo e-mail',
                valueHtml: `<strong style="color:#0f172a;font-family:${EMAIL_FONT};">${escapeHtml(params.novoEmail)}</strong>`,
              })}
              ${buildInfoCardRow({
                label: 'Validade do link',
                valueHtml: `até <strong style="color:#0f172a;font-family:${EMAIL_FONT};">${escapeHtml(validadeLabel)}</strong> (horário de Brasília) &middot; uso único`,
              })}
              ${buildInfoCardRow({
                label: 'Segurança da conta',
                valueHtml: `Sessões abertas serão encerradas e seu 2FA (TOTP) permanecerá preservado${
                  params.exigeCpf ? ' (com conferência do CPF)' : ''
                }.`,
                isLast: true,
              })}
            </table>
          </td>
        </tr>
      </table>
    `,
    ctaLabel: 'Confirmar novo e-mail',
    ctaUrl: confirmUrl,
    footerNote:
      'Se você não solicitou esta atualização, não clique no link e comunique imediatamente a administração do cartório.',
  });

  const text = [
    `Olá, ${nome}.`,
    '',
    `A administração da serventia ${params.serventiaNome} autorizou a alteração do seu e-mail de acesso ao FIORIX para este endereço (${params.novoEmail}).`,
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
    preheader: 'Uma alteração de e-mail da sua conta FIORIX foi autorizada pela administração.',
    badgeText: 'ALERTA DE SEGURANÇA',
    badgeBg: '#78350f',
    badgeBorder: '#f59e0b',
    badgeColor: '#fef3c7',
    title: 'Alteração de e-mail em andamento',
    bodyHtml: `
      <p style="margin:0 0 18px 0;font-family:${EMAIL_FONT};font-size:14.5px;line-height:1.65;color:#334155;">
        Olá, <strong style="color:#0f172a;">${escapeHtml(nome)}</strong>. Informamos que foi autorizada uma solicitação de alteração do e-mail da sua conta no <strong style="color:#0f172a;">FIORIX</strong> (${escapeHtml(params.serventiaNome)}).
      </p>
      <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#f8fafc" style="background-color:#f8fafc;border:1px solid #cbd5e1;border-left:4px solid #d97706;border-radius:10px;margin-bottom:16px;">
        <tr>
          <td style="padding:12px 14px 6px 14px;border-bottom:1px solid #e2e8f0;font-family:${EMAIL_FONT};font-size:11px;font-weight:800;color:#b45309;letter-spacing:0.8px;text-transform:uppercase;">
            DETALHES DA SOLICITAÇÃO
          </td>
        </tr>
        <tr>
          <td style="padding:0;">
            <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
              ${buildInfoCardRow({
                label: 'Novo e-mail',
                valueHtml: `<strong style="color:#0f172a;font-family:${EMAIL_FONT};">${escapeHtml(params.novoEmailMascarado)}</strong>`,
              })}
              ${buildInfoCardRow({
                label: 'Solicitado por',
                valueHtml: escapeHtml(params.solicitanteNome),
              })}
              ${buildInfoCardRow({
                label: 'Autorizado por',
                valueHtml: escapeHtml(params.aprovadorNome),
                isLast: true,
              })}
            </table>
          </td>
        </tr>
      </table>
      <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#fffbeb" style="background-color:#fffbeb;border:1px solid #fcd34d;border-left:4px solid #d97706;border-radius:8px;">
        <tr>
          <td style="padding:12px 16px;font-family:${EMAIL_FONT};font-size:13px;line-height:1.55;color:#92400e;">
            Caso você <strong>não reconheça</strong> esta solicitação, procure imediatamente a administração do cartório para cancelar o link de confirmação.
          </td>
        </tr>
      </table>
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
    preheader: `Link individual para redefinição de senha no FIORIX (${params.serventiaNome}).`,
    badgeText: 'RECUPERAÇÃO DE SENHA',
    badgeBg: '#312e81',
    badgeBorder: '#818cf8',
    badgeColor: '#e0e7ff',
    title: `Redefina sua senha, ${nome}`,
    bodyHtml: `
      <p style="margin:0 0 18px 0;font-family:${EMAIL_FONT};font-size:14.5px;line-height:1.65;color:#334155;">
        A equipe autorizada enviou um link seguro para redefinição de senha do seu acesso ao <strong style="color:#0f172a;">FIORIX</strong> (${escapeHtml(params.serventiaNome)}).
      </p>
      <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="#f8fafc" style="background-color:#f8fafc;border:1px solid #cbd5e1;border-left:4px solid #4f46e5;border-radius:10px;">
        <tr>
          <td style="padding:12px 14px 6px 14px;border-bottom:1px solid #e2e8f0;font-family:${EMAIL_FONT};font-size:11px;font-weight:800;color:#4338ca;letter-spacing:0.8px;text-transform:uppercase;">
            DADOS DA RECUPERAÇÃO
          </td>
        </tr>
        <tr>
          <td style="padding:0;">
            <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0">
              ${buildInfoCardRow({
                label: 'Login (e-mail)',
                valueHtml: `<strong style="color:#0f172a;font-family:${EMAIL_FONT};">${escapeHtml(params.destinatarioEmail)}</strong>`,
              })}
              ${buildInfoCardRow({
                label: 'Solicitado por',
                valueHtml: escapeHtml(params.solicitadoPorNome),
              })}
              ${buildInfoCardRow({
                label: 'Validade do link',
                valueHtml: `até <strong style="color:#0f172a;font-family:${EMAIL_FONT};">${escapeHtml(validadeLabel)}</strong> (horário de Brasília) &middot; uso único`,
              })}
              ${buildInfoCardRow({
                label: 'Segurança da conta',
                valueHtml: `Sessões abertas serão encerradas e seu 2FA (TOTP) será mantido${
                  params.exigeCpf ? ' (com confirmação do CPF)' : ''
                }.`,
                isLast: true,
              })}
            </table>
          </td>
        </tr>
      </table>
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
          badgeBg: '#78350f',
          badgeBorder: '#f59e0b',
          badgeColor: '#fef3c7',
          cardBg: '#fffbeb',
          cardBorder: '#fcd34d',
          cardAccent: '#d97706',
          cardText: '#92400e',
          title: 'Seu acesso ao FIORIX foi suspenso temporariamente',
          body: `Informamos que seu acesso ao <strong>FIORIX</strong> na serventia <strong>${escapeHtml(params.serventiaNome)}</strong> foi temporariamente suspenso pela equipe autorizada. Eventuais sessões abertas foram encerradas por segurança.`,
          textLine: `Seu acesso ao FIORIX (${params.serventiaNome}) foi suspenso temporariamente.`,
        }
      : params.acao === 'REVOGAR'
        ? {
            subject: `FIORIX | Aviso de revogação de acesso — ${params.serventiaNome}`,
            badgeText: 'ACESSO REVOGADO',
            badgeBg: '#881337',
            badgeBorder: '#fb7185',
            badgeColor: '#ffe4e6',
            cardBg: '#fff1f2',
            cardBorder: '#fda4af',
            cardAccent: '#e11d48',
            cardText: '#9f1239',
            title: 'Seu acesso ao FIORIX foi revogado',
            body: `Informamos que seu acesso ao <strong>FIORIX</strong> na serventia <strong>${escapeHtml(params.serventiaNome)}</strong> foi revogado pela equipe autorizada. Todas as sessões ativas e links pendentes foram encerrados por segurança.`,
            textLine: `Seu acesso ao FIORIX (${params.serventiaNome}) foi revogado.`,
          }
        : {
            subject: `FIORIX | Acesso restabelecido — ${params.serventiaNome}`,
            badgeText: 'ACESSO RESTABELECIDO',
            badgeBg: '#064e3b',
            badgeBorder: '#10b981',
            badgeColor: '#d1fae5',
            cardBg: '#ecfdf5',
            cardBorder: '#6ee7b7',
            cardAccent: '#059669',
            cardText: '#065f46',
            title: 'Seu acesso ao FIORIX foi restabelecido',
            body: `Informamos que seu acesso ao <strong>FIORIX</strong> na serventia <strong>${escapeHtml(params.serventiaNome)}</strong> foi restabelecido pela equipe autorizada. Caso ainda não tenha ativado sua senha ou precise redefini-la, procure o RH.`,
            textLine: `Seu acesso ao FIORIX (${params.serventiaNome}) foi restabelecido.`,
          };

  const html = buildInstitutionalShell({
    serventiaNome: params.serventiaNome,
    preheader: meta.textLine,
    badgeText: meta.badgeText,
    badgeBg: meta.badgeBg,
    badgeBorder: meta.badgeBorder,
    badgeColor: meta.badgeColor,
    title: meta.title,
    bodyHtml: `
      <p style="margin:0 0 16px 0;font-family:${EMAIL_FONT};font-size:14.5px;line-height:1.65;color:#334155;">
        Olá, <strong style="color:#0f172a;">${escapeHtml(nome)}</strong>.
      </p>
      <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" bgcolor="${meta.cardBg}" style="background-color:${meta.cardBg};border:1px solid ${meta.cardBorder};border-left:4px solid ${meta.cardAccent};border-radius:10px;">
        <tr>
          <td style="padding:14px 16px;font-family:${EMAIL_FONT};font-size:14px;line-height:1.6;color:${meta.cardText};">
            ${meta.body}
          </td>
        </tr>
      </table>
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
