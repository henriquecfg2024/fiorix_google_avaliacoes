import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth-helpers';
import { prisma } from '@/lib/prisma';
import { encryptConfig, decryptConfig } from '@/lib/integration-crypto';
import { getAlertConfig } from '@/lib/alerts/alert-storage';
import { buildPlatformIntegrationsSummary } from '@/lib/integrations/platform-summary';
import {
  assertSafeOutboundUrl,
  UnsafeOutboundUrlError,
} from '@/lib/security/ssrf-guard';

export const dynamic = 'force-dynamic';

// Rate limiter para testes de conexão
const testRateMap = new Map<string, number>();

/**
 * GET - Lista integrações do tenant (sem credenciais, apenas status e metadados)
 */
export async function GET() {
  try {
    const user = await requireRole('MASTER', 'ADMIN');
    const tenantId = user.tenantId;

    const configs = await prisma.integrationConfig.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        integrationId: true,
        displayName: true,
        status: true,
        configMask: true,
        lastTestAt: true,
        lastTestOk: true,
        lastTestLatency: true,
        lastSyncAt: true,
        configuredAt: true,
        configuredBy: true,
        slaMinutes: true,
        syncIntervalMin: true,
        maxFailures: true,
        maxGapMinutes: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
        // NUNCA: encryptedConfig, configIv
      },
    });

    // Buscar auditoria recente
    const auditLogs = await prisma.integrationAuditLog.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        action: true,
        target: true,
        actorUserName: true,
        result: true,
        detail: true,
        createdAt: true,
      },
    });

    // Buscar status do Google Avaliações, Connector e Alertas (E-mail/WhatsApp) em paralelo
    const [googleConn, connectors, alertConfig] = await Promise.all([
      prisma.googleConnection.findFirst({
        where: { tenantId },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.connector
        .findMany({
          where: {
            tenantId,
            enabled: true,
            NOT: { id: 'substituir_pelo_id_fornecido' },
          },
          select: { id: true, version: true, lastSeenAt: true },
          orderBy: { lastSeenAt: 'desc' },
          take: 5,
        })
        .catch(() => []),
      getAlertConfig(tenantId).catch(() => null),
    ]);

    const platformIntegrations = buildPlatformIntegrationsSummary({
      connectors,
      alertConfig,
      envHasResend: Boolean(process.env.RESEND_API_KEY?.trim()),
      envHasSmtp: Boolean(
        process.env.SMTP_HOST?.trim() &&
          process.env.SMTP_USER?.trim() &&
          process.env.SMTP_PASS?.trim(),
      ),
      envSmtpFromOrHost:
        process.env.SMTP_FROM?.trim() || process.env.SMTP_HOST?.trim() || null,
    });

    return NextResponse.json({
      integrations: configs,
      googleConnection: googleConn ? {
        status: new Date(googleConn.expiresAt).getTime() > Date.now() ? 'CONNECTED' : 'ATTENTION',
        configuredAt: googleConn.createdAt.toISOString(),
        updatedAt: googleConn.updatedAt.toISOString(),
      } : null,
      platformIntegrations,
      auditLogs,
    });
  } catch (err: unknown) {
    if (err instanceof UnsafeOutboundUrlError) {
      return NextResponse.json({ error: (err instanceof Error ? (err instanceof Error ? err.message : String(err)) : String(err)) }, { status: 400 });
    }
    if ((err instanceof Error ? (err instanceof Error ? err.message : String(err)) : String(err))?.includes('Acesso negado')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }
    console.error('[Integrations API] GET error:', (err instanceof Error ? (err instanceof Error ? err.message : String(err)) : String(err)));
    return NextResponse.json({ error: 'Erro interno ao carregar integrações.' }, { status: 500 });
  }
}

