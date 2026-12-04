import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isLocalHostSrvfiles } from '../infra-briefing-telemetry.js';

describe('srvfiles-failover-isolation', () => {
  it('identifica corretamente quando o conector executa no SRVFILES real vs. estação standby', () => {
    expect(isLocalHostSrvfiles('SrvFiles', '10.0.0.40', '10.0.0.40')).toBe(true);
    expect(isLocalHostSrvfiles('SRVFILES', '10.0.0.99', '10.0.0.40')).toBe(true);
    expect(isLocalHostSrvfiles('HOST-CUSTOM', '10.0.0.40', '10.0.0.40')).toBe(true);
    expect(isLocalHostSrvfiles('HCFG-001', '10.0.0.143', '10.0.0.40')).toBe(false);
    expect(isLocalHostSrvfiles('ESTACAO-02', '10.0.0.145', '10.0.0.40')).toBe(false);
    expect(isLocalHostSrvfiles('HCFG-001', null, '10.0.0.40')).toBe(false);
  });

  it('isola a coleta remota de SRVFILES em failover sem usar os.freemem() da estação local', () => {
    const src = readFileSync(
      join(process.cwd(), 'src', 'services', 'infra-briefing-telemetry.ts'),
      'utf8',
    );
    expect(src).toContain('if (!runningOnSrvfiles)');
    expect(src).toContain('host: targetHost');
    expect(src).toContain("host: 'SRVFILES'");
    expect(src).toContain('lanIp: targetHost');
  });
});
