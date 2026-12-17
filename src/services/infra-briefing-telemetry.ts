import sql from 'mssql';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { DatabaseSync } from 'node:sqlite';
import { env } from '../config/env.js';
import { AGENT_VERSION } from '../config/version.js';
import { logger } from '../utils/logger.js';
import { healthManager } from './health.js';
import { runtimeDirective } from './runtime-directive.js';
import { sendInfraBriefingSample } from './api.js';
import {
  coletarTelemetriaPostgresSiplanIaReadOnly,
  type SiplanIaPostgresTelemetry,
} from '../db/siplania-readonly.js';
import {
  SQL_BACKGROUND_COMMANDS_IN_CLAUSE,
  collectZabbixSrvsqlOsExtras,
  collectZabbixWindowsHostTelemetry,
  collectZabbixWindowsVolumes,
  mergeWindowsVolumes,
} from './zabbix-client.js';

const execFileAsync = promisify(execFile);

export type InfraBriefingTrigger =
  | 'STARTUP'
  | 'SCHEDULED_0715'
  | 'PERIODIC'
  | 'MANUAL_REFRESH';

export interface InfraBriefingVolumeRaw {
  mountPoint: string;
  label: string | null;
  totalGb: number | null;
  freeGb: number | null;
  freePercent: number | null;
}

export interface InfraBriefingServiceRaw {
  serviceName: string;
  displayName: string;
  state: 'RUNNING' | 'STOPPED';
  startMode: 'AUTO' | 'MANUAL' | 'DISABLED';
  pid: number | null;
}

export interface InfraBriefingLongQueryRaw {
  sessionId: number;
  hostName: string | null;
  loginName: string | null;
  programName: string | null;
  databaseName: string | null;
  status: string | null;
  command: string | null;
  waitType: string | null;
  blockingSessionId: number;
  openTransactionCount: number;
  elapsedSeconds: number;
  cpuSeconds: number | null;
  memoryGrantMb: number | null;
  workloadHint: string | null;
}

export interface InfraBriefingSrvsqlRaw {
  host: string;
  sqlReachable: boolean;
  sqlLatencyMs: number | null;
  sqlStartTimeIso: string | null;
  windowsBootTimeIso: string | null;
  osUptimeSeconds: number | null;
  vcpuCount: number | null;
  cpuTotalPercent: number | null;
  sqlCpuPercent: number | null;
  totalRamMb: number | null;
  freeRamMb: number | null;
  usedRamPercent: number | null;
  memoryStateDesc: string | null;
  sqlMemoryInUseMb?: number | null;
  sqlLockedPagesMb?: number | null;
  sqlMaxServerMemoryMb?: number | null;
  pleSeconds: number | null;
  bufferCacheHitRatioPercent: number | null;
  userSessionsCount: number | null;
  activeRequestsCount: number | null;
  blockedRequestsCount: number | null;
  zombieQueriesCount: number | null;
  longRunningQueries?: InfraBriefingLongQueryRaw[];
  memoryGrantsPending: number | null;
  iisReachable: boolean;
  iisLatencyMs: number | null;
  w3wpPid: number | null;
  w3wpFirstConnIso: string | null;
  w3wpUptimeSeconds?: number | null;
  w3wpConnectionsCount: number | null;
  w3wpWorkingSetMb: number | null;
  perfIndexesCount: number | null;
  perfIndexesSeeks: number | null;
  openCdsTasksCount: number | null;
  nonOnlineDatabases: string[];
  highLogBackupDatabases: Array<{
    databaseName: string;
    logUsedPercent: number;
    logUsedMb: number | null;
    logTotalMb: number | null;
  }>;
  volumes: InfraBriefingVolumeRaw[];
  services: InfraBriefingServiceRaw[];
  error: string | null;
}

export interface InfraBriefingSrvfilesRaw {
  host: string;
  lanIp: string | null;
  osUptimeSeconds: number | null;
  vcpuCount: number | null;
  cpuPercent: number | null;
  totalRamMb: number | null;
  freeRamMb: number | null;
  usedRamPercent: number | null;
  volumes: InfraBriefingVolumeRaw[];
  services: InfraBriefingServiceRaw[];
  mysqlPortReachable: boolean;
  mysqlLatencyMs: number | null;
  fileServerPort: number;
  fileServerReachable: boolean;
  fileServerLatencyMs: number | null;
  connectorVersion: string;
  connectorUptimeSeconds: number;
  connectorOperationalState: string;
  queuePending: number | null;
  queueFailed: number | null;
  queueQuarantined: number | null;
  cimAvailable: boolean;
  cimError: string | null;
}

export interface InfraBriefingSrvsiplaniaRaw {
  host: string;
  name: string;
  webReachable: boolean;
  webPort: number | null;
  webLatencyMs: number | null;
  httpStatusCode: number | null;
  postgresPort: number;
  postgresReachable: boolean;
  postgresLatencyMs: number | null;
  postgresSqlAuthenticated?: boolean;
  postgresSqlLatencyMs?: number | null;
  postgresVersion?: string | null;
  postgresUptimeSeconds?: number | null;
  postgresDbSizeMb?: number | null;
  postgresCacheHitPercent?: number | null;
  postgresTotalConnections?: number | null;
  postgresActiveQueries?: number | null;
  postgresIdleInTxCount?: number | null;
  postgresWaitingLocks?: number | null;
  postgresLongQueries?: number | null;
  postgresDeadlocks?: number | null;
  postgresSharedBuffersMb?: number | null;
  postgresMatriculasCount?: number | null;
  postgresPaginasOcrCount?: number | null;
  postgresDistinctClients?: number | null;
  postgresSqlError?: string | null;
  cimAvailable: boolean;
  cimError: string | null;
  osCaption: string | null;
  osUptimeSeconds: number | null;
  vcpuCount: number | null;
  cpuPercent: number | null;
  totalRamMb: number | null;
  freeRamMb: number | null;
  usedRamPercent: number | null;
  volumes: InfraBriefingVolumeRaw[];
  services: InfraBriefingServiceRaw[];
}

export interface RawInfraBriefingSample {
  observedAt: string;
  trigger: InfraBriefingTrigger;
  collectorVersion: string;
  connectorHost: string;
  collectionDurationMs: number;
  srvsql: InfraBriefingSrvsqlRaw;
  srvfiles: InfraBriefingSrvfilesRaw;
  srvsiplania: InfraBriefingSrvsiplaniaRaw;
}

interface CimHostProbeOutput {
  cimAvailable: boolean;
  cimError: string | null;
  osCaption: string | null;
  osUptimeSeconds: number | null;
  vcpuCount: number | null;
  cpuPercent: number | null;
  totalRamMb: number | null;
  freeRamMb: number | null;
  usedRamPercent: number | null;
  w3wpWorkingSetMb: number | null;
  volumes: InfraBriefingVolumeRaw[];
  services: InfraBriefingServiceRaw[];
}

let isCollectingInfraBriefing = false;

export function sanitizeBriefingErrorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'Erro desconhecido');
  return raw
    .replace(/password\s*=[^;\s]+/gi, 'password=[redacted]')
    .replace(/pwd\s*=[^;\s]+/gi, 'pwd=[redacted]')
    .replace(/Command failed:\s*powershell\.exe[^\r\n]*?(?::\s*|$)/gi, '')
    .replace(/-EncodedCommand\s+[A-Za-z0-9+/=]+/gi, '-EncodedCommand [oculto]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
}

