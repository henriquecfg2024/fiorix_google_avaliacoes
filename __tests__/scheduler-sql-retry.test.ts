import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { Scheduler, isTransientSqlExtractionError } from '../src/services/scheduler.js';
import * as mssql from '../src/db/mssql.js';
import { queueManager } from '../src/db/queue.js';
import { runtimeDirective } from '../src/services/runtime-directive.js';

vi.mock('../src/services/api.js', () => ({
  sendSyncBatch: vi.fn().mockResolvedValue({
    status: 200,
    alreadyProcessed: false,
    recordsReceived: 1,
    batchStatus: 'completed',
  }),
  sendHeartbeat: vi.fn().mockResolvedValue(undefined),
  resetApiClient: vi.fn(),
}));

describe('Scheduler — Retry automático curto para falhas transitórias SQL', () => {
  let db: DatabaseSync;
  let scheduler: Scheduler;

  beforeEach(() => {
    vi.useFakeTimers();
    // Terça-feira 09:45:00 BRT (12:45:00 UTC) -> dentro do expediente Seg-Sáb 07h-19h
    vi.setSystemTime(new Date('2026-12-15T12:45:00.000Z'));

    db = new DatabaseSync(':memory:');
    (queueManager as any).db.exec('DELETE FROM sync_queue;');
    vi.stubEnv('SCHEDULER_ENABLED', 'true');
    vi.stubEnv('AUTO_SYNC_ENABLED', 'true');
    vi.stubEnv('TAREFAS_AUTO_SYNC_ENABLED', 'true');
    vi.stubEnv('BI_AUTO_SYNC_ENABLED', 'false');
    vi.stubEnv('PRODUTIVIDADE_AUTO_SYNC_ENABLED', 'false');
    vi.stubEnv('METAS_AUTO_SYNC_ENABLED', 'false');
    vi.stubEnv('RETORNOS_AUTO_SYNC_ENABLED', 'false');
    vi.stubEnv('IMPRESSOES_AUTO_SYNC_ENABLED', 'false');
    vi.stubEnv('SAFRAS_AUTO_SYNC_ENABLED', 'false');
    vi.stubEnv('COLABORADORES_RH_AUTO_SYNC_ENABLED', 'false');
    vi.stubEnv('CARTORIO_VIRTUAL_CERTIDOES_AUTO_SYNC_ENABLED', 'false');
    vi.stubEnv('REURB_REGULARIZACOES_AUTO_SYNC_ENABLED', 'false');

    vi.spyOn(runtimeDirective, 'shouldRunSqlSync').mockReturnValue(true);
    vi.spyOn(runtimeDirective, 'isPaused').mockReturnValue(false);
  });

  afterEach(() => {
    scheduler?.stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('1. Classifica corretamente erros SQL transitórios vs estruturais/permissão', () => {
    expect(isTransientSqlExtractionError('Timeout: Request failed to complete in 45000ms')).toBe(true);
    expect(isTransientSqlExtractionError('Transaction (Process ID 55) was deadlocked on lock resources')).toBe(true);
    expect(isTransientSqlExtractionError('Connection lost - ECONNRESET')).toBe(true);

    expect(isTransientSqlExtractionError('The EXECUTE permission was denied on the object')).toBe(false);
    expect(isTransientSqlExtractionError('Could not find stored procedure dbo.pr_Fiorix_BI_TAREFAS_Incremental_v2')).toBe(false);
    expect(isTransientSqlExtractionError('Invalid column name NUMERO_LIVRO')).toBe(false);
  });

  it('2. Agenda até 2 retentativas curtas (2 min e 5 min) após timeout em Tarefas e cessa após esgotar', async () => {
    const spy = vi
      .spyOn(mssql, 'executeTarefasIncrementalProcedure')
      .mockRejectedValue(new Error('Timeout: Request failed to complete in 45000ms'));

    scheduler = new Scheduler(db);
    (scheduler as any).isRunning = true;

    const cfg = {
      name: 'tarefas' as const,
      mode: 'incremental' as const,
      intervalSec: 3600,
      offsetSec: 2700,
      enabled: true,
    };

    await scheduler.runExtraction(cfg, new Date());
    expect(spy).toHaveBeenCalledTimes(1);

    // Avança 2 minutos -> dispara retry 1
    await vi.advanceTimersByTimeAsync(120_000);
    expect(spy).toHaveBeenCalledTimes(2);

    // Avança 5 minutos -> dispara retry 2
    await vi.advanceTimersByTimeAsync(300_000);
    expect(spy).toHaveBeenCalledTimes(3);

    // Sem 3ª retentativa no mesmo ciclo
    await vi.advanceTimersByTimeAsync(600_000);
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it('3. Limpa contador quando retentativa tem sucesso e permite novo retry em incidente futuro', async () => {
    const spy = vi
      .spyOn(mssql, 'executeTarefasIncrementalProcedure')
      .mockRejectedValueOnce(new Error('Timeout: Request failed to complete in 45000ms'))
      .mockResolvedValueOnce({ records: [], durationMs: 180 })
      .mockRejectedValueOnce(new Error('Timeout: Request failed to complete in 45000ms'))
      .mockResolvedValueOnce({ records: [], durationMs: 140 });

    scheduler = new Scheduler(db);
    (scheduler as any).isRunning = true;

    const cfg = {
      name: 'tarefas' as const,
      mode: 'incremental' as const,
      intervalSec: 3600,
      offsetSec: 2700,
      enabled: true,
    };

    await scheduler.runExtraction(cfg, new Date());
    expect(spy).toHaveBeenCalledTimes(1);

    // Retry 1 (2 min) obtém sucesso e reseta tentativas
    await vi.advanceTimersByTimeAsync(120_000);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(scheduler.getStatus('tarefas')?.lastError).toBeNull();

    // Em falha futura no próximo ciclo, agenda novamente em 2 min (e não em 5 min)
    await scheduler.runExtraction(cfg, new Date());
    expect(spy).toHaveBeenCalledTimes(3);

    await vi.advanceTimersByTimeAsync(120_000);
    expect(spy).toHaveBeenCalledTimes(4);
    expect(scheduler.getStatus('tarefas')?.lastError).toBeNull();
  });

  it('4. Não agenda retentativa para erro de permissão/objeto inválido', async () => {
    const spy = vi
      .spyOn(mssql, 'executeTarefasIncrementalProcedure')
      .mockRejectedValue(new Error('The EXECUTE permission was denied on the object pr_Fiorix_BI_TAREFAS_Incremental_v2'));

    scheduler = new Scheduler(db);
    (scheduler as any).isRunning = true;

    await scheduler.runExtraction(
      { name: 'tarefas', mode: 'incremental', intervalSec: 3600, offsetSec: 2700, enabled: true },
      new Date()
    );
    expect(spy).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(600_000);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('5. scheduler.stop() cancela retentativa pendente e fora do expediente não agenda retry', async () => {
    const spy = vi
      .spyOn(mssql, 'executeTarefasIncrementalProcedure')
      .mockRejectedValue(new Error('Timeout: Request failed to complete in 45000ms'));

    scheduler = new Scheduler(db);
    (scheduler as any).isRunning = true;

    await scheduler.runExtraction(
      { name: 'tarefas', mode: 'incremental', intervalSec: 3600, offsetSec: 2700, enabled: true },
      new Date()
    );
    expect(spy).toHaveBeenCalledTimes(1);

    scheduler.stop();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(spy).toHaveBeenCalledTimes(1);

    // Domingo 10:00 BRT -> fora do expediente
    vi.stubEnv('TEST_BUSINESS_HOURS', 'true');
    vi.stubEnv('BUSINESS_HOURS_ONLY', 'true');
    vi.setSystemTime(new Date('2026-12-13T13:00:00.000Z'));
    (scheduler as any).isRunning = true;
    await scheduler.runExtraction(
      { name: 'tarefas', mode: 'incremental', intervalSec: 3600, offsetSec: 2700, enabled: true },
      new Date()
    );
    expect(spy).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
