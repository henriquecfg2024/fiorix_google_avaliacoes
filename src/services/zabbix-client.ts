import net from 'node:net';

/**
 * Comandos internos de background do SQL Server (Service Broker, Checkpoint, Lazy Writer, XE etc.)
 * que nunca devem ser classificados como queries de usuário bloqueadas ou presas ("zumbi").
 */
export const SQL_BACKGROUND_SYSTEM_COMMANDS = [
  'BRKR TASK',
  'BRKR EVENT HNDLR',
  'CHECKPOINT',
  'LAZY WRITER',
  'LOG WRITER',
  'RECOVERY WRITER',
  'SIGNAL HANDLER',
  'LOCK MONITOR',
  'TASK MANAGER',
  'TRACE QUEUE TASK',
  'RESOURCE MONITOR',
  'XE TIMER',
  'XE DISPATCHER',
] as const;

export const SQL_BACKGROUND_COMMANDS_IN_CLAUSE = SQL_BACKGROUND_SYSTEM_COMMANDS.map((c) => `'${c}'`).join(', ');

export interface ZabbixVolumeSample {
  mountPoint: string;
  label: string | null;
  totalGb: number;
  freeGb: number;
  usedGb: number;
  freePercent: number;
  source: 'ZABBIX_PASSIVE_TCP' | 'ZABBIX_API';
}

const DEFAULT_VOLUME_LABELS: Record<string, string> = {
  'C:': 'SO / PageFile',
  'D:': 'SQL',
  'E:': 'BKP_SQL',
};

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function normalizeDriveKey(mountPoint: string): string {
  const raw = String(mountPoint || '').trim().toUpperCase();
  const match = raw.match(/^([A-Z]):/);
  return match ? `${match[1]}:` : raw.replace(/\\+$/, '');
}

function toMountPoint(drive: string): string {
  const key = normalizeDriveKey(drive);
  return /^[A-Z]:$/.test(key) ? `${key}\\` : key;
}

export function mergeWindowsVolumes<T extends { mountPoint: string }>(primary: T[], extras: T[]): T[] {
  const byDrive = new Map<string, T>();
  for (const item of primary) {
    const key = normalizeDriveKey(item.mountPoint);
    if (!key) continue;
    byDrive.set(key, item);
  }
  for (const extra of extras) {
    const key = normalizeDriveKey(extra.mountPoint);
    if (!key || byDrive.has(key)) continue;
    byDrive.set(key, extra);
  }
  return Array.from(byDrive.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, v]) => v);
}

/**
 * Codifica requisição passiva padrão Zabbix (`ZBXD\x01` + tamanho uint64 LE + key UTF-8).
 */
export function encodeZabbixPassiveRequest(key: string): Buffer {
  const payload = Buffer.from(key, 'utf8');
  const header = Buffer.alloc(13);
  header.write('ZBXD', 0, 'ascii');
  header.writeUInt8(1, 4);
  header.writeBigUInt64LE(BigInt(payload.length), 5);
  return Buffer.concat([header, payload]);
}

/**
 * Decodifica resposta passiva do Zabbix Agent / Agent 2. Retorna `null` em caso de `ZBX_NOTSUPPORTED`,
 * erro de protocolo ou payload incompleto.
 */
export function parseZabbixPassiveResponse(buf: Buffer): string | null {
  if (!buf || buf.length === 0) return null;

  let text = '';
  if (buf.length >= 13 && buf.subarray(0, 4).toString('ascii') === 'ZBXD') {
    const expectedLenBig = buf.readBigUInt64LE(5);
    if (expectedLenBig > BigInt(1024 * 1024)) return null;
    const expectedLen = Number(expectedLenBig);
    if (buf.length < 13 + expectedLen) return null;
    text = buf.subarray(13, 13 + expectedLen).toString('utf8').trim();
  } else {
    text = buf.toString('utf8').trim();
  }

  if (!text || text.startsWith('ZBX_NOTSUPPORTED') || text.startsWith('ZBX_ERROR')) {
    return null;
  }
  return text;
}

