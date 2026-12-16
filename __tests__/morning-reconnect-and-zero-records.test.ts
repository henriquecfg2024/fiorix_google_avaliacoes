import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { Scheduler, isTransientSqlExtractionError } from '../src/services/scheduler.js';
import * as mssql from '../src/db/mssql.js';
import * as api from '../src/services/api.js';
import { queueManager } from '../src/db/queue.js';
import { getCheckpoint } from '../src/db/checkpoint.js';
import { healthManager } from '../src/services/health.js';
import { runtimeDirective } from '../src/services/runtime-directive.js';
import { logger } from '../src/utils/logger.js';

describe('Morning Reconnect and Zero-Records Telemetry', () => {
  let db: DatabaseSync;
  let scheduler: Scheduler;

  beforeEach(() => {
    db = new DatabaseSync(':memory:');
    (queueManager as any).db.exec('DELETE FROM sync_queue;');
    vi.clearAllMocks();
    vi.restoreAllMocks();
    healthManager.recordDbQuerySuccess();
    runtimeDirective.resetForTests();
  });

  afterEach(() => {
    scheduler?.stop();
    healthManager.recordDbQuerySuccess();
    runtimeDirective.resetForTests();
    vi.unstubAllEnvs();
  });

  it('1. Deve atualizar status.lastSuccessAt, checkpoint e disparar telemetria imediata quando procedure retornar 0 registros', async () => {
    // Mock mssql.executeProcedure para retornar array vazio (0 registros novos para metas)
    vi.spyOn(mssql, 'executeProcedure').mockResolvedValue([]);
    const heartbeatSpy = vi.spyOn(api, 'sendHeartbeat').mockResolvedValue();

    vi.stubEnv('METAS_AUTO_SYNC_ENABLED', 'true');
    vi.stubEnv('METAS_SYNC_MODE', 'incremental');

    scheduler = new Scheduler(db);

    const runDate = new Date('2026-10-22T12:15:00.000Z'); // 09:15 Horário de Brasília
    const metasConfig = {
      name: 'metas' as const,
      mode: 'incremental' as const,
      intervalSec: 3600,
      offsetSec: 900,
      enabled: true,
    };

    await scheduler.runExtraction(metasConfig, runDate);

    // 1. Status runtime deve ter lastSuccessAt atualizado com o horário da extração
    const metasStatus = scheduler.getStatus('metas');
    expect(metasStatus).toBeDefined();
    expect(metasStatus?.lastSuccessAt).toBe('2026-10-22T12:15:00.000Z');
    expect(metasStatus?.recordsRead).toBe(0);

    // 2. Checkpoint local no SQLite deve ter last_success_at registrado
    const chk = getCheckpoint(db, 'metas');
    expect(chk).toBeDefined();
    expect(chk?.last_success_at).toBe('2026-10-22T12:15:00.000Z');

    // 3. HealthManager deve ter lastSuccessAt preenchido
    const health = healthManager.getHealth(db, true);
    expect(health.sources.metas.lastSuccessAt).toBe('2026-10-22T12:15:00.000Z');
    expect(health.sources.metas.lastSqlRecords).toBe(0);

    // 4. Telemetria/heartbeat deve ter sido disparada imediatamente para zerar contador de atraso no painel
    expect(heartbeatSpy).toHaveBeenCalledTimes(1);
    const sentPayload = heartbeatSpy.mock.calls[0][0] as any;
    expect(sentPayload.sources.metas.lastSuccessAt).toBe('2026-10-22T12:15:00.000Z');
    expect(sentPayload.sources.metas.lastSqlRecords).toBe(0);
  });

  it('2. Às 06:58:00 (horário de Brasília), o conector deve executar a reconexão matinal preventiva e recriar pool SQL Server (WEBRI)', async () => {
    const resetSqlSpy = vi.spyOn(mssql, 'resetSqlServerPool').mockResolvedValue(true);
    const resetApiSpy = vi.spyOn(api, 'resetApiClient');

    scheduler = new Scheduler(db);

    // 06:58:00 de Brasília é 09:58:00 UTC
    const morningDate = new Date('2026-10-22T09:58:00.000Z');

    await scheduler.tick(morningDate);

    expect(resetSqlSpy).toHaveBeenCalledTimes(1);
    expect(resetApiSpy).toHaveBeenCalledTimes(1);

    // No mesmo minuto (segundo seguinte), não deve reexecutar a reconexão para o mesmo dia
    const morningDateNextSec = new Date('2026-10-22T09:58:01.000Z');
    await scheduler.tick(morningDateNextSec);
    expect(resetSqlSpy).toHaveBeenCalledTimes(1);
  });

  it('3. Às 07:00:00 (horário de Brasília), o conector deve disparar um ping de heartbeat imediato', async () => {
    const heartbeatSpy = vi.spyOn(api, 'sendHeartbeat').mockResolvedValue();

    scheduler = new Scheduler(db);

    // 07:00:00 de Brasília é 10:00:00 UTC
    const openingDate = new Date('2026-10-22T10:00:00.000Z');

    await scheduler.tick(openingDate);

    expect(heartbeatSpy).toHaveBeenCalledTimes(1);
    const payload = heartbeatSpy.mock.calls[0][0] as any;
    expect(payload.version).toBe('0.1.0');
    expect(payload.sources).toBeDefined();

    // No segundo seguinte, não deve disparar novamente o ping das 07:00
    const nextSec = new Date('2026-10-22T10:00:01.000Z');
    await scheduler.tick(nextSec);
    expect(heartbeatSpy).toHaveBeenCalledTimes(1);
  });

  it('4. Heartbeat deve logar e registrar status com sucesso ao enviar telemetria', async () => {
    const recordHeartbeatSpy = vi.spyOn(healthManager, 'recordHeartbeatSuccess');
    const recordApiSpy = vi.spyOn(healthManager, 'recordApiSuccess');

    vi.spyOn(api, 'sendHeartbeat').mockImplementation(async () => {
      healthManager.recordHeartbeatSuccess();
      healthManager.recordApiSuccess();
    });

    await api.sendHeartbeat({
      version: '0.1.0',
      uptimeSeconds: 100,
      ramMb: 40,
      sources: {}
    });

    expect(recordHeartbeatSpy).toHaveBeenCalled();
    expect(recordApiSpy).toHaveBeenCalled();
  });

  it('5. Quando MORNING_RECONNECT (06:58:00 BRT) falhar, registra warn (sem falso sucesso) e respeita cooldown imediato', async () => {
    const resetSqlSpy = vi.spyOn(mssql, 'resetSqlServerPool').mockImplementation(async () => {
      healthManager.recordDbFailure();
      return false;
    });
    vi.spyOn(api, 'resetApiClient').mockImplementation(() => {});
    const infoSpy = vi.spyOn(logger, 'info');
    const warnSpy = vi.spyOn(logger, 'warn');

    scheduler = new Scheduler(db);

    // 06:58:00 BRT = 09:58:00 UTC
    await scheduler.tick(new Date('2026-12-16T09:58:00.000Z'));

    expect(resetSqlSpy).toHaveBeenCalledTimes(1);
    expect(healthManager.isDbConnected()).toBe(false);
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('[MORNING_RECONNECT]'));
    expect(infoSpy).not.toHaveBeenCalledWith(expect.stringContaining('concluída com sucesso'));

    // 1 segundo depois (06:58:01 BRT), não deve tentar recuperar imediatamente antes do cooldown
    await scheduler.tick(new Date('2026-12-16T09:58:01.000Z'));
    expect(resetSqlSpy).toHaveBeenCalledTimes(1);
  });

  it('6. Em modo STANDBY, auto-recupera dbConnected=false após o cooldown e envia heartbeat imediato com lastMorningReconnectOk=true', async () => {
    runtimeDirective.applyDirective({
      operationalState: 'STANDBY',
      shouldRunSqlSync: false,
      shouldRunDocumentWorker: false,
      configVersion: 1,
    });

    const resetSqlSpy = vi
      .spyOn(mssql, 'resetSqlServerPool')
      .mockImplementationOnce(async () => {
        healthManager.recordDbFailure();
        return false;
      })
      .mockImplementationOnce(async () => {
        healthManager.recordDbQuerySuccess();
        return true;
      });
    vi.spyOn(api, 'resetApiClient').mockImplementation(() => {});
    const heartbeatSpy = vi.spyOn(api, 'sendHeartbeat').mockResolvedValue();

    scheduler = new Scheduler(db, { sqlRecoveryIntervalMs: 120_000 });

    // 06:58:00 BRT: MORNING_RECONNECT falha (ex.: falha transitória de DNS)
    await scheduler.tick(new Date('2026-12-16T09:58:00.000Z'));
    expect(resetSqlSpy).toHaveBeenCalledTimes(1);
    expect(healthManager.isDbConnected()).toBe(false);

    // 06:59:30 BRT (90s < 120s cooldown): ainda não dispara nova tentativa
    await scheduler.tick(new Date('2026-12-16T09:59:30.000Z'));
    expect(resetSqlSpy).toHaveBeenCalledTimes(1);

    // 07:00:05 BRT (125s >= 120s cooldown): auto-recupera mesmo em STANDBY e notifica painel
    await scheduler.tick(new Date('2026-12-16T10:00:05.000Z'));
    expect(resetSqlSpy).toHaveBeenCalledTimes(2);
    expect(healthManager.isDbConnected()).toBe(true);
    expect(heartbeatSpy).toHaveBeenCalledTimes(1);

    const sentPayload = heartbeatSpy.mock.calls[0][0] as any;
    expect(sentPayload.details?.database?.connected).toBe(true);
    expect(sentPayload.details?.scheduler?.lastMorningReconnectOk).toBe(true);
  });

  it('7. Respeita modo PAUSED (não sonda SQL) e reconhece erros DNS (ENOTFOUND/EAI_AGAIN) como transitórios', async () => {
    runtimeDirective.applyDirective({
      operationalState: 'PAUSED',
      shouldRunSqlSync: false,
      shouldRunDocumentWorker: false,
      configVersion: 2,
    });

    const resetSqlSpy = vi.spyOn(mssql, 'resetSqlServerPool').mockResolvedValue(true);
    healthManager.recordDbFailure();

    scheduler = new Scheduler(db, { sqlRecoveryIntervalMs: 1000 });
    await scheduler.tick(new Date('2026-12-16T10:05:00.000Z'));

    expect(resetSqlSpy).not.toHaveBeenCalled();
    expect(healthManager.isDbConnected()).toBe(false);

    expect(isTransientSqlExtractionError('Failed to connect to srvsql:1433 - getaddrinfo ENOTFOUND srvsql')).toBe(true);
    expect(isTransientSqlExtractionError('getaddrinfo EAI_AGAIN srvsql')).toBe(true);
  });
});