async function sampleLocalCpuPercent(windowMs = 450): Promise<number | null> {
  const effectiveMs =
    process.env.NODE_ENV === 'test' || process.env.VITEST ? Math.min(windowMs, 5) : windowMs;
  const start = os.cpus();
  if (!start || start.length === 0) return null;

  await new Promise((resolve) => setTimeout(resolve, effectiveMs));
  const end = os.cpus();
  if (!end || end.length !== start.length) return null;

  let idleDelta = 0;
  let totalDelta = 0;
  for (let i = 0; i < start.length; i++) {
    const t1 = start[i].times;
    const t2 = end[i].times;
    const tot1 = t1.user + t1.nice + t1.sys + t1.idle + t1.irq;
    const tot2 = t2.user + t2.nice + t2.sys + t2.idle + t2.irq;
    idleDelta += Math.max(0, t2.idle - t1.idle);
    totalDelta += Math.max(0, tot2 - tot1);
  }
  if (totalDelta <= 0) return null;
  const busyPct = ((totalDelta - idleDelta) / totalDelta) * 100;
  return Math.round(Math.max(0, Math.min(100, busyPct)) * 10) / 10;
}

/**
 * Mede a CPU local em 2 janelas consecutivas isoladas e usa o menor patamar
 * observado para filtrar picos momentâneos de antivírus/spawn sem mascarar carga sustentada.
 */
export async function sampleIsolatedLocalCpuPercent(windowMs = 600): Promise<number | null> {
  const first = await sampleLocalCpuPercent(windowMs);
  const second = await sampleLocalCpuPercent(windowMs);
  if (typeof first === 'number' && typeof second === 'number') {
    return Math.round(Math.min(first, second) * 10) / 10;
  }
  return first ?? second ?? null;
}

function getLocalLanIpv4(): string | null {
  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const addr of entries) {
      if (addr.family === 'IPv4' && !addr.internal && addr.address) {
        return addr.address;
      }
    }
  }
  return null;
}

export async function probeTcpPort(
  host: string,
  port: number,
  timeoutMs = 2000,
): Promise<{ reachable: boolean; latencyMs: number | null }> {
  return new Promise((resolve) => {
    const start = Date.now();
    const socket = new net.Socket();
    let settled = false;

    const finish = (reachable: boolean) => {
      if (settled) return;
      settled = true;
      const elapsed = Date.now() - start;
      try {
        socket.destroy();
      } catch {
        // Ignora erro ao destruir socket
      }
      resolve({ reachable, latencyMs: reachable ? elapsed : null });
    };

    socket.setTimeout(timeoutMs);
    socket.on('connect', () => finish(true));
    socket.on('timeout', () => finish(false));
    socket.on('error', () => finish(false));

    try {
      socket.connect(port, host);
    } catch {
      finish(false);
    }
  });
}

async function probeHttpStatus(
  host: string,
  port: number,
  timeoutMs = 2200,
): Promise<{ ok: boolean; statusCode: number | null; latencyMs: number | null }> {
  return new Promise((resolve) => {
    const start = Date.now();
    let settled = false;
    const isTls = port === 443;
    const mod = isTls ? https : http;

    const finish = (ok: boolean, statusCode: number | null) => {
      if (settled) return;
      settled = true;
      resolve({ ok, statusCode, latencyMs: ok ? Date.now() - start : null });
    };

    try {
      const req = mod.request(
        {
          hostname: host,
          port,
          path: '/',
          method: 'HEAD',
          timeout: timeoutMs,
          ...(isTls ? { rejectUnauthorized: false } : {}),
        },
        (res) => {
          res.resume();
          finish(true, typeof res.statusCode === 'number' ? res.statusCode : null);
        },
      );
      req.on('timeout', () => {
        req.destroy();
        finish(false, null);
      });
      req.on('error', () => finish(false, null));
      req.end();
    } catch {
      finish(false, null);
    }
  });
}

const CIM_HOST_PROBE_SCRIPT = `
$ErrorActionPreference = 'Stop'
$target = ($env:BRIEFING_TARGET_HOST + '').Trim()
$svcRegex = ($env:BRIEFING_SVC_REGEX + '').Trim()
$includeW3wp = ($env:BRIEFING_INCLUDE_W3WP + '').Trim() -eq '1'
if ([string]::IsNullOrWhiteSpace($target)) { exit 1 }

$localNames = @('localhost', '127.0.0.1', '::1', '.', $env:COMPUTERNAME.ToLower())
$shortTarget = $target.Split('.')[0].ToLower()
$isLocal = $localNames -contains $target.ToLower() -or $localNames -contains $shortTarget

$session = $null
try {
  if (-not $isLocal) {
    try {
      $session = New-CimSession -ComputerName $target -OperationTimeoutSec 3 -ErrorAction Stop
    } catch {
      $opt = New-CimSessionOption -Protocol Dcom
      $session = New-CimSession -ComputerName $target -SessionOption $opt -OperationTimeoutSec 3 -ErrorAction Stop
    }
  }

  $cimParams = @{ OperationTimeoutSec = 3 }
  if ($session) { $cimParams['CimSession'] = $session }

  $osObj = Get-CimInstance @cimParams -ClassName Win32_OperatingSystem | Select-Object -First 1
  $cpuRows = @(Get-CimInstance @cimParams -ClassName Win32_Processor)
  $disks = @(Get-CimInstance @cimParams -ClassName Win32_LogicalDisk -Filter "DriveType=3")
  $svcs = @(Get-CimInstance @cimParams -ClassName Win32_Service)

  $vcpu = 0
  $cpuSum = 0
  $cpuCnt = 0
  foreach ($c in $cpuRows) {
    if ($c.NumberOfLogicalProcessors) { $vcpu += [int]$c.NumberOfLogicalProcessors }
    if ($null -ne $c.LoadPercentage) { $cpuSum += [double]$c.LoadPercentage; $cpuCnt++ }
  }
  $cpuPct = if ($cpuCnt -gt 0) { [math]::Round(($cpuSum / $cpuCnt), 1) } else { $null }

  $totalRamMb = if ($osObj -and $osObj.TotalVisibleMemorySize) { [math]::Round(([double]$osObj.TotalVisibleMemorySize / 1024.0), 1) } else { $null }
  $freeRamMb = if ($osObj -and $null -ne $osObj.FreePhysicalMemory) { [math]::Round(([double]$osObj.FreePhysicalMemory / 1024.0), 1) } else { $null }
  $usedRamPct = if ($totalRamMb -and $freeRamMb -ne $null) { [math]::Round((($totalRamMb - $freeRamMb) / $totalRamMb) * 100.0, 1) } else { $null }
  $uptimeSec = if ($osObj -and $osObj.LastBootUpTime) { [int][math]::Max(0, ((Get-Date) - ([datetime]$osObj.LastBootUpTime)).TotalSeconds) } else { $null }

  $volList = foreach ($d in $disks) {
    if (-not $d.Size -or $d.Size -le 0) { continue }
    $tGb = [math]::Round(([double]$d.Size / 1GB), 2)
    $fGb = [math]::Round(([double]$d.FreeSpace / 1GB), 2)
    $fPct = if ($tGb -gt 0) { [math]::Round(($fGb / $tGb) * 100.0, 1) } else { $null }
    [pscustomobject]@{
      mountPoint = [string]$d.DeviceID
      label = if ($d.VolumeName) { [string]$d.VolumeName } else { $null }
      totalGb = $tGb
      freeGb = $fGb
      freePercent = $fPct
    }
  }

  $svcList = $svcs |
    Where-Object {
      if ($svcRegex) {
        $_.Name -match $svcRegex -or $_.DisplayName -match $svcRegex
      } else {
        $true
      }
    } |
    Select-Object -First 30 |
    ForEach-Object {
      [pscustomobject]@{
        serviceName = [string]$_.Name
        displayName = [string]$_.DisplayName
        state = if ($_.State -eq 'Running') { 'RUNNING' } else { 'STOPPED' }
        startMode = switch ($_.StartMode) { 'Auto' { 'AUTO' } 'Manual' { 'MANUAL' } default { 'DISABLED' } }
        pid = if ($_.ProcessId -gt 0) { [int]$_.ProcessId } else { $null }
      }
    }

  $w3wpMb = $null
  if ($includeW3wp) {
    try {
      $w3wpProcs = @(Get-CimInstance @cimParams -ClassName Win32_Process -Filter "Name='w3wp.exe'")
      if ($w3wpProcs.Count -gt 0) {
        $sumBytes = ($w3wpProcs | Measure-Object -Property WorkingSetSize -Sum).Sum
        $w3wpMb = [math]::Round(([double]$sumBytes / 1MB), 1)
      }
    } catch {}
  }

  [pscustomobject]@{
    osCaption = if ($osObj -and $osObj.Caption) { [string]$osObj.Caption } else { $null }
    osUptimeSeconds = $uptimeSec
    vcpuCount = if ($vcpu -gt 0) { $vcpu } else { $null }
    cpuPercent = $cpuPct
    totalRamMb = $totalRamMb
    freeRamMb = $freeRamMb
    usedRamPercent = $usedRamPct
    w3wpWorkingSetMb = $w3wpMb
    volumes = @($volList)
    services = @($svcList)
  } | ConvertTo-Json -Depth 4 -Compress
} finally {
  if ($session) { Remove-CimSession -CimSession $session -ErrorAction SilentlyContinue }
}
`.trim();

