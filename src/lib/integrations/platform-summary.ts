export type PlatformIntegrationStatus =
  | 'CONNECTED'
  | 'ATTENTION'
  | 'DISCONNECTED'
  | 'UNCONFIGURED';

export interface PlatformIntegrationsSummaryDTO {
  connector: {
    status: PlatformIntegrationStatus;
    onlineCount: number;
    totalNodes: number;
    activeVersion: string | null;
    lastSeenAt: string | null;
  };
  email: {
    status: PlatformIntegrationStatus;
    provider: 'Resend' | 'SMTP' | null;
    senderLabel: string | null;
    source: 'CENTRAL_OPERACOES' | 'SERVIDOR' | null;
  };
  whatsapp: {
    status: PlatformIntegrationStatus;
    provider: 'Evolution API' | 'Z-API' | 'CallMeBot' | null;
    recipientsCount: number;
  };
}

export interface PlatformSummaryConnectorRow {
  id: string;
  version: string | null;
  lastSeenAt: Date | string | null;
}

export interface PlatformSummaryAlertConfig {
  emailEnabled?: boolean;
  emailProvider?: 'smtp' | 'resend';
  emailConfig?: {
    host?: string;
    user?: string;
    pass?: string;
    from?: string;
    resendApiKey?: string;
  };
  whatsappEnabled?: boolean;
  whatsappProvider?: 'callmebot' | 'evolution' | 'zapi';
  whatsappPhone?: string;
  whatsappConfig?: {
    apikey?: string;
    instanceUrl?: string;
    token?: string;
    chatId?: string;
    phones?: Array<{ phone: string; apikey: string; label?: string }>;
  };
}

const CONNECTOR_ONLINE_WINDOW_MS = 5 * 60 * 1000;

function normalizeVersionTag(raw: string | null | undefined): string | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  const clean = trimmed.replace(/^[vV]+/, '');
  return clean ? `v${clean}` : null;
}

