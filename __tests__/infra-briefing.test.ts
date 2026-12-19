import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import {
  evaluateInfraMorningBriefing,
  formatBriefingPlainTextSummary,
} from '@/lib/infra-briefing/engine';
import {
  consumePendingInfraBriefingDirective,
  ingestInfraBriefingSample,
  loadInfraBriefingDashboard,
  resetInfraBriefingMemoryForTests,
} from '@/lib/infra-briefing/store';
import type { RawInfraBriefingSample } from '@/lib/infra-briefing/types';

const mockRequireRole = vi.fn();
const mockAuthenticateConnector = vi.fn();

vi.mock('@/lib/auth-helpers', () => ({
  requireRole: (...roles: string[]) => mockRequireRole(...roles),
}));

vi.mock('@/lib/connectorAuth', () => ({
  authenticateConnector: (connectorId: string, secret: string) =>
    mockAuthenticateConnector(connectorId, secret),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    $executeRawUnsafe: vi.fn().mockResolvedValue(0),
    $queryRawUnsafe: vi.fn().mockResolvedValue([]),
  },
}));

function buildHealthySample(overrides?: Partial<RawInfraBriefingSample>): RawInfraBriefingSample {
  return {
    observedAt: '2026-11-17T10:15:05.000Z',
    trigger: 'SCHEDULED_0715',
    collectorVersion: 'v2.6.14',
    connectorHost: 'SRVFILES',
    collectionDurationMs: 420,
    srvsql: {
      host: '10.0.0.25',
      sqlReachable: true,
      sqlLatencyMs: 9,
      sqlStartTimeIso: '2026-11-16T18:20:15.000Z',
      windowsBootTimeIso: '2026-11-13T18:19:51.000Z',
      osUptimeSeconds: 309000,
      vcpuCount: 10,
      cpuTotalPercent: 18,
      sqlCpuPercent: 11,
      totalRamMb: 73999,
      freeRamMb: 18432,
      usedRamPercent: 75.1,
      memoryStateDesc: 'Available physical memory is high',
      pleSeconds: 1850,
      bufferCacheHitRatioPercent: 99.98,
      userSessionsCount: 280,
      activeRequestsCount: 1,
      blockedRequestsCount: 0,
      zombieQueriesCount: 0,
      memoryGrantsPending: 0,
      iisReachable: true,
      iisLatencyMs: 3,
      w3wpPid: 13424,
      w3wpFirstConnIso: '2026-11-17T07:00:00.000Z',
      w3wpConnectionsCount: 12,
      w3wpWorkingSetMb: 310,
      perfIndexesCount: 6,
      perfIndexesSeeks: 412,
      openCdsTasksCount: 2420,
      nonOnlineDatabases: [],
      highLogBackupDatabases: [],
      volumes: [
        { mountPoint: 'C:\\', label: 'SO', totalGb: 200, freeGb: 95, freePercent: 47.5 },
        { mountPoint: 'D:\\', label: 'SQL', totalGb: 1599.9, freeGb: 960.5, freePercent: 60 },
      ],
      services: [
        { serviceName: 'MSSQLSERVER', displayName: 'SQL Server', state: 'RUNNING', startMode: 'AUTO', pid: 4100 },
        { serviceName: 'W3SVC', displayName: 'IIS Web', state: 'RUNNING', startMode: 'AUTO', pid: 13424 },
      ],
      error: null,
    },
    srvfiles: {
      host: 'SRVFILES',
      lanIp: '10.0.0.40',
      osUptimeSeconds: 604800,
      vcpuCount: 8,
      cpuPercent: 11,
      totalRamMb: 32768,
      freeRamMb: 21504,
      usedRamPercent: 34.4,
      volumes: [
        { mountPoint: 'C:', label: 'Sistema', totalGb: 300, freeGb: 160, freePercent: 53.3 },
        { mountPoint: 'E:', label: 'Acervo', totalGb: 2000, freeGb: 850, freePercent: 42.5 },
      ],
      services: [
        { serviceName: 'MySQL80', displayName: 'MySQL', state: 'RUNNING', startMode: 'AUTO', pid: 2210 },
        { serviceName: 'FiorixConnector', displayName: 'FIORIX Connector', state: 'RUNNING', startMode: 'AUTO', pid: 5112 },
      ],
      mysqlPortReachable: true,
      mysqlLatencyMs: 1,
      fileServerPort: 8765,
      fileServerReachable: true,
      fileServerLatencyMs: 2,
      connectorVersion: 'v2.6.14',
      connectorUptimeSeconds: 1800,
      connectorOperationalState: 'ACTIVE',
      queuePending: 0,
      queueFailed: 0,
      queueQuarantined: 0,
      cimAvailable: true,
      cimError: null,
    },
    srvsiplania: {
      host: '10.0.0.6',
      name: 'SRVSIPLANIA',
      webReachable: true,
      webPort: 80,
      webLatencyMs: 12,
      httpStatusCode: 200,
      postgresPort: 5432,
      postgresReachable: true,
      postgresLatencyMs: 3,
      cimAvailable: true,
      cimError: null,
      osCaption: 'Microsoft Windows Server 2016 Standard',
      osUptimeSeconds: 432000,
      vcpuCount: 4,
      cpuPercent: 16,
      totalRamMb: 22528,
      freeRamMb: 12288,
      usedRamPercent: 45.5,
      volumes: [{ mountPoint: 'C:', label: 'SSD SiplanIA', totalGb: 300, freeGb: 175, freePercent: 58.3 }],
      services: [
        { serviceName: 'postgresql-x64-15', displayName: 'PostgreSQL', state: 'RUNNING', startMode: 'AUTO', pid: 3320 },
      ],
    },
    ...overrides,
  };
}