function emptyCimProbe(cimError: string | null): CimHostProbeOutput {
  return {
    cimAvailable: false,
    cimError,
    osCaption: null,
    osUptimeSeconds: null,
    vcpuCount: null,
    cpuPercent: null,
    totalRamMb: null,
    freeRamMb: null,
    usedRamPercent: null,
    w3wpWorkingSetMb: null,
    volumes: [],
    services: [],
  };
}

export async function probeWindowsHostViaCim(params: {
  host: string;
  svcRegex: string;
  includeW3wp?: boolean;
  timeoutMs?: number;
}): Promise<CimHostProbeOutput> {
  if (process.platform !== 'win32' || process.env.NODE_ENV === 'test' || process.env.VITEST) {
    return emptyCimProbe('Coleta WMI/CIM executada somente em runtime Windows de produção.');
  }

  try {
    const encoded = Buffer.from(CIM_HOST_PROBE_SCRIPT, 'utf16le').toString('base64');
    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      {
        timeout: params.timeoutMs ?? 6000,
        maxBuffer: 2 * 1024 * 1024,
        windowsHide: true,
        env: {
          ...process.env,
          BRIEFING_TARGET_HOST: params.host,
          BRIEFING_SVC_REGEX: params.svcRegex,
          BRIEFING_INCLUDE_W3WP: params.includeW3wp ? '1' : '0',
        },
      },
    );

    const trimmed = (stdout || '').trim();
    if (!trimmed) {
      return emptyCimProbe(`Saída WMI/CIM vazia em ${params.host}.`);
    }

    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    const rawVolumes = Array.isArray(parsed.volumes) ? parsed.volumes : [];
    const rawServices = Array.isArray(parsed.services) ? parsed.services : [];

    return {
      cimAvailable: true,
      cimError: null,
      osCaption: typeof parsed.osCaption === 'string' ? parsed.osCaption : null,
      osUptimeSeconds: typeof parsed.osUptimeSeconds === 'number' ? parsed.osUptimeSeconds : null,
      vcpuCount: typeof parsed.vcpuCount === 'number' ? parsed.vcpuCount : null,
      cpuPercent: typeof parsed.cpuPercent === 'number' ? parsed.cpuPercent : null,
      totalRamMb: typeof parsed.totalRamMb === 'number' ? parsed.totalRamMb : null,
      freeRamMb: typeof parsed.freeRamMb === 'number' ? parsed.freeRamMb : null,
      usedRamPercent: typeof parsed.usedRamPercent === 'number' ? parsed.usedRamPercent : null,
      w3wpWorkingSetMb: typeof parsed.w3wpWorkingSetMb === 'number' ? parsed.w3wpWorkingSetMb : null,
      volumes: rawVolumes.map((v: any) => ({
        mountPoint: String(v?.mountPoint || ''),
        label: typeof v?.label === 'string' && v.label.trim() ? v.label.trim() : null,
        totalGb: typeof v?.totalGb === 'number' ? v.totalGb : null,
        freeGb: typeof v?.freeGb === 'number' ? v.freeGb : null,
        freePercent: typeof v?.freePercent === 'number' ? v.freePercent : null,
      })),
      services: rawServices.map((s: any) => ({
        serviceName: String(s?.serviceName || ''),
        displayName: String(s?.displayName || s?.serviceName || ''),
        state: s?.state === 'RUNNING' ? 'RUNNING' : 'STOPPED',
        startMode:
          s?.startMode === 'AUTO' || s?.startMode === 'MANUAL' ? s.startMode : 'DISABLED',
        pid: typeof s?.pid === 'number' ? s.pid : null,
      })),
    };
  } catch (err: unknown) {
    return emptyCimProbe(
      `WMI/CIM remoto indisponível ou bloqueado pelo firewall em ${params.host}: ${sanitizeBriefingErrorText(err)}`,
    );
  }
}

export function parseSqlFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export const SRVSQL_BRIEFING_VITALS_SQL = `
  SET NOCOUNT ON;
  SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
  SET LOCK_TIMEOUT 2000;
  SELECT
    CONVERT(VARCHAR(33), osi.sqlserver_start_time, 126) AS sqlserver_start_time_iso,
    CONVERT(VARCHAR(33), DATEADD(SECOND, -CAST(osi.ms_ticks / 1000 AS INT), GETDATE()), 126) AS windows_boot_time_iso,
    CAST(osi.ms_ticks / 1000 AS BIGINT) AS os_uptime_seconds,
    osi.cpu_count,
    CAST(osm.total_physical_memory_kb / 1024.0 AS FLOAT) AS total_ram_mb,
    CAST(osm.available_physical_memory_kb / 1024.0 AS FLOAT) AS free_ram_mb,
    CAST(osm.system_memory_state_desc AS VARCHAR(128)) AS memory_state_desc,
    CAST(pm.physical_memory_in_use_kb / 1024.0 AS FLOAT) AS sql_memory_in_use_mb,
    CAST(pm.locked_page_allocations_kb / 1024.0 AS FLOAT) AS sql_locked_pages_mb,
    (SELECT CAST(value_in_use AS BIGINT) FROM sys.configurations WITH (NOLOCK) WHERE name = 'max server memory (MB)') AS sql_max_server_memory_mb,
    (SELECT TOP 1 CAST(cntr_value AS BIGINT)
     FROM sys.dm_os_performance_counters
     WHERE counter_name = 'Page life expectancy' AND object_name LIKE '%Buffer Manager%') AS ple_seconds,
    (
      SELECT TOP 1 CASE WHEN b.cntr_value > 0 THEN CAST((a.cntr_value * 100.0) / b.cntr_value AS FLOAT) ELSE NULL END
      FROM sys.dm_os_performance_counters a
      CROSS JOIN sys.dm_os_performance_counters b
      WHERE a.object_name LIKE '%Buffer Manager%'
        AND a.counter_name = 'Buffer cache hit ratio'
        AND b.object_name LIKE '%Buffer Manager%'
        AND b.counter_name = 'Buffer cache hit ratio base'
    ) AS buffer_cache_hit_ratio_pct,
    (SELECT COUNT(*) FROM sys.dm_exec_sessions WITH (NOLOCK) WHERE is_user_process = 1) AS user_sessions_count,
    (
      SELECT COUNT(*)
      FROM sys.dm_exec_requests r WITH (NOLOCK)
      INNER JOIN sys.dm_exec_sessions s WITH (NOLOCK) ON r.session_id = s.session_id
      WHERE s.is_user_process = 1
        AND r.status <> 'background'
        AND r.session_id <> @@SPID
        AND UPPER(ISNULL(r.command, '')) NOT IN (${SQL_BACKGROUND_COMMANDS_IN_CLAUSE})
    ) AS active_requests_count,
    (
      SELECT COUNT(*)
      FROM sys.dm_exec_requests r WITH (NOLOCK)
      INNER JOIN sys.dm_exec_sessions s WITH (NOLOCK) ON r.session_id = s.session_id
      WHERE s.is_user_process = 1
        AND r.status <> 'background'
        AND r.session_id <> @@SPID
        AND UPPER(ISNULL(r.command, '')) NOT IN (${SQL_BACKGROUND_COMMANDS_IN_CLAUSE})
        AND r.blocking_session_id > 0
        AND r.wait_time >= 5000
    ) AS blocked_requests_count,
    (
      SELECT COUNT(*)
      FROM sys.dm_exec_requests r WITH (NOLOCK)
      INNER JOIN sys.dm_exec_sessions s WITH (NOLOCK) ON r.session_id = s.session_id
      WHERE s.is_user_process = 1
        AND r.status <> 'background'
        AND r.session_id <> @@SPID
        AND UPPER(ISNULL(r.command, '')) NOT IN (${SQL_BACKGROUND_COMMANDS_IN_CLAUSE})
        AND r.total_elapsed_time >= 120000
    ) AS zombie_queries_count,
    (SELECT COUNT(*) FROM sys.dm_exec_query_memory_grants WITH (NOLOCK) WHERE grant_time IS NULL) AS memory_grants_pending
  FROM sys.dm_os_sys_info osi
  CROSS JOIN sys.dm_os_sys_memory osm
  CROSS JOIN sys.dm_os_process_memory pm;
`;

