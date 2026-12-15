import { describe, expect, it, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import {
  bucketTimelinePoints,
  buildBlockingChains,
  buildProcessInstanceKey,
  buildSiplanIncidentReport,
  computeAlertRulesLiveEvaluations,
  computeCollectorBackoffSeconds,
  computeCostlyQueriesDelta,
  computeFileIoLatencyDelta,
  computeWaitStatsDelta,
  DEFAULT_ALERT_RULES,
  evaluateAlertsWithHysteresis,
  evaluateMemoryPressureEvidence,
  evaluateWebriSessionAssociation,
  formatMetricOrMissing,
  generateEvidenceDiagnostics,
  isSignificantBlockingContention,
  SRVSQL_VISUAL_BLOCKING_WARNING_MIN_SECONDS,
  SRVSQL_VISUAL_BLOCKING_WARNING_MIN_SESSIONS,
  sortCostlyQueries,
  sortDatabaseSpaces,
  sortFileIoDeltas,
} from '@/lib/srvsql-performance/engine';
import {
  buildSrvsqlPerformanceSnapshot,
  getOrCreateTenantState,
  ingestCollectorSample,
  pruneSamplesByRetention,
  recordCollectorFailure,
  resetAlertRulesConfig,
  updateAlertRulesConfig,
  type RawCollectorIngestPayload,
} from '@/lib/srvsql-performance/store';

const mockRequireRole = vi.fn();

vi.mock('@/lib/auth-helpers', () => ({
  requireRole: (...roles: string[]) => mockRequireRole(...roles),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    $executeRawUnsafe: vi.fn().mockResolvedValue(0),
    $queryRawUnsafe: vi.fn().mockResolvedValue([]),
  },
}));

