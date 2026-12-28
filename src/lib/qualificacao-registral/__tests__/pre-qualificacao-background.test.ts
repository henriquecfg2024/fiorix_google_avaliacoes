import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isApiCsrfExemptPath } from '@/lib/security/api-csrf-guard';

describe('pre-qualificacao-background (contrato server-side)', () => {
  const root = process.cwd();
  const routeSrc = fs.readFileSync(
    path.join(root, 'src/app/api/v1/connector/pre-qualificacao-background/route.ts'),
    'utf8',
  );
  const serverSrc = fs.readFileSync(
    path.join(root, 'src/lib/qualificacao-registral/pre-analise-server.ts'),
    'utf8',
  );

  it('rota é autenticada por Bearer + authenticateConnector com maxDuration = 60', () => {
    expect(routeSrc).toContain('export const maxDuration = 60;');
    expect(routeSrc).toContain('authenticateConnector');
    expect(routeSrc).toContain('Bearer ');
    expect(routeSrc).toContain('executarCicloPreQualificacaoBackground');
  });

  it('ciclo em segundo plano mantém usarLlm: false e permitirPreRobo: true (custo zero de IA)', () => {
    expect(serverSrc).toContain('export async function executarCicloPreQualificacaoBackground');
    expect(serverSrc).toContain('usarLlm: false');
    expect(serverSrc).toContain('permitirPreRobo: true');
    expect(serverSrc).toContain('system-prequal-worker');
  });

  it('rota sob /api/v1/connector/ é isenta de CSRF de navegador', () => {
    expect(isApiCsrfExemptPath('/api/v1/connector/pre-qualificacao-background')).toBe(true);
  });
});