export const SRVSQL_BRIEFING_PERF_INDEXES_SQL = `
  SET NOCOUNT ON;
  SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
  SELECT
    COUNT(DISTINCT CAST(i.object_id AS BIGINT) * 100000 + CAST(i.index_id AS BIGINT)) AS perf_indexes_count,
    ISNULL(SUM(ISNULL(us.user_seeks, 0)), 0) AS perf_indexes_seeks
  FROM sys.indexes i
  LEFT JOIN sys.dm_db_index_usage_stats us
    ON i.object_id = us.object_id AND i.index_id = us.index_id AND us.database_id = DB_ID()
  WHERE i.name LIKE 'IX_Perf_%' AND i.is_disabled = 0;
`;

export const SRVSQL_BRIEFING_LONG_QUERIES_SQL = `
  SET NOCOUNT ON;
  SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
  SET LOCK_TIMEOUT 2000;
  SELECT TOP (5)
    r.session_id,
    NULLIF(LTRIM(RTRIM(CAST(s.host_name AS VARCHAR(128)))), '') AS host_name,
    NULLIF(LTRIM(RTRIM(CAST(s.login_name AS VARCHAR(128)))), '') AS login_name,
    NULLIF(LTRIM(RTRIM(CAST(s.program_name AS VARCHAR(256)))), '') AS program_name,
    NULLIF(LTRIM(RTRIM(CAST(DB_NAME(r.database_id) AS VARCHAR(128)))), '') AS database_name,
    NULLIF(LTRIM(RTRIM(CAST(r.status AS VARCHAR(32)))), '') AS status,
    NULLIF(LTRIM(RTRIM(CAST(r.command AS VARCHAR(64)))), '') AS command,
    NULLIF(LTRIM(RTRIM(CAST(r.wait_type AS VARCHAR(64)))), '') AS wait_type,
    ISNULL(r.blocking_session_id, 0) AS blocking_session_id,
    ISNULL(r.open_transaction_count, 0) AS open_transaction_count,
    CAST(r.total_elapsed_time / 1000.0 AS FLOAT) AS elapsed_seconds,
    CAST(r.cpu_time / 1000.0 AS FLOAT) AS cpu_seconds,
    CAST(ISNULL(r.granted_query_memory, 0) * 8.0 / 1024.0 AS FLOAT) AS memory_grant_mb,
    LEFT(ISNULL(t.text, ''), 400) AS sql_sample
  FROM sys.dm_exec_requests r WITH (NOLOCK)
  INNER JOIN sys.dm_exec_sessions s WITH (NOLOCK) ON r.session_id = s.session_id
  OUTER APPLY sys.dm_exec_sql_text(r.sql_handle) t
  WHERE s.is_user_process = 1
    AND r.status <> 'background'
    AND r.session_id <> @@SPID
    AND UPPER(ISNULL(r.command, '')) NOT IN (${SQL_BACKGROUND_COMMANDS_IN_CLAUSE})
    AND r.total_elapsed_time >= 120000
  ORDER BY r.total_elapsed_time DESC;
`;

/**
 * Classifica o contexto funcional de uma consulta longa usando apenas assinaturas
 * estruturais conhecidas (objetos do WEBRI/SIPLAN ou nome do processo), descartando SQL bruto e literais.
 */
export function classifyLongQueryWorkloadHint(params: {
  programName?: string | null;
  databaseName?: string | null;
  sqlSample?: string | null;
}): string | null {
  const prog = String(params.programName || '').toLowerCase();
  const sqlText = String(params.sqlSample || '').toLowerCase();

  if (prog.includes('mashup engine')) {
    return 'Extração Power BI Gateway (Mashup Engine)';
  }
  if (sqlText.includes('tblwriversoesdevolucao')) {
    return 'Pesquisa de Notas Devolutivas (tblWRIVersoesDevolucao)';
  }
  if (
    sqlText.includes('fn_habilitarimpressaocertidaocontraditorio') ||
    sqlText.includes('vwwrirealcontraditorio')
  ) {
    return 'Verificação de Contraditório / Certidões';
  }
  if (sqlText.includes('fn_pesquisarpessoas') || sqlText.includes('pr_pesquisarnomes')) {
    return 'Pesquisa no Indicador Pessoal';
  }
  if (sqlText.includes('tblwriversoesextratos')) {
    return 'Consulta de Extratos / Atos';
  }
  if (prog.includes('sqlagent')) {
    return 'Rotina SQL Server Agent';
  }
  return null;
}

