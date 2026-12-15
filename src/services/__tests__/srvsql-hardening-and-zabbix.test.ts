import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SQL_BACKGROUND_SYSTEM_COMMANDS,
  collectZabbixSrvsqlOsExtras,
  collectZabbixWindowsHostTelemetry,
  encodeZabbixPassiveRequest,
  mergeWindowsVolumes,
  parseZabbixPassiveResponse,
  queryZabbixWindowsProcessWorkingSetMb,
} from '../zabbix-client.js';

describe('srvsql-hardening-and-zabbix', () => {
  it('codifica e decodifica frames passivos ZBXD\\x01 com segurança', () => {
    const req = encodeZabbixPassiveRequest('vfs.fs.size[C:,total]');
    expect(req.subarray(0, 4).toString('ascii')).toBe('ZBXD');
    expect(req.readUInt8(4)).toBe(1);
    const len = Number(req.readBigUInt64LE(5));
    expect(len).toBe('vfs.fs.size[C:,total]'.length);
    expect(req.subarray(13).toString('utf8')).toBe('vfs.fs.size[C:,total]');

    const okPayload = Buffer.from('128849018880', 'utf8');
    const okHeader = Buffer.alloc(13);
    okHeader.write('ZBXD', 0, 'ascii');
    okHeader.writeUInt8(1, 4);
    okHeader.writeBigUInt64LE(BigInt(okPayload.length), 5);
    expect(parseZabbixPassiveResponse(Buffer.concat([okHeader, okPayload]))).toBe('128849018880');

    const unsupported = Buffer.from('ZBX_NOTSUPPORTED\0Invalid item key.', 'utf8');
    const badHeader = Buffer.alloc(13);
    badHeader.write('ZBXD', 0, 'ascii');
    badHeader.writeUInt8(1, 4);
    badHeader.writeBigUInt64LE(BigInt(unsupported.length), 5);
    expect(parseZabbixPassiveResponse(Buffer.concat([badHeader, unsupported]))).toBeNull();

    // Frame truncado deve retornar null
    expect(parseZabbixPassiveResponse(Buffer.concat([okHeader, okPayload.subarray(0, 4)]))).toBeNull();
  });

  it('mescla volumes SQL (D:) e Zabbix/CIM (C:, E:) sem duplicar e ordenando por unidade', () => {
    const sqlVolumes = [
      { mountPoint: 'D:\\', label: 'Dados_SQL', totalGb: 1600, freeGb: 1100, freePercent: 68.8 },
    ];
    const zabbixVolumes = [
      { mountPoint: 'E:\\', label: 'BKP_SQL', totalGb: 1000, freeGb: 450, freePercent: 45.0 },
      { mountPoint: 'D:\\', label: 'SQL', totalGb: 1600, freeGb: 1099, freePercent: 68.7 },
      { mountPoint: 'C:', label: 'SO / PageFile', totalGb: 120, freeGb: 35, freePercent: 29.2 },
    ];

    const merged = mergeWindowsVolumes(sqlVolumes, zabbixVolumes);
    expect(merged.map((v) => v.mountPoint)).toEqual(['C:', 'D:\\', 'E:\\']);
    // Preserva os metadados primários do SQL para D:\ sem duplicar
    expect(merged[1]?.label).toBe('Dados_SQL');
  });

  it('filtra threads background (BRKR TASK etc.) e inclui LPIM em infra-briefing e srvsql-telemetry', () => {
    expect(SQL_BACKGROUND_SYSTEM_COMMANDS).toContain('BRKR TASK');

    const briefingSrc = readFileSync(
      join(process.cwd(), 'src', 'services', 'infra-briefing-telemetry.ts'),
      'utf8'
    );
    expect(briefingSrc).toContain('INNER JOIN sys.dm_exec_sessions s WITH (NOLOCK)');
    expect(briefingSrc).toContain('s.is_user_process = 1');
    expect(briefingSrc).toContain("r.status <> 'background'");
    expect(briefingSrc).toContain('r.session_id <> @@SPID');
    expect(briefingSrc).toContain('SQL_BACKGROUND_COMMANDS_IN_CLAUSE');
    expect(briefingSrc).toContain('physical_memory_in_use_kb');
    expect(briefingSrc).toContain('locked_page_allocations_kb');

    const srvsqlSrc = readFileSync(
      join(process.cwd(), 'src', 'services', 'srvsql-telemetry.ts'),
      'utf8'
    );
    expect(srvsqlSrc).toContain('s.is_user_process = 1');
    expect(srvsqlSrc).toContain("r.status <> 'background'");
    expect(srvsqlSrc).toContain('SQL_BACKGROUND_COMMANDS_IN_CLAUSE');
    expect(srvsqlSrc).toContain('physical_memory_in_use_kb');
    expect(srvsqlSrc).toContain('locked_page_allocations_kb');
  });

  it('suporta telemetria Windows completa (CPU, RAM, Uptime, Disco C:) via Zabbix Agent 2 no SRVSIPLANIA', () => {
    expect(typeof collectZabbixWindowsHostTelemetry).toBe('function');

    const zabbixSrc = readFileSync(
      join(process.cwd(), 'src', 'services', 'zabbix-client.ts'),
      'utf8'
    );
    expect(zabbixSrc).toContain('system.cpu.util');
    expect(zabbixSrc).toContain('system.cpu.num');
    expect(zabbixSrc).toContain('vm.memory.size[total]');
    expect(zabbixSrc).toContain('vm.memory.size[available]');
    expect(zabbixSrc).toContain('system.uptime');

    const briefingSrc = readFileSync(
      join(process.cwd(), 'src', 'services', 'infra-briefing-telemetry.ts'),
      'utf8'
    );
    expect(briefingSrc).toContain('collectZabbixWindowsHostTelemetry');
    expect(briefingSrc).toContain("Windows Server (via Zabbix Agent 2)");
  });

  it('coleta RAM do w3wp.exe (KB -> MB) e uptime 64-bit via Zabbix Agent 2 além de w3wp_uptime_seconds no SQL', () => {
    expect(typeof queryZabbixWindowsProcessWorkingSetMb).toBe('function');
    expect(typeof collectZabbixSrvsqlOsExtras).toBe('function');

    const zabbixSrc = readFileSync(
      join(process.cwd(), 'src', 'services', 'zabbix-client.ts'),
      'utf8'
    );
    expect(zabbixSrc).toContain('proc_info[${processName},wkset,sum]');
    expect(zabbixSrc).toContain('round1(kb / 1024)');
    expect(zabbixSrc).toContain("queryZabbixAgentKey(host, 'system.uptime'");

    const briefingSrc = readFileSync(
      join(process.cwd(), 'src', 'services', 'infra-briefing-telemetry.ts'),
      'utf8'
    );
    expect(briefingSrc).toContain('DATEDIFF(SECOND, MIN(s.login_time), GETDATE())');
    expect(briefingSrc).toContain('w3wp_uptime_seconds');
    expect(briefingSrc).toContain('collectZabbixSrvsqlOsExtras');
  });
});