export async function queryZabbixAgentKey(
  host: string,
  key: string,
  port = 10050,
  timeoutMs = 1500
): Promise<string | null> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    const chunks: Buffer[] = [];
    let settled = false;

    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(value);
    };

    socket.setTimeout(timeoutMs);

    socket.on('connect', () => {
      try {
        socket.write(encodeZabbixPassiveRequest(key));
      } catch {
        finish(null);
      }
    });

    socket.on('data', (chunk) => {
      chunks.push(chunk);
      const combined = Buffer.concat(chunks);
      if (combined.length >= 13 && combined.subarray(0, 4).toString('ascii') === 'ZBXD') {
        const expectedLenBig = combined.readBigUInt64LE(5);
        if (expectedLenBig <= BigInt(1024 * 1024) && combined.length >= 13 + Number(expectedLenBig)) {
          finish(parseZabbixPassiveResponse(combined));
        }
      }
    });

    socket.on('end', () => {
      finish(parseZabbixPassiveResponse(Buffer.concat(chunks)));
    });

    socket.on('timeout', () => {
      finish(null);
    });

    socket.on('error', () => {
      finish(null);
    });

    try {
      socket.connect(port, host);
    } catch {
      finish(null);
    }
  });
}

async function queryZabbixVolumeViaPassiveTcp(
  host: string,
  drive: string,
  port: number,
  timeoutMs: number,
  prefetchedTotalRaw?: string | null
): Promise<ZabbixVolumeSample | null> {
  const driveKey = normalizeDriveKey(drive);
  const totalRaw =
    prefetchedTotalRaw !== undefined
      ? prefetchedTotalRaw
      : await queryZabbixAgentKey(host, `vfs.fs.size[${driveKey},total]`, port, timeoutMs);
  if (!totalRaw) return null;

  const totalBytes = Number(totalRaw);
  if (!Number.isFinite(totalBytes) || totalBytes <= 0) return null;

  const freeRaw = await queryZabbixAgentKey(host, `vfs.fs.size[${driveKey},free]`, port, timeoutMs);
  if (!freeRaw) return null;

  const freeBytes = Number(freeRaw);
  if (!Number.isFinite(freeBytes) || freeBytes < 0) return null;

  const bytesPerGb = 1024 ** 3;
  const totalGb = round2(totalBytes / bytesPerGb);
  const freeGb = round2(Math.min(totalGb, freeBytes / bytesPerGb));
  const usedGb = round2(Math.max(0, totalGb - freeGb));
  const freePercent = totalGb > 0 ? round1((freeGb / totalGb) * 100) : 0;

  return {
    mountPoint: toMountPoint(driveKey),
    label: DEFAULT_VOLUME_LABELS[driveKey] ?? null,
    totalGb,
    freeGb,
    usedGb,
    freePercent,
    source: 'ZABBIX_PASSIVE_TCP',
  };
}