async function collectSrvsqlSection(host: string, database: string): Promise<InfraBriefingSrvsqlRaw> {
  const result: InfraBriefingSrvsqlRaw = {
    host,
    sqlReachable: false,
    sqlLatencyMs: null,
    sqlStartTimeIso: null,
    windowsBootTimeIso: null,
    osUptimeSeconds: null,
    vcpuCount: null,
    cpuTotalPercent: null,
    sqlCpuPercent: null,
    totalRamMb: null,
    freeRamMb: null,
    usedRamPercent: null,
    memoryStateDesc: null,
    sqlMemoryInUseMb: null,
    sqlLockedPagesMb: null,
    sqlMaxServerMemoryMb: null,
    pleSeconds: null,
    bufferCacheHitRatioPercent: null,
    userSessionsCount: null,
    activeRequestsCount: null,
    blockedRequestsCount: null,
    zombieQueriesCount: null,
    longRunningQueries: [],
    memoryGrantsPending: null,
    iisReachable: false,
    iisLatencyMs: null,
    w3wpPid: null,
    w3wpFirstConnIso: null,
    w3wpUptimeSeconds: null,
    w3wpConnectionsCount: null,
    w3wpWorkingSetMb: null,
    perfIndexesCount: null,
    perfIndexesSeeks: null,
    openCdsTasksCount: null,
    nonOnlineDatabases: [],
    highLogBackupDatabases: [],
    volumes: [],
    services: [],
    error: null,
  };

  const iisTcpPromise = probeTcpPort(host, 80, 1800);
  const zabbixVolsPromise = collectZabbixWindowsVolumes(host, ['C:', 'D:', 'E:'], 10050, 1500);
  const cimPromise = probeWindowsHostViaCim({
    host,
    svcRegex: '^(MSSQL|SQLAgent|SQLSERVERAGENT|W3SVC|Zabbix|Veeam|AVP|klnagent)',
    includeW3wp: true,
    timeoutMs: 4500,
  });

  let pool: sql.ConnectionPool | null = null;
  try {
    const connectStart = Date.now();
    pool = await new sql.ConnectionPool({
      user: env.SQL_SERVER_USER,
      password: env.SQL_SERVER_PASSWORD,
      server: host,
      database,
      ...(process.env.SQL_SERVER_PORT ? { port: Number(process.env.SQL_SERVER_PORT) } : {}),
      connectionTimeout: 6000,
      requestTimeout: 8000,
      pool: { max: 1, min: 0, idleTimeoutMillis: 6000 },
      options: {
        encrypt: process.env.SQL_SERVER_ENCRYPT === 'true',
        trustServerCertificate: process.env.SQL_SERVER_TRUST_CERT !== 'false',
        requestTimeout: 8000,
      },
    }).connect();

    await pool.request().query('SELECT 1 AS ok;');
    result.sqlReachable = true;
    result.sqlLatencyMs = Date.now() - connectStart;

    const [vitalsRes, cpuRes, w3wpRes, volRes, perfIdxRes, dbLogRes, cdsRes] = await Promise.all([
      pool.request().query(SRVSQL_BRIEFING_VITALS_SQL),
      pool.request().query(`
        SET NOCOUNT ON;
        SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
        SELECT
          CAST(ROUND(AVG(CAST(sql_cpu_percent AS FLOAT)), 0) AS INT) AS sql_cpu_percent,
          CAST(ROUND(AVG(CAST(total_cpu_percent AS FLOAT)), 0) AS INT) AS total_cpu_percent
        FROM (
          SELECT TOP (3)
            record.value('(./Record/SchedulerMonitorEvent/SystemHealth/ProcessUtilization)[1]', 'int') AS sql_cpu_percent,
            100 - record.value('(./Record/SchedulerMonitorEvent/SystemHealth/SystemIdle)[1]', 'int') AS total_cpu_percent
          FROM (
            SELECT [timestamp], CONVERT(xml, record) AS [record]
            FROM sys.dm_os_ring_buffers WITH (NOLOCK)
            WHERE ring_buffer_type = N'RING_BUFFER_SCHEDULER_MONITOR'
              AND record LIKE N'%<SystemHealth>%'
          ) AS x
          ORDER BY [timestamp] DESC
        ) AS recent_cpu;
      `).catch(() => ({ recordset: [] as any[] })),
      pool.request().query(`
        SET NOCOUNT ON;
        SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
        SELECT TOP (1)
          s.host_process_id AS w3wp_pid,
          CONVERT(VARCHAR(33), MIN(s.login_time), 126) AS w3wp_first_conn_iso,
          CASE WHEN MIN(s.login_time) IS NOT NULL THEN DATEDIFF(SECOND, MIN(s.login_time), GETDATE()) ELSE NULL END AS w3wp_uptime_seconds,
          COUNT(*) AS w3wp_connections_count
        FROM sys.dm_exec_sessions s
        WHERE s.is_user_process = 1
          AND s.host_process_id > 0
          AND s.program_name = '.Net SqlClient Data Provider'
          AND UPPER(LTRIM(RTRIM(ISNULL(s.host_name, '')))) = UPPER(LTRIM(RTRIM(CAST(SERVERPROPERTY('MachineName') AS VARCHAR(128)))))
        GROUP BY s.host_process_id
        ORDER BY COUNT(*) DESC;
      `).catch(() => ({ recordset: [] as any[] })),
      pool.request().query(`
        SET NOCOUNT ON;
        SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
        SELECT DISTINCT
          CAST(ISNULL(vs.volume_mount_point, LEFT(mf.physical_name, 3)) AS VARCHAR(64)) AS mount_point,
          CAST(ISNULL(vs.logical_volume_name, '') AS VARCHAR(128)) AS logical_name,
          CAST(vs.total_bytes / 1073741824.0 AS FLOAT) AS total_gb,
          CAST(vs.available_bytes / 1073741824.0 AS FLOAT) AS free_gb
        FROM sys.master_files mf
        CROSS APPLY sys.dm_os_volume_stats(mf.database_id, mf.file_id) vs;
      `).catch(() => ({ recordset: [] as any[] })),
      pool.request().query(SRVSQL_BRIEFING_PERF_INDEXES_SQL).catch(() => ({ recordset: [] as any[] })),
      pool.request().query(`
        SET NOCOUNT ON;
        SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
        WITH pc_db AS (
          SELECT
            RTRIM(instance_name) AS db_name,
            MAX(CASE WHEN counter_name = 'Log File(s) Size (KB)' THEN CAST(cntr_value AS BIGINT) END) AS log_size_kb,
            MAX(CASE WHEN counter_name = 'Log File(s) Used Size (KB)' THEN CAST(cntr_value AS BIGINT) END) AS log_used_kb,
            MAX(CASE WHEN counter_name = 'Percent Log Used' THEN CAST(cntr_value AS FLOAT) END) AS pct_log_used
          FROM sys.dm_os_performance_counters
          WHERE object_name LIKE '%:Databases%'
            AND instance_name NOT IN ('_Total', '')
          GROUP BY RTRIM(instance_name)
        )
        SELECT
          CAST(d.name AS VARCHAR(128)) AS database_name,
          CAST(d.state_desc AS VARCHAR(32)) AS state_desc,
          CAST(d.log_reuse_wait_desc AS VARCHAR(64)) AS log_reuse_wait_desc,
          CAST(pc.log_used_kb / 1024.0 AS FLOAT) AS log_used_mb,
          CAST(pc.log_size_kb / 1024.0 AS FLOAT) AS log_total_mb,
          CAST(
            COALESCE(
              CASE WHEN pc.log_size_kb > 0 AND pc.log_used_kb IS NOT NULL THEN (pc.log_used_kb * 100.0) / pc.log_size_kb ELSE NULL END,
              pc.pct_log_used
            ) AS FLOAT
          ) AS log_used_percent
        FROM sys.databases d
        LEFT JOIN pc_db pc ON pc.db_name = d.name
        WHERE d.state_desc <> 'ONLINE'
           OR (d.log_reuse_wait_desc = 'LOG_BACKUP' AND d.database_id > 4);
      `).catch(() => ({ recordset: [] as any[] })),
      pool.request().query(`
        SET NOCOUNT ON;
        SET TRANSACTION ISOLATION LEVEL READ UNCOMMITTED;
        IF HAS_PERMS_BY_NAME('dbo.tblCDSTarefa', 'OBJECT', 'SELECT') = 1
          SELECT COUNT(*) AS open_cds_tasks
          FROM dbo.tblCDSTarefa WITH (NOLOCK)
          WHERE FK_tblCDSSituacaoTipo_Id IN (1, 2) AND ISNULL(TarefaSuspensa, 0) = 0;
        ELSE
          SELECT CAST(NULL AS INT) AS open_cds_tasks;
      `).catch(() => ({ recordset: [{ open_cds_tasks: null }] })),
    ]);

    const v = vitalsRes.recordset[0] || {};
    const c = cpuRes.recordset[0] || {};
    const w = w3wpRes.recordset[0] || {};
    const pIdx = perfIdxRes.recordset[0] || {};
    const cdsRow = cdsRes.recordset[0] || {};

    const totalRamRaw = parseSqlFiniteNumber(v.total_ram_mb);
    const freeRamRaw = parseSqlFiniteNumber(v.free_ram_mb);
    const totalRamMb = totalRamRaw !== null ? Math.round(totalRamRaw * 10) / 10 : null;
    const freeRamMb = freeRamRaw !== null ? Math.round(freeRamRaw * 10) / 10 : null;

    result.sqlStartTimeIso = v.sqlserver_start_time_iso ? String(v.sqlserver_start_time_iso) : null;
    result.windowsBootTimeIso = v.windows_boot_time_iso ? String(v.windows_boot_time_iso) : null;
    result.osUptimeSeconds = parseSqlFiniteNumber(v.os_uptime_seconds);
    result.vcpuCount = parseSqlFiniteNumber(v.cpu_count);
    const totalCpuNum = parseSqlFiniteNumber(c.total_cpu_percent);
    const sqlCpuNum = parseSqlFiniteNumber(c.sql_cpu_percent);
    result.cpuTotalPercent =
      totalCpuNum !== null ? Math.max(0, Math.min(100, totalCpuNum)) : null;
    result.sqlCpuPercent =
      sqlCpuNum !== null ? Math.max(0, Math.min(100, sqlCpuNum)) : null;
    result.totalRamMb = totalRamMb;
    result.freeRamMb = freeRamMb;
    result.usedRamPercent =
      totalRamMb && freeRamMb !== null ? Math.round(((totalRamMb - freeRamMb) / totalRamMb) * 1000) / 10 : null;
    result.memoryStateDesc = v.memory_state_desc ? String(v.memory_state_desc) : null;
    const sqlMemUse = parseSqlFiniteNumber(v.sql_memory_in_use_mb);
    const sqlLockedPages = parseSqlFiniteNumber(v.sql_locked_pages_mb);
    result.sqlMemoryInUseMb = sqlMemUse !== null ? Math.round(sqlMemUse * 10) / 10 : null;
    result.sqlLockedPagesMb = sqlLockedPages !== null ? Math.round(sqlLockedPages * 10) / 10 : null;
    result.sqlMaxServerMemoryMb = parseSqlFiniteNumber(v.sql_max_server_memory_mb);
    result.pleSeconds = parseSqlFiniteNumber(v.ple_seconds);
    const bchrNum = parseSqlFiniteNumber(v.buffer_cache_hit_ratio_pct);
    result.bufferCacheHitRatioPercent =
      bchrNum !== null ? Math.round(bchrNum * 100) / 100 : null;
    result.userSessionsCount = parseSqlFiniteNumber(v.user_sessions_count);
    result.activeRequestsCount = parseSqlFiniteNumber(v.active_requests_count);
    result.blockedRequestsCount = parseSqlFiniteNumber(v.blocked_requests_count);
    result.zombieQueriesCount = parseSqlFiniteNumber(v.zombie_queries_count);
    result.memoryGrantsPending = parseSqlFiniteNumber(v.memory_grants_pending);

    if (result.zombieQueriesCount !== null && result.zombieQueriesCount > 0) {
      const longRes = await pool
        .request()
        .query(SRVSQL_BRIEFING_LONG_QUERIES_SQL)
        .catch(() => ({ recordset: [] as any[] }));
      result.longRunningQueries = (longRes.recordset || []).map((row: any) => {
        const programName = row.program_name ? String(row.program_name).trim() : null;
        const databaseName = row.database_name ? String(row.database_name).trim() : null;
        const elapsedRaw = parseSqlFiniteNumber(row.elapsed_seconds);
        const cpuRaw = parseSqlFiniteNumber(row.cpu_seconds);
        const grantRaw = parseSqlFiniteNumber(row.memory_grant_mb);
        return {
          sessionId: Number(row.session_id || 0),
          hostName: row.host_name ? String(row.host_name).trim() : null,
          loginName: row.login_name ? String(row.login_name).trim() : null,
          programName,
          databaseName,
          status: row.status ? String(row.status).trim() : null,
          command: row.command ? String(row.command).trim() : null,
          waitType: row.wait_type ? String(row.wait_type).trim() : null,
          blockingSessionId: Number(row.blocking_session_id || 0),
          openTransactionCount: Number(row.open_transaction_count || 0),
          elapsedSeconds: elapsedRaw !== null ? Math.round(elapsedRaw * 10) / 10 : 0,
          cpuSeconds: cpuRaw !== null ? Math.round(cpuRaw * 10) / 10 : null,
          memoryGrantMb: grantRaw !== null ? Math.round(grantRaw * 10) / 10 : null,
          workloadHint: classifyLongQueryWorkloadHint({
            programName,
            databaseName,
            sqlSample: row.sql_sample ? String(row.sql_sample) : null,
          }),
        };
      });
    }

    result.w3wpPid = parseSqlFiniteNumber(w.w3wp_pid);
    result.w3wpFirstConnIso = w.w3wp_first_conn_iso ? String(w.w3wp_first_conn_iso) : null;
    result.w3wpConnectionsCount = parseSqlFiniteNumber(w.w3wp_connections_count);
    const w3wpUptimeRaw = parseSqlFiniteNumber(w.w3wp_uptime_seconds);
    result.w3wpUptimeSeconds = w3wpUptimeRaw !== null && w3wpUptimeRaw >= 0 ? w3wpUptimeRaw : null;

    result.perfIndexesCount = parseSqlFiniteNumber(pIdx.perf_indexes_count);
    result.perfIndexesSeeks = parseSqlFiniteNumber(pIdx.perf_indexes_seeks);
    result.openCdsTasksCount = parseSqlFiniteNumber(cdsRow.open_cds_tasks);

    result.volumes = (volRes.recordset || [])
      .filter((row: any) => typeof row.total_gb === 'number' && row.total_gb > 0)
      .map((row: any) => {
        const totalGb = Math.round(Number(row.total_gb) * 100) / 100;
        const freeGb = typeof row.free_gb === 'number' ? Math.round(Number(row.free_gb) * 100) / 100 : null;
        return {
          mountPoint: String(row.mount_point || '').trim(),
          label: typeof row.logical_name === 'string' && row.logical_name.trim() ? row.logical_name.trim() : null,
          totalGb,
          freeGb,
          freePercent: totalGb > 0 && freeGb !== null ? Math.round((freeGb / totalGb) * 1000) / 10 : null,
        };
      });

    for (const row of dbLogRes.recordset || []) {
      const dbName = String(row.database_name || '');
      const state = String(row.state_desc || '');
      if (state && state !== 'ONLINE') {
        result.nonOnlineDatabases.push(`${dbName} (${state})`);
      } else if (
        String(row.log_reuse_wait_desc || '') === 'LOG_BACKUP' &&
        typeof row.log_used_percent === 'number' &&
        row.log_used_percent >= 70
      ) {
        result.highLogBackupDatabases.push({
          databaseName: dbName,
          logUsedPercent: Math.round(Number(row.log_used_percent) * 10) / 10,
          logUsedMb: typeof row.log_used_mb === 'number' ? Math.round(Number(row.log_used_mb) * 10) / 10 : null,
          logTotalMb: typeof row.log_total_mb === 'number' ? Math.round(Number(row.log_total_mb) * 10) / 10 : null,
        });
      }
    }
  } catch (err: unknown) {
    result.error = sanitizeBriefingErrorText(err);
  } finally {
    if (pool) {
      await pool.close().catch(() => {});
    }
  }

  const [iisTcp, zabbixVols, cim] = await Promise.all([iisTcpPromise, zabbixVolsPromise, cimPromise]);
  result.iisReachable = iisTcp.reachable;
  result.iisLatencyMs = iisTcp.latencyMs;
  if (zabbixVols.length > 0) {
    result.volumes = mergeWindowsVolumes(
      result.volumes,
      zabbixVols.map((zv) => ({
        mountPoint: zv.mountPoint,
        label: zv.label,
        totalGb: zv.totalGb,
        freeGb: zv.freeGb,
        freePercent: zv.freePercent,
      }))
    );
  }
  if (cim.cimAvailable) {
    result.w3wpWorkingSetMb = cim.w3wpWorkingSetMb;
    result.services = cim.services;
    if (cim.osUptimeSeconds !== null && cim.osUptimeSeconds >= 0) {
      result.osUptimeSeconds = cim.osUptimeSeconds;
    }
    if (cim.volumes.length > 0) {
      result.volumes = mergeWindowsVolumes(result.volumes, cim.volumes);
    }
  }

  if (zabbixVols.length > 0 && (result.w3wpWorkingSetMb === null || !cim.cimAvailable)) {
    const zabbixExtras = await collectZabbixSrvsqlOsExtras(host, 10050, 1500);
    if (result.w3wpWorkingSetMb === null && zabbixExtras.w3wpWorkingSetMb !== null) {
      result.w3wpWorkingSetMb = zabbixExtras.w3wpWorkingSetMb;
    }
    if (!cim.cimAvailable && zabbixExtras.osUptimeSeconds !== null) {
      result.osUptimeSeconds = zabbixExtras.osUptimeSeconds;
    }
  }

  return result;
}