describe('Módulo Performance do SRVSQL — Validação Técnica (Seção 11)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. Falta de permissão VIEW SERVER STATE: explicita a limitação sem inventar dados ou zeros', () => {
    const snap = buildSrvsqlPerformanceSnapshot(
      'tenant-test-perms',
      'FALTA_PERMISSAO_VIEW_SERVER_STATE',
      '30m',
    );

    expect(snap.overallHealth).toBe('SEM_DADOS');
    expect(snap.dataSourceMode).toBe('PARTIAL_LIVE_NO_VIEW_SERVER_STATE');
    expect(snap.sqlMetadata.hasViewServerState).toBe(false);
    expect(snap.sqlMetadata.productVersion).toBe('11.0.7507.2');
    expect(snap.kpis.blockedSessionsCount).toBeNull();
    expect(snap.kpis.serverCpuPercent).toBeNull();
    expect(snap.coverageSources.find((c) => c.id === 'cov-sql-dmvs')?.status).toBe('SEM_PERMISSAO');
    expect(snap.diagnostics.some((d) => d.id === 'diag-missing-view-server-state')).toBe(true);
  });

  it('2. SQL e coletor indisponíveis: retorna COLETOR_INDISPONIVEL com métricas nulas (nunca zero nem verde)', () => {
    const snap = buildSrvsqlPerformanceSnapshot(
      'tenant-test-offline',
      'COLETOR_INDISPONIVEL',
      '30m',
    );

    expect(snap.overallHealth).toBe('COLETOR_INDISPONIVEL');
    expect(snap.collectorHealth.status).toBe('OFFLINE');
    expect(snap.kpis.serverCpuPercent).toBeNull();
    expect(snap.kpis.memoryUsedPercent).toBeNull();
    expect(snap.kpis.diskWriteLatencyMs).toBeNull();
    expect(snap.kpis.blockedSessionsCount).toBeNull();
    expect(snap.timeline.every((pt) => pt.cpuPercent === null)).toBe(true);
  });

  it('3. Reinicialização do SQL Server e reset de contadores: descarta deltas negativos e acumulados desde o boot', () => {
    // 3a. Mudança de sqlserver_start_time (reinicialização do serviço)
    const restartDelta = computeWaitStatsDelta({
      previousSample: [
        { waitType: 'LCK_M_X', waitingTasksCount: 500, waitTimeMs: 900000, maxWaitTimeMs: 50000, signalWaitTimeMs: 2000 },
      ],
      currentSample: [
        { waitType: 'LCK_M_X', waitingTasksCount: 10, waitTimeMs: 4000, maxWaitTimeMs: 1000, signalWaitTimeMs: 50 },
      ],
      previousSqlStartTime: '2026-10-28T06:12:04.000Z',
      currentSqlStartTime: '2026-11-11T14:10:00.000Z',
    });

    expect(restartDelta.counterResetDetected).toBe(true);
    expect(restartDelta.items).toHaveLength(0);
    expect(restartDelta.totalWaitDeltaMs).toBe(0);

    // 3b. Reset manual de contadores (delta negativo sem mudança de start_time)
    const negativeDelta = computeWaitStatsDelta({
      previousSample: [
        { waitType: 'WRITELOG', waitingTasksCount: 1000, waitTimeMs: 250000, maxWaitTimeMs: 500, signalWaitTimeMs: 3000 },
      ],
      currentSample: [
        { waitType: 'WRITELOG', waitingTasksCount: 12, waitTimeMs: 300, maxWaitTimeMs: 40, signalWaitTimeMs: 10 },
      ],
    });
    expect(negativeDelta.counterResetDetected).toBe(true);
    expect(negativeDelta.items).toHaveLength(0);

    // 3c. Reset em sys.dm_io_virtual_file_stats
    const fileReset = computeFileIoLatencyDelta({
      previousFiles: [
        {
          databaseId: 5,
          databaseName: 'WEBRI',
          fileId: 2,
          logicalName: 'WEBRI_Log',
          fileType: 'LOG',
          volumeMountPoint: 'L:\\',
          sampleMs: 500000,
          numOfReads: 100,
          numOfBytesRead: 819200,
          ioStallReadMs: 400,
          numOfWrites: 5000,
          numOfBytesWritten: 40960000,
          ioStallWriteMs: 25000,
        },
      ],
      currentFiles: [
        {
          databaseId: 5,
          databaseName: 'WEBRI',
          fileId: 2,
          logicalName: 'WEBRI_Log',
          fileType: 'LOG',
          volumeMountPoint: 'L:\\',
          sampleMs: 10000,
          numOfReads: 5,
          numOfBytesRead: 40960,
          ioStallReadMs: 10,
          numOfWrites: 20,
          numOfBytesWritten: 163840,
          ioStallWriteMs: 80,
        },
      ],
    });
    expect(fileReset.counterResetDetected).toBe(true);
    expect(fileReset.items[0]?.writeLatencyDeltaMs).toBeNull();
  });

  it('4. Cadeia de bloqueio: identifica bloqueador raiz ocioso (sleeping com open_transaction_count > 0) e bloqueios em cascata', () => {
    const snap = buildSrvsqlPerformanceSnapshot('tenant-test-block', 'LENTIDAO_BLOQUEIO', '30m');
    expect(snap.blockingChains).toHaveLength(1);

    const chain = snap.blockingChains[0]!;
    expect(chain.rootBlockerSessionId).toBe(72);
    expect(chain.isIdleInTransactionRootBlocker).toBe(true);
    expect(chain.totalBlockedSessions).toBe(7);
    expect(chain.maxBlockedWaitTimeMs).toBe(252000);

    // Verifica bloqueio indireto em cascata (sessão 91 bloqueada pela 88, que está bloqueada pela 72)
    const node91 = chain.nodes.find((n) => n.sessionId === 91);
    expect(node91?.blockingSessionId).toBe(88);
    expect(node91?.depth).toBe(2);
  });

  it('5. Timeout de coleta, backoff exponencial e auto-throttling quando orçamento é excedido', () => {
    expect(computeCollectorBackoffSeconds(0, 30)).toBe(30);
    expect(computeCollectorBackoffSeconds(1, 30)).toBe(30);
    expect(computeCollectorBackoffSeconds(2, 30)).toBe(60);
    expect(computeCollectorBackoffSeconds(3, 30)).toBe(120);
    expect(computeCollectorBackoffSeconds(10, 30)).toBe(600);

    const budgetAfterTimeout = recordCollectorFailure(
      'tenant-timeout-test',
      'RequestError: Timeout: Request failed to complete in 5000ms',
      true,
    );
    expect(budgetAfterTimeout.consecutiveFailures).toBe(1);
    expect(budgetAfterTimeout.autoThrottled).toBe(true);
  });

  it('6. Dados atrasados e histerese de alertas: dispara alerta de atraso, agrupa repetições e só resolve após histerese', () => {
    const firstPass = evaluateAlertsWithHysteresis({
      rules: DEFAULT_ALERT_RULES,
      existingAlerts: [],
      observedAtIso: '2026-11-11T17:30:00.000Z',
      metrics: {
        maxBlockedDurationSeconds: 60,
        blockedSessionsCount: 4,
        rootBlockerSessionId: 72,
        maxDiskWriteLatencyMs: 8,
        maxDiskReadLatencyMs: 6,
        provenMemoryPressureScore: 0,
        cpuPercent: 12,
        minVolumeFreePercent: 40,
        criticalServiceStoppedCount: 0,
        collectorDelaySeconds: 180,
      },
    });

    const activeBlockingAlert = firstPass.find((a) => a.ruleId === 'rule-blocking-duration' && a.active);
    const activeStaleAlert = firstPass.find((a) => a.ruleId === 'rule-collector-stale' && a.active);
    expect(activeBlockingAlert?.severity).toBe('CRITICAL');
    expect(activeBlockingAlert?.occurrencesCount).toBe(1);
    expect(activeStaleAlert?.severity).toBe('WARNING');

    // Repetição agrupa no mesmo alerta (occurrencesCount = 2) sem duplicar linhas
    const secondPass = evaluateAlertsWithHysteresis({
      rules: DEFAULT_ALERT_RULES,
      existingAlerts: firstPass,
      observedAtIso: '2026-11-11T17:30:30.000Z',
      metrics: {
        maxBlockedDurationSeconds: 75,
        blockedSessionsCount: 5,
        rootBlockerSessionId: 72,
        maxDiskWriteLatencyMs: 8,
        maxDiskReadLatencyMs: 6,
        provenMemoryPressureScore: 0,
        cpuPercent: 12,
        minVolumeFreePercent: 40,
        criticalServiceStoppedCount: 0,
        collectorDelaySeconds: 90, // abaixo de 120s mas ainda acima da histerese de recuperação (60s): permanece ativo!
      },
    });

    expect(secondPass.filter((a) => a.ruleId === 'rule-blocking-duration')).toHaveLength(1);
    expect(secondPass.find((a) => a.ruleId === 'rule-blocking-duration')?.occurrencesCount).toBe(2);
    expect(secondPass.find((a) => a.ruleId === 'rule-collector-stale')?.active).toBe(true);

    // Quando cai abaixo do limite de histerese (<= 5s para bloqueio e <= 60s para coletor), resolve
    const resolvedPass = evaluateAlertsWithHysteresis({
      rules: DEFAULT_ALERT_RULES,
      existingAlerts: secondPass,
      observedAtIso: '2026-11-11T17:31:00.000Z',
      metrics: {
        maxBlockedDurationSeconds: 0,
        blockedSessionsCount: 0,
        rootBlockerSessionId: null,
        maxDiskWriteLatencyMs: 5,
        maxDiskReadLatencyMs: 4,
        provenMemoryPressureScore: 0,
        cpuPercent: 8,
        minVolumeFreePercent: 40,
        criticalServiceStoppedCount: 0,
        collectorDelaySeconds: 15,
      },
    });

    expect(resolvedPass.find((a) => a.ruleId === 'rule-blocking-duration')?.active).toBe(false);
    expect(resolvedPass.find((a) => a.ruleId === 'rule-collector-stale')?.active).toBe(false);
  });

  it('7. Retenção e limite de armazenamento: remove amostras expiradas e limita quantidade máxima', () => {
    const baseSamples = Array.from({ length: 10 }, (_, idx) => ({
      observedAt: new Date(Date.parse('2026-11-11T17:00:00.000Z') + idx * 60000).toISOString(),
    })) as unknown as RawCollectorIngestPayload[];

    const pruned = pruneSamplesByRetention(baseSamples, {
      retentionDays: 14,
      maxStoredSnapshots: 4,
      nowIso: '2026-11-11T17:15:00.000Z',
    });

    expect(pruned.kept).toHaveLength(4);
    expect(pruned.prunedCount).toBe(6);
    expect(pruned.kept[0].observedAt).toBe('2026-11-11T17:06:00.000Z');
  });

  it('8. Controle de acesso na rota /api/v1/operacoes/srvsql-performance: bloqueia usuários sem permissão com 403', async () => {
    mockRequireRole.mockRejectedValueOnce(new Error('Acesso negado: perfil insuficiente'));
    const { GET } = await import('@/app/api/v1/operacoes/srvsql-performance/route');

    const req = new NextRequest('http://localhost:3000/api/v1/operacoes/srvsql-performance');
    const res = await GET(req);
    expect(res.status).toBe(403);
  });

  it('9. Diferença entre dado ausente (null -> "Sem dados") e valor zero (0 -> "0") + avaliação de memória e dossiê SIPLAN', () => {
    expect(formatMetricOrMissing(null, '%')).toBe('Sem dados');
    expect(formatMetricOrMissing(undefined, ' ms')).toBe('Sem dados');
    expect(formatMetricOrMissing(Number.NaN, '%')).toBe('Sem dados');
    expect(formatMetricOrMissing(0, '%')).toBe('0%');
    expect(formatMetricOrMissing(0, '')).toBe('0');

    // Não conclui falta de memória apenas porque o SQL Server usa 40 GB (79% da RAM)
    const normalBufferPool = evaluateMemoryPressureEvidence({
      windowsMemory: {
        totalPhysicalMb: 65536,
        availablePhysicalMb: 13762,
        usedPhysicalMb: 51774,
        usedPercent: 79,
        committedMb: 54100,
        commitLimitMb: 73728,
        commitPercent: 73.4,
        pagesPerSec: 4,
        pageInputsPerSec: 2,
        pageFaultsPerSec: 190,
        windowsMemoryPressure: 'NORMAL',
      },
      sqlMemory: {
        totalServerMemoryMb: 40960,
        targetServerMemoryMb: 40960,
        maxServerMemoryConfigMb: 40960,
        minServerMemoryConfigMb: 8192,
        sqlProcessWorkingSetMb: 41320,
        sqlProcessPrivateMb: 40960,
        pageLifeExpectancySec: 4820,
        bufferCacheHitRatioPercent: 99.7,
        memoryGrantsPending: 0,
        memoryGrantsActive: 2,
        grantedWorkspaceMemoryMb: 512,
        maxWorkspaceMemoryMb: 8192,
        processPhysicalMemoryLow: false,
        processVirtualMemoryLow: false,
      },
      waitStatsDelta: [],
    });
    expect(normalBufferPool.isMemoryPressureProven).toBe(false);
    expect(normalBufferPool.severity).toBe('NORMAL');

    // Chave de processo combina PID + horário de início
    expect(buildProcessInstanceKey(6120, '2026-11-04T08:02:19.000Z')).toBe(
      '6120:2026-11-04T08:02:19.000Z',
    );

    // Dossiê SIPLAN não vaza senhas nem connection strings
    const snap = buildSrvsqlPerformanceSnapshot('tenant-dossier', 'LENTIDAO_BLOQUEIO', '30m');
    const dossier = buildSiplanIncidentReport(snap);
    const serialized = JSON.stringify(dossier);
    expect(serialized).not.toContain('SQL_SERVER_PASSWORD');
    expect(serialized).not.toContain('CONNECTOR_SECRET');
    expect(dossier.blockingAndWaitsEvidence.blockingChains[0]?.rootBlockerSessionId).toBe(72);
  });

  it('10. Telemetria oficial do SRVSQL (LIVE_OR_REAL): reflete métricas reais coletadas no 10.0.0.25 com VIEW SERVER STATE ativo', () => {
    const liveSnap = buildSrvsqlPerformanceSnapshot('tenant-live-srvsql', 'LIVE_OR_REAL', '30m');

    expect(liveSnap.dataSourceMode).toBe('LIVE_COLLECTOR');
    expect(liveSnap.overallHealth).toBe('ATENCAO');
    expect(liveSnap.sqlMetadata.hasViewServerState).toBe(true);
    expect(liveSnap.sqlMetadata.serverName).toBe('SRVSQL');
    expect(liveSnap.sqlMetadata.productVersion).toBe('11.0.7507.2');
    expect(liveSnap.sqlMetadata.majorVersion).toBe(11);
    expect(liveSnap.windowsMemory.totalPhysicalMb).toBe(73999.6);
    expect(liveSnap.sqlMemory.maxServerMemoryConfigMb).toBe(40000);
    expect(liveSnap.sqlMemory.pageLifeExpectancySec).toBe(7789);
    expect(liveSnap.kpis.diskWriteLatencyMs).toBe(54);
    expect(liveSnap.kpis.blockedSessionsCount).toBe(0);
    expect(liveSnap.costlyQueries.length).toBeGreaterThanOrEqual(5);
  });

  it('11. Amostra ao vivo saudável sem bloqueios e delta de disco 0 ms resulta em NORMAL (sem falso positivo Crítico nem incidente demo)', async () => {
    const tId = 'tenant-srvsql-healthy-real';
    const baseSample = {
      observedAt: new Date(Date.now() - 40000).toISOString(),
      collectionDurationMs: 42,
      simpleConnectivityPingMs: 2,
      cpuTotalPercent: 14,
      sqlCpuPercent: 4,
      cpuCount: 10,
      totalUserSessionsCount: 605,
      sqlMetadata: {
        serverName: 'SRVSQL',
        machineName: 'SRVSQL',
        instanceName: 'MSSQLSERVER',
        edition: 'Standard Edition (64-bit)',
        productVersion: '11.0.7507.2',
        productLevel: 'SP4',
        majorVersion: 11,
        sqlServerStartTime: '2026-11-11T16:11:46.083',
        loginUsed: 'fiorix_connector',
        hasViewServerState: true,
        hasViewServerPerformanceState: false,
        hasViewAnyDefinition: true,
        queryStoreSupported: false,
        queryStoreEnabled: null,
        requiredPermissionLabel: 'VIEW SERVER STATE ativo',
      },
      windowsMemory: {
        totalPhysicalMb: 73999.6,
        availablePhysicalMb: 14540.8,
        usedPhysicalMb: 59458.8,
        usedPercent: 80,
        committedMb: 60100,
        commitLimitMb: 85000,
        commitPercent: 70.7,
        pagesPerSec: null,
        pageInputsPerSec: null,
        pageFaultsPerSec: null,
        windowsMemoryPressure: 'NORMAL' as const,
      },
      // Simula volume grande com latência acumulada desde o boot alta que antes causava falso positivo CRÍTICO
      windowsVolumes: [
        {
          volume: 'D:',
          label: 'Volume SQL D:\\',
          role: 'SQL_DATA' as const,
          readLatencyMs: 65,
          writeLatencyMs: 54,
          readsPerSec: null,
          writesPerSec: null,
          throughputMbPerSec: null,
          queueLength: null,
          freeSpaceGb: 45,
          totalSpaceGb: 600,
          freePercent: 7.5,
        },
      ],
      windowsNetwork: [],
      windowsProcesses: [],
      windowsServices: [
        {
          serviceName: 'SQLSERVERAGENT',
          displayName: 'SQL Server Agent (MSSQLSERVER)',
          state: 'STOPPED' as const,
          startMode: 'MANUAL' as const,
          pid: null,
          processName: 'SQLAGENT.EXE',
          processStartTimeIso: null,
          belongsToWebri: false,
          webriConfidence: 'ALTA' as const,
          category: 'SQL_SERVER' as const,
          notes: 'Manual',
        },
      ],
      concurrentEvents: [],
      activeSessions: [],
      waitStatsRaw: [
        {
          waitType: 'PAGEIOLATCH_SH',
          waitingTasksCount: 900000,
          waitTimeMs: 45000000,
          maxWaitTimeMs: 220,
          signalWaitTimeMs: 5000,
        },
      ],
      fileIoRaw: [
        {
          databaseId: 5,
          databaseName: 'WEBRI',
          fileId: 1,
          logicalName: 'WebRI_Data',
          fileType: 'ROWS' as const,
          volumeMountPoint: 'D:\\',
          sampleMs: 100000,
          numOfReads: 50000,
          numOfBytesRead: 409600000,
          ioStallReadMs: 3250000,
          numOfWrites: 20000,
          numOfBytesWritten: 163840000,
          ioStallWriteMs: 1080000,
        },
      ],
      sqlMemory: {
        totalServerMemoryMb: 40038,
        targetServerMemoryMb: 39936,
        maxServerMemoryConfigMb: 39936,
        minServerMemoryConfigMb: 0,
        sqlProcessWorkingSetMb: 40038,
        sqlProcessPrivateMb: 40038,
        pageLifeExpectancySec: 1933,
        bufferCacheHitRatioPercent: 99.8,
        memoryGrantsPending: 0,
        memoryGrantsActive: 0,
        grantedWorkspaceMemoryMb: 0,
        maxWorkspaceMemoryMb: null,
        processPhysicalMemoryLow: false,
        processVirtualMemoryLow: false,
      },
      databaseSpaces: [],
      costlyQueries: [],
    };

    ingestCollectorSample(tId, baseSample);
    ingestCollectorSample(tId, {
      ...baseSample,
      observedAt: new Date(Date.now() - 10000).toISOString(),
      cpuTotalPercent: 15,
      waitStatsRaw: [
        {
          waitType: 'PAGEIOLATCH_SH',
          waitingTasksCount: 900005,
          waitTimeMs: 45000010, // delta apenas 10ms no intervalo
          maxWaitTimeMs: 220,
          signalWaitTimeMs: 5000,
        },
      ],
      fileIoRaw: [
        {
          ...baseSample.fileIoRaw[0]!,
          sampleMs: 130000,
          numOfReads: 50010,
          ioStallReadMs: 3250005, // delta leitura ~0.5ms
          numOfWrites: 20010,
          ioStallWriteMs: 1080004, // delta escrita ~0.4ms
        },
      ],
    });

    const snap = buildSrvsqlPerformanceSnapshot(tId, 'LIVE_OR_REAL', '30m');
    expect(snap.dataSourceMode).toBe('LIVE_COLLECTOR');
    expect(snap.overallHealth).toBe('NORMAL');
    expect(snap.kpis.diskWriteLatencyMs).toBe(0);
    expect(snap.kpis.blockedSessionsCount).toBe(0);
    expect(snap.userIncidents).toHaveLength(0);

    // Rota GET força sempre telemetria real mesmo se query param tentar cenário simulado
    mockRequireRole.mockResolvedValueOnce({ id: 'u1', tenantId: tId, role: 'MASTER' });
    const { GET } = await import('@/app/api/v1/operacoes/srvsql-performance/route');
    const req = new NextRequest(
      'http://localhost:3000/api/v1/operacoes/srvsql-performance?scenario=LENTIDAO_BLOQUEIO&window=30m',
    );
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.activeScenario).toBe('LIVE_OR_REAL');
    expect(body.dataSourceMode).toBe('LIVE_COLLECTOR');
  });

  it('12. Histerese rebaixa CRITICAL -> WARNING, ordena bloqueador por maior espera, identifica Mashup/ECKSISTEMAS 94.5% e filtra pico I/O < 5 ops', () => {
    // 1. Histerese CRITICAL -> WARNING -> RESOLVED (evita trava permanente em CRITICAL aos 14.1s)
    const stepCrit = evaluateAlertsWithHysteresis({
      rules: DEFAULT_ALERT_RULES,
      existingAlerts: [],
      observedAtIso: '2026-11-13T19:15:00.000Z',
      metrics: {
        maxBlockedDurationSeconds: 55,
        blockedSessionsCount: 4,
        rootBlockerSessionId: 561,
        maxDiskWriteLatencyMs: 2,
        maxDiskReadLatencyMs: 1,
        provenMemoryPressureScore: 0,
        cpuPercent: 25,
        minVolumeFreePercent: 30,
        criticalServiceStoppedCount: 0,
        collectorDelaySeconds: 5,
      },
    });
    expect(stepCrit.find((a) => a.ruleId === 'rule-blocking-duration')?.severity).toBe('CRITICAL');

    const stepDowngrade = evaluateAlertsWithHysteresis({
      rules: DEFAULT_ALERT_RULES,
      existingAlerts: stepCrit,
      observedAtIso: '2026-11-13T19:20:44.000Z',
      metrics: {
        maxBlockedDurationSeconds: 14.1, // acima da recuperação (5s), abaixo de warning (15s)
        blockedSessionsCount: 4,
        rootBlockerSessionId: 66,
        maxDiskWriteLatencyMs: 3,
        maxDiskReadLatencyMs: 1,
        provenMemoryPressureScore: 0,
        cpuPercent: 25,
        minVolumeFreePercent: 30,
        criticalServiceStoppedCount: 0,
        collectorDelaySeconds: 5,
      },
    });
    const downgraded = stepDowngrade.find((a) => a.ruleId === 'rule-blocking-duration');
    expect(downgraded?.active).toBe(true);
    expect(downgraded?.severity).toBe('WARNING');

    const stepResolved = evaluateAlertsWithHysteresis({
      rules: DEFAULT_ALERT_RULES,
      existingAlerts: stepDowngrade,
      observedAtIso: '2026-11-13T19:25:00.000Z',
      metrics: {
        maxBlockedDurationSeconds: 0,
        blockedSessionsCount: 0,
        rootBlockerSessionId: null,
        maxDiskWriteLatencyMs: 0,
        maxDiskReadLatencyMs: 0,
        provenMemoryPressureScore: 0,
        cpuPercent: 20,
        minVolumeFreePercent: 30,
        criticalServiceStoppedCount: 0,
        collectorDelaySeconds: 5,
      },
    });
    expect(stepResolved.find((a) => a.ruleId === 'rule-blocking-duration')?.active).toBe(false);

    // 2. Ordenação de cadeias prioriza maior espera (maxBlockedWaitTimeMs)
    const chains = buildBlockingChains([
      {
        sessionId: 10, loginName: 'u1', hostName: 'EST-1', programName: 'WEBRI', databaseName: 'WEBRI',
        sessionStatus: 'sleeping', requestStatus: null, command: null, waitType: null, waitTimeMs: null,
        waitResource: null, blockingSessionId: null, cpuTimeMs: 10, elapsedTimeMs: 10, logicalReads: 10, writes: 1,
        openTransactionCount: 1, transactionBeginTimeIso: null, lastRequestStartTimeIso: null, lastRequestEndTimeIso: null,
        queryHash: null, queryPlanHash: null, operationSummary: 'Idle tx', isWebriAssociated: true, webriConfidence: 'ALTA', webriMatchReason: 'WEBRI',
      },
      {
        sessionId: 11, loginName: 'u1', hostName: 'EST-2', programName: 'WEBRI', databaseName: 'WEBRI',
        sessionStatus: 'suspended', requestStatus: 'suspended', command: 'SELECT', waitType: 'LCK_M_S', waitTimeMs: 15000,
        waitResource: 'KEY', blockingSessionId: 10, cpuTimeMs: 5, elapsedTimeMs: 15000, logicalReads: 1, writes: 0,
        openTransactionCount: 0, transactionBeginTimeIso: null, lastRequestStartTimeIso: null, lastRequestEndTimeIso: null,
        queryHash: null, queryPlanHash: null, operationSummary: 'Blocked', isWebriAssociated: true, webriConfidence: 'ALTA', webriMatchReason: 'WEBRI',
      },
      {
        sessionId: 12, loginName: 'u1', hostName: 'EST-3', programName: 'WEBRI', databaseName: 'WEBRI',
        sessionStatus: 'suspended', requestStatus: 'suspended', command: 'SELECT', waitType: 'LCK_M_S', waitTimeMs: 12000,
        waitResource: 'KEY', blockingSessionId: 10, cpuTimeMs: 5, elapsedTimeMs: 12000, logicalReads: 1, writes: 0,
        openTransactionCount: 0, transactionBeginTimeIso: null, lastRequestStartTimeIso: null, lastRequestEndTimeIso: null,
        queryHash: null, queryPlanHash: null, operationSummary: 'Blocked', isWebriAssociated: true, webriConfidence: 'ALTA', webriMatchReason: 'WEBRI',
      },
      {
        sessionId: 561, loginName: 'pbi', hostName: 'SRVSQL', programName: 'Mashup Engine', databaseName: 'CdsA',
        sessionStatus: 'running', requestStatus: 'running', command: 'SELECT', waitType: null, waitTimeMs: 0,
        waitResource: null, blockingSessionId: null, cpuTimeMs: 1000, elapsedTimeMs: 227100, logicalReads: 5000, writes: 0,
        openTransactionCount: 1, transactionBeginTimeIso: null, lastRequestStartTimeIso: null, lastRequestEndTimeIso: null,
        queryHash: null, queryPlanHash: null, operationSummary: 'Power BI', isWebriAssociated: false, webriConfidence: 'NAO_ASSOCIADO', webriMatchReason: 'Mashup',
      },
      {
        sessionId: 562, loginName: 'u2', hostName: 'SRVSQL', programName: 'WEBRI', databaseName: 'CdsA',
        sessionStatus: 'suspended', requestStatus: 'suspended', command: 'SELECT', waitType: 'LCK_M_IX', waitTimeMs: 227100,
        waitResource: 'TAB', blockingSessionId: 561, cpuTimeMs: 1, elapsedTimeMs: 227100, logicalReads: 1, writes: 0,
        openTransactionCount: 0, transactionBeginTimeIso: null, lastRequestStartTimeIso: null, lastRequestEndTimeIso: null,
        queryHash: null, queryPlanHash: null, operationSummary: 'Blocked', isWebriAssociated: false, webriConfidence: 'NAO_ASSOCIADO', webriMatchReason: 'CdsA',
      },
    ]);
    expect(chains[0]?.rootBlockerSessionId).toBe(561);
    expect(chains[0]?.maxBlockedWaitTimeMs).toBe(227100);

    // 3. Classificação Mashup Engine e fiorix_connector como NÃO associados ao WEBRI
    const defaultCfg = buildSrvsqlPerformanceSnapshot('tenant-live-check-12', 'LENTIDAO_BLOQUEIO', '30m').webriConfig;
    const pbiAssoc = evaluateWebriSessionAssociation(
      { databaseName: 'WEBRI', loginName: 'NT AUTHORITY\\SYSTEM', programName: 'Mashup Engine', hostName: 'SRVSQL' },
      defaultCfg,
    );
    expect(pbiAssoc.isWebriAssociated).toBe(false);
    expect(pbiAssoc.reason).toContain('Mashup Engine');

    const collectorAssoc = evaluateWebriSessionAssociation(
      { databaseName: 'WEBRI', loginName: 'fiorix_connector', programName: 'node-mssql', hostName: 'SRVFILES' },
      defaultCfg,
    );
    expect(collectorAssoc.isWebriAssociated).toBe(false);
    expect(collectorAssoc.reason).toContain('Coletor');

    // 4. Snapshot LIVE_OR_REAL com ECKSISTEMAS 94.5%, AUTO_SHRINK, Zabbix PASSIVE_REJECTED e pico I/O < 5 escritas descartado
    const tId = `tenant-live-12-${Date.now()}`;
    const baseTime = Date.now() - 25_000;
    const sample1: RawCollectorIngestPayload = {
      observedAt: new Date(baseTime).toISOString(),
      collectorVersion: 'v2.6.13',
      connectorHost: 'SRVFILES',
      simpleConnectivityPingMs: 4,
      sqlMetadata: {
        serverName: 'SRVSQL', machineName: 'SRVSQL', instanceName: 'MSSQLSERVER',
        edition: 'Standard Edition (64-bit)', productVersion: '11.0.7507.2', productLevel: 'SP4', majorVersion: 11,
        sqlServerStartTime: '2026-11-01T06:00:00.000Z', loginUsed: 'fiorix_connector',
        hasViewServerState: true, hasViewServerPerformanceState: false, hasViewAnyDefinition: true,
        queryStoreSupported: false, queryStoreEnabled: null, requiredPermissionLabel: 'VIEW SERVER STATE',
      },
      zabbixProbe: {
        host: 'srvsql', port: 10050, tcpReachable: true, agentProcessDetected: true,
        status: 'PASSIVE_REJECTED_BY_WHITELIST_OR_PSK',
        detail: 'Porta TCP 10050 aberta em SRVSQL; passivo restrito por Server=.',
        checkedAt: new Date(baseTime).toISOString(),
      },
      cpuTotalPercent: 30,
      sqlCpuPercent: 18,
      cpuCount: 10,
      windowsMemory: {
        totalPhysicalMb: 73999.6, availablePhysicalMb: 14500, usedPhysicalMb: 59499.6, usedPercent: 80,
        committedMb: 60000, commitLimitMb: 85000, commitPercent: 70,
        pagesPerSec: null, pageInputsPerSec: null, pageFaultsPerSec: null, windowsMemoryPressure: 'NORMAL',
      },
      windowsVolumes: [{
        volume: 'D:\\', label: 'SQL Data', role: 'SQL_DATA', readLatencyMs: null, writeLatencyMs: null,
        readsPerSec: null, writesPerSec: null, throughputMbPerSec: null, queueLength: null,
        freeSpaceGb: 45, totalSpaceGb: 600, freePercent: 7.5,
      }],
      windowsNetwork: [],
      windowsProcesses: [],
      windowsServices: [],
      concurrentEvents: [],
      activeSessions: [],
      waitStatsRaw: [{ waitType: 'CXPACKET', waitingTasksCount: 100, waitTimeMs: 1000, maxWaitTimeMs: 10, signalWaitTimeMs: 100 }],
      fileIoRaw: [
        {
          databaseId: 5, databaseName: 'WEBRI', fileId: 1, logicalName: 'WebRI_Data', fileType: 'ROWS',
          volumeMountPoint: 'D:\\', sampleMs: 100000, numOfReads: 50000, numOfBytesRead: 409600000,
          ioStallReadMs: 3250000, numOfWrites: 20000, numOfBytesWritten: 163840000, ioStallWriteMs: 1080000,
        },
        {
          databaseId: 9, databaseName: 'OUTRO', fileId: 2, logicalName: 'OUTRO_log', fileType: 'LOG',
          volumeMountPoint: 'D:\\', sampleMs: 100000, numOfReads: 100, numOfBytesRead: 10000,
          ioStallReadMs: 100, numOfWrites: 500, numOfBytesWritten: 100000, ioStallWriteMs: 500,
        },
      ],
      sqlMemory: {
        totalServerMemoryMb: 40000, targetServerMemoryMb: 40000, maxServerMemoryConfigMb: 40000, minServerMemoryConfigMb: 0,
        sqlProcessWorkingSetMb: 40000, sqlProcessPrivateMb: 40000, pageLifeExpectancySec: 450,
        bufferCacheHitRatioPercent: 99.94, memoryGrantsPending: 0, memoryGrantsActive: 0,
        grantedWorkspaceMemoryMb: 0, maxWorkspaceMemoryMb: null, processPhysicalMemoryLow: false, processVirtualMemoryLow: false,
      },
      databaseSpaces: [
        {
          databaseName: 'ECKSISTEMAS', recoveryModel: 'FULL', dataTotalMb: 10000, dataUsedMb: null,
          logTotalMb: 71800, logUsedMb: 67890, logUsedPercent: 94.5, logReuseWaitDesc: 'LOG_BACKUP',
          isTempdb: false, isAutoShrinkOn: false, pageVerifyOption: 'CHECKSUM',
        },
        {
          databaseName: 'WEBRI', recoveryModel: 'SIMPLE', dataTotalMb: 450000, dataUsedMb: null,
          logTotalMb: 1024, logUsedMb: 186, logUsedPercent: 18.2, logReuseWaitDesc: 'NOTHING',
          isTempdb: false, isAutoShrinkOn: true, pageVerifyOption: 'NONE',
        },
      ],
      costlyQueries: [],
    };

    ingestCollectorSample(tId, sample1);
    ingestCollectorSample(tId, {
      ...sample1,
      observedAt: new Date(Date.now() - 5_000).toISOString(),
      waitStatsRaw: [{ waitType: 'CXPACKET', waitingTasksCount: 105, waitTimeMs: 1010, maxWaitTimeMs: 10, signalWaitTimeMs: 100 }],
      fileIoRaw: [
        { ...sample1.fileIoRaw![0]!, sampleMs: 120000, numOfReads: 50010, ioStallReadMs: 3250004, numOfWrites: 20010, ioStallWriteMs: 1080003 },
        // Apenas 2 escritas com 80 ms de média -> ruído estatístico < 5 ops deve ser ignorado!
        { ...sample1.fileIoRaw![1]!, sampleMs: 120000, numOfReads: 100, ioStallReadMs: 100, numOfWrites: 502, ioStallWriteMs: 660 },
      ],
    });

    const snap = buildSrvsqlPerformanceSnapshot(tId, 'LIVE_OR_REAL', '30m');
    expect(snap.collectorHealth.collectorVersion).toBe('v2.6.13-srvsql-live');
    expect(snap.kpis.diskWriteLatencyMs).toBe(0);
    // Banco auxiliar nao-WEBRI (ECKSISTEMAS) aguardando LOG_BACKUP sem contencao WRITELOG/bloqueios nao gera falso alerta de lentidao
    expect(snap.overallHealth).toBe('NORMAL');
    expect(snap.diagnostics.some((d) => d.id === 'diag-log-backup-saturation' && d.severity === 'INFORMATIVO')).toBe(true);
    expect(snap.diagnostics.some((d) => d.id === 'diag-db-autoshrink-pageverify' && d.severity === 'INFORMATIVO')).toBe(true);
    const zabbixCov = snap.coverageSources.find((c) => c.id === 'cov-zabbix-agent2');
    const connCov = snap.coverageSources.find((c) => c.id === 'cov-sql-connectivity');
    expect(zabbixCov?.status).toBe('OPCIONAL_DESATIVADO');
    expect(connCov?.remediationStep).toContain('SRVFILES');
    expect(connCov?.remediationStep).not.toContain('HCFG-001');
  });

  it('13. Banco WEBRI em LOG_BACKUP >= 85% / >= 95% mantém severidade ATENCAO / CRITICO', () => {
    const tId = `tenant-webri-log-${Date.now()}`;
    const baseMs = Date.now() - 20_000;
    const baseSample: RawCollectorIngestPayload = {
      observedAt: new Date(baseMs).toISOString(),
      collectorVersion: 'v2.6.13',
      connectorHost: 'SRVFILES',
      simpleConnectivityPingMs: 3,
      sqlMetadata: {
        serverName: 'SRVSQL', machineName: 'SRVSQL', instanceName: 'MSSQLSERVER',
        edition: 'Standard Edition (64-bit)', productVersion: '11.0.7507.2', productLevel: 'SP4', majorVersion: 11,
        sqlServerStartTime: '2026-11-01T06:00:00.000Z', loginUsed: 'fiorix_connector',
        hasViewServerState: true, hasViewServerPerformanceState: false, hasViewAnyDefinition: true,
        queryStoreSupported: false, queryStoreEnabled: null, requiredPermissionLabel: 'VIEW SERVER STATE',
      },
      cpuTotalPercent: 12,
      sqlCpuPercent: 8,
      cpuCount: 10,
      windowsMemory: {
        totalPhysicalMb: 73999.6, availablePhysicalMb: 20000, usedPhysicalMb: 53999.6, usedPercent: 73,
        committedMb: 55000, commitLimitMb: 85000, commitPercent: 65,
        pagesPerSec: null, pageInputsPerSec: null, pageFaultsPerSec: null, windowsMemoryPressure: 'NORMAL',
      },
      windowsVolumes: [],
      windowsNetwork: [],
      windowsProcesses: [],
      windowsServices: [],
      concurrentEvents: [],
      activeSessions: [],
      waitStatsRaw: [],
      fileIoRaw: [],
      sqlMemory: {
        totalServerMemoryMb: 38000, targetServerMemoryMb: 40000, maxServerMemoryConfigMb: 40000, minServerMemoryConfigMb: 0,
        sqlProcessWorkingSetMb: 38000, sqlProcessPrivateMb: 38000, pageLifeExpectancySec: 600,
        bufferCacheHitRatioPercent: 99.9, memoryGrantsPending: 0, memoryGrantsActive: 0,
        grantedWorkspaceMemoryMb: 0, maxWorkspaceMemoryMb: null, processPhysicalMemoryLow: false, processVirtualMemoryLow: false,
      },
      databaseSpaces: [
        {
          databaseName: 'WEBRI', recoveryModel: 'FULL', dataTotalMb: 450000, dataUsedMb: null,
          logTotalMb: 10240, logUsedMb: 9011, logUsedPercent: 88.0, logReuseWaitDesc: 'LOG_BACKUP',
          isTempdb: false, isAutoShrinkOn: false, pageVerifyOption: 'CHECKSUM',
        },
      ],
      costlyQueries: [],
    };

    ingestCollectorSample(tId, baseSample);
    ingestCollectorSample(tId, { ...baseSample, observedAt: new Date(Date.now() - 5_000).toISOString() });
    const snapAttn = buildSrvsqlPerformanceSnapshot(tId, 'LIVE_OR_REAL', '30m');
    expect(snapAttn.overallHealth).toBe('ATENCAO');
    expect(snapAttn.diagnostics.some((d) => d.id === 'diag-log-backup-saturation' && d.severity === 'ATENCAO')).toBe(true);

    ingestCollectorSample(tId, {
      ...baseSample,
      observedAt: new Date().toISOString(),
      databaseSpaces: [{ ...baseSample.databaseSpaces![0]!, logUsedMb: 9830, logUsedPercent: 96.0 }],
    });
    const snapCrit = buildSrvsqlPerformanceSnapshot(tId, 'LIVE_OR_REAL', '30m');
    expect(snapCrit.overallHealth).toBe('CRITICO');
    expect(snapCrit.diagnostics.some((d) => d.id === 'diag-log-backup-saturation' && d.severity === 'CRITICO')).toBe(true);
  });

  it('14. computeCostlyQueriesDelta calcula delta real entre amostras e descarta consultas sem novas execuções', () => {
    const prev = [
      {
        queryHash: '0xAABBCC',
        databaseName: 'WEBRI',
        executionCountDelta: 100,
        totalElapsedTimeDeltaMs: 500_000,
        avgElapsedTimeMs: 5_000,
        baselineAvgElapsedTimeMs: null,
        regressionRatio: null,
        totalCpuTimeDeltaMs: 120_000,
        totalLogicalReadsDelta: 900_000,
        totalWritesDelta: 1_000,
        lastWaitTypeHint: null,
        operationKind: 'CONSULTA' as const,
      },
      {
        queryHash: '0xIDLE00',
        databaseName: 'WEBRI',
        executionCountDelta: 50,
        totalElapsedTimeDeltaMs: 1_170_000,
        avgElapsedTimeMs: 23_400,
        baselineAvgElapsedTimeMs: null,
        regressionRatio: null,
        totalCpuTimeDeltaMs: 300_000,
        totalLogicalReadsDelta: 2_000_000,
        totalWritesDelta: 0,
        lastWaitTypeHint: null,
        operationKind: 'CONSULTA' as const,
      },
    ];
    const curr = [
      {
        ...prev[0]!,
        executionCountDelta: 104,
        totalElapsedTimeDeltaMs: 500_120,
        totalCpuTimeDeltaMs: 120_040,
        totalLogicalReadsDelta: 900_400,
        totalWritesDelta: 1_002,
      },
      { ...prev[1]! }, // Nenhuma execução no intervalo -> deve ser descartada!
    ];

    const delta = computeCostlyQueriesDelta({ previousQueries: prev, currentQueries: curr });
    expect(delta).toHaveLength(1);
    expect(delta[0]!.queryHash).toBe('0xAABBCC');
    expect(delta[0]!.executionCountDelta).toBe(4);
    expect(delta[0]!.totalElapsedTimeDeltaMs).toBe(120);
    expect(delta[0]!.avgElapsedTimeMs).toBe(30);

    const noExecDelta = computeCostlyQueriesDelta({ previousQueries: prev, currentQueries: prev });
    expect(noExecDelta).toHaveLength(0);
  });

  it('15. latencySemantics.userPerceivedLatencyMs vem apenas de incidentes na janela ativa (nunca de histórico acumulado)', () => {
    const tId = `tenant-latency-${Date.now()}`;
    const baseMs = Date.now() - 20_000;
    const sample: RawCollectorIngestPayload = {
      observedAt: new Date(baseMs).toISOString(),
      collectorVersion: 'v2.6.13',
      connectorHost: 'SRVFILES',
      simpleConnectivityPingMs: 2,
      cpuTotalPercent: 5,
      sqlCpuPercent: 2,
      cpuCount: 10,
      sqlMetadata: {
        serverName: 'SRVSQL', machineName: 'SRVSQL', instanceName: 'MSSQLSERVER',
        edition: 'Standard Edition (64-bit)', productVersion: '11.0.7507.2', productLevel: 'SP4', majorVersion: 11,
        sqlServerStartTime: '2026-11-01T06:00:00.000Z', loginUsed: 'fiorix_connector',
        hasViewServerState: true, hasViewServerPerformanceState: false, hasViewAnyDefinition: true,
        queryStoreSupported: false, queryStoreEnabled: null, requiredPermissionLabel: 'VIEW SERVER STATE',
      },
      costlyQueries: [
        {
          queryHash: '0xHIST99',
          databaseName: 'WEBRI',
          executionCountDelta: 10,
          totalElapsedTimeDeltaMs: 234_000,
          avgElapsedTimeMs: 23_400,
          baselineAvgElapsedTimeMs: null,
          regressionRatio: null,
          totalCpuTimeDeltaMs: 50_000,
          totalLogicalReadsDelta: 100_000,
          totalWritesDelta: 0,
          lastWaitTypeHint: null,
          operationKind: 'CONSULTA',
        },
      ],
    };

    ingestCollectorSample(tId, sample);
    ingestCollectorSample(tId, { ...sample, observedAt: new Date(Date.now() - 4_000).toISOString() });

    const snapNoIncident = buildSrvsqlPerformanceSnapshot(tId, 'LIVE_OR_REAL', '30m');
    expect(snapNoIncident.latencySemantics.userPerceivedLatencyMs).toBeNull();
    expect(snapNoIncident.latencySemantics.sqlObservedElapsedMs).toBe(0);

    getOrCreateTenantState(tId).incidents.push({
      id: 'inc-win-1',
      reportedAt: new Date().toISOString(),
      occurredAt: new Date(Date.now() - 60_000).toISOString(),
      reportedBy: 'Escrevente',
      affectedOperation: 'Lavratura WEBRI',
      perceivedDurationSeconds: 18,
      observation: 'Lentidão pontual relatada na estação',
      beforeSnapshotSummary: {
        observedAt: null, cpuPercent: null, memoryUsedPercent: null, diskWriteLatencyMs: null,
        blockedSessionsCount: null, rootBlockerSessionId: null, topWaitType: null,
      },
      afterSnapshotSummary: {
        observedAt: null, cpuPercent: null, memoryUsedPercent: null, diskWriteLatencyMs: null,
        blockedSessionsCount: null, rootBlockerSessionId: null, topWaitType: null,
      },
    });

    const snapWithIncident = buildSrvsqlPerformanceSnapshot(tId, 'LIVE_OR_REAL', '30m');
    expect(snapWithIncident.latencySemantics.userPerceivedLatencyMs).toBe(18_000);
  });

  it('16. Cobertura cov-windows-perf reflete windowsOsTelemetryAvailable de forma verdadeira', () => {
    const tId = `tenant-winos-${Date.now()}`;
    const baseSample: RawCollectorIngestPayload = {
      observedAt: new Date(Date.now() - 10_000).toISOString(),
      collectorVersion: 'v2.6.13',
      connectorHost: 'SRVFILES',
      windowsOsTelemetryAvailable: false,
      sqlMetadata: {
        serverName: 'SRVSQL', machineName: 'SRVSQL', instanceName: 'MSSQLSERVER',
        edition: 'Standard Edition (64-bit)', productVersion: '11.0.7507.2', productLevel: 'SP4', majorVersion: 11,
        sqlServerStartTime: '2026-11-01T06:00:00.000Z', loginUsed: 'fiorix_connector',
        hasViewServerState: true, hasViewServerPerformanceState: false, hasViewAnyDefinition: true,
        queryStoreSupported: false, queryStoreEnabled: null, requiredPermissionLabel: 'VIEW SERVER STATE',
      },
    };

    ingestCollectorSample(tId, baseSample);
    const snapOff = buildSrvsqlPerformanceSnapshot(tId, 'LIVE_OR_REAL', '30m');
    expect(snapOff.coverageSources.find((c) => c.id === 'cov-windows-perf')?.status).toBe('OPCIONAL_DESATIVADO');

    ingestCollectorSample(tId, {
      ...baseSample,
      observedAt: new Date().toISOString(),
      windowsOsTelemetryAvailable: true,
    });
    const snapOn = buildSrvsqlPerformanceSnapshot(tId, 'LIVE_OR_REAL', '30m');
    expect(snapOn.coverageSources.find((c) => c.id === 'cov-windows-perf')?.status).toBe('DISPONIVEL');
  });

  it('17. sortCostlyQueries ordena determinísticamente todas as 7 colunas (asc/desc) mantendo nulos/vazios no fim', () => {
    const items = [
      {
        queryHash: '0x2B',
        databaseName: 'WEBRI',
        executionCountDelta: 12,
        totalElapsedTimeDeltaMs: 768,
        avgElapsedTimeMs: 64,
        baselineAvgElapsedTimeMs: 66,
        regressionRatio: 1.0,
        totalCpuTimeDeltaMs: 120,
        totalLogicalReadsDelta: 9408,
        totalWritesDelta: 4,
        lastWaitTypeHint: 'LCK_M_X',
        operationKind: 'GRAVACAO_TRANSACIONAL' as const,
      },
      {
        queryHash: '0x0A',
        databaseName: 'SPCM_EPP',
        executionCountDelta: 179,
        totalElapsedTimeDeltaMs: 2506,
        avgElapsedTimeMs: 14,
        baselineAvgElapsedTimeMs: null,
        regressionRatio: null,
        totalCpuTimeDeltaMs: 900,
        totalLogicalReadsDelta: 264488,
        totalWritesDelta: 0,
        lastWaitTypeHint: null,
        operationKind: 'CONSULTA' as const,
      },
      {
        queryHash: '0x1C',
        databaseName: 'WEBRI',
        executionCountDelta: 3,
        totalElapsedTimeDeltaMs: 657,
        avgElapsedTimeMs: 219,
        baselineAvgElapsedTimeMs: 228,
        regressionRatio: 1.0,
        totalCpuTimeDeltaMs: 410,
        totalLogicalReadsDelta: 9660,
        totalWritesDelta: 0,
        lastWaitTypeHint: 'ASYNC_NETWORK_IO',
        operationKind: 'PROCEDIMENTO' as const,
      },
      {
        queryHash: '0x3D',
        databaseName: 'ECKSISTEMAS',
        executionCountDelta: 27,
        totalElapsedTimeDeltaMs: 405,
        avgElapsedTimeMs: 15,
        baselineAvgElapsedTimeMs: 13,
        regressionRatio: 1.2,
        totalCpuTimeDeltaMs: 80,
        totalLogicalReadsDelta: 17675,
        totalWritesDelta: 0,
        lastWaitTypeHint: '—',
        operationKind: 'CONSULTA' as const,
      },
    ];

    // sortKey = null preserva ordem original sem mutar o array de entrada
    const snapshotBefore = items.map((i) => i.queryHash);
    const defaultOrder = sortCostlyQueries(items, null, 'desc');
    expect(defaultOrder.map((i) => i.queryHash)).toEqual(['0x2B', '0x0A', '0x1C', '0x3D']);
    expect(items.map((i) => i.queryHash)).toEqual(snapshotBefore);

    // 1. queryHash
    expect(sortCostlyQueries(items, 'queryHash', 'asc').map((i) => i.queryHash)).toEqual([
      '0x0A',
      '0x1C',
      '0x2B',
      '0x3D',
    ]);
    expect(sortCostlyQueries(items, 'queryHash', 'desc').map((i) => i.queryHash)).toEqual([
      '0x3D',
      '0x2B',
      '0x1C',
      '0x0A',
    ]);

    // 2. operationAndDb
    expect(sortCostlyQueries(items, 'operationAndDb', 'asc').map((i) => i.queryHash)).toEqual([
      '0x3D', // CONSULTA (ECKSISTEMAS)
      '0x0A', // CONSULTA (SPCM_EPP)
      '0x2B', // GRAVACAO_TRANSACIONAL (WEBRI)
      '0x1C', // PROCEDIMENTO (WEBRI)
    ]);
    expect(sortCostlyQueries(items, 'operationAndDb', 'desc').map((i) => i.queryHash)).toEqual([
      '0x1C',
      '0x2B',
      '0x0A',
      '0x3D',
    ]);

    // 3. executionCountDelta
    expect(sortCostlyQueries(items, 'executionCountDelta', 'desc').map((i) => i.queryHash)).toEqual([
      '0x0A',
      '0x3D',
      '0x2B',
      '0x1C',
    ]);
    expect(sortCostlyQueries(items, 'executionCountDelta', 'asc').map((i) => i.queryHash)).toEqual([
      '0x1C',
      '0x2B',
      '0x3D',
      '0x0A',
    ]);

    // 4. avgElapsedTimeMs
    expect(sortCostlyQueries(items, 'avgElapsedTimeMs', 'desc').map((i) => i.queryHash)).toEqual([
      '0x1C',
      '0x2B',
      '0x3D',
      '0x0A',
    ]);
    expect(sortCostlyQueries(items, 'avgElapsedTimeMs', 'asc').map((i) => i.queryHash)).toEqual([
      '0x0A',
      '0x3D',
      '0x2B',
      '0x1C',
    ]);

    // 5. baseline (nulos sempre no fim em asc e desc)
    expect(sortCostlyQueries(items, 'baseline', 'asc').map((i) => i.queryHash)).toEqual([
      '0x3D',
      '0x2B',
      '0x1C',
      '0x0A',
    ]);
    expect(sortCostlyQueries(items, 'baseline', 'desc').map((i) => i.queryHash)).toEqual([
      '0x1C',
      '0x2B',
      '0x3D',
      '0x0A',
    ]);

    // 6. totalLogicalReadsDelta
    expect(sortCostlyQueries(items, 'totalLogicalReadsDelta', 'desc').map((i) => i.queryHash)).toEqual([
      '0x0A',
      '0x3D',
      '0x1C',
      '0x2B',
    ]);
    expect(sortCostlyQueries(items, 'totalLogicalReadsDelta', 'asc').map((i) => i.queryHash)).toEqual([
      '0x2B',
      '0x1C',
      '0x3D',
      '0x0A',
    ]);

    // 7. lastWaitTypeHint (null e '—' sempre no fim em asc e desc)
    const waitAsc = sortCostlyQueries(items, 'lastWaitTypeHint', 'asc').map((i) => i.queryHash);
    expect(waitAsc.slice(0, 2)).toEqual(['0x1C', '0x2B']);
    expect(waitAsc.slice(2)).toEqual(['0x0A', '0x3D']);

    const waitDesc = sortCostlyQueries(items, 'lastWaitTypeHint', 'desc').map((i) => i.queryHash);
    expect(waitDesc.slice(0, 2)).toEqual(['0x2B', '0x1C']);
    expect(waitDesc.slice(2)).toEqual(['0x0A', '0x3D']);
  });

  it('18. computeAlertRulesLiveEvaluations, persistência/calibração de regras e RBAC da API', async () => {
    const customRules = DEFAULT_ALERT_RULES.map((r) =>
      r.id === 'rule-disk-read-latency' ? { ...r, enabled: false } : { ...r },
    );

    const evals = computeAlertRulesLiveEvaluations({
      rules: customRules,
      alerts: [
        {
          id: 'alert-block-hyst',
          ruleId: 'rule-blocking-duration',
          severity: 'WARNING',
          title: 'Bloqueio SQL prolongado',
          detail: 'Em histerese de recuperação',
          firstTriggeredAt: '2026-11-14T10:00:00.000Z',
          lastObservedAt: '2026-11-14T10:02:00.000Z',
          resolvedAt: null,
          occurrencesCount: 1,
          active: true,
          supportingSnapshotTime: '2026-11-14T10:02:00.000Z',
        },
      ],
      dataSourceMode: 'LIVE_COLLECTOR',
      windowPreset: '30m',
      sustainedDurationSecondsByRule: {
        'rule-disk-write-latency': 10,
        'rule-memory-grants-pending': 45,
        'rule-cpu-sustained': 75,
        'rule-free-space-low': 0,
      },
      metrics: {
        maxBlockedDurationSeconds: 10,
        blockedSessionsCount: 1,
        rootBlockerSessionId: 55,
        diskWriteLatencyMs: 28,
        diskReadLatencyMs: 4,
        diskTargetLabel: 'WEBRI (ROWS)',
        memoryGrantsPending: 2,
        windowsAvailableMemoryGb: 16.4,
        pageLifeExpectancySec: 10643,
        bufferCacheHitRatioPercent: 99.8,
        cpuPercent: 95,
        rawMinVolumeFreePercent: 60.5,
        effectiveMinVolumeFreePercent: 20,
        volumes: [
          {
            volume: 'D:\\',
            label: 'SQL',
            role: 'SQL_DATA',
            totalSpaceGb: 1599.9,
            freeSpaceGb: 968.4,
            freePercent: 60.5,
            readLatencyMs: 3,
            writeLatencyMs: 8,
            readsPerSec: 120,
            writesPerSec: 85,
            throughputMbPerSec: 12,
            queueLength: 0,
          },
        ],
        collectorDelaySeconds: 15,
        lastCollectionDurationMs: 42,
        storageUsedSamples: 120,
        storageMaxSamples: 2880,
      },
      windowSeries: {
        sampleCount: 12,
        cpuValues: [5, 7, 12, 95],
        writeLatencyValues: [0, 1, 8, 28],
        readLatencyValues: [0, 2, 4],
        blockedCounts: [0, 0, 1],
        maxBlockedWaitSecondsInWindow: 10,
        memoryGrantsValues: [0, 0, 2],
        observedAvgIntervalSeconds: 30,
      },
    });

    const byId = new Map(evals.map((e) => [e.ruleId, e]));
    expect(byId.get('rule-blocking-duration')?.liveState).toBe('HYSTERESIS');
    expect(byId.get('rule-disk-write-latency')?.liveState).toBe('PENDING_DURATION');
    expect(byId.get('rule-disk-read-latency')?.liveState).toBe('DISABLED');
    expect(byId.get('rule-memory-grants-pending')?.liveState).toBe('WARNING');
    expect(byId.get('rule-cpu-sustained')?.liveState).toBe('CRITICAL');
    expect(byId.get('rule-free-space-low')?.liveState).toBe('NORMAL');
    expect(byId.get('rule-collector-stale')?.liveState).toBe('NORMAL');

    expect(byId.get('rule-cpu-sustained')?.observedBaselineSummary).toContain('Janela 30m');
    expect(byId.get('rule-cpu-sustained')?.observedBaselineSummary).toContain('P95');
    expect(byId.get('rule-memory-grants-pending')?.observedBaselineSummary).toContain('RAM livre Windows: 16,4 GB');
    expect(byId.get('rule-free-space-low')?.observedBaselineSummary).toContain('D:\\');
    expect(byId.get('rule-collector-stale')?.observedBaselineSummary).toContain('Intervalo médio real: 30s');

    // Volumes ausentes devem resultar em NO_DATA (nunca 50% nem 0)
    const missingVolumesEval = computeAlertRulesLiveEvaluations({
      rules: DEFAULT_ALERT_RULES,
      alerts: [],
      dataSourceMode: 'PARTIAL_LIVE_NO_VIEW_SERVER_STATE',
      windowPreset: '30m',
      metrics: {
        maxBlockedDurationSeconds: null,
        blockedSessionsCount: null,
        rootBlockerSessionId: null,
        diskWriteLatencyMs: null,
        diskReadLatencyMs: null,
        memoryGrantsPending: null,
        windowsAvailableMemoryGb: null,
        pageLifeExpectancySec: null,
        bufferCacheHitRatioPercent: null,
        cpuPercent: null,
        rawMinVolumeFreePercent: null,
        effectiveMinVolumeFreePercent: null,
        volumes: [],
        collectorDelaySeconds: 20,
        lastCollectionDurationMs: null,
        storageUsedSamples: 0,
        storageMaxSamples: 2880,
      },
    });
    const volNoData = missingVolumesEval.find((e) => e.ruleId === 'rule-free-space-low');
    expect(volNoData?.liveState).toBe('NO_DATA');
    expect(volNoData?.currentFormatted).toBe('Sem dados');

    // Validação direta na store (update + reset)
    const updatedRules = updateAlertRulesConfig(
      'tenant-alert-rules-unit',
      [
        {
          id: 'rule-cpu-sustained',
          warningThreshold: 75,
          criticalThreshold: 90,
          recoveryHysteresisThreshold: 65,
          minDurationSeconds: 45,
        },
      ],
      'Henrique',
    );
    const updatedCpu = updatedRules.find((r) => r.id === 'rule-cpu-sustained');
    expect(updatedCpu?.warningThreshold).toBe(75);
    expect(updatedCpu?.updatedBy).toBe('Henrique');

    const resetRules = resetAlertRulesConfig('tenant-alert-rules-unit');
    const resetCpu = resetRules.find((r) => r.id === 'rule-cpu-sustained');
    expect(resetCpu?.warningThreshold).toBe(80);
    expect(resetCpu?.updatedBy).toBeNull();

    // RBAC e persistência via POST /api/v1/operacoes/srvsql-performance
    const { POST } = await import('@/app/api/v1/operacoes/srvsql-performance/route');

    mockRequireRole.mockResolvedValueOnce({
      id: 'u-sub',
      role: 'SUBSTITUTO',
      tenantId: 'tenant-alert-rbac',
      name: 'Substituto',
      email: 'sub@7ri.test',
    });
    const subUpdateRes = await POST(
      new NextRequest('http://localhost:3000/api/v1/operacoes/srvsql-performance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_alert_rules',
          rules: [{ id: 'rule-cpu-sustained', warningThreshold: 70 }],
        }),
      }),
    );
    expect(subUpdateRes.status).toBe(403);

    mockRequireRole.mockResolvedValueOnce({
      id: 'u-sub',
      role: 'SUBSTITUTO',
      tenantId: 'tenant-alert-rbac',
      name: 'Substituto',
      email: 'sub@7ri.test',
    });
    const subResetRes = await POST(
      new NextRequest('http://localhost:3000/api/v1/operacoes/srvsql-performance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_alert_rules' }),
      }),
    );
    expect(subResetRes.status).toBe(403);

    mockRequireRole.mockResolvedValueOnce({
      id: 'u-master',
      role: 'MASTER',
      tenantId: 'tenant-alert-rbac',
      name: 'Henrique Master',
      email: 'master@7ri.test',
    });
    const invalidRes = await POST(
      new NextRequest('http://localhost:3000/api/v1/operacoes/srvsql-performance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update_alert_rules', rules: [] }),
      }),
    );
    expect(invalidRes.status).toBe(400);

    mockRequireRole.mockResolvedValueOnce({
      id: 'u-master',
      role: 'MASTER',
      tenantId: 'tenant-alert-rbac',
      name: 'Henrique Master',
      email: 'master@7ri.test',
    });
    const okUpdateRes = await POST(
      new NextRequest('http://localhost:3000/api/v1/operacoes/srvsql-performance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_alert_rules',
          rules: [
            {
              id: 'rule-cpu-sustained',
              warningThreshold: 76,
              criticalThreshold: 88,
              recoveryHysteresisThreshold: 62,
              minDurationSeconds: 45,
            },
          ],
        }),
      }),
    );
    expect(okUpdateRes.status).toBe(200);
    const okUpdateJson = await okUpdateRes.json();
    expect(
      okUpdateJson.alertRules.find((r: { id: string }) => r.id === 'rule-cpu-sustained')?.warningThreshold,
    ).toBe(76);

    mockRequireRole.mockResolvedValueOnce({
      id: 'u-master',
      role: 'MASTER',
      tenantId: 'tenant-alert-rbac',
      name: 'Henrique Master',
      email: 'master@7ri.test',
    });
    const okResetRes = await POST(
      new NextRequest('http://localhost:3000/api/v1/operacoes/srvsql-performance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_alert_rules' }),
      }),
    );
    expect(okResetRes.status).toBe(200);
    const okResetJson = await okResetRes.json();
    expect(
      okResetJson.alertRules.find((r: { id: string }) => r.id === 'rule-cpu-sustained')?.warningThreshold,
    ).toBe(80);
  });

  it('19. sortDatabaseSpaces e sortFileIoDeltas ordenam Logs por uso e Latência por Leitura (Δ) com nulos no fim', () => {
    const spaces = [
      {
        databaseName: 'WEBRI',
        recoveryModel: 'SIMPLE',
        dataTotalMb: 338401,
        dataUsedMb: 312400,
        logTotalMb: 62948,
        logUsedMb: 107,
        logUsedPercent: 0.2,
        logReuseWaitDesc: 'NOTHING',
        isTempdb: false,
      },
      {
        databaseName: 'SemDadoLog',
        recoveryModel: 'FULL',
        dataTotalMb: 10,
        dataUsedMb: 5,
        logTotalMb: 10,
        logUsedMb: null,
        logUsedPercent: null,
        logReuseWaitDesc: 'NOTHING',
        isTempdb: false,
      },
      {
        databaseName: 'SPCM_EPP',
        recoveryModel: 'FULL',
        dataTotalMb: 8,
        dataUsedMb: 4,
        logTotalMb: 72,
        logUsedMb: 54,
        logUsedPercent: 75.1,
        logReuseWaitDesc: 'LOG_BACKUP',
        isTempdb: false,
      },
      {
        databaseName: 'tempdb',
        recoveryModel: 'SIMPLE',
        dataTotalMb: 1000,
        dataUsedMb: 100,
        logTotalMb: 133,
        logUsedMb: 40,
        logUsedPercent: 30.4,
        logReuseWaitDesc: 'NOTHING',
        isTempdb: true,
      },
      {
        databaseName: 'Configuracao',
        recoveryModel: 'FULL',
        dataTotalMb: 4,
        dataUsedMb: 2,
        logTotalMb: 124,
        logUsedMb: 50,
        logUsedPercent: 30.4,
        logReuseWaitDesc: 'LOG_BACKUP',
        isTempdb: false,
      },
    ];

    // Padrão: logUsedPercent DESC (empate em 30.4 desempata por logUsedMb DESC -> Configuracao 50MB > tempdb 40MB), null sempre no fim
    expect(sortDatabaseSpaces(spaces).map((s) => s.databaseName)).toEqual([
      'SPCM_EPP',
      'Configuracao',
      'tempdb',
      'WEBRI',
      'SemDadoLog',
    ]);
    expect(sortDatabaseSpaces(spaces, 'logUsedPercent', 'asc').map((s) => s.databaseName)).toEqual([
      'WEBRI',
      'tempdb',
      'Configuracao',
      'SPCM_EPP',
      'SemDadoLog',
    ]);
    expect(sortDatabaseSpaces(spaces, 'databaseName', 'asc').map((s) => s.databaseName)).toEqual([
      'Configuracao',
      'SemDadoLog',
      'SPCM_EPP',
      'tempdb',
      'WEBRI',
    ]);
    expect(sortDatabaseSpaces(spaces, 'databaseName', 'desc').map((s) => s.databaseName)).toEqual([
      'WEBRI',
      'tempdb',
      'SPCM_EPP',
      'SemDadoLog',
      'Configuracao',
    ]);

    const files = [
      {
        databaseName: 'master',
        fileId: 1,
        logicalName: 'master',
        fileType: 'ROWS' as const,
        volumeMountPoint: 'D:\\',
        readsDelta: 0,
        writesDelta: 0,
        readLatencyDeltaMs: 0,
        writeLatencyDeltaMs: 0,
        bytesReadDelta: 0,
        bytesWrittenDelta: 0,
        counterResetDetected: false,
      },
      {
        databaseName: 'tempdb',
        fileId: 1,
        logicalName: 'tempdev',
        fileType: 'ROWS' as const,
        volumeMountPoint: 'D:\\',
        readsDelta: 128,
        writesDelta: 116,
        readLatencyDeltaMs: 2.3,
        writeLatencyDeltaMs: 0.6,
        bytesReadDelta: 1024,
        bytesWrittenDelta: 1024,
        counterResetDetected: false,
      },
      {
        databaseName: 'tempdb',
        fileId: 2,
        logicalName: 'templog',
        fileType: 'LOG' as const,
        volumeMountPoint: 'D:\\',
        readsDelta: 0,
        writesDelta: 42,
        readLatencyDeltaMs: 0,
        writeLatencyDeltaMs: 1.8,
        bytesReadDelta: 0,
        bytesWrittenDelta: 512,
        counterResetDetected: false,
      },
      {
        databaseName: 'WEBRI',
        fileId: 1,
        logicalName: 'WebRI_Data',
        fileType: 'ROWS' as const,
        volumeMountPoint: 'D:\\',
        readsDelta: 200,
        writesDelta: 10,
        readLatencyDeltaMs: 5.4,
        writeLatencyDeltaMs: 1.2,
        bytesReadDelta: 4096,
        bytesWrittenDelta: 256,
        counterResetDetected: false,
      },
      {
        databaseName: 'SemDelta',
        fileId: 1,
        logicalName: 'SemDelta_dat',
        fileType: 'ROWS' as const,
        volumeMountPoint: 'D:\\',
        readsDelta: 0,
        writesDelta: 0,
        readLatencyDeltaMs: null,
        writeLatencyDeltaMs: null,
        bytesReadDelta: 0,
        bytesWrittenDelta: 0,
        counterResetDetected: false,
      },
    ];

    // Padrão: readLatencyDeltaMs DESC (empate 0ms desempata por escrita/IOPS -> templog > master), null sempre no fim
    expect(
      sortFileIoDeltas(files).map((f) => `${f.databaseName}:${f.logicalName}`),
    ).toEqual([
      'WEBRI:WebRI_Data',
      'tempdb:tempdev',
      'tempdb:templog',
      'master:master',
      'SemDelta:SemDelta_dat',
    ]);
    expect(
      sortFileIoDeltas(files, 'readLatencyDeltaMs', 'asc').map(
        (f) => `${f.databaseName}:${f.logicalName}`,
      ),
    ).toEqual([
      'tempdb:templog',
      'master:master',
      'tempdb:tempdev',
      'WEBRI:WebRI_Data',
      'SemDelta:SemDelta_dat',
    ]);
    expect(
      sortFileIoDeltas(files, 'writeLatencyDeltaMs', 'desc').map(
        (f) => `${f.databaseName}:${f.logicalName}`,
      ),
    ).toEqual([
      'tempdb:templog',
      'WEBRI:WebRI_Data',
      'tempdb:tempdev',
      'master:master',
      'SemDelta:SemDelta_dat',
    ]);
    expect(
      sortFileIoDeltas(files, 'iopsDelta', 'desc').map((f) => `${f.databaseName}:${f.logicalName}`),
    ).toEqual([
      'tempdb:tempdev',
      'WEBRI:WebRI_Data',
      'tempdb:templog',
      'master:master',
      'SemDelta:SemDelta_dat',
    ]);
    expect(
      sortFileIoDeltas(files, 'fileType', 'asc')[0]?.fileType,
    ).toBe('LOG');
    expect(
      sortFileIoDeltas(files, 'databaseAndFile', 'asc').map((f) => f.databaseName),
    ).toEqual(['master', 'SemDelta', 'tempdb', 'tempdb', 'WEBRI']);
  });

  it('18. bucketTimelinePoints distribui toda a janela de 464 pontos em 20 blocos preservando médias e picos', () => {
    const startMs = Date.parse('2026-12-01T00:00:00.000Z');
    const points = Array.from({ length: 464 }, (_, idx) => {
      const ts = new Date(startMs + idx * 60_000);
      const hh = String(ts.getUTCHours()).padStart(2, '0');
      const mm = String(ts.getUTCMinutes()).padStart(2, '0');
      return {
        timestampIso: ts.toISOString(),
        timeLabel: `${hh}:${mm}`,
        cpuPercent: idx === 10 ? 88 : 10,
        memoryUsedPercent: 94,
        diskWriteLatencyMs: idx === 10 ? 32 : 1,
        diskReadLatencyMs: 2,
        blockedSessionsCount: idx === 10 ? 3 : 0,
        activeRequestsCount: 4,
        sqlWaitTotalDeltaMs: null,
        userPerceivedSlownessCount: 0,
      };
    });

    const buckets = bucketTimelinePoints(points, 20);
    expect(buckets).toHaveLength(20);
    expect(buckets.reduce((sum, b) => sum + b.sampleCount, 0)).toBe(464);
    // Primeiro bloco cobre desde 00:00 e preserva o pico histórico de CPU/Disco/Bloqueios
    expect(buckets[0]?.rangeLabel.startsWith('00:00–')).toBe(true);
    expect(buckets[0]?.maxCpuPercent).toBe(88);
    expect(buckets[0]?.maxDiskWriteLatencyMs).toBe(32);
    expect(buckets[0]?.blockedSessionsCount).toBe(3);
    // Último bloco vai até a última amostra da janela
    expect(buckets[19]?.timeLabel).toBe(points[463]!.timeLabel);
  });

  it('19. buildSrvsqlPerformanceSnapshot recalcula waitStatsDelta, fileIoDeltas, costlyQueries, windowSummary e janela anterior por janela selecionada (15m vs 6h)', () => {
    const tId = `tenant-window-sync-${Date.now()}`;
    const nowMs = Date.now();
    const min = 60_000;

    const makeSample = (params: {
      offsetMin: number;
      cpu: number;
      memPct: number;
      pingMs: number;
      waitMs: number;
      writes: number;
      writeStallMs: number;
      execs: number;
      blocked: boolean;
    }): RawCollectorIngestPayload => ({
      observedAt: new Date(nowMs - params.offsetMin * min).toISOString(),
      collectionDurationMs: 30,
      simpleConnectivityPingMs: params.pingMs,
      cpuTotalPercent: params.cpu,
      sqlCpuPercent: Math.max(1, params.cpu - 3),
      cpuCount: 10,
      totalUserSessionsCount: 420,
      sqlMetadata: {
        serverName: 'SRVSQL',
        machineName: 'SRVSQL',
        instanceName: 'MSSQLSERVER',
        edition: 'Standard Edition (64-bit)',
        productVersion: '11.0.7507.2',
        productLevel: 'SP4',
        majorVersion: 11,
        sqlServerStartTime: '2026-11-11T16:11:46.083',
        loginUsed: 'fiorix_connector',
        hasViewServerState: true,
        hasViewServerPerformanceState: false,
        hasViewAnyDefinition: true,
        queryStoreSupported: false,
        queryStoreEnabled: null,
        requiredPermissionLabel: 'VIEW SERVER STATE ativo',
      },
      windowsMemory: {
        totalPhysicalMb: 73999.6,
        availablePhysicalMb: 8192,
        usedPhysicalMb: 65807.6,
        usedPercent: params.memPct,
        committedMb: 67000,
        commitLimitMb: 85000,
        commitPercent: 78,
        pagesPerSec: 0,
        pageInputsPerSec: 0,
        pageFaultsPerSec: 0,
        windowsMemoryPressure: 'NORMAL',
      },
      windowsVolumes: [],
      windowsNetwork: [],
      windowsProcesses: [],
      windowsServices: [],
      concurrentEvents: [],
      activeSessions: params.blocked
        ? [
            {
              sessionId: 80,
              loginName: 'webri',
              hostName: 'EST-01',
              programName: 'WEBRI',
              databaseName: 'WEBRI',
              sessionStatus: 'suspended',
              requestStatus: 'suspended',
              command: 'SELECT',
              waitType: 'LCK_M_S',
              waitTimeMs: 12_000,
              waitResource: 'KEY',
              blockingSessionId: 50,
              cpuTimeMs: 5,
              elapsedTimeMs: 12_000,
              logicalReads: 10,
              writes: 0,
              openTransactionCount: 0,
              transactionBeginTimeIso: null,
              lastRequestStartTimeIso: null,
              lastRequestEndTimeIso: null,
              queryHash: null,
              queryPlanHash: null,
              operationSummary: 'Blocked',
              isWebriAssociated: true,
              webriConfidence: 'ALTA',
              webriMatchReason: 'WEBRI',
            },
          ]
        : [],
      waitStatsRaw: [
        {
          waitType: 'CXPACKET',
          waitingTasksCount: Math.round(params.waitMs / 2),
          waitTimeMs: params.waitMs,
          maxWaitTimeMs: 100,
          signalWaitTimeMs: 10,
        },
      ],
      fileIoRaw: [
        {
          databaseId: 5,
          databaseName: 'WEBRI',
          fileId: 1,
          logicalName: 'WebRI_Data',
          fileType: 'ROWS',
          volumeMountPoint: 'D:\\',
          sampleMs: 1_000_000 - params.offsetMin * min,
          numOfReads: 10_000 + params.writes,
          numOfBytesRead: 81_920_000,
          ioStallReadMs: 10_000,
          numOfWrites: params.writes,
          numOfBytesWritten: params.writes * 8192,
          ioStallWriteMs: params.writeStallMs,
        },
      ],
      sqlMemory: {
        totalServerMemoryMb: 40960,
        targetServerMemoryMb: 40960,
        maxServerMemoryConfigMb: 40960,
        minServerMemoryConfigMb: 0,
        sqlProcessWorkingSetMb: 41000,
        sqlProcessPrivateMb: 40960,
        pageLifeExpectancySec: 5000,
        bufferCacheHitRatioPercent: 99.9,
        memoryGrantsPending: 0,
        memoryGrantsActive: 0,
        grantedWorkspaceMemoryMb: 0,
        maxWorkspaceMemoryMb: null,
        processPhysicalMemoryLow: false,
        processVirtualMemoryLow: false,
      },
      databaseSpaces: [],
      costlyQueries: [
        {
          queryHash: '0xAABBCC',
          databaseName: 'WEBRI',
          executionCountDelta: params.execs,
          totalElapsedTimeDeltaMs: params.execs * 12,
          avgElapsedTimeMs: 12,
          baselineAvgElapsedTimeMs: 10,
          regressionRatio: 1.2,
          totalCpuTimeDeltaMs: params.execs * 5,
          totalLogicalReadsDelta: params.execs * 50,
          totalWritesDelta: params.execs,
          lastWaitTypeHint: 'CXPACKET',
          operationKind: 'CONSULTA',
        },
      ],
    });

    // Amostras na janela anterior a 15m (entre -28m e -16m) e dentro de 6h (-120m com pico)
    ingestCollectorSample(tId, makeSample({ offsetMin: 120, cpu: 65, memPct: 91, pingMs: 14, waitMs: 1000, writes: 100, writeStallMs: 100, execs: 100, blocked: true }));
    ingestCollectorSample(tId, makeSample({ offsetMin: 25, cpu: 30, memPct: 92, pingMs: 10, waitMs: 2000, writes: 200, writeStallMs: 300, execs: 200, blocked: false }));
    ingestCollectorSample(tId, makeSample({ offsetMin: 18, cpu: 34, memPct: 93, pingMs: 10, waitMs: 2600, writes: 240, writeStallMs: 380, execs: 240, blocked: true }));
    ingestCollectorSample(tId, makeSample({ offsetMin: 10, cpu: 12, memPct: 94, pingMs: 6, waitMs: 3000, writes: 300, writeStallMs: 420, execs: 300, blocked: false }));
    ingestCollectorSample(tId, makeSample({ offsetMin: 5, cpu: 14, memPct: 94, pingMs: 8, waitMs: 3100, writes: 310, writeStallMs: 430, execs: 310, blocked: false }));
    ingestCollectorSample(tId, makeSample({ offsetMin: 0, cpu: 8, memPct: 95, pingMs: 7, waitMs: 3300, writes: 350, writeStallMs: 470, execs: 350, blocked: false }));

    const snap15m = buildSrvsqlPerformanceSnapshot(tId, 'LIVE_OR_REAL', '15m');
    const snap6h = buildSrvsqlPerformanceSnapshot(tId, 'LIVE_OR_REAL', '6h');

    // Esperas, I/O e Queries acompanham o delta da janela selecionada (15m: base -10m -> 0m vs 6h: base -120m -> 0m)
    expect(snap15m.waitStatsDelta[0]?.waitTimeDeltaMs).toBe(300);
    expect(snap6h.waitStatsDelta[0]?.waitTimeDeltaMs).toBe(2300);

    expect(snap15m.fileIoDeltas[0]?.writesDelta).toBe(50);
    expect(snap6h.fileIoDeltas[0]?.writesDelta).toBe(250);

    expect(snap15m.costlyQueries[0]?.executionCountDelta).toBe(50);
    expect(snap6h.costlyQueries[0]?.executionCountDelta).toBe(250);

    // Resumos e timeline também refletem a janela
    expect(snap15m.windowSummary?.sampleCount).toBe(3);
    expect(snap6h.windowSummary?.sampleCount).toBe(6);
    expect(snap15m.windowSummary?.maxCpuPercent).toBe(14);
    expect(snap6h.windowSummary?.maxCpuPercent).toBe(65);
    expect(snap15m.windowSummary?.maxBlockedSessionsCount).toBe(0);
    expect(snap6h.windowSummary?.maxBlockedSessionsCount).toBe(1);
    expect(snap15m.windowSummary?.avgPingMs).toBe(7);
    expect(snap6h.windowSummary?.avgPingMs).toBe(9);

    // Comparativo real da janela anterior para 15m usa amostras entre -30m e -15m
    expect(snap15m.previousPeriodComparison.avgCpuPrevious).toBe(32);
    expect(snap15m.previousPeriodComparison.blockedEventsPrevious).toBe(1);
    expect(snap15m.previousPeriodComparison.sqlWaitTotalPreviousMs).toBe(600);
  });

  it('22. buildBlockingChains interpreta timestamps sem offset do SQL Server como BRT (-03:00) e evita falso CRITICO de +3h', () => {
    const activeChains = buildBlockingChains(
      [
        {
          sessionId: 366,
          loginName: 'webri',
          hostName: 'SRVSQL',
          programName: '.Net SqlClient Data Provider',
          databaseName: 'WEBRI',
          sessionStatus: 'running' as const,
          requestStatus: 'running',
          command: 'SELECT',
          waitType: null,
          waitTimeMs: 0,
          waitResource: null,
          blockingSessionId: null,
          cpuTimeMs: 18113,
          elapsedTimeMs: 18862,
          logicalReads: 37652,
          writes: 0,
          openTransactionCount: 0,
          transactionBeginTimeIso: null,
          lastRequestStartTimeIso: '2026-12-04T15:39:43.657', // 15:39:43 BRT sem offset
          lastRequestEndTimeIso: '2026-12-04T15:39:43.400',
          queryHash: '0x00A297D5759AA09A',
          queryPlanHash: null,
          operationSummary: 'SELECT WEBRI',
          isWebriAssociated: true,
          webriConfidence: 'ALTA',
          webriMatchReason: 'WEBRI',
        },
        {
          sessionId: 614,
          loginName: 'webri',
          hostName: 'DELL-AA5B56F177',
          programName: '.Net SqlClient Data Provider',
          databaseName: 'WEBRI',
          sessionStatus: 'suspended',
          requestStatus: 'suspended',
          command: 'UPDATE',
          waitType: 'LCK_M_IX',
          waitTimeMs: 9225,
          waitResource: 'OBJECT: 20:1026102696:0',
          blockingSessionId: 366,
          cpuTimeMs: 0,
          elapsedTimeMs: 9225,
          logicalReads: 10,
          writes: 0,
          openTransactionCount: 1,
          transactionBeginTimeIso: '2026-12-04T18:39:53.295Z',
          lastRequestStartTimeIso: '2026-12-04T15:39:53.295',
          lastRequestEndTimeIso: null,
          queryHash: '0x78BBF80FE1E7282B',
          queryPlanHash: null,
          operationSummary: 'UPDATE bloqueado',
          isWebriAssociated: true,
          webriConfidence: 'ALTA',
          webriMatchReason: 'WEBRI',
        },
      ],
      '2026-12-04T18:40:02.520Z', // 15:40:02 BRT em UTC
    );

    expect(activeChains).toHaveLength(1);
    expect(activeChains[0]?.rootBlockerTransactionDurationSeconds).toBe(19);

    // Sessão sleeping com timestamp naive em BRT (sem elapsedTimeMs ativo) também deve calcular 19s e nunca 10819s (+3h)
    const sleepingChains = buildBlockingChains(
      [
        {
          sessionId: 400,
          loginName: 'webri',
          hostName: 'EST-01',
          programName: 'WEBRI',
          databaseName: 'WEBRI',
          sessionStatus: 'sleeping',
          requestStatus: null,
          command: null,
          waitType: null,
          waitTimeMs: null,
          waitResource: null,
          blockingSessionId: null,
          cpuTimeMs: 50,
          elapsedTimeMs: null,
          logicalReads: 100,
          writes: 5,
          openTransactionCount: 1,
          transactionBeginTimeIso: null,
          lastRequestStartTimeIso: '2026-12-04T15:39:43.657',
          lastRequestEndTimeIso: '2026-12-04T15:39:43.900',
          queryHash: null,
          queryPlanHash: null,
          operationSummary: 'Idle in transaction',
          isWebriAssociated: true,
          webriConfidence: 'ALTA',
          webriMatchReason: 'WEBRI',
        },
        {
          sessionId: 401,
          loginName: 'webri',
          hostName: 'EST-02',
          programName: 'WEBRI',
          databaseName: 'WEBRI',
          sessionStatus: 'suspended',
          requestStatus: 'suspended',
          command: 'UPDATE',
          waitType: 'LCK_M_IX',
          waitTimeMs: 9225,
          waitResource: 'OBJECT: 20:1026102696:0',
          blockingSessionId: 400,
          cpuTimeMs: 0,
          elapsedTimeMs: 9225,
          logicalReads: 1,
          writes: 0,
          openTransactionCount: 1,
          transactionBeginTimeIso: null,
          lastRequestStartTimeIso: null,
          lastRequestEndTimeIso: null,
          queryHash: null,
          queryPlanHash: null,
          operationSummary: 'Blocked',
          isWebriAssociated: true,
          webriConfidence: 'ALTA',
          webriMatchReason: 'WEBRI',
        },
      ],
      '2026-12-04T18:40:02.520Z',
    );
    expect(sleepingChains[0]?.rootBlockerTransactionDurationSeconds).toBe(19);

    const diags = generateEvidenceDiagnostics({
      intervalLabel: '30m',
      cpuPercent: 63,
      windowsMemory: {
        totalPhysicalMb: 73999,
        availablePhysicalMb: 12390,
        usedPhysicalMb: 61609,
        usedPercent: 83,
        committedMb: 62000,
        commitLimitMb: 85000,
        commitPercent: 73,
        pagesPerSec: null,
        pageInputsPerSec: null,
        pageFaultsPerSec: null,
        windowsMemoryPressure: 'NORMAL',
      },
      sqlMemory: {
        totalServerMemoryMb: 43980,
        targetServerMemoryMb: 44032,
        maxServerMemoryConfigMb: 44032,
        minServerMemoryConfigMb: 16,
        sqlProcessWorkingSetMb: 43980,
        sqlProcessPrivateMb: 43980,
        lockedPagesMemoryMb: 43500,
        pageLifeExpectancySec: 10658,
        bufferCacheHitRatioPercent: 100,
        memoryGrantsPending: 0,
        memoryGrantsActive: 0,
        grantedWorkspaceMemoryMb: 0,
        maxWorkspaceMemoryMb: null,
        processPhysicalMemoryLow: false,
        processVirtualMemoryLow: false,
      },
      windowsVolumes: [],
      fileIoDeltas: [],
      blockingChains: activeChains,
      waitStatsDelta: [],
      concurrentEvents: [],
      windowsProcesses: [],
      hasViewServerState: true,
      collectorReachable: true,
      alertRules: DEFAULT_ALERT_RULES,
    });
    const blockDiag = diags.find((d) => d.id === 'diag-blocking-session-366');
    expect(blockDiag?.severity).toBe('ATENCAO');
  });

  it('23. Pico pontual de escrita em ROWS (.mdf) de banco auxiliar (ex.: GESTOR 80,1 ms) gera INFORMATIVO e não falso CRITICO WRITELOG', () => {
    const baseInput = {
      intervalLabel: '15m',
      cpuPercent: 14,
      windowsMemory: {
        totalPhysicalMb: 73999,
        availablePhysicalMb: 13800,
        usedPhysicalMb: 60199,
        usedPercent: 81,
        committedMb: 61000,
        commitLimitMb: 85000,
        commitPercent: 71,
        pagesPerSec: null,
        pageInputsPerSec: null,
        pageFaultsPerSec: null,
        windowsMemoryPressure: 'NORMAL' as const,
      },
      sqlMemory: {
        totalServerMemoryMb: 44000,
        targetServerMemoryMb: 44032,
        maxServerMemoryConfigMb: 44032,
        minServerMemoryConfigMb: 16,
        sqlProcessWorkingSetMb: 44000,
        sqlProcessPrivateMb: 44000,
        lockedPagesMemoryMb: 43500,
        pageLifeExpectancySec: 23461,
        bufferCacheHitRatioPercent: 100,
        memoryGrantsPending: 0,
        memoryGrantsActive: 0,
        grantedWorkspaceMemoryMb: 0,
        maxWorkspaceMemoryMb: null,
        processPhysicalMemoryLow: false,
        processVirtualMemoryLow: false,
      },
      windowsVolumes: [
        {
          volume: 'D:',
          label: 'Volume SQL D:\\',
          role: 'SQL_DATA' as const,
          readLatencyMs: 0.5,
          writeLatencyMs: 0.5,
          readsPerSec: null,
          writesPerSec: null,
          throughputMbPerSec: null,
          queueLength: null,
          freeSpaceGb: 1100,
          totalSpaceGb: 1600,
          freePercent: 68.8,
        },
      ],
      blockingChains: [],
      waitStatsDelta: [
        {
          waitType: 'CXPACKET',
          category: 'PARALELISMO' as const,
          label: 'Paralelismo',
          waitingTasksDelta: 20,
          waitTimeDeltaMs: 120,
          signalWaitTimeDeltaMs: 20,
          resourceWaitTimeDeltaMs: 100,
          sharePercent: 60,
          avgWaitMsPerTask: 6,
        },
      ],
      concurrentEvents: [],
      windowsProcesses: [],
      hasViewServerState: true,
      collectorReachable: true,
      alertRules: DEFAULT_ALERT_RULES,
    };

    const auxSpikeDiags = generateEvidenceDiagnostics({
      ...baseInput,
      fileIoDeltas: [
        {
          databaseName: 'GESTOR',
          fileId: 1,
          logicalName: 'GESTOR',
          fileType: 'ROWS',
          volumeMountPoint: 'D:\\',
          readsDelta: 115,
          writesDelta: 183,
          readLatencyDeltaMs: 4.4,
          writeLatencyDeltaMs: 80.1,
          bytesReadDelta: 100000,
          bytesWrittenDelta: 200000,
          counterResetDetected: false,
        },
        {
          databaseName: 'WEBRI',
          fileId: 1,
          logicalName: 'WebRI_Data',
          fileType: 'ROWS',
          volumeMountPoint: 'D:\\',
          readsDelta: 400,
          writesDelta: 250,
          readLatencyDeltaMs: 0.2,
          writeLatencyDeltaMs: 0,
          bytesReadDelta: 500000,
          bytesWrittenDelta: 200000,
          counterResetDetected: false,
        },
        {
          databaseName: 'WEBRI',
          fileId: 2,
          logicalName: 'WebRI_Log',
          fileType: 'LOG',
          volumeMountPoint: 'D:\\',
          readsDelta: 0,
          writesDelta: 220,
          readLatencyDeltaMs: 0,
          writeLatencyDeltaMs: 0.2,
          bytesReadDelta: 0,
          bytesWrittenDelta: 220000,
          counterResetDetected: false,
        },
      ],
    });

    expect(auxSpikeDiags.some((d) => d.id === 'diag-writelog-latency')).toBe(false);
    expect(auxSpikeDiags.some((d) => d.severity === 'CRITICO')).toBe(false);
    const auxInfo = auxSpikeDiags.find((d) => d.id === 'diag-aux-data-write-checkpoint');
    expect(auxInfo?.severity).toBe('INFORMATIVO');

    // Quando o arquivo LOG real do WEBRI sofre latência crítica (>= 45ms), o alerta WRITELOG CRITICO continua disparando
    const realLogCritDiags = generateEvidenceDiagnostics({
      ...baseInput,
      fileIoDeltas: [
        {
          databaseName: 'WEBRI',
          fileId: 2,
          logicalName: 'WebRI_Log',
          fileType: 'LOG',
          volumeMountPoint: 'D:\\',
          readsDelta: 0,
          writesDelta: 120,
          readLatencyDeltaMs: 0,
          writeLatencyDeltaMs: 58.4,
          bytesReadDelta: 0,
          bytesWrittenDelta: 120000,
          counterResetDetected: false,
        },
      ],
    });
    expect(realLogCritDiags.find((d) => d.id === 'diag-writelog-latency')?.severity).toBe('CRITICO');
  });

  it('24. Checkpoint isolado em WebRI_Data (.mdf 26,5 ms com Log 0,3 ms) gera INFORMATIVO e usa delta instantâneo nos alertas de disco', () => {
    const baseInput = {
      intervalLabel: '30m',
      cpuPercent: 5,
      windowsMemory: {
        totalPhysicalMb: 73999,
        availablePhysicalMb: 13516,
        usedPhysicalMb: 60483,
        usedPercent: 82,
        committedMb: 61000,
        commitLimitMb: 85000,
        commitPercent: 71,
        pagesPerSec: null,
        pageInputsPerSec: null,
        pageFaultsPerSec: null,
        windowsMemoryPressure: 'NORMAL' as const,
      },
      sqlMemory: {
        totalServerMemoryMb: 44032,
        targetServerMemoryMb: 44032,
        maxServerMemoryConfigMb: 44032,
        minServerMemoryConfigMb: 16,
        sqlProcessWorkingSetMb: 44000,
        sqlProcessPrivateMb: 44000,
        lockedPagesMemoryMb: 43500,
        pageLifeExpectancySec: 23461,
        bufferCacheHitRatioPercent: 100,
        memoryGrantsPending: 0,
        memoryGrantsActive: 0,
        grantedWorkspaceMemoryMb: 0,
        maxWorkspaceMemoryMb: null,
        processPhysicalMemoryLow: false,
        processVirtualMemoryLow: false,
      },
      windowsVolumes: [
        {
          volume: 'D:',
          label: 'Volume SQL D:\\',
          role: 'SQL_DATA' as const,
          readLatencyMs: 0.4,
          writeLatencyMs: 26.5,
          readsPerSec: null,
          writesPerSec: null,
          throughputMbPerSec: null,
          queueLength: null,
          freeSpaceGb: 1112,
          totalSpaceGb: 1600,
          freePercent: 69.5,
        },
      ],
      blockingChains: [],
      waitStatsDelta: [
        {
          waitType: 'CXPACKET',
          category: 'PARALELISMO' as const,
          label: 'Paralelismo',
          waitingTasksDelta: 20,
          waitTimeDeltaMs: 120,
          signalWaitTimeDeltaMs: 20,
          resourceWaitTimeDeltaMs: 100,
          sharePercent: 60,
          avgWaitMsPerTask: 6,
        },
      ],
      concurrentEvents: [],
      windowsProcesses: [],
      hasViewServerState: true,
      collectorReachable: true,
      alertRules: DEFAULT_ALERT_RULES,
    };

    // a) Checkpoint isolado de 26.5 ms em WebRI_Data (.mdf) com Log 0.3 ms e sem PAGEIOLATCH -> INFORMATIVO
    const checkpointDiags = generateEvidenceDiagnostics({
      ...baseInput,
      fileIoDeltas: [
        {
          databaseName: 'WEBRI',
          fileId: 1,
          logicalName: 'WebRI_Data',
          fileType: 'ROWS',
          volumeMountPoint: 'D:\\',
          readsDelta: 150,
          writesDelta: 2051,
          readLatencyDeltaMs: 0.4,
          writeLatencyDeltaMs: 26.5,
          bytesReadDelta: 1200000,
          bytesWrittenDelta: 25128000,
          counterResetDetected: false,
        },
        {
          databaseName: 'WEBRI',
          fileId: 2,
          logicalName: 'WebRI_Log',
          fileType: 'LOG',
          volumeMountPoint: 'D:\\',
          readsDelta: 0,
          writesDelta: 1019,
          readLatencyDeltaMs: 0,
          writeLatencyDeltaMs: 0.3,
          bytesReadDelta: 0,
          bytesWrittenDelta: 1024000,
          counterResetDetected: false,
        },
      ],
    });
    const benignDataDiag = checkpointDiags.find((d) => d.id === 'diag-data-write-latency');
    expect(benignDataDiag?.severity).toBe('INFORMATIVO');
    expect(benignDataDiag?.title).toContain('Checkpoint periódico');
    expect(checkpointDiags.some((d) => d.severity === 'ATENCAO' || d.severity === 'CRITICO')).toBe(false);

    // b) Pressão concorrente ou latência alta (28 ms com PAGEIOLATCH ou >= 50 ms) continua alertando ATENCAO/CRITICO
    const concurrentPressureDiags = generateEvidenceDiagnostics({
      ...baseInput,
      waitStatsDelta: [
        {
          waitType: 'PAGEIOLATCH_EX',
          category: 'DISCO_PAGINA' as const,
          label: 'Disco · PAGEIOLATCH_EX',
          waitingTasksDelta: 200,
          waitTimeDeltaMs: 2500,
          signalWaitTimeDeltaMs: 50,
          resourceWaitTimeDeltaMs: 2450,
          sharePercent: 45,
          avgWaitMsPerTask: 12.5,
        },
      ],
      fileIoDeltas: [
        {
          databaseName: 'WEBRI',
          fileId: 1,
          logicalName: 'WebRI_Data',
          fileType: 'ROWS',
          volumeMountPoint: 'D:\\',
          readsDelta: 300,
          writesDelta: 400,
          readLatencyDeltaMs: 12,
          writeLatencyDeltaMs: 28,
          bytesReadDelta: 2000000,
          bytesWrittenDelta: 4000000,
          counterResetDetected: false,
        },
      ],
    });
    expect(concurrentPressureDiags.find((d) => d.id === 'diag-data-write-latency')?.severity).toBe('ATENCAO');

    const highLatencyDiags = generateEvidenceDiagnostics({
      ...baseInput,
      fileIoDeltas: [
        {
          databaseName: 'WEBRI',
          fileId: 1,
          logicalName: 'WebRI_Data',
          fileType: 'ROWS',
          volumeMountPoint: 'D:\\',
          readsDelta: 100,
          writesDelta: 500,
          readLatencyDeltaMs: 1,
          writeLatencyDeltaMs: 62,
          bytesReadDelta: 500000,
          bytesWrittenDelta: 5000000,
          counterResetDetected: false,
        },
      ],
    });
    expect(highLatencyDiags.find((d) => d.id === 'diag-data-write-latency')?.severity).toBe('ATENCAO');

    // c) E2E na janela de 30m: checkpoint 26,5 ms há 10 min e última amostra em 0 ms -> overallHealth === 'NORMAL'
    const tId = `tenant-checkpoint-instant-${Date.now()}`;
    const now = Date.now();
    const makeSample = (offsetMs: number, sampleMs: number, dataWrites: number, dataStallMs: number, logWrites: number, logStallMs: number) => ({
      observedAt: new Date(now - offsetMs).toISOString(),
      collectionDurationMs: 35,
      simpleConnectivityPingMs: 2,
      cpuTotalPercent: 5,
      sqlCpuPercent: 1,
      cpuCount: 10,
      totalUserSessionsCount: 162,
      sqlMetadata: {
        serverName: 'SRVSQL',
        machineName: 'SRVSQL',
        instanceName: 'MSSQLSERVER',
        edition: 'Standard Edition (64-bit)',
        productVersion: '11.0.7507.2',
        productLevel: 'SP4',
        majorVersion: 11,
        sqlServerStartTime: '2026-12-01T10:00:00.000',
        loginUsed: 'fiorix_connector',
        hasViewServerState: true,
        hasViewServerPerformanceState: false,
        hasViewAnyDefinition: true,
        queryStoreSupported: false,
        queryStoreEnabled: null,
        requiredPermissionLabel: 'VIEW SERVER STATE ativo',
      },
      windowsMemory: {
        totalPhysicalMb: 73999.6,
        availablePhysicalMb: 13516.8,
        usedPhysicalMb: 60482.8,
        usedPercent: 82,
        committedMb: 61000,
        commitLimitMb: 85000,
        commitPercent: 71.8,
        pagesPerSec: null,
        pageInputsPerSec: null,
        pageFaultsPerSec: null,
        windowsMemoryPressure: 'NORMAL' as const,
      },
      windowsVolumes: [
        {
          volume: 'D:',
          label: 'Volume SQL D:\\',
          role: 'SQL_DATA' as const,
          readLatencyMs: 0,
          writeLatencyMs: 26,
          readsPerSec: null,
          writesPerSec: null,
          throughputMbPerSec: null,
          queueLength: null,
          freeSpaceGb: 1112,
          totalSpaceGb: 1600,
          freePercent: 69.5,
        },
      ],
      windowsNetwork: [],
      windowsProcesses: [],
      windowsServices: [],
      concurrentEvents: [],
      activeSessions: [],
      waitStatsRaw: [
        {
          waitType: 'CXPACKET',
          waitingTasksCount: 1000,
          waitTimeMs: 5000,
          maxWaitTimeMs: 10,
          signalWaitTimeMs: 100,
        },
      ],
      fileIoRaw: [
        {
          databaseId: 5,
          databaseName: 'WEBRI',
          fileId: 1,
          logicalName: 'WebRI_Data',
          fileType: 'ROWS' as const,
          volumeMountPoint: 'D:\\',
          sampleMs,
          numOfReads: 50000,
          numOfBytesRead: 409600000,
          ioStallReadMs: 10000,
          numOfWrites: dataWrites,
          numOfBytesWritten: dataWrites * 8192,
          ioStallWriteMs: dataStallMs,
        },
        {
          databaseId: 5,
          databaseName: 'WEBRI',
          fileId: 2,
          logicalName: 'WebRI_Log',
          fileType: 'LOG' as const,
          volumeMountPoint: 'D:\\',
          sampleMs,
          numOfReads: 100,
          numOfBytesRead: 819200,
          ioStallReadMs: 10,
          numOfWrites: logWrites,
          numOfBytesWritten: logWrites * 4096,
          ioStallWriteMs: logStallMs,
        },
      ],
      sqlMemory: {
        totalServerMemoryMb: 44032,
        targetServerMemoryMb: 44032,
        maxServerMemoryConfigMb: 44032,
        minServerMemoryConfigMb: 0,
        sqlProcessWorkingSetMb: 44032,
        sqlProcessPrivateMb: 44032,
        pageLifeExpectancySec: 23461,
        bufferCacheHitRatioPercent: 100,
        memoryGrantsPending: 0,
        memoryGrantsActive: 0,
        grantedWorkspaceMemoryMb: 0,
        maxWorkspaceMemoryMb: null,
        processPhysicalMemoryLow: false,
        processVirtualMemoryLow: false,
      },
      databaseSpaces: [],
      costlyQueries: [],
    });

    ingestCollectorSample(tId, makeSample(1_200_000, 1_000_000, 10_000, 10_000, 5_000, 1_500));
    ingestCollectorSample(tId, makeSample(600_000, 1_600_000, 12_051, 64_407, 5_500, 1_650)); // checkpoint +2051 writes, +54407 ms (26,5ms)
    ingestCollectorSample(tId, makeSample(10_000, 2_190_000, 12_051, 64_407, 6_019, 1_806)); // últimas amostras 0 ms em WebRI_Data

    const snap = buildSrvsqlPerformanceSnapshot(tId, 'LIVE_OR_REAL', '30m');
    expect(snap.kpis.diskWriteLatencyMs).toBe(0);
    expect(snap.overallHealth).toBe('NORMAL');
    expect(snap.bannerMessage).not.toContain('Aumento de latência de escrita em dados (.mdf) do WEBRI');
  });

  it('26. Limiar visual de contenção por bloqueios exige >= 3s de espera ou >= 3 sessões bloqueadas', () => {
    expect(SRVSQL_VISUAL_BLOCKING_WARNING_MIN_SECONDS).toBe(3);
    expect(SRVSQL_VISUAL_BLOCKING_WARNING_MIN_SESSIONS).toBe(3);
    expect(isSignificantBlockingContention({ blockedSessionsCount: 0, maxBlockedDurationSeconds: 0 })).toBe(false);
    expect(isSignificantBlockingContention({ blockedSessionsCount: 1, maxBlockedDurationSeconds: 0.5 })).toBe(false);
    expect(isSignificantBlockingContention({ blockedSessionsCount: 2, maxBlockedDurationSeconds: 2.9 })).toBe(false);
    expect(isSignificantBlockingContention({ blockedSessionsCount: 1, maxBlockedDurationSeconds: 3 })).toBe(true);
    expect(isSignificantBlockingContention({ blockedSessionsCount: 3, maxBlockedDurationSeconds: 0.5 })).toBe(true);

    const makeSample = (tenantTag: string, waitMs: number, blockedIds: number[]) => ({
      observedAt: new Date(Date.now() - 15_000).toISOString(),
      collectionDurationMs: 40,
      simpleConnectivityPingMs: 3,
      cpuTotalPercent: 20,
      sqlCpuPercent: 14,
      cpuCount: 10,
      totalUserSessionsCount: 720,
      sqlMetadata: {
        serverName: `SRVSQL-${tenantTag}`,
        machineName: 'SRVSQL',
        instanceName: 'MSSQLSERVER',
        edition: 'Standard Edition (64-bit)',
        productVersion: '11.0.7507.2',
        productLevel: 'SP4',
        majorVersion: 11,
        sqlServerStartTime: '2026-11-01T07:00:00.000',
        loginUsed: 'fiorix_connector',
        hasViewServerState: true,
        hasViewServerPerformanceState: false,
        hasViewAnyDefinition: true,
        queryStoreSupported: false,
        queryStoreEnabled: null,
        requiredPermissionLabel: 'VIEW SERVER STATE ativo',
      },
      windowsMemory: {
        totalPhysicalMb: 73999,
        availablePhysicalMb: 9100,
        usedPhysicalMb: 64899,
        usedPercent: 88,
        committedMb: 68000,
        commitLimitMb: 95000,
        commitPercent: 72,
        pagesPerSec: null,
        pageInputsPerSec: null,
        pageFaultsPerSec: null,
        windowsMemoryPressure: 'NORMAL' as const,
      },
      windowsVolumes: [
        {
          volume: 'D:',
          label: 'Volume SQL D:\\',
          role: 'SQL_DATA' as const,
          readLatencyMs: 0,
          writeLatencyMs: 0,
          readsPerSec: null,
          writesPerSec: null,
          throughputMbPerSec: null,
          queueLength: null,
          freeSpaceGb: 900,
          totalSpaceGb: 1600,
          freePercent: 56,
        },
      ],
      windowsServices: [],
      concurrentEvents: [],
      windowsProcesses: [],
      windowsNetwork: [],
      waitStatsRaw: [],
      fileIoRaw: [],
      sqlMemory: {
        totalServerMemoryMb: 44032,
        targetServerMemoryMb: 44032,
        maxServerMemoryConfigMb: 44032,
        minServerMemoryConfigMb: 16,
        sqlProcessWorkingSetMb: 44032,
        sqlProcessPrivateMb: 44032,
        pageLifeExpectancySec: 1851,
        bufferCacheHitRatioPercent: 100,
        memoryGrantsPending: 0,
        memoryGrantsActive: 0,
        grantedWorkspaceMemoryMb: 0,
        maxWorkspaceMemoryMb: null,
        processPhysicalMemoryLow: false,
        processVirtualMemoryLow: false,
      },
      databaseSpaces: [],
      costlyQueries: [],
      activeSessions: [
        {
          sessionId: 610,
          loginName: 'webri',
          hostName: 'EST-01',
          programName: '.Net SqlClient Data Provider',
          databaseName: 'WEBRI',
          sessionStatus: 'running' as const,
          requestStatus: 'running',
          command: 'SELECT',
          waitType: null,
          waitTimeMs: 0,
          waitResource: null,
          blockingSessionId: null,
          cpuTimeMs: 1200,
          elapsedTimeMs: 5200,
          logicalReads: 350000,
          writes: 0,
          openTransactionCount: 0,
          transactionBeginTimeIso: null,
          lastRequestStartTimeIso: null,
          lastRequestEndTimeIso: null,
          queryHash: '0xDD1C370F747B1B2A',
          queryPlanHash: null,
          operationSummary: 'SELECT em WEBRI',
          isWebriAssociated: true,
          webriConfidence: 'ALTA' as const,
          webriMatchReason: 'WEBRI',
        },
        ...blockedIds.map((sid) => ({
          sessionId: sid,
          loginName: 'webri',
          hostName: 'EST-02',
          programName: '.Net SqlClient Data Provider',
          databaseName: 'WEBRI',
          sessionStatus: 'running' as const,
          requestStatus: 'suspended',
          command: 'UPDATE',
          waitType: 'LCK_M_IX',
          waitTimeMs: waitMs,
          waitResource: 'OBJECT: 20:226099846:0',
          blockingSessionId: 610,
          cpuTimeMs: 10,
          elapsedTimeMs: waitMs + 10,
          logicalReads: 120,
          writes: 2,
          openTransactionCount: 2,
          transactionBeginTimeIso: null,
          lastRequestStartTimeIso: null,
          lastRequestEndTimeIso: null,
          queryHash: '0x2E9EE2391EA13723',
          queryPlanHash: null,
          operationSummary: 'Bloqueada pela sessão 610',
          isWebriAssociated: true,
          webriConfidence: 'ALTA' as const,
          webriMatchReason: 'WEBRI',
        })),
      ],
    });

    // a) 1 sessão bloqueada por 499 ms (0.5s) -> mantém NORMAL, preservando registro de bloqueio
    const tBrief = 'tenant-blocking-brief-05s';
    ingestCollectorSample(tBrief, makeSample(tBrief, 499, [592]));
    const snapBrief = buildSrvsqlPerformanceSnapshot(tBrief, 'LIVE_OR_REAL', '30m');
    expect(snapBrief.kpis.blockedSessionsCount).toBe(1);
    expect(snapBrief.kpis.maxBlockedDurationSeconds).toBe(0.5);
    expect(snapBrief.blockingChains).toHaveLength(1);
    expect(snapBrief.overallHealth).toBe('NORMAL');

    // b) 1 sessão bloqueada por 4005 ms (4s >= 3s) -> eleva para ATENCAO
    const tWait4s = 'tenant-blocking-wait-4s';
    ingestCollectorSample(tWait4s, makeSample(tWait4s, 4005, [463]));
    const snapWait4s = buildSrvsqlPerformanceSnapshot(tWait4s, 'LIVE_OR_REAL', '30m');
    expect(snapWait4s.kpis.blockedSessionsCount).toBe(1);
    expect(snapWait4s.kpis.maxBlockedDurationSeconds).toBe(4);
    expect(snapWait4s.overallHealth).toBe('ATENCAO');

    // c) 3 sessões bloqueadas por 500 ms (0.5s, >= 3 sessões) -> eleva para ATENCAO
    const tMulti = 'tenant-blocking-3sessions';
    ingestCollectorSample(tMulti, makeSample(tMulti, 500, [592, 593, 594]));
    const snapMulti = buildSrvsqlPerformanceSnapshot(tMulti, 'LIVE_OR_REAL', '30m');
    expect(snapMulti.kpis.blockedSessionsCount).toBe(3);
    expect(snapMulti.overallHealth).toBe('ATENCAO');
  });
});