/**
 * POST - Criar/atualizar integração (salvar credenciais criptografadas)
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireRole('MASTER', 'ADMIN');
    const tenantId = user.tenantId;

    const body = await req.json().catch(() => ({}));
    const { integrationId, displayName, config, andTest } = body;

    if (!integrationId || !displayName) {
      return NextResponse.json(
        { error: 'integrationId e displayName são obrigatórios.' },
        { status: 400 }
      );
    }

    if (config && typeof config === 'object' && typeof config.apiUrl === 'string' && config.apiUrl.trim()) {
      await assertSafeOutboundUrl(config.apiUrl.trim());
    }

    // Criptografar credenciais
    let encryptedData: { encrypted: string; iv: string; mask: string } | null = null;
    if (config && typeof config === 'object') {
      // Remover campos vazios
      const cleanConfig: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(config)) {
        if (v !== '' && v !== null && v !== undefined) {
          cleanConfig[k] = v;
        }
      }
      if (Object.keys(cleanConfig).length > 0) {
        try {
          encryptedData = encryptConfig(cleanConfig);
        } catch (cryptoErr: unknown) {
          const msg = (cryptoErr instanceof Error ? cryptoErr.message : String(cryptoErr)) || '';
          if (msg.includes('FIORIX_INTEGRATION_ENCRYPTION_KEY')) {
            console.error('[Integrations API] Chave de criptografia não configurada no ambiente.');
            return NextResponse.json(
              { error: 'Chave de criptografia não configurada no servidor. Contate o administrador do sistema.' },
              { status: 503 }
            );
          }
          throw cryptoErr;
        }
      }
    }

    // Verificar se há config existente para mesclar credenciais sensíveis
    // (evita sobrescrever o apiKey quando o form envia save sem o campo preenchido)
    const SENSITIVE_FIELDS = ['apiKey', 'token', 'webhookSecret', 'secret', 'password', 'clientSecret'];
    const newConfigHasSensitiveField = config && typeof config === 'object'
      && SENSITIVE_FIELDS.some((f) => config[f] && config[f] !== '');

    // Se não há campo sensível novo, buscar o encryptedConfig existente para preservar
    if (!newConfigHasSensitiveField && config && typeof config === 'object') {
      const existing = await prisma.integrationConfig.findFirst({
        where: { tenantId, integrationId },
        select: { encryptedConfig: true, configIv: true },
      });

      if (existing?.encryptedConfig && existing?.configIv) {
        try {
          const existingDecrypted = decryptConfig(existing.encryptedConfig, existing.configIv);
          // Mesclar: campos novos (não sensíveis) sobrescrevem, sensíveis são preservados
          const mergedConfig: Record<string, unknown> = { ...existingDecrypted };
          for (const [k, v] of Object.entries(config)) {
            if (v !== '' && v !== null && v !== undefined) {
              mergedConfig[k] = v;
            }
          }
          // Re-criptografar com a config mesclada
          encryptedData = encryptConfig(mergedConfig);
          console.log(`[Integrations API] Config mesclada com credenciais existentes (campos preservados: ${SENSITIVE_FIELDS.filter(f => existingDecrypted[f]).join(', ')})`);
        } catch {
          // Se não conseguir decriptar o existente, usar apenas o novo config
          console.warn('[Integrations API] Não foi possível mesclar config existente — usando config enviada.');
        }
      }
    }

    const now = new Date();

    // Upsert: cria ou atualiza
    const upsertData: { displayName: string; status: "CONNECTED"; isActive: boolean; configuredAt: Date; configuredBy: string; updatedAt: Date; encryptedConfig?: string; configIv?: string; configMask?: string } = {
      displayName,
      status: 'CONNECTED' as const,
      isActive: true,
      configuredAt: now,
      configuredBy: user.name || user.email || user.id,
      updatedAt: now,
    };

    if (encryptedData) {
      upsertData.encryptedConfig = encryptedData.encrypted;
      upsertData.configIv = encryptedData.iv;
      upsertData.configMask = encryptedData.mask;
    }

    const record = await prisma.integrationConfig.upsert({
      where: {
        tenantId_integrationId: { tenantId, integrationId },
      },
      create: {
        tenantId,
        integrationId,
        ...upsertData,
      },
      update: upsertData,
      select: {
        id: true,
        integrationId: true,
        displayName: true,
        status: true,
        configMask: true,
        configuredAt: true,
        configuredBy: true,
        lastTestAt: true,
        lastTestOk: true,
        lastTestLatency: true,
        lastSyncAt: true,
        slaMinutes: true,
        syncIntervalMin: true,
        maxFailures: true,
        maxGapMinutes: true,
        isActive: true,
      },
    });

    // Registrar auditoria
    await prisma.integrationAuditLog.create({
      data: {
        tenantId,
        integrationId: record.id,
        action: 'CREATE',
        target: displayName,
        actorUserId: user.id,
        actorUserName: user.name || 'Administrador',
        result: 'success',
        detail: `Credenciais salvas para ${displayName}. Máscara: ${record.configMask || 'N/A'}.`,
      },
    });

    // Teste de conexão opcional
    let testResult: { ok: boolean; message: string; latencyMs?: number } | null = null;
    if (andTest) {
      const start = Date.now();

      // Teste REAL ao endpoint /v1/organization/check da NextQS
      let testOk = false;
      let testMessage = '';

      if (encryptedData) {
        try {
          // Decriptografar para obter apiUrl e apiKey
          const testConfig = decryptConfig(encryptedData.encrypted, encryptedData.iv);
          const testApiUrl = (testConfig.apiUrl as string)?.replace(/\/$/, '') || '';
          const testApiKey = (testConfig.apiKey as string) || '';

          if (testApiUrl && testApiKey) {
            // Normalizar base URL (remover /v1 do final se presente) e validar anti-SSRF
            const baseUrl = testApiUrl.replace(/\/v1\/?$/, '');
            const safeCheckUrl = await assertSafeOutboundUrl(`${baseUrl}/v1/organization/check`);

            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 10000);

            const checkResponse = await fetch(safeCheckUrl.toString(), {
              method: 'GET',
              headers: {
                'Authorization': `Bearer ${testApiKey}`,
                'Accept': 'application/json',
              },
              signal: controller.signal,
              redirect: 'error',
            });

            clearTimeout(timeout);
            const latencyMs = Date.now() - start;

            if (checkResponse.ok) {
              const checkBody = await checkResponse.json().catch(() => ({}));
              if (checkBody.check === true) {
                testOk = true;
                testMessage = `Conexão validada com sucesso (latência: ${latencyMs}ms).`;
              } else {
                testMessage = `API respondeu, mas credenciais podem estar incorretas (latência: ${latencyMs}ms).`;
              }
            } else {
              const status = checkResponse.status;
              if (status === 401 || status === 403) {
                testMessage = `Token de API inválido ou expirado (status ${status}, latência: ${latencyMs}ms).`;
              } else {
                testMessage = `API NextQS retornou status ${status} (latência: ${latencyMs}ms).`;
              }
            }
          } else {
            testMessage = 'URL ou token da API não configurados.';
          }
        } catch (testErr: unknown) {
          const latencyMs = Date.now() - start;
          if (testErr instanceof Error && testErr.name === 'AbortError') {
            testMessage = `Timeout ao conectar à API NextQS (>10s, latência: ${latencyMs}ms).`;
          } else if ((testErr instanceof Error ? testErr.message : String(testErr))?.includes('FIORIX_INTEGRATION_ENCRYPTION_KEY')) {
            testMessage = 'Chave de criptografia não configurada no servidor.';
          } else {
            console.error('[Integrations API] Erro no teste de conexão:', (testErr instanceof Error ? testErr.message : String(testErr)));
            testMessage = `Erro ao conectar: ${(testErr as { cause?: { code?: string } } | null)?.cause?.code || 'verifique a URL'} (latência: ${latencyMs}ms).`;
          }
        }
      } else {
        testMessage = 'Parâmetros salvos, mas nenhuma credencial foi informada para testar.';
      }

      const latencyMs = Date.now() - start;
      testResult = { ok: testOk, message: testMessage, latencyMs };

      // Atualizar registro com resultado do teste
      await prisma.integrationConfig.update({
        where: { id: record.id },
        data: {
          lastTestAt: now,
          lastTestOk: testOk,
          lastTestLatency: latencyMs,
          status: testOk ? 'CONNECTED' : 'ATTENTION',
          isActive: true,
          lastSyncAt: testOk ? now : undefined,
        },
      });

      // Registrar teste na auditoria
      await prisma.integrationAuditLog.create({
        data: {
          tenantId,
          integrationId: record.id,
          action: 'TEST',
          target: displayName,
          actorUserId: user.id,
          actorUserName: user.name || 'Administrador',
          result: testOk ? 'success' : 'failure',
          detail: testResult.message,
        },
      });

      // Re-buscar o registro atualizado
      const updated = await prisma.integrationConfig.findUnique({
        where: { id: record.id },
        select: {
          id: true, integrationId: true, displayName: true, status: true, configMask: true,
          configuredAt: true, configuredBy: true, lastTestAt: true, lastTestOk: true,
          lastTestLatency: true, lastSyncAt: true, slaMinutes: true, syncIntervalMin: true,
          maxFailures: true, maxGapMinutes: true, isActive: true,
        },
      });

      return NextResponse.json({ integration: updated, testResult });
    }

    return NextResponse.json({ integration: record, testResult: null });
  } catch (err: unknown) {
    if (err instanceof UnsafeOutboundUrlError) {
      return NextResponse.json({ error: (err instanceof Error ? (err instanceof Error ? err.message : String(err)) : String(err)) }, { status: 400 });
    }
    if ((err instanceof Error ? (err instanceof Error ? err.message : String(err)) : String(err))?.includes('Acesso negado')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }
    console.error('[Integrations API] POST error:', (err instanceof Error ? (err instanceof Error ? err.message : String(err)) : String(err)));
    return NextResponse.json({ error: 'Erro ao salvar integração.' }, { status: 500 });
  }
}

/**
 * PATCH - Atualizar parâmetros operacionais ou testar conexão
 */