export function isLocalHostSrvfiles(
  hostname: string,
  lanIp: string | null,
  targetHost: string,
): boolean {
  const hostUpper = String(hostname || '').trim().toUpperCase();
  const targetTrimmed = String(targetHost || '').trim();
  const targetUpper = targetTrimmed.toUpperCase();
  if (hostUpper === 'SRVFILES' || (targetUpper && hostUpper === targetUpper)) {
    return true;
  }
  if (lanIp && targetTrimmed && lanIp.trim() === targetTrimmed) {
    return true;
  }
  return false;
}

async function collectSrvfilesSection(
  db?: DatabaseSync,
  preSampledCpuPct?: number | null,
): Promise<InfraBriefingSrvfilesRaw> {
  const remoteCfg = runtimeDirective.getRemoteConfig();
  const fileServerPort = Number(remoteCfg.fileServerPort || process.env.DOCUMENTAL_FILE_SERVER_PORT || 8765);
  const targetHost = (process.env.SRVFILES_HOST || '10.0.0.40').trim();
  const localHostname = os.hostname();
  const localLanIp = getLocalLanIpv4();
  const runningOnSrvfiles = isLocalHostSrvfiles(localHostname, localLanIp, targetHost);

  let queuePending: number | null = null;
  let queueFailed: number | null = null;
  let queueQuarantined: number | null = null;
  if (db) {
    try {
      const h = healthManager.getHealth(db, runtimeDirective.shouldRunSqlSync());
      queuePending = h.queue.pending;
      queueFailed = h.queue.failed;
      queueQuarantined = h.queue.quarantined;
    } catch {
      // Ignora indisponibilidade eventual da leitura SQLite
    }
  }

  if (!runningOnSrvfiles) {
    const [cim, mysqlTcp, fileSrvTcp] = await Promise.all([
      probeWindowsHostViaCim({
        host: targetHost,
        svcRegex: '^(MySQL|Veeam|Acronis|AVP|klnagent|KAVFS|Zabbix|LanmanServer|Fiorix)',
        timeoutMs: 6000,
      }),
      probeTcpPort(targetHost, 3306, 1500),
      probeTcpPort(targetHost, fileServerPort, 1500),
    ]);

    return {
      host: 'SRVFILES',
      lanIp: targetHost,
      osUptimeSeconds: cim.osUptimeSeconds,
      vcpuCount: cim.vcpuCount,
      cpuPercent: preSampledCpuPct ?? cim.cpuPercent,
      totalRamMb: cim.totalRamMb,
      freeRamMb: cim.freeRamMb,
      usedRamPercent: cim.usedRamPercent,
      volumes: cim.volumes,
      services: cim.services,
      mysqlPortReachable: mysqlTcp.reachable,
      mysqlLatencyMs: mysqlTcp.latencyMs,
      fileServerPort,
      fileServerReachable: fileSrvTcp.reachable,
      fileServerLatencyMs: fileSrvTcp.latencyMs,
      connectorVersion: AGENT_VERSION,
      connectorUptimeSeconds: Math.floor(process.uptime()),
      connectorOperationalState: runtimeDirective.getOperationalState(),
      queuePending,
      queueFailed,
      queueQuarantined,
      cimAvailable: cim.cimAvailable,
      cimError: cim.cimAvailable
        ? null
        : `Coleta remota de SRVFILES (${targetHost}) via ${localHostname}: ${cim.cimError || 'CIM/WMI indisponível'}`,
    };
  }

  const totalRamMb = Math.round((os.totalmem() / 1024 / 1024) * 10) / 10;
  const freeRamMb = Math.round((os.freemem() / 1024 / 1024) * 10) / 10;
  const usedRamPercent = totalRamMb > 0 ? Math.round(((totalRamMb - freeRamMb) / totalRamMb) * 1000) / 10 : 0;

  // Usa leitura isolada pré-coletada antes dos spawns paralelos de powershell.exe
  const localCpuPct =
    preSampledCpuPct !== undefined ? preSampledCpuPct : await sampleIsolatedLocalCpuPercent(600);

  const [cim, mysqlTcp, fileSrvTcp] = await Promise.all([
    probeWindowsHostViaCim({
      host: 'localhost',
      svcRegex: '^(MySQL|Veeam|Acronis|AVP|klnagent|KAVFS|Zabbix|LanmanServer|Fiorix)',
      timeoutMs: 6000,
    }),
    probeTcpPort('127.0.0.1', 3306, 1500),
    probeTcpPort('127.0.0.1', fileServerPort, 1500),
  ]);

  return {
    host: localHostname,
    lanIp: localLanIp,
    osUptimeSeconds: Math.floor(os.uptime()),
    vcpuCount: Math.max(1, os.cpus()?.length || 1),
    cpuPercent: localCpuPct ?? cim.cpuPercent,
    totalRamMb: cim.totalRamMb ?? totalRamMb,
    freeRamMb: cim.freeRamMb ?? freeRamMb,
    usedRamPercent: cim.usedRamPercent ?? usedRamPercent,
    volumes: cim.volumes,
    services: cim.services,
    mysqlPortReachable: mysqlTcp.reachable,
    mysqlLatencyMs: mysqlTcp.latencyMs,
    fileServerPort,
    fileServerReachable: fileSrvTcp.reachable,
    fileServerLatencyMs: fileSrvTcp.latencyMs,
    connectorVersion: AGENT_VERSION,
    connectorUptimeSeconds: Math.floor(process.uptime()),
    connectorOperationalState: runtimeDirective.getOperationalState(),
    queuePending,
    queueFailed,
    queueQuarantined,
    cimAvailable: cim.cimAvailable,
    cimError: cim.cimError,
  };
}