function toSafeIso(raw: Date | string | null | undefined): string | null {
  if (!raw) return null;
  const d = raw instanceof Date ? raw : new Date(String(raw));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function resolveWhatsappProviderLabel(
  raw: string | null | undefined,
): 'Evolution API' | 'Z-API' | 'CallMeBot' | null {
  const key = String(raw ?? '').trim().toLowerCase();
  if (key === 'evolution') return 'Evolution API';
  if (key === 'zapi') return 'Z-API';
  if (key === 'callmebot') return 'CallMeBot';
  return null;
}

/**
 * Monta um resumo sanitizado (sem senhas, chaves ou tokens) das integrações
 * nativas da plataforma para exibição na tela de Parâmetros & Integrações.
 */
export function buildPlatformIntegrationsSummary(input: {
  connectors: ReadonlyArray<PlatformSummaryConnectorRow>;
  alertConfig: PlatformSummaryAlertConfig | null | undefined;
  envHasResend: boolean;
  envHasSmtp: boolean;
  envSmtpFromOrHost?: string | null;
  nowMs?: number;
}): PlatformIntegrationsSummaryDTO {
  const nowMs = input.nowMs ?? Date.now();

  // 1. FIORIX Connector (WebRI & SiplanIA)
  const totalNodes = input.connectors.length;
  let onlineCount = 0;
  let latestSeenMs = 0;
  let latestSeenIso: string | null = null;
  let activeVersion: string | null = null;

  for (const node of input.connectors) {
    const iso = toSafeIso(node.lastSeenAt);
    const ms = iso ? Date.parse(iso) : 0;
    if (ms > 0 && nowMs - ms <= CONNECTOR_ONLINE_WINDOW_MS) {
      onlineCount += 1;
    }
    if (ms > latestSeenMs) {
      latestSeenMs = ms;
      latestSeenIso = iso;
      if (node.version) activeVersion = normalizeVersionTag(node.version);
    } else if (!activeVersion && node.version) {
      activeVersion = normalizeVersionTag(node.version);
    }
  }

  const connectorStatus: PlatformIntegrationStatus =
    totalNodes === 0 ? 'UNCONFIGURED' : onlineCount > 0 ? 'CONNECTED' : 'ATTENTION';

  // 2. E-mail Corporativo (SMTP / Resend) — zero exposição de segredos
  const emailCfg = input.alertConfig?.emailConfig;
  const tenantHasResend = Boolean(emailCfg?.resendApiKey?.trim());
  const tenantHasSmtp = Boolean(
    emailCfg?.host?.trim() && emailCfg?.user?.trim() && emailCfg?.pass?.trim(),
  );

  let emailStatus: PlatformIntegrationStatus = 'UNCONFIGURED';
  let emailProvider: 'Resend' | 'SMTP' | null = null;
  let emailSenderLabel: string | null = null;
  let emailSource: 'CENTRAL_OPERACOES' | 'SERVIDOR' | null = null;

  if (tenantHasResend || (input.alertConfig?.emailProvider === 'resend' && input.envHasResend)) {
    emailStatus = 'CONNECTED';
    emailProvider = 'Resend';
    emailSenderLabel = emailCfg?.from?.trim() || input.envSmtpFromOrHost?.trim() || null;
    emailSource = tenantHasResend ? 'CENTRAL_OPERACOES' : 'SERVIDOR';
  } else if (tenantHasSmtp) {
    emailStatus = 'CONNECTED';
    emailProvider = 'SMTP';
    emailSenderLabel =
      emailCfg?.from?.trim() || emailCfg?.host?.trim() || emailCfg?.user?.trim() || null;
    emailSource = 'CENTRAL_OPERACOES';
  } else if (input.envHasResend) {
    emailStatus = 'CONNECTED';
    emailProvider = 'Resend';
    emailSenderLabel = input.envSmtpFromOrHost?.trim() || null;
    emailSource = 'SERVIDOR';
  } else if (input.envHasSmtp) {
    emailStatus = 'CONNECTED';
    emailProvider = 'SMTP';
    emailSenderLabel = input.envSmtpFromOrHost?.trim() || null;
    emailSource = 'SERVIDOR';
  }

  // 3. WhatsApp (Alertas & Notificações) — zero exposição de apikey/token
  const waCfg = input.alertConfig?.whatsappConfig;
  const phonesSet = new Set<string>();
  const primaryPhone = String(input.alertConfig?.whatsappPhone ?? '').replace(/\D+/g, '');
  if (primaryPhone) phonesSet.add(primaryPhone);
  for (const entry of waCfg?.phones ?? []) {
    const clean = String(entry?.phone ?? '').replace(/\D+/g, '');
    if (clean) phonesSet.add(clean);
  }
  const recipientsCount = phonesSet.size;
  const waHasCreds = Boolean(
    waCfg?.apikey?.trim() ||
      waCfg?.token?.trim() ||
      waCfg?.instanceUrl?.trim() ||
      (waCfg?.phones ?? []).some((p) => Boolean(p?.apikey?.trim())),
  );
  const waConfigured = waHasCreds || recipientsCount > 0;
  const waProvider = resolveWhatsappProviderLabel(input.alertConfig?.whatsappProvider);

  const waStatus: PlatformIntegrationStatus =
    input.alertConfig?.whatsappEnabled && waConfigured
      ? 'CONNECTED'
      : waConfigured
        ? 'ATTENTION'
        : 'UNCONFIGURED';

  return {
    connector: {
      status: connectorStatus,
      onlineCount,
      totalNodes,
      activeVersion,
      lastSeenAt: latestSeenIso,
    },
    email: {
      status: emailStatus,
      provider: emailProvider,
      senderLabel: emailSenderLabel,
      source: emailSource,
    },
    whatsapp: {
      status: waStatus,
      provider: waProvider,
      recipientsCount,
    },
  };
}

/**
 * Avalia o status sanitizado da conexão OAuth2 do Google Avaliações sem expor tokens.
 * No OAuth2, o accessToken expira naturalmente a cada ~1 hora e é renovado via refreshToken.
 */
export function resolveGoogleIntegrationStatus(input: {
  connection: { expiresAt: Date | string; refreshToken?: string | null } | null;
  latestSync?: { status?: string | null; errorMessage?: string | null } | null;
  nowMs?: number;
}): PlatformIntegrationStatus {
  if (!input.connection) {
    return 'UNCONFIGURED';
  }

  const latestStatus = String(input.latestSync?.status ?? '').trim().toUpperCase();
  if (latestStatus === 'FAILED') {
    return 'ATTENTION';
  }

  const nowMs = input.nowMs ?? Date.now();
  const hasRefreshToken = Boolean(String(input.connection.refreshToken ?? '').trim());
  const expiresMs = new Date(input.connection.expiresAt).getTime();
  const isAccessTokenExpired = !Number.isFinite(expiresMs) || expiresMs <= nowMs;

  if (!hasRefreshToken && isAccessTokenExpired) {
    return 'ATTENTION';
  }

  return 'CONNECTED';
}