async function collectZabbixVolumesViaApi(
  hostHint: string,
  drives: string[],
  timeoutMs: number
): Promise<ZabbixVolumeSample[]> {
  const apiUrl = String(process.env.ZABBIX_API_URL || '').trim();
  const apiToken = String(process.env.ZABBIX_API_TOKEN || '').trim();
  if (!apiUrl || !apiToken) return [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(2000, timeoutMs));
  try {
    const rpcCall = async (method: string, params: Record<string, unknown>) => {
      const resp = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json-rpc',
          Authorization: `Bearer ${apiToken}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', method, params, id: 1 }),
        signal: controller.signal,
      });
      if (!resp.ok) return null;
      const json = (await resp.json()) as { result?: any };
      return json?.result ?? null;
    };

    const hosts = await rpcCall('host.get', {
      output: ['hostid', 'host', 'name'],
      filter: { host: [hostHint, hostHint.toUpperCase(), 'srvsql', 'SRVSQL'] },
    });
    const hostId = Array.isArray(hosts) && hosts[0]?.hostid ? String(hosts[0].hostid) : null;
    if (!hostId) return [];

    const items = await rpcCall('item.get', {
      hostids: [hostId],
      output: ['key_', 'lastvalue'],
      search: { key_: 'vfs.fs.size[' },
      startSearch: true,
    });
    if (!Array.isArray(items)) return [];

    const byDrive = new Map<string, { total?: number; free?: number }>();
    for (const item of items) {
      const key = String(item?.key_ || '');
      const val = Number(item?.lastvalue);
      if (!Number.isFinite(val)) continue;
      const m = key.match(/^vfs\.fs\.size\[([A-Za-z]:)[^,]*,(total|free)\]$/i);
      if (!m) continue;
      const driveKey = m[1].toUpperCase();
      const metric = m[2].toLowerCase() as 'total' | 'free';
      const entry = byDrive.get(driveKey) || {};
      entry[metric] = val;
      byDrive.set(driveKey, entry);
    }

    const bytesPerGb = 1024 ** 3;
    const out: ZabbixVolumeSample[] = [];
    for (const drive of drives) {
      const driveKey = normalizeDriveKey(drive);
      const entry = byDrive.get(driveKey);
      if (!entry || !entry.total || entry.total <= 0 || entry.free === undefined) continue;
      const totalGb = round2(entry.total / bytesPerGb);
      const freeGb = round2(Math.min(totalGb, Math.max(0, entry.free / bytesPerGb)));
      const usedGb = round2(Math.max(0, totalGb - freeGb));
      out.push({
        mountPoint: toMountPoint(driveKey),
        label: DEFAULT_VOLUME_LABELS[driveKey] ?? null,
        totalGb,
        freeGb,
        usedGb,
        freePercent: totalGb > 0 ? round1((freeGb / totalGb) * 100) : 0,
        source: 'ZABBIX_API',
      });
    }
    return out;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Coleta volumes Windows (`C:`, `D:`, `E:`) via Zabbix Agent 2 (TCP 10050 passivo) com fallback
 * opcional para Zabbix JSON-RPC API quando `ZABBIX_API_URL` / `ZABBIX_API_TOKEN` estiverem configurados.
 * Em caso de recusa por whitelist `Server=`, falha rápido na primeira sondagem para não adicionar latência.
 */
export async function collectZabbixWindowsVolumes(
  host: string,
  drives: string[] = ['C:', 'D:', 'E:'],
  port = 10050,
  timeoutMs = 1500
): Promise<ZabbixVolumeSample[]> {
  if (!host || drives.length === 0) return [];

  const firstDrive = normalizeDriveKey(drives[0]);
  const firstTotalRaw = await queryZabbixAgentKey(host, `vfs.fs.size[${firstDrive},total]`, port, timeoutMs);

  if (firstTotalRaw !== null) {
    const collected = await Promise.all(
      drives.map((drive, idx) =>
        queryZabbixVolumeViaPassiveTcp(host, drive, port, timeoutMs, idx === 0 ? firstTotalRaw : undefined)
      )
    );
    const valid = collected.filter((v): v is ZabbixVolumeSample => v !== null);
    if (valid.length > 0) return valid;
  }

  return collectZabbixVolumesViaApi(host, drives, timeoutMs);
}

export interface ZabbixWindowsHostTelemetry {
  available: boolean;
  vcpuCount: number | null;
  cpuPercent: number | null;
  totalRamMb: number | null;
  freeRamMb: number | null;
  usedRamPercent: number | null;
  osUptimeSeconds: number | null;
  volumes: ZabbixVolumeSample[];
}

function parsePositiveFiniteNumber(raw: string | null): number | null {
  if (!raw) return null;
  const val = Number(raw);
  return Number.isFinite(val) && val >= 0 ? val : null;
}

/**
 * Coleta métricas básicas de sistema operacional Windows (CPU, vCPUs, RAM, uptime e volumes)
 * via Zabbix Agent 2 passivo (TCP 10050), ideal para servidores sem WinRM/WMI aberto como o SRVSIPLANIA.
 * Faz sondagem rápida (`agent.ping`) para retornar em <= 1,5s sem penalizar hosts sem Zabbix ativo.
 */
export async function collectZabbixWindowsHostTelemetry(
  host: string,
  drives: string[] = ['C:'],
  port = 10050,
  timeoutMs = 1500
): Promise<ZabbixWindowsHostTelemetry> {
  const empty: ZabbixWindowsHostTelemetry = {
    available: false,
    vcpuCount: null,
    cpuPercent: null,
    totalRamMb: null,
    freeRamMb: null,
    usedRamPercent: null,
    osUptimeSeconds: null,
    volumes: [],
  };
  if (!host) return empty;

  const pingRaw = await queryZabbixAgentKey(host, 'agent.ping', port, timeoutMs);
  if (pingRaw !== '1') {
    return empty;
  }

  const [cpuUtilRaw, cpuNumRaw, totalMemRaw, availMemRaw, uptimeRaw, volumes] = await Promise.all([
    queryZabbixAgentKey(host, 'system.cpu.util', port, timeoutMs),
    queryZabbixAgentKey(host, 'system.cpu.num', port, timeoutMs),
    queryZabbixAgentKey(host, 'vm.memory.size[total]', port, timeoutMs),
    queryZabbixAgentKey(host, 'vm.memory.size[available]', port, timeoutMs),
    queryZabbixAgentKey(host, 'system.uptime', port, timeoutMs),
    collectZabbixWindowsVolumes(host, drives, port, timeoutMs),
  ]);

  const cpuRawNum = parsePositiveFiniteNumber(cpuUtilRaw);
  const cpuPercent = cpuRawNum !== null ? round1(Math.max(0, Math.min(100, cpuRawNum))) : null;
  const vcpuRawNum = parsePositiveFiniteNumber(cpuNumRaw);
  const vcpuCount = vcpuRawNum !== null && vcpuRawNum > 0 ? Math.round(vcpuRawNum) : null;

  const bytesPerMb = 1024 ** 2;
  const totalBytes = parsePositiveFiniteNumber(totalMemRaw);
  const availBytes = parsePositiveFiniteNumber(availMemRaw);
  const totalRamMb = totalBytes !== null && totalBytes > 0 ? round1(totalBytes / bytesPerMb) : null;
  const freeRamMb = availBytes !== null ? round1(availBytes / bytesPerMb) : null;
  const usedRamPercent =
    totalRamMb && freeRamMb !== null ? round1(Math.max(0, Math.min(100, ((totalRamMb - freeRamMb) / totalRamMb) * 100))) : null;

  const uptimeRawNum = parsePositiveFiniteNumber(uptimeRaw);
  const osUptimeSeconds = uptimeRawNum !== null ? Math.floor(uptimeRawNum) : null;

  const available = Boolean(
    totalRamMb !== null || freeRamMb !== null || cpuPercent !== null || volumes.length > 0
  );

  return {
    available,
    vcpuCount,
    cpuPercent,
    totalRamMb,
    freeRamMb,
    usedRamPercent,
    osUptimeSeconds,
    volumes,
  };
}

/**
 * Consulta o Working Set (em MB) de um processo Windows via Zabbix Agent 2 (`proc_info[<proc>,wkset,sum]`).
 * No Zabbix para Windows, `proc_info[...,wkset,...]` retorna o valor em kilobytes (KB).
 */
export async function queryZabbixWindowsProcessWorkingSetMb(
  host: string,
  processName = 'w3wp.exe',
  port = 10050,
  timeoutMs = 1500
): Promise<number | null> {
  if (!host || !processName) return null;
  const raw = await queryZabbixAgentKey(host, `proc_info[${processName},wkset,sum]`, port, timeoutMs);
  const kb = parsePositiveFiniteNumber(raw);
  if (kb !== null && kb > 0) {
    return round1(kb / 1024);
  }
  return null;
}

/**
 * Coleta extras do SO no SRVSQL via Zabbix Agent 2 (`system.uptime` em 64-bit e RAM do `w3wp.exe`)
 * para uso como fallback quando o WMI/CIM remoto estiver indisponível.
 */
export async function collectZabbixSrvsqlOsExtras(
  host: string,
  port = 10050,
  timeoutMs = 1500
): Promise<{ osUptimeSeconds: number | null; w3wpWorkingSetMb: number | null }> {
  if (!host) {
    return { osUptimeSeconds: null, w3wpWorkingSetMb: null };
  }

  const [uptimeRaw, w3wpWorkingSetMb] = await Promise.all([
    queryZabbixAgentKey(host, 'system.uptime', port, timeoutMs),
    queryZabbixWindowsProcessWorkingSetMb(host, 'w3wp.exe', port, timeoutMs),
  ]);

  const uptimeNum = parsePositiveFiniteNumber(uptimeRaw);
  const osUptimeSeconds = uptimeNum !== null ? Math.floor(uptimeNum) : null;

  return {
    osUptimeSeconds,
    w3wpWorkingSetMb,
  };
}
