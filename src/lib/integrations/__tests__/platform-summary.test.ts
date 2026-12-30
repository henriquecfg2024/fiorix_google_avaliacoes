import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildPlatformIntegrationsSummary,
  resolveGoogleIntegrationStatus,
} from '@/lib/integrations/platform-summary';

describe('buildPlatformIntegrationsSummary', () => {
  const nowMs = Date.parse('2026-12-30T15:00:00.000Z');

  it('calcula status CONNECTED para Connector online, E-mail e WhatsApp ativos sem vazar segredos', () => {
    const summary = buildPlatformIntegrationsSummary({
      nowMs,
      connectors: [
        {
          id: 'srvfiles-1',
          version: '2.6.61',
          lastSeenAt: new Date(nowMs - 60_000),
        },
        {
          id: 'srvfiles-2',
          version: 'v2.6.60',
          lastSeenAt: new Date(nowMs - 20 * 60_000),
        },
      ],
      alertConfig: {
        emailProvider: 'smtp',
        emailConfig: {
          host: 'smtp.7risp.com.br',
          user: 'fiorix@7risp.com.br',
          pass: 'SEGREDO-SUPER-SECRETO',
          from: 'nao-responda@7risp.com.br',
          resendApiKey: 're_segredo_123456',
        },
        whatsappEnabled: true,
        whatsappProvider: 'evolution',
        whatsappPhone: '5511999999999',
        whatsappConfig: {
          token: 'TOKEN-WA-SECRETO',
          apikey: 'APIKEY-WA-SECRETA',
          phones: [{ phone: '5511888888888', apikey: 'KEY-2' }],
        },
      },
      envHasResend: false,
      envHasSmtp: false,
    });

    expect(summary.connector).toEqual({
      status: 'CONNECTED',
      onlineCount: 1,
      totalNodes: 2,
      activeVersion: 'v2.6.61',
      lastSeenAt: new Date(nowMs - 60_000).toISOString(),
    });
    expect(summary.email.status).toBe('CONNECTED');
    expect(summary.email.provider).toBe('Resend');
    expect(summary.email.source).toBe('CENTRAL_OPERACOES');
    expect(summary.whatsapp).toEqual({
      status: 'CONNECTED',
      provider: 'Evolution API',
      recipientsCount: 2,
    });

    const serialized = JSON.stringify(summary);
    expect(serialized).not.toContain('SEGREDO-SUPER-SECRETO');
    expect(serialized).not.toContain('re_segredo_123456');
    expect(serialized).not.toContain('TOKEN-WA-SECRETO');
    expect(serialized).not.toContain('APIKEY-WA-SECRETA');
    expect(serialized).not.toContain('KEY-2');
  });

  it('retorna ATTENTION quando Connector está offline ou WhatsApp está configurado mas desabilitado', () => {
    const summary = buildPlatformIntegrationsSummary({
      nowMs,
      connectors: [
        {
          id: 'srvfiles-1',
          version: 'v2.6.61',
          lastSeenAt: new Date(nowMs - 15 * 60_000),
        },
      ],
      alertConfig: {
        whatsappEnabled: false,
        whatsappProvider: 'callmebot',
        whatsappPhone: '5511999999999',
      },
      envHasResend: false,
      envHasSmtp: true,
      envSmtpFromOrHost: 'smtp.servidor.local',
    });

    expect(summary.connector.status).toBe('ATTENTION');
    expect(summary.connector.onlineCount).toBe(0);
    expect(summary.email).toEqual({
      status: 'CONNECTED',
      provider: 'SMTP',
      senderLabel: 'smtp.servidor.local',
      source: 'SERVIDOR',
    });
    expect(summary.whatsapp).toEqual({
      status: 'ATTENTION',
      provider: 'CallMeBot',
      recipientsCount: 1,
    });
  });

  it('retorna UNCONFIGURED quando nada está configurado e remove o placeholder antigo da tela', () => {
    const summary = buildPlatformIntegrationsSummary({
      nowMs,
      connectors: [],
      alertConfig: null,
      envHasResend: false,
      envHasSmtp: false,
    });

    expect(summary.connector.status).toBe('UNCONFIGURED');
    expect(summary.email.status).toBe('UNCONFIGURED');
    expect(summary.whatsapp.status).toBe('UNCONFIGURED');

    const uiSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/configuracoes/ParametrosClient.tsx'),
      'utf8',
    );
    expect(uiSrc).not.toContain('Mais integrações em breve');
    expect(uiSrc).toContain('FIORIX Connector (WebRI · SiplanIA)');
    expect(uiSrc).toContain('E-mail Corporativo (SMTP / Resend)');
    expect(uiSrc).toContain('WhatsApp (Alertas &amp; Notificações)');
  });
});

describe('resolveGoogleIntegrationStatus', () => {
  const nowMs = Date.parse('2026-12-30T15:00:00.000Z');

  it('retorna UNCONFIGURED quando não existe conexão Google', () => {
    expect(resolveGoogleIntegrationStatus({ connection: null, nowMs })).toBe('UNCONFIGURED');
  });

  it('retorna CONNECTED quando accessToken expirou há mais de 1h mas há refreshToken e último sync COMPLETED', () => {
    expect(
      resolveGoogleIntegrationStatus({
        connection: {
          expiresAt: new Date(nowMs - 2 * 60 * 60_000),
          refreshToken: 'encrypted-refresh-token',
        },
        latestSync: { status: 'COMPLETED', errorMessage: null },
        nowMs,
      }),
    ).toBe('CONNECTED');
  });

  it('retorna CONNECTED quando há refreshToken válido mesmo sem registro prévio de sync', () => {
    expect(
      resolveGoogleIntegrationStatus({
        connection: {
          expiresAt: new Date(nowMs - 30 * 60_000),
          refreshToken: 'encrypted-refresh-token',
        },
        latestSync: null,
        nowMs,
      }),
    ).toBe('CONNECTED');
  });

  it('retorna ATTENTION quando accessToken expirou e não há refreshToken', () => {
    expect(
      resolveGoogleIntegrationStatus({
        connection: {
          expiresAt: new Date(nowMs - 5 * 60_000),
          refreshToken: '',
        },
        latestSync: { status: 'COMPLETED', errorMessage: null },
        nowMs,
      }),
    ).toBe('ATTENTION');
  });

  it('retorna ATTENTION quando o último sync falhou (ex.: invalid_grant ou falha real)', () => {
    expect(
      resolveGoogleIntegrationStatus({
        connection: {
          expiresAt: new Date(nowMs + 30 * 60_000),
          refreshToken: 'encrypted-refresh-token',
        },
        latestSync: { status: 'FAILED', errorMessage: 'invalid_grant' },
        nowMs,
      }),
    ).toBe('ATTENTION');

    expect(
      resolveGoogleIntegrationStatus({
        connection: {
          expiresAt: new Date(nowMs + 30 * 60_000),
          refreshToken: 'encrypted-refresh-token',
        },
        latestSync: { status: 'FAILED', errorMessage: 'timeout ao consultar API' },
        nowMs,
      }),
    ).toBe('ATTENTION');
  });
});