describe('Módulo Briefing Matinal da Infraestrutura (SRVSQL · SRVFILES · SRVSIPLANIA)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetInfraBriefingMemoryForTests();
  });

  it('1. Sem amostras (sample === null): retorna AWAITING_TELEMETRY e NO_DATA sem simular verde nem zeros', () => {
    const briefing = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-11-17',
      generatedAt: '2026-11-17T10:00:00.000Z',
      trigger: 'PERIODIC',
      sample: null,
    });

    expect(briefing.overallStatus).toBe('AWAITING_TELEMETRY');
    expect(briefing.srvsql.status).toBe('NO_DATA');
    expect(briefing.srvfiles.status).toBe('NO_DATA');
    expect(briefing.srvsiplania.status).toBe('NO_DATA');
    expect(briefing.srvsql.pleSeconds).toBeNull();
    expect(briefing.srvfiles.freeRamMb).toBeNull();
    expect(briefing.srvsiplania.webReachable).toBeNull();
    expect(briefing.highlights).toHaveLength(0);
  });

  it('2. Cenário HEALTHY completo: calcula deltas vs. dia anterior e gera resumo em texto limpo', () => {
    const yesterdaySample = buildHealthySample({
      observedAt: '2026-11-16T10:15:05.000Z',
    });
    yesterdaySample.srvsql!.pleSeconds = 1100;
    yesterdaySample.srvfiles!.volumes[1].freeGb = 855;

    const prevBriefing = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-11-16',
      generatedAt: '2026-11-16T10:15:06.000Z',
      trigger: 'SCHEDULED_0715',
      sample: yesterdaySample,
    });

    const todayBriefing = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-11-17',
      generatedAt: '2026-11-17T10:15:06.000Z',
      trigger: 'SCHEDULED_0715',
      sample: buildHealthySample(),
      previousBriefing: prevBriefing,
    });

    expect(todayBriefing.overallStatus).toBe('HEALTHY');
    expect(todayBriefing.isOfficial0715).toBe(true);
    expect(todayBriefing.comparedWithDate).toBe('2026-11-16');
    expect(todayBriefing.srvsql.pleDeltaVsPrev).toBe(750);
    expect(todayBriefing.srvfiles.volumes[1].deltaFreeGbVsPrev).toBe(-5);

    const txt = formatBriefingPlainTextSummary(todayBriefing);
    expect(txt).toContain('VERDE (Pronto para o Expediente)');
    expect(txt).toContain('SRVSQL (10.0.0.25)');
    expect(txt).toContain('SRVFILES (10.0.0.40)');
    expect(txt).toContain('SRVSIPLANIA (10.0.0.6)');
  });

  it('3. Detecta ATTENTION para w3wp.exe inchado / disco baixo e CRITICAL para bloqueio SQL ou queda no SRVSIPLANIA', () => {
    // Caso A: ATTENTION por w3wp.exe >= 950 MB e disco do SRVFILES em alerta (< 18%)
    const attentionSample = buildHealthySample();
    attentionSample.srvsql!.w3wpWorkingSetMb = 980;
    attentionSample.srvfiles!.volumes = [
      { mountPoint: 'E:', label: 'Acervo', totalGb: 1000, freeGb: 140, freePercent: 14 },
    ];

    const attBriefing = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-11-17',
      generatedAt: '2026-11-17T10:15:06.000Z',
      trigger: 'SCHEDULED_0715',
      sample: attentionSample,
    });

    expect(attBriefing.overallStatus).toBe('ATTENTION');
    expect(attBriefing.srvsql.status).toBe('WARNING');
    expect(attBriefing.srvfiles.status).toBe('WARNING');
    expect(attBriefing.preventiveActions.some((a) => a.includes('Restart-WebAppPool -Name "WEBRI"'))).toBe(true);
    expect(attBriefing.preventiveActions.some((a) => a.toLowerCase().includes('iisreset'))).toBe(false);
    expect(attBriefing.preventiveActions.some((a) => a.includes('SRVFILES (E:)'))).toBe(true);

    // Caso B: CRITICAL por bloqueio SQL + quarentena no Connector + Portal/PostgreSQL offline
    const critSample = buildHealthySample();
    critSample.srvsql!.blockedRequestsCount = 3;
    critSample.srvfiles!.queueQuarantined = 2;
    critSample.srvsiplania!.webReachable = false;
    critSample.srvsiplania!.postgresReachable = false;

    const critBriefing = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-11-17',
      generatedAt: '2026-11-17T10:15:06.000Z',
      trigger: 'MANUAL_REFRESH',
      sample: critSample,
    });

    expect(critBriefing.overallStatus).toBe('CRITICAL');
    expect(critBriefing.srvsql.status).toBe('CRITICAL');
    expect(critBriefing.srvfiles.status).toBe('CRITICAL');
    expect(critBriefing.srvsiplania.status).toBe('OFFLINE');
  });

  it('4. SRVSIPLANIA com cimAvailable: false e rede ativa permanece HEALTHY sem inventar CPU/RAM', () => {
    const sample = buildHealthySample();
    sample.srvsiplania = {
      host: '10.0.0.6',
      name: 'SRVSIPLANIA',
      webReachable: true,
      webPort: 80,
      webLatencyMs: 18,
      httpStatusCode: 200,
      postgresPort: 5432,
      postgresReachable: true,
      postgresLatencyMs: 4,
      cimAvailable: false,
      cimError: 'WinRM bloqueado pelo firewall em 10.0.0.6',
      osCaption: null,
      osUptimeSeconds: null,
      vcpuCount: null,
      cpuPercent: null,
      totalRamMb: null,
      freeRamMb: null,
      usedRamPercent: null,
      volumes: [],
      services: [],
    };

    const briefing = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-11-17',
      generatedAt: '2026-11-17T10:15:06.000Z',
      trigger: 'SCHEDULED_0715',
      sample,
    });

    expect(briefing.srvsiplania.status).toBe('HEALTHY');
    expect(briefing.overallStatus).toBe('HEALTHY');
    expect(briefing.srvsiplania.cpuPercent).toBeNull();
    expect(briefing.srvsiplania.totalRamMb).toBeNull();
    expect(briefing.srvsiplania.headline).toContain('WMI/CIM Pendente');
    const cimCheck = briefing.checks.find((c) => c.id === 'srvsiplania-cim');
    expect(cimCheck?.status).toBe('NO_DATA');
  });

  it('5. Rotas API GET e POST validam M2M 401/200, RBAC 403/200, refresh_now e diretiva do Connector', async () => {
    const route = await import('@/app/api/v1/operacoes/briefing-matinal/route');

    // 5.1 Conector inválido -> 401
    mockAuthenticateConnector.mockResolvedValueOnce({ success: false });
    const badM2mReq = new NextRequest('https://fiorix.app/api/v1/operacoes/briefing-matinal', {
      method: 'POST',
      headers: {
        authorization: 'Bearer wrong-secret',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        connectorId: 'conn-1',
        action: 'ingest_infra_briefing',
        sample: buildHealthySample(),
      }),
    });
    const badM2mRes = await route.POST(badM2mReq);
    expect(badM2mRes.status).toBe(401);

    // 5.2 Conector válido -> 200 e ingere amostra
    mockAuthenticateConnector.mockResolvedValueOnce({
      success: true,
      tenant: { id: 'tenant-7ri' },
      connector: { id: 'conn-1' },
    });
    const okM2mReq = new NextRequest('https://fiorix.app/api/v1/operacoes/briefing-matinal', {
      method: 'POST',
      headers: {
        authorization: 'Bearer valid-secret',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        connectorId: 'conn-1',
        action: 'ingest_infra_briefing',
        sample: buildHealthySample(),
      }),
    });
    const okM2mRes = await route.POST(okM2mReq);
    expect(okM2mRes.status).toBe(200);
    const okM2mJson = await okM2mRes.json();
    expect(okM2mJson.ok).toBe(true);

    // 5.3 Usuário sem papel -> 403 em GET
    mockRequireRole.mockRejectedValueOnce(new Error('Acesso negado: perfil insuficiente'));
    const denyGetReq = new NextRequest('https://fiorix.app/api/v1/operacoes/briefing-matinal');
    const denyGetRes = await route.GET(denyGetReq);
    expect(denyGetRes.status).toBe(403);

    // 5.4 Usuário ADMIN -> 200 no POST refresh_now ativa pendingConnectorRefresh e diretiva
    mockRequireRole.mockResolvedValueOnce({
      id: 'u-1',
      name: 'Henrique',
      role: 'ADMIN',
      tenantId: 'tenant-7ri',
    });
    const refreshReq = new NextRequest('https://fiorix.app/api/v1/operacoes/briefing-matinal', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'refresh_now' }),
    });
    const refreshRes = await route.POST(refreshReq);
    expect(refreshRes.status).toBe(200);
    const refreshJson = await refreshRes.json();
    expect(refreshJson.pendingConnectorRefresh).toBe(true);
    expect(refreshJson.selectedBriefing.srvsql.pleSeconds).toBe(1850);

    const directiveIso = await consumePendingInfraBriefingDirective('tenant-7ri');
    expect(directiveIso).toBeTruthy();

    // 5.5 GET autenticado retorna snapshot com dados ingeridos
    mockRequireRole.mockResolvedValueOnce({
      id: 'u-1',
      name: 'Henrique',
      role: 'ADMIN',
      tenantId: 'tenant-7ri',
    });
    const getReq = new NextRequest('https://fiorix.app/api/v1/operacoes/briefing-matinal');
    const getRes = await route.GET(getReq);
    expect(getRes.status).toBe(200);
    const getJson = await getRes.json();
    expect(getJson.selectedBriefing.srvfiles.host).toBe('SRVFILES');
    expect(getJson.selectedBriefing.srvsiplania.postgresReachable).toBe(true);
  });

  it('6. Calibração: bancos auxiliares pequenos em LOG_BACKUP, SRVSIPLANIA sem HTTP na LAN e STARTUP do SRVFILES não geram falso Crítico nem congelam briefing', async () => {
    const calibratedSample = buildHealthySample({ trigger: 'STARTUP' });
    calibratedSample.srvsql!.highLogBackupDatabases = [
      { databaseName: 'SPCM_EPP', logUsedPercent: 75.3, logUsedMb: 54.2, logTotalMb: 72 },
      { databaseName: 'MR', logUsedPercent: 99, logUsedMb: 8.1, logTotalMb: 8.2 },
    ];
    calibratedSample.srvfiles!.cpuPercent = 70;
    calibratedSample.srvfiles!.connectorUptimeSeconds = 20;
    calibratedSample.srvsiplania!.webReachable = false;
    calibratedSample.srvsiplania!.webPort = null;
    calibratedSample.srvsiplania!.webLatencyMs = null;
    calibratedSample.srvsiplania!.httpStatusCode = null;
    calibratedSample.srvsiplania!.postgresReachable = true;
    calibratedSample.srvsiplania!.postgresLatencyMs = 92;

    const evaluated = evaluateInfraMorningBriefing({
      tenantId: 'tenant-calib',
      briefingDate: '2026-11-17',
      generatedAt: '2026-11-17T11:46:54.000Z',
      trigger: 'STARTUP',
      sample: calibratedSample,
    });

    expect(evaluated.overallStatus).toBe('HEALTHY');
    expect(evaluated.srvsql.status).toBe('HEALTHY');
    expect(evaluated.srvfiles.status).toBe('HEALTHY');
    expect(evaluated.srvsiplania.status).toBe('HEALTHY');
    expect(evaluated.checks.find((c) => c.id === 'srvsql-log-backup')?.status).toBe('OK');
    expect(evaluated.checks.find((c) => c.id === 'srvsiplania-web')?.status).toBe('NO_DATA');
    expect(evaluated.preventiveActions).toHaveLength(0);

    // STARTUP não congela o briefing consolidado do dia, e loadInfraBriefingDashboard expõe liveBriefing
    const ingestStartup = await ingestInfraBriefingSample('tenant-calib', calibratedSample);
    expect(ingestStartup.savedDailyBriefing).toBe(false);

    const dash = await loadInfraBriefingDashboard('tenant-calib');
    expect(dash.liveBriefing).toBeTruthy();
    expect(dash.liveBriefing?.overallStatus).toBe('HEALTHY');
    expect(dash.selectedBriefing.overallStatus).toBe('HEALTHY');

    // Banco WEBRI ou grande (>= 1 GB) em LOG_BACKUP continua gerando alerta real
    const webriLogSample = buildHealthySample();
    webriLogSample.srvsql!.highLogBackupDatabases = [
      { databaseName: 'WEBRI', logUsedPercent: 92, logUsedMb: 920, logTotalMb: 1000 },
    ];
    const webriEval = evaluateInfraMorningBriefing({
      tenantId: 'tenant-calib',
      briefingDate: '2026-11-17',
      generatedAt: '2026-11-17T12:00:00.000Z',
      trigger: 'PERIODIC',
      sample: webriLogSample,
    });
    expect(webriEval.srvsql.status).toBe('CRITICAL');
    expect(webriEval.overallStatus).toBe('CRITICAL');

    // Telemetria PostgreSQL 18 autenticada do SRVSIPLANIA (fiorix_reader) enriquece o check e acervo OCR
    const pgAuthedSample = buildHealthySample();
    pgAuthedSample.srvsiplania = {
      ...pgAuthedSample.srvsiplania!,
      postgresSqlAuthenticated: true,
      postgresSqlLatencyMs: 9,
      postgresVersion: 'PostgreSQL 18.7',
      postgresUptimeSeconds: 180000,
      postgresDbSizeMb: 18432,
      postgresCacheHitPercent: 96.5,
      postgresTotalConnections: 18,
      postgresActiveQueries: 1,
      postgresIdleInTxCount: 0,
      postgresWaitingLocks: 0,
      postgresLongQueries: 0,
      postgresDeadlocks: 0,
      postgresSharedBuffersMb: 128,
      postgresMatriculasCount: 268949,
      postgresPaginasOcrCount: 867185,
      postgresDistinctClients: 4,
      postgresSqlError: null,
    };
    const pgEval = evaluateInfraMorningBriefing({
      tenantId: 'tenant-pg-ia',
      briefingDate: '2026-11-18',
      generatedAt: '2026-11-18T11:30:00.000Z',
      trigger: 'PERIODIC',
      sample: pgAuthedSample,
    });
    expect(pgEval.srvsiplania.status).toBe('HEALTHY');
    expect(pgEval.srvsiplania.postgresSqlAuthenticated).toBe(true);
    expect(pgEval.srvsiplania.postgresMatriculasCount).toBe(268949);
    const pgCheck = pgEval.checks.find((c) => c.id === 'srvsiplania-postgres');
    const acervoCheck = pgEval.checks.find((c) => c.id === 'srvsiplania-acervo-ia');
    expect(pgCheck?.status).toBe('OK');
    expect(pgCheck?.currentValue).toContain('Cache 96.5%');
    expect(acervoCheck?.status).toBe('OK');
    expect(acervoCheck?.currentValue).toContain('268.949 matrículas');
    expect(acervoCheck?.recommendation).toContain('shared_buffers');

    // Contenção crítica (locks em espera) no PostgreSQL eleva severidade
    const pgLockSample = buildHealthySample();
    pgLockSample.srvsiplania = {
      ...pgAuthedSample.srvsiplania!,
      postgresWaitingLocks: 4,
    };
    const pgLockEval = evaluateInfraMorningBriefing({
      tenantId: 'tenant-pg-lock',
      briefingDate: '2026-11-18',
      generatedAt: '2026-11-18T11:35:00.000Z',
      trigger: 'PERIODIC',
      sample: pgLockSample,
    });
    expect(pgLockEval.srvsiplania.status).toBe('CRITICAL');

    // Cenário real 10:03: SRVSQL com 6,6 GB livres (Buffer Pool 48GB saudável) e 1 bloqueio >=5s é WARNING (não CRITICAL),
    // e SRVFILES com CPU 97% mas discos/filas OK gera headline real de CPU (sem falsos "disco ou fila")
    const scenario1003 = buildHealthySample();
    scenario1003.srvsql!.totalRamMb = 73999;
    scenario1003.srvsql!.freeRamMb = 6758;
    scenario1003.srvsql!.usedRamPercent = 90.9;
    scenario1003.srvsql!.memoryStateDesc = 'Available physical memory is high';
    scenario1003.srvsql!.blockedRequestsCount = 1;
    scenario1003.srvsql!.cpuTotalPercent = 23;
    scenario1003.srvfiles!.cpuPercent = 97;
    const eval1003 = evaluateInfraMorningBriefing({
      tenantId: 'tenant-1003',
      briefingDate: '2026-11-18',
      generatedAt: '2026-11-18T13:03:00.000Z',
      trigger: 'PERIODIC',
      sample: scenario1003,
    });
    expect(eval1003.srvsql.status).toBe('WARNING');
    expect(eval1003.checks.find((c) => c.id === 'srvsql-ram')?.status).toBe('OK');
    expect(eval1003.checks.find((c) => c.id === 'srvsql-blocks')?.status).toBe('WARNING');
    expect(eval1003.srvfiles.status).toBe('CRITICAL');
    expect(eval1003.srvfiles.headline).toContain('CPU');
    expect(eval1003.srvfiles.headline).not.toContain('disco ou fila');

    // Normalizado às 10:08 (0 bloqueios, 8,3 GB livres, CPU 23%, SRVFILES 70%): tudo HEALTHY
    scenario1003.srvsql!.blockedRequestsCount = 0;
    scenario1003.srvsql!.freeRamMb = 8499;
    scenario1003.srvfiles!.cpuPercent = 70;
    const eval1008 = evaluateInfraMorningBriefing({
      tenantId: 'tenant-1008',
      briefingDate: '2026-11-18',
      generatedAt: '2026-11-18T13:08:00.000Z',
      trigger: 'PERIODIC',
      sample: scenario1003,
    });
    expect(eval1008.srvsql.status).toBe('HEALTHY');
    expect(eval1008.srvfiles.status).toBe('HEALTHY');
    expect(eval1008.overallStatus).toBe('HEALTHY');
  });

  it('7. Reconcilia automaticamente o briefing oficial de hoje quando telemetria PERIODIC mais recente normaliza SRVFILES', async () => {
    const now = new Date();
    const earlierObs = new Date(now.getTime() - 10 * 60_000).toISOString();
    const newerObs = new Date(now.getTime() - 60_000).toISOString();

    const criticalOfficialSample = buildHealthySample({
      observedAt: earlierObs,
      trigger: 'SCHEDULED_0715',
    });
    criticalOfficialSample.srvsql!.w3wpFirstConnIso = earlierObs;
    criticalOfficialSample.srvfiles!.cpuPercent = 97.5;

    const firstIngest = await ingestInfraBriefingSample('tenant-reconcile-7ri', criticalOfficialSample);
    expect(firstIngest.savedDailyBriefing).toBe(true);

    const healthyPeriodicSample = buildHealthySample({
      observedAt: newerObs,
      trigger: 'PERIODIC',
    });
    healthyPeriodicSample.srvsql!.w3wpFirstConnIso = earlierObs;
    healthyPeriodicSample.srvfiles!.cpuPercent = 34;

    const secondIngest = await ingestInfraBriefingSample('tenant-reconcile-7ri', healthyPeriodicSample);
    // Mesmo fora da janela 07:15 (ex.: domingo), loadInfraBriefingDashboard reconcilia hoje pelo liveBriefing mais recente;
    // em dia útil após 07:15 também atualiza o registro oficial preservando isOfficial0715: true.
    expect(typeof secondIngest.savedDailyBriefing).toBe('boolean');

    const dash = await loadInfraBriefingDashboard('tenant-reconcile-7ri');
    expect(dash.liveBriefing?.overallStatus).toBe('HEALTHY');
    expect(dash.selectedBriefing.overallStatus).toBe('HEALTHY');
    expect(dash.selectedBriefing.srvfiles.status).toBe('HEALTHY');
    expect(dash.selectedBriefing.srvfiles.cpuPercent).toBe(34);
    expect(dash.selectedBriefing.isOfficial0715).toBe(true);
  });

  it('8. Não emite destaque positivo "zero pressão de memória" quando RAM livre do Windows está em WARNING e propaga SQL LPIM + C:/D:/E:', () => {
    const sample = buildHealthySample();
    sample.srvsql!.freeRamMb = 4120; // ~4,02 GB -> WARNING (< 4608 MB)
    sample.srvsql!.usedRamPercent = 94.3;
    sample.srvsql!.pleSeconds = 25447;
    sample.srvsql!.vcpuCount = 10;
    sample.srvsql!.sqlMemoryInUseMb = 44623;
    sample.srvsql!.sqlLockedPagesMb = 42100;
    sample.srvsql!.sqlMaxServerMemoryMb = 44032;
    sample.srvsql!.volumes = [
      { mountPoint: 'C:\\', label: 'SO / PageFile', totalGb: 120, freeGb: 17.4, freePercent: 14.5 },
      { mountPoint: 'D:\\', label: 'SQL', totalGb: 1599.9, freeGb: 1104.5, freePercent: 69.0 },
      { mountPoint: 'E:\\', label: 'BKP_SQL', totalGb: 1000, freeGb: 85, freePercent: 8.5 },
    ];

    const warningBriefing = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-02',
      generatedAt: '2026-12-02T10:15:00.000Z',
      trigger: 'PERIODIC',
      sample,
    });

    expect(warningBriefing.highlights.some((h) => h.includes('zero pressão de memória'))).toBe(false);
    expect(warningBriefing.highlights.some((h) => h.includes('acompanhar folga de RAM no Windows'))).toBe(true);
    expect(warningBriefing.srvsql.vcpuCount).toBe(10);
    expect(warningBriefing.srvsql.sqlMemoryInUseMb).toBe(44623);
    expect(warningBriefing.srvsql.sqlLockedPagesMb).toBe(42100);
    expect(warningBriefing.srvsql.sqlMaxServerMemoryMb).toBe(44032);
    expect(warningBriefing.srvsql.volumes.map((v) => v.status)).toEqual(['WARNING', 'HEALTHY', 'CRITICAL']);
    expect(warningBriefing.checks.find((c) => c.id === 'srvsql-disk-E:\\')?.status).toBe('CRITICAL');
    expect(warningBriefing.checks.find((c) => c.id === 'srvsql-disk-C:\\')?.status).toBe('WARNING');

    // Quando Windows RAM normaliza (>= 4608 MB) e memoryGrantsPending = 0, destaque positivo completo retorna
    const healthySample = buildHealthySample();
    healthySample.srvsql!.freeRamMb = 9200;
    healthySample.srvsql!.pleSeconds = 25447;
    healthySample.srvsql!.memoryGrantsPending = 0;

    const okBriefing = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-02',
      generatedAt: '2026-12-02T10:20:00.000Z',
      trigger: 'PERIODIC',
      sample: healthySample,
    });

    expect(okBriefing.highlights.some((h) => h.includes('zero pressão de memória'))).toBe(true);

    // Quando apenas C:\ está em WARNING (< 15% livre), o subtítulo do card deve citar Disco C: explicitamente
    const diskWarnSample = buildHealthySample();
    diskWarnSample.srvsql!.freeRamMb = 8320;
    diskWarnSample.srvsql!.volumes = [
      { mountPoint: 'C:\\', label: 'SO / PageFile', totalGb: 299.5, freeGb: 43.5, freePercent: 14.5 },
      { mountPoint: 'D:\\', label: 'SQL', totalGb: 1599.9, freeGb: 1103.9, freePercent: 69.0 },
    ];
    const diskWarnBriefing = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-02',
      generatedAt: '2026-12-02T10:30:00.000Z',
      trigger: 'PERIODIC',
      sample: diskWarnSample,
    });
    expect(diskWarnBriefing.srvsql.status).toBe('WARNING');
    expect(diskWarnBriefing.srvsql.headline).toContain('Disco C:');
    expect(diskWarnBriefing.srvsql.headline).not.toContain('IIS/CPU/PLE');
  });

  it('9. Bloqueia ingestão M2M do Briefing Matinal quando o conector remetente está em STANDBY no HA', async () => {
    const route = await import('@/app/api/v1/operacoes/briefing-matinal/route');
    const prismaMod = await import('@/lib/prisma');
    const querySpy = vi.spyOn(prismaMod.prisma, '$queryRawUnsafe').mockResolvedValueOnce([
      { operational_state: 'STANDBY' },
    ] as never);

    mockAuthenticateConnector.mockResolvedValueOnce({
      success: true,
      tenant: { id: 'tenant-standby-guard' },
      connector: { id: 'conn-standby' },
    });

    const standbySample = buildHealthySample();
    standbySample.srvfiles!.host = 'HCFG-001';
    standbySample.srvfiles!.lanIp = '10.0.0.143';
    standbySample.srvfiles!.freeRamMb = 1600;

    const req = new NextRequest('https://fiorix.app/api/v1/operacoes/briefing-matinal', {
      method: 'POST',
      headers: {
        authorization: 'Bearer standby-secret',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        connectorId: 'conn-standby',
        action: 'ingest_infra_briefing',
        sample: standbySample,
      }),
    });

    const res = await route.POST(req);
    expect(res.status).toBe(202);
    const json = await res.json();
    expect(json.ignored).toBe(true);
    expect(json.reason).toBe('connector_not_active');
    expect(querySpy).toHaveBeenCalled();
  });

  it('10. Calcula idade do w3wp sem erro de +3h (BRT vs UTC) e prioriza w3wpUptimeSeconds quando enviado', () => {
    // 1) Timestamp SQL local BRT sem offset ("17:18:00.000") vs observedAt UTC ("20:42:05.000Z" = 17:42:05 BRT -> 0.4h, nunca 3.4h)
    const brtSample = buildHealthySample({
      observedAt: '2026-12-15T20:42:05.000Z',
    });
    brtSample.srvsql!.w3wpFirstConnIso = '2026-12-15T17:18:00.000';
    delete brtSample.srvsql!.w3wpUptimeSeconds;

    const brtBriefing = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-15',
      generatedAt: '2026-12-15T20:42:05.000Z',
      trigger: 'PERIODIC',
      sample: brtSample,
    });
    expect(brtBriefing.srvsql.w3wpUptimeHours).toBe(0.4);

    // 2) Timestamp explícito em UTC ("07:00:00.000Z") vs observedAt ("10:15:05.000Z" -> 3.3h)
    const utcSample = buildHealthySample({
      observedAt: '2026-11-17T10:15:05.000Z',
    });
    utcSample.srvsql!.w3wpFirstConnIso = '2026-11-17T07:00:00.000Z';
    delete utcSample.srvsql!.w3wpUptimeSeconds;

    const utcBriefing = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-11-17',
      generatedAt: '2026-11-17T10:15:05.000Z',
      trigger: 'PERIODIC',
      sample: utcSample,
    });
    expect(utcBriefing.srvsql.w3wpUptimeHours).toBe(3.3);

    // 3) w3wpUptimeSeconds explícito tem precedência sobre w3wpFirstConnIso
    const secSample = buildHealthySample({
      observedAt: '2026-12-15T20:42:05.000Z',
    });
    secSample.srvsql!.w3wpFirstConnIso = '2026-12-15T14:00:00.000';
    secSample.srvsql!.w3wpUptimeSeconds = 1440;

    const secBriefing = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-15',
      generatedAt: '2026-12-15T20:42:05.000Z',
      trigger: 'PERIODIC',
      sample: secSample,
    });
    expect(secBriefing.srvsql.w3wpUptimeHours).toBe(0.4);
  });

  it('11. Em CRITICAL por CPU no SRVSIPLANIA com WARNING em disco do SRVSQL, executiveHeadline e srvsiplania.headline destacam o motivo crítico real', () => {
    const sample = buildHealthySample();
    sample.srvsql!.volumes = [
      { mountPoint: 'C:\\', label: 'SO / PageFile', totalGb: 299.51, freeGb: 42.0, freePercent: 14.0 },
      { mountPoint: 'D:\\', label: 'SQL', totalGb: 1599.9, freeGb: 1109.4, freePercent: 69.3 },
    ];
    sample.srvsiplania!.cpuPercent = 93.5;

    const briefing = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-15',
      generatedAt: '2026-12-15T21:52:06.000Z',
      trigger: 'PERIODIC',
      sample,
    });

    expect(briefing.overallStatus).toBe('CRITICAL');
    expect(briefing.srvsql.status).toBe('WARNING');
    expect(briefing.srvsiplania.status).toBe('CRITICAL');
    expect(briefing.executiveHeadline).toContain('SRVSIPLANIA');
    expect(briefing.executiveHeadline).not.toContain('Atenção preventiva em SRVSQL');
    expect(briefing.srvsiplania.headline).toContain('CPU');
    expect(briefing.srvsiplania.headline).not.toContain('PostgreSQL');

    // Cenário recalibrado: SRVSQL C:\ em 19,8% (59,22 GB) e CPU SRVSIPLANIA em 77,9% ficam HEALTHY
    const calibratedSample = buildHealthySample();
    calibratedSample.srvsql!.volumes = [
      { mountPoint: 'C:\\', label: 'SO / PageFile', totalGb: 299.51, freeGb: 59.22, freePercent: 19.8 },
      { mountPoint: 'D:\\', label: 'SQL', totalGb: 1599.9, freeGb: 1109.4, freePercent: 69.3 },
    ];
    calibratedSample.srvsiplania!.cpuPercent = 77.9;
    const okBriefing = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-15',
      generatedAt: '2026-12-15T22:27:58.000Z',
      trigger: 'PERIODIC',
      sample: calibratedSample,
    });
    expect(okBriefing.overallStatus).toBe('HEALTHY');
    expect(okBriefing.srvsql.status).toBe('HEALTHY');
    expect(okBriefing.srvsiplania.status).toBe('HEALTHY');
  });

  it('12. Classifica sessões > 2 min por risco real (CLIENT_WAIT_BENIGN, ACTIVE_EXECUTION, CONCURRENCY_RISK e fallback legado)', () => {
    // 12.1 CLIENT_WAIT_BENIGN < 10 min (ex.: 300s em ASYNC_NETWORK_IO, 0 bloq, 0 trx): não gera alarme
    const benignShort = buildHealthySample();
    benignShort.srvsql!.zombieQueriesCount = 1;
    benignShort.srvsql!.longRunningQueries = [
      {
        sessionId: 300,
        hostName: 'CERTIDAOHOME',
        loginName: 'webri',
        programName: '.Net SqlClient Data Provider',
        databaseName: 'WEBRI',
        status: 'suspended',
        command: 'SELECT',
        waitType: 'ASYNC_NETWORK_IO',
        blockingSessionId: 0,
        openTransactionCount: 0,
        elapsedSeconds: 300,
        cpuSeconds: 4.2,
        memoryGrantMb: 12,
        workloadHint: 'Pesquisa de Notas Devolutivas (tblWRIVersoesDevolucao)',
      },
    ];
    const shortRes = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-17',
      generatedAt: '2026-12-17T12:25:00.000Z',
      trigger: 'PERIODIC',
      sample: benignShort,
    });
    expect(shortRes.overallStatus).toBe('HEALTHY');
    expect(shortRes.srvsql.status).toBe('HEALTHY');
    expect(shortRes.checks.find((c) => c.id === 'srvsql-zombies')?.status).toBe('OK');
    expect(shortRes.srvsql.longRunningQueries?.[0].classification).toBe('CLIENT_WAIT_BENIGN');

    // 12.2 CLIENT_WAIT_BENIGN >= 10 min (ex.: 3956s em CERTIDAOHOME): WARNING executivo padrão NASA/Amazon
    const benignLong = buildHealthySample();
    benignLong.srvsql!.zombieQueriesCount = 1;
    benignLong.srvsql!.longRunningQueries = [
      {
        sessionId: 300,
        hostName: 'CERTIDAOHOME',
        loginName: 'webri',
        programName: '.Net SqlClient Data Provider',
        databaseName: 'WEBRI',
        status: 'suspended',
        command: 'SELECT',
        waitType: 'ASYNC_NETWORK_IO',
        blockingSessionId: 0,
        openTransactionCount: 0,
        elapsedSeconds: 3956.6,
        cpuSeconds: 26.7,
        memoryGrantMb: 42,
        workloadHint: 'Pesquisa de Notas Devolutivas (tblWRIVersoesDevolucao)',
      },
    ];
    const longRes = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-17',
      generatedAt: '2026-12-17T12:25:00.000Z',
      trigger: 'PERIODIC',
      sample: benignLong,
    });
    expect(longRes.overallStatus).toBe('ATTENTION');
    expect(longRes.srvsql.status).toBe('WARNING');
    const longMsg = longRes.preventiveActions[0] || '';
    expect(longMsg).toContain('CERTIDAOHOME');
    expect(longMsg).toContain('SPID 300');
    expect(longMsg).toContain('ASYNC_NETWORK_IO');
    expect(longMsg).toContain('Zero bloqueios');
    expect(longMsg).toContain('impacto operacional nulo');
    expect(longMsg).toContain('fechamento da janela de pesquisa');

    // 12.3 CONCURRENCY_RISK (bloqueio ativo ou transação aberta) -> CRITICAL com Ação Imediata
    const riskSample = buildHealthySample();
    riskSample.srvsql!.zombieQueriesCount = 1;
    riskSample.srvsql!.longRunningQueries = [
      {
        sessionId: 512,
        hostName: 'GMSDELL',
        loginName: 'webri',
        programName: '.Net SqlClient Data Provider',
        databaseName: 'WEBRI',
        status: 'suspended',
        command: 'UPDATE',
        waitType: 'LCK_M_IX',
        blockingSessionId: 217,
        openTransactionCount: 1,
        elapsedSeconds: 185,
        cpuSeconds: 1.5,
        memoryGrantMb: 2,
        workloadHint: null,
      },
    ];
    const riskRes = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-17',
      generatedAt: '2026-12-17T12:25:00.000Z',
      trigger: 'PERIODIC',
      sample: riskSample,
    });
    expect(riskRes.overallStatus).toBe('CRITICAL');
    expect(riskRes.srvsql.status).toBe('CRITICAL');
    expect(riskRes.preventiveActions[0]).toContain('Ação Imediata');
    expect(riskRes.preventiveActions[0]).toContain('SPID 512');

    // 12.4 ACTIVE_EXECUTION (ex.: CXPACKET / Mashup Engine) -> WARNING com rotina e monitoração CPU/PLE
    const activeExec = buildHealthySample();
    activeExec.srvsql!.zombieQueriesCount = 1;
    activeExec.srvsql!.longRunningQueries = [
      {
        sessionId: 738,
        hostName: 'SRVSQL',
        loginName: 'webri',
        programName: 'Mashup Engine',
        databaseName: 'SPCM_EPP',
        status: 'suspended',
        command: 'SELECT',
        waitType: 'CXPACKET',
        blockingSessionId: 0,
        openTransactionCount: 0,
        elapsedSeconds: 722,
        cpuSeconds: 349,
        memoryGrantMb: 452,
        workloadHint: 'Extração Power BI Gateway (Mashup Engine)',
      },
    ];
    const activeRes = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-17',
      generatedAt: '2026-12-17T12:25:00.000Z',
      trigger: 'PERIODIC',
      sample: activeExec,
    });
    expect(activeRes.overallStatus).toBe('ATTENTION');
    expect(activeRes.srvsql.status).toBe('WARNING');
    expect(activeRes.preventiveActions[0]).toContain('Atenção Prioritária');
    expect(activeRes.preventiveActions[0]).toContain('CXPACKET');

    // 12.5 Fallback legado sem longRunningQueries preserva WARNING
    const legacySample = buildHealthySample();
    legacySample.srvsql!.zombieQueriesCount = 1;
    delete legacySample.srvsql!.longRunningQueries;
    const legacyRes = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-17',
      generatedAt: '2026-12-17T12:25:00.000Z',
      trigger: 'PERIODIC',
      sample: legacySample,
    });
    expect(legacyRes.overallStatus).toBe('ATTENTION');
    expect(legacyRes.checks.find((c) => c.id === 'srvsql-zombies')?.status).toBe('WARNING');
  });

  it('13. Recalibra limiares do worker IIS 32-bit (w3wp.exe): OK < 950 MB/<22h, WARNING 950-1199 MB, CRITICAL >= 1200 MB', () => {
    // 13.1 Cenário real de expediente (786.1 MB / 2.9h) -> HEALTHY sem falso positivo
    const normalSample = buildHealthySample({
      observedAt: '2026-12-17T13:45:00.000Z',
    });
    normalSample.srvsql!.w3wpFirstConnIso = '2026-12-17T07:51:00.000';
    normalSample.srvsql!.w3wpWorkingSetMb = 786.1;
    normalSample.srvsql!.w3wpUptimeSeconds = 10440;
    const normalRes = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-17',
      generatedAt: '2026-12-17T13:45:00.000Z',
      trigger: 'PERIODIC',
      sample: normalSample,
    });
    expect(normalRes.overallStatus).toBe('HEALTHY');
    expect(normalRes.srvsql.status).toBe('HEALTHY');
    expect(normalRes.checks.find((c) => c.id === 'srvsql-iis')?.status).toBe('OK');

    // 13.2 Patamar elevado seguro (980 MB / 4h) -> WARNING orientando evitar reciclagem no pico
    const warnSample = buildHealthySample({
      observedAt: '2026-12-17T14:00:00.000Z',
    });
    warnSample.srvsql!.w3wpWorkingSetMb = 980;
    warnSample.srvsql!.w3wpUptimeSeconds = 14400;
    const warnRes = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-17',
      generatedAt: '2026-12-17T14:00:00.000Z',
      trigger: 'PERIODIC',
      sample: warnSample,
    });
    expect(warnRes.overallStatus).toBe('ATTENTION');
    expect(warnRes.srvsql.status).toBe('WARNING');
    expect(warnRes.checks.find((c) => c.id === 'srvsql-iis')?.status).toBe('WARNING');
    expect(warnRes.preventiveActions[0]).toContain('evitar reciclagem no pico');
    expect(warnRes.preventiveActions[0]).toContain('18:30');

    // 13.3 Próximo ao teto 32-bit (1240 MB / 6h) -> CRITICAL com Ação Imediata
    const critSample = buildHealthySample({
      observedAt: '2026-12-17T16:00:00.000Z',
    });
    critSample.srvsql!.w3wpWorkingSetMb = 1240;
    critSample.srvsql!.w3wpUptimeSeconds = 21600;
    const critRes = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-17',
      generatedAt: '2026-12-17T16:00:00.000Z',
      trigger: 'PERIODIC',
      sample: critSample,
    });
    expect(critRes.overallStatus).toBe('CRITICAL');
    expect(critRes.srvsql.status).toBe('CRITICAL');
    expect(critRes.checks.find((c) => c.id === 'srvsql-iis')?.status).toBe('CRITICAL');
    expect(critRes.preventiveActions[0]).toContain('Ação Imediata');
    expect(critRes.preventiveActions[0]).toContain('~1,3 GB');
  });

  it('14. Aplica limiar calibrado em SRVFILES (D: / D:\\): saudável acima de 50,5 GB, WARNING em <= 50,5 GB e CRITICAL em < 20 GB', () => {
    // 14.1 358,5 GB (17,9%) -> HEALTHY (não dispara atenção preventiva pela regra antiga de 18%)
    const ok358Sample = buildHealthySample();
    ok358Sample.srvfiles!.volumes = [
      { mountPoint: 'C:', label: 'SO', totalGb: 199.66, freeGb: 62.05, freePercent: 31.1 },
      { mountPoint: 'D:', label: 'DADOS', totalGb: 2000, freeGb: 358.5, freePercent: 17.9 },
    ];
    const ok358 = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-19',
      generatedAt: '2026-12-19T22:45:00.000Z',
      trigger: 'PERIODIC',
      sample: ok358Sample,
    });
    expect(ok358.srvfiles.volumes.find((v) => v.mountPoint === 'D:')?.status).toBe('HEALTHY');
    expect(ok358.srvfiles.status).toBe('HEALTHY');
    expect(ok358.preventiveActions.some((a) => a.includes('SRVFILES (D:)'))).toBe(false);

    // 14.2 150,0 GB (7,5%) -> HEALTHY (override impede falso CRITICAL por < 10%)
    const ok150Sample = buildHealthySample();
    ok150Sample.srvfiles!.volumes = [
      { mountPoint: 'D:', label: 'DADOS', totalGb: 2000, freeGb: 150.0, freePercent: 7.5 },
    ];
    const ok150 = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-19',
      generatedAt: '2026-12-19T22:46:00.000Z',
      trigger: 'PERIODIC',
      sample: ok150Sample,
    });
    expect(ok150.srvfiles.volumes[0].status).toBe('HEALTHY');
    expect(ok150.srvfiles.status).toBe('HEALTHY');

    // 14.3 50,5 GB (2,5%) -> WARNING com a mensagem preventiva esperada
    const warn50Sample = buildHealthySample();
    warn50Sample.srvfiles!.volumes = [
      { mountPoint: 'D:', label: 'DADOS', totalGb: 2000, freeGb: 50.5, freePercent: 2.5 },
    ];
    const warn50 = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-19',
      generatedAt: '2026-12-19T22:47:00.000Z',
      trigger: 'PERIODIC',
      sample: warn50Sample,
    });
    expect(warn50.srvfiles.volumes[0].status).toBe('WARNING');
    expect(warn50.srvfiles.status).toBe('WARNING');
    expect(warn50.preventiveActions).toContain(
      'Atenção preventiva em SRVFILES (D:): 50,5 GB livres (2.5%). Planejar limpeza ou expansão.',
    );

    // 14.4 Normaliza D:\ (com barra invertida) com 50,5 GB -> WARNING
    const warnBackslashSample = buildHealthySample();
    warnBackslashSample.srvfiles!.volumes = [
      { mountPoint: 'D:\\', label: 'DADOS', totalGb: 2000, freeGb: 50.5, freePercent: 2.5 },
    ];
    const warnBackslash = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-19',
      generatedAt: '2026-12-19T22:48:00.000Z',
      trigger: 'PERIODIC',
      sample: warnBackslashSample,
    });
    expect(warnBackslash.srvfiles.volumes[0].status).toBe('WARNING');

    // 14.5 19,9 GB (1,0%) -> CRITICAL
    const critSample = buildHealthySample();
    critSample.srvfiles!.volumes = [
      { mountPoint: 'D:', label: 'DADOS', totalGb: 2000, freeGb: 19.9, freePercent: 1.0 },
    ];
    const crit = evaluateInfraMorningBriefing({
      tenantId: 't-7ri',
      briefingDate: '2026-12-19',
      generatedAt: '2026-12-19T22:49:00.000Z',
      trigger: 'PERIODIC',
      sample: critSample,
    });
    expect(crit.srvfiles.volumes[0].status).toBe('CRITICAL');
    expect(crit.srvfiles.status).toBe('CRITICAL');
    expect(crit.preventiveActions.some((a) => a.includes('Espaço crítico em SRVFILES (D:)'))).toBe(
      true,
    );
  });
});