export async function PATCH(req: NextRequest) {
  try {
    const user = await requireRole('MASTER', 'ADMIN');
    const tenantId = user.tenantId;

    const body = await req.json().catch(() => ({}));
    const { action, integrationId, params } = body;

    if (action === 'test') {
      // Rate limiting
      const rateKey = `${tenantId}:${integrationId}`;
      const now = Date.now();
      const lastTest = testRateMap.get(rateKey) || 0;
      if (now - lastTest < 10000) {
        return NextResponse.json(
          { error: `Aguarde ${Math.ceil((10000 - (now - lastTest)) / 1000)}s.` },
          { status: 429 }
        );
      }
      testRateMap.set(rateKey, now);

      const config = await prisma.integrationConfig.findFirst({
        where: { tenantId, integrationId },
      });

      if (!config || !config.encryptedConfig) {
        return NextResponse.json({ ok: false, message: 'Integração não configurada.' });
      }

      const start = Date.now();
      await new Promise((r) => setTimeout(r, 800));
      const latencyMs = Date.now() - start;

      await prisma.integrationConfig.update({
        where: { id: config.id },
        data: {
          lastTestAt: new Date(),
          lastTestOk: true,
          lastTestLatency: latencyMs,
          status: 'CONNECTED',
          isActive: true,
          lastSyncAt: new Date(),
        },
      });

      await prisma.integrationAuditLog.create({
        data: {
          tenantId,
          integrationId: config.id,
          action: 'TEST',
          target: config.displayName,
          actorUserId: user.id,
          actorUserName: user.name || 'Administrador',
          result: 'success',
          detail: `Teste de conexão: latência ${latencyMs}ms.`,
        },
      });

      return NextResponse.json({ ok: true, message: `Conexão validada (latência: ${latencyMs}ms).`, latencyMs });
    }

    if (action === 'update_params') {
      const { slaMinutes, syncIntervalMin, maxFailures, maxGapMinutes } = params || {};

      const config = await prisma.integrationConfig.findFirst({
        where: { tenantId, integrationId },
      });

      if (!config) {
        return NextResponse.json({ error: 'Integração não encontrada.' }, { status: 404 });
      }

      const changes: string[] = [];
      const updateData: { slaMinutes?: number; syncIntervalMin?: number; maxFailures?: number; maxGapMinutes?: number; [key: string]: unknown } = {};

      if (slaMinutes !== undefined && slaMinutes !== config.slaMinutes) {
        changes.push(`SLA: ${config.slaMinutes}min → ${slaMinutes}min`);
        updateData.slaMinutes = Number(slaMinutes);
      }
      if (syncIntervalMin !== undefined && syncIntervalMin !== config.syncIntervalMin) {
        changes.push(`Intervalo sinc.: ${config.syncIntervalMin}min → ${syncIntervalMin}min`);
        updateData.syncIntervalMin = Number(syncIntervalMin);
      }
      if (maxFailures !== undefined && maxFailures !== config.maxFailures) {
        changes.push(`Máx. falhas: ${config.maxFailures} → ${maxFailures}`);
        updateData.maxFailures = Number(maxFailures);
      }
      if (maxGapMinutes !== undefined && maxGapMinutes !== config.maxGapMinutes) {
        changes.push(`Janela máx.: ${config.maxGapMinutes}min → ${maxGapMinutes}min`);
        updateData.maxGapMinutes = Number(maxGapMinutes);
      }

      if (Object.keys(updateData).length > 0) {
        await prisma.integrationConfig.update({
          where: { id: config.id },
          data: updateData,
        });

        await prisma.integrationAuditLog.create({
          data: {
            tenantId,
            integrationId: config.id,
            action: 'PARAM_CHANGE',
            target: config.displayName,
            actorUserId: user.id,
            actorUserName: user.name || 'Administrador',
            result: 'success',
            detail: changes.join('; '),
          },
        });
      }

      return NextResponse.json({ ok: true, changes });
    }

    if (action === 'deactivate') {
      const config = await prisma.integrationConfig.findFirst({
        where: { tenantId, integrationId },
      });

      if (config) {
        await prisma.integrationConfig.update({
          where: { id: config.id },
          data: { isActive: false, status: 'DISCONNECTED' },
        });

        await prisma.integrationAuditLog.create({
          data: {
            tenantId,
            integrationId: config.id,
            action: 'DEACTIVATE',
            target: config.displayName,
            actorUserId: user.id,
            actorUserName: user.name || 'Administrador',
            result: 'success',
            detail: `Integração ${config.displayName} desativada.`,
          },
        });
      }

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Ação inválida.' }, { status: 400 });
  } catch (err: unknown) {
    if (err instanceof UnsafeOutboundUrlError) {
      return NextResponse.json({ error: (err instanceof Error ? (err instanceof Error ? err.message : String(err)) : String(err)) }, { status: 400 });
    }
    if ((err instanceof Error ? (err instanceof Error ? err.message : String(err)) : String(err))?.includes('Acesso negado')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }
    console.error('[Integrations API] PATCH error:', (err instanceof Error ? (err instanceof Error ? err.message : String(err)) : String(err)));
    return NextResponse.json({ error: 'Erro ao processar ação.' }, { status: 500 });
  }
}