export function parseCandidatePorts(raw: string): number[] {
  const seen = new Set<number>();
  for (const token of String(raw || '').split(',')) {
    const port = Number(token.trim());
    if (Number.isInteger(port) && port > 0 && port <= 65535 && !seen.has(port)) {
      seen.add(port);
    }
  }
  return seen.size > 0 ? Array.from(seen) : [80, 443, 8080, 3000, 5000, 8000];
}

async function collectSrvsiplaniaSection(
  host: string,
  name: string,
  candidatePorts: number[],
  postgresPort: number,
  collectPostgresSql?: () => Promise<SiplanIaPostgresTelemetry>,
): Promise<InfraBriefingSrvsiplaniaRaw> {
  const [pgTcp, webTcpResults, cim, zabbixHost] = await Promise.all([
    probeTcpPort(host, postgresPort, 2200),
    Promise.all(candidatePorts.map(async (port) => ({ port, ...(await probeTcpPort(host, port, 1800)) }))),
    probeWindowsHostViaCim({
      host,
      svcRegex: '^(postgresql|W3SVC|IISADMIN|nginx|Siplan|Docker|Zabbix|Veeam|Acronis|AVP|klnagent|node|pm2)',
      timeoutMs: 6500,
    }),
    collectZabbixWindowsHostTelemetry(host, ['C:'], 10050, 1500),
  ]);

  const pgSqlStats: SiplanIaPostgresTelemetry | null = pgTcp.reachable
    ? await (collectPostgresSql ?? coletarTelemetriaPostgresSiplanIaReadOnly)().catch(() => null)
    : null;

  const activeWeb = webTcpResults.find((r) => r.reachable) ?? null;
  let webReachable = Boolean(activeWeb);
  let webPort: number | null = activeWeb ? activeWeb.port : null;
  let webLatencyMs: number | null = activeWeb ? activeWeb.latencyMs : null;
  let httpStatusCode: number | null = null;

  if (activeWeb) {
    const httpRes = await probeHttpStatus(host, activeWeb.port, 2200);
    if (httpRes.ok) {
      webReachable = true;
      httpStatusCode = httpRes.statusCode;
      if (httpRes.latencyMs !== null) {
        webLatencyMs = httpRes.latencyMs;
      }
    }
  }

  const zabbixVolumesRaw: InfraBriefingVolumeRaw[] = zabbixHost.volumes.map((zv) => ({
    mountPoint: zv.mountPoint,
    label: zv.mountPoint.toUpperCase().startsWith('C:') ? 'SSD SiplanIA' : zv.label,
    totalGb: zv.totalGb,
    freeGb: zv.freeGb,
    freePercent: zv.freePercent,
  }));

  const useZabbixFallback = !cim.cimAvailable && zabbixHost.available;

  return {
    host,
    name,
    webReachable,
    webPort,
    webLatencyMs,
    httpStatusCode,
    postgresPort,
    postgresReachable: pgTcp.reachable,
    postgresLatencyMs: pgTcp.latencyMs,
    ...(pgSqlStats ?? { postgresSqlAuthenticated: false }),
    cimAvailable: useZabbixFallback ? true : cim.cimAvailable,
    cimError: useZabbixFallback ? null : cim.cimError,
    osCaption: useZabbixFallback ? 'Windows Server (via Zabbix Agent 2)' : cim.osCaption,
    osUptimeSeconds: useZabbixFallback ? zabbixHost.osUptimeSeconds : cim.osUptimeSeconds,
    vcpuCount: useZabbixFallback ? zabbixHost.vcpuCount : cim.vcpuCount,
    cpuPercent: useZabbixFallback ? zabbixHost.cpuPercent : cim.cpuPercent,
    totalRamMb: useZabbixFallback ? zabbixHost.totalRamMb : cim.totalRamMb,
    freeRamMb: useZabbixFallback ? zabbixHost.freeRamMb : cim.freeRamMb,
    usedRamPercent: useZabbixFallback ? zabbixHost.usedRamPercent : cim.usedRamPercent,
    volumes: useZabbixFallback
      ? zabbixVolumesRaw
      : zabbixVolumesRaw.length > 0
        ? mergeWindowsVolumes(cim.volumes, zabbixVolumesRaw)
        : cim.volumes,
    services: cim.services,
  };
}

export async function collectAndSendInfraBriefing(
  trigger: InfraBriefingTrigger,
  db?: DatabaseSync,
  overrides?: {
    sendSample?: (payload: Record<string, unknown>) => Promise<boolean>;
    sampleLocalCpu?: () => Promise<number | null>;
    collectSrvsql?: () => Promise<InfraBriefingSrvsqlRaw>;
    collectSrvfiles?: () => Promise<InfraBriefingSrvfilesRaw>;
    collectSrvsiplania?: () => Promise<InfraBriefingSrvsiplaniaRaw>;
    collectSiplaniaPg?: () => Promise<SiplanIaPostgresTelemetry>;
  },
): Promise<boolean> {
  if (isCollectingInfraBriefing || env.SHADOW_MODE) {
    return false;
  }
  if (!runtimeDirective.shouldRunSqlSync() && trigger !== 'MANUAL_REFRESH') {
    return false;
  }

  isCollectingInfraBriefing = true;
  const startedAt = Date.now();
  try {
    const remoteCfg = runtimeDirective.getRemoteConfig();
    const sqlHost = remoteCfg.sqlHost || env.SQL_SERVER_HOST || '10.0.0.25';
    const sqlDatabase = remoteCfg.sqlDatabase || env.SQL_SERVER_DATABASE || 'WEBRI';
    const siplaniaHost = env.SIPLANIA_HOST || '10.0.0.6';
    const siplaniaName = env.SIPLANIA_NAME || 'SRVSIPLANIA';
    const candidatePorts = parseCandidatePorts(env.SIPLANIA_HTTP_PORTS);
    const pgPort = env.SIPLANIA_POSTGRES_PORT || 5432;

    // Mede CPU local do SRVFILES antes do Promise.all apenas quando executando no próprio SRVFILES
    const targetSrvfilesHost = (process.env.SRVFILES_HOST || '10.0.0.40').trim();
    const shouldSampleLocalSrvfilesCpu =
      !overrides?.collectSrvfiles &&
      (Boolean(overrides?.sampleLocalCpu) ||
        isLocalHostSrvfiles(os.hostname(), getLocalLanIpv4(), targetSrvfilesHost));
    const preSampledSrvfilesCpu = shouldSampleLocalSrvfilesCpu
      ? await (overrides?.sampleLocalCpu ? overrides.sampleLocalCpu() : sampleIsolatedLocalCpuPercent(600))
      : undefined;

    const [srvsql, srvfiles, srvsiplania] = await Promise.all([
      overrides?.collectSrvsql ? overrides.collectSrvsql() : collectSrvsqlSection(sqlHost, sqlDatabase),
      overrides?.collectSrvfiles ? overrides.collectSrvfiles() : collectSrvfilesSection(db, preSampledSrvfilesCpu),
      overrides?.collectSrvsiplania
        ? overrides.collectSrvsiplania()
        : collectSrvsiplaniaSection(siplaniaHost, siplaniaName, candidatePorts, pgPort, overrides?.collectSiplaniaPg),
    ]);

    const payload: RawInfraBriefingSample = {
      observedAt: new Date().toISOString(),
      trigger,
      collectorVersion: AGENT_VERSION,
      connectorHost: os.hostname(),
      collectionDurationMs: Date.now() - startedAt,
      srvsql,
      srvfiles,
      srvsiplania,
    };

    const sender = overrides?.sendSample ?? sendInfraBriefingSample;
    const sent = await sender(payload as unknown as Record<string, unknown>);
    if (sent) {
      logger.info(
        `INFRA_BRIEFING: Snapshot dos 3 servidores enviado (${trigger}, ${payload.collectionDurationMs}ms, SRVSQL=${srvsql.sqlReachable ? 'OK' : 'OFF'}, SRVFILES=${srvfiles.volumes.length}vols, SRVSIPLANIA=web:${srvsiplania.webReachable}/pg:${srvsiplania.postgresReachable}/cim:${srvsiplania.cimAvailable}).`,
      );
    }
    return sent;
  } catch (err: unknown) {
    logger.warn(`INFRA_BRIEFING: Falha na coleta consolidada dos 3 servidores: ${sanitizeBriefingErrorText(err)}`);
    return false;
  } finally {
    isCollectingInfraBriefing = false;
  }
}
