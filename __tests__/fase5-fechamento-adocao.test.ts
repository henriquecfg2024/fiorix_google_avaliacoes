import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockExecuteRawUnsafe = vi.fn();
const mockQueryRawUnsafe = vi.fn();
const mockRequireTenant = vi.fn();
const mockRequireRole = vi.fn();

vi.mock('@/lib/prisma', () => ({
  prisma: {
    $executeRawUnsafe: (...args: unknown[]) => mockExecuteRawUnsafe(...args),
    $queryRawUnsafe: (...args: unknown[]) => mockQueryRawUnsafe(...args),
  },
}));

vi.mock('@/lib/auth-helpers', () => ({
  requireTenant: (...args: unknown[]) => mockRequireTenant(...args),
  requireRole: (...args: unknown[]) => mockRequireRole(...args),
}));

import {
  ADOPTION_EVENT_KEYS,
  aggregateAdoptionRows,
  getBrtDateKey,
  normalizeRoleBucket,
  parseAdoptionPeriodDays,
  validateAdoptionEventKey,
} from '@/lib/telemetry/adoption';
import { GET, POST } from '@/app/api/telemetry/adoption/route';

describe('Fase 5 — Telemetria Anônima de Adoção (LGPD, Zero PII)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExecuteRawUnsafe.mockResolvedValue(1);
    mockQueryRawUnsafe.mockResolvedValue([]);
  });

  it('valida estritamente a allowlist fechada de eventos e rejeita PII/payloads livres', () => {
    for (const key of ADOPTION_EVENT_KEYS) {
      expect(validateAdoptionEventKey(key)).toBe(key);
    }
    expect(validateAdoptionEventKey('  cmdk_open  ')).toBe('cmdk_open');

    const invalidInputs: unknown[] = [
      '',
      'evento_livre',
      '123.456.789-00',
      'henrique@7risp.com.br',
      'protocolo:640861',
      'matricula:162263',
      null,
      undefined,
      123,
      { key: 'cmdk_open' },
      ['cmdk_open'],
    ];
    for (const bad of invalidInputs) {
      expect(validateAdoptionEventKey(bad)).toBeNull();
    }
  });

  it('normaliza faixas de perfil sem vazar strings arbitrárias', () => {
    expect(normalizeRoleBucket('master')).toBe('MASTER');
    expect(normalizeRoleBucket(' ADMIN ')).toBe('ADMIN');
    expect(normalizeRoleBucket('colaborador')).toBe('COLABORADOR');
    expect(normalizeRoleBucket('rh')).toBe('RH');
    expect(normalizeRoleBucket('financeiro')).toBe('FINANCEIRO');
    expect(normalizeRoleBucket('qualquer_coisa_sensivel')).toBe('OUTRO');
    expect(normalizeRoleBucket(null)).toBe('OUTRO');
  });

  it('calcula chave diária no fuso America/Sao_Paulo (sem virar dia em UTC após 21h)', () => {
    // 2026-12-20T01:30:00Z == 2026-12-19 22:30 BRT
    expect(getBrtDateKey(new Date('2026-12-20T01:30:00.000Z'))).toBe('2026-12-19');
    expect(parseAdoptionPeriodDays('7')).toBe(7);
    expect(parseAdoptionPeriodDays('90')).toBe(90);
    expect(parseAdoptionPeriodDays('15')).toBe(30);
    expect(parseAdoptionPeriodDays(undefined)).toBe(30);
  });

  it('agrega corretamente totais, percentuais, perfis e série diária contínua', () => {
    const fixedNow = new Date('2026-12-19T15:00:00.000Z'); // 2026-12-19 BRT
    const summary = aggregateAdoptionRows(
      [
        { dayBrt: '2026-12-19', eventKey: 'cmdk_open', roleBucket: 'ADMIN', eventCount: 4 },
        { dayBrt: '2026-12-19', eventKey: 'cmdk_select_screen', roleBucket: 'ADMIN', eventCount: 2 },
        { dayBrt: '2026-12-18', eventKey: 'ficha_protocolo_open', roleBucket: 'COLABORADOR', eventCount: 3 },
        { dayBrt: '2026-12-18', eventKey: 'link_matricula_click', roleBucket: 'COLABORADOR', eventCount: 1 },
        { dayBrt: '2026-12-17', eventKey: 'theme_switch_light', roleBucket: 'USER', eventCount: 2 },
        // Fora do período de 7 dias -> deve ser ignorado
        { dayBrt: '2026-11-01', eventKey: 'cmdk_open', roleBucket: 'MASTER', eventCount: 99 },
        // Chave inválida -> deve ser ignorada
        { dayBrt: '2026-12-19', eventKey: 'cpf_vazado', roleBucket: 'ADMIN', eventCount: 50 },
      ],
      7,
      fixedNow
    );

    expect(summary.periodDays).toBe(7);
    expect(summary.dailySeries).toHaveLength(7);
    expect(summary.totals.totalEvents).toBe(12);
    expect(summary.totals.cmdkUses).toBe(6);
    expect(summary.totals.fichasOpens).toBe(3);
    expect(summary.totals.entityLinkClicks).toBe(1);
    expect(summary.totals.themeSwitchesLight).toBe(2);
    expect(summary.byRole.map((r) => ({ role: r.roleBucket, count: r.count }))).toEqual([
      { role: 'ADMIN', count: 6 },
      { role: 'COLABORADOR', count: 4 },
      { role: 'USER', count: 2 },
    ]);
    const day19 = summary.dailySeries.find((d) => d.dateIso === '2026-12-19');
    expect(day19).toEqual({
      dateIso: '2026-12-19',
      dateBr: '19/12',
      total: 6,
      cmdk: 6,
      fichas: 0,
      links: 0,
    });
  });

  it('POST /api/telemetry/adoption retorna 401 sem sessão, 400 para chave inválida e 202 para evento válido descartando PII extra', async () => {
    mockRequireTenant.mockRejectedValueOnce(new Error('Não autorizado: Sessão não encontrada ou inválida.'));
    const res401 = await POST(
      new Request('http://localhost:3000/api/telemetry/adoption', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventKey: 'cmdk_open' }),
      })
    );
    expect(res401.status).toBe(401);

    mockRequireTenant.mockResolvedValue({
      id: 'user-1',
      tenantId: 'tenant-7ri',
      role: 'COLABORADOR',
    });

    const res400 = await POST(
      new Request('http://localhost:3000/api/telemetry/adoption', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventKey: 'evento_nao_permitido' }),
      })
    );
    expect(res400.status).toBe(400);

    const res202 = await POST(
      new Request('http://localhost:3000/api/telemetry/adoption', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventKey: 'cmdk_open',
          email: 'nao-deve-ir-ao-banco@7risp.com.br',
          cpf: '12345678900',
          protocolo: '640861',
        }),
      })
    );
    expect(res202.status).toBe(202);

    const insertCall = mockExecuteRawUnsafe.mock.calls.find((call) =>
      String(call[0] || '').includes('INSERT INTO public.fiorix_conecta_adoption_daily')
    );
    expect(insertCall).toBeDefined();
    expect(insertCall?.slice(1)).toEqual([
      'tenant-7ri',
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      'cmdk_open',
      'COLABORADOR',
    ]);
  });

  it('GET /api/telemetry/adoption bloqueia perfis não autorizados (403) e responde 200 para MASTER/ADMIN', async () => {
    for (const deniedRole of ['COLABORADOR', 'USER', 'RH', 'SUBSTITUTO']) {
      mockRequireRole.mockRejectedValueOnce(
        new Error(`Acesso negado: Permissão insuficiente para ${deniedRole}.`)
      );
      const res403 = await GET(new Request('http://localhost:3000/api/telemetry/adoption?days=30'));
      expect(res403.status).toBe(403);
    }

    mockRequireRole.mockResolvedValueOnce({
      id: 'master-1',
      tenantId: 'tenant-7ri',
      role: 'MASTER',
    });
    mockQueryRawUnsafe.mockResolvedValueOnce([
      {
        day_brt: getBrtDateKey(),
        event_key: 'ficha_protocolo_open',
        role_bucket: 'SUBSTITUTO',
        event_count: 5,
      },
    ]);

    const res200 = await GET(new Request('http://localhost:3000/api/telemetry/adoption?days=7'));
    expect(res200.status).toBe(200);
    const json = await res200.json();
    expect(json.success).toBe(true);
    expect(json.summary.periodDays).toBe(7);
    expect(json.summary.totals.fichasOpens).toBe(5);
  });

  it('guardas estáticas: RLS ativo, zero colunas PII, ddl-guard e uso do Kit FIORIX UI', () => {
    const storeSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/lib/telemetry/adoption-store.ts'),
      'utf8'
    );
    expect(storeSrc).toContain('allPublicTablesExist');
    expect(storeSrc).toContain('ENABLE ROW LEVEL SECURITY');
    expect(storeSrc).not.toMatch(/\b(user_id|usuario_id|cpf|email|user_agent|ip_origem|recurso_id)\b/i);

    const uiSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/components/operacoes/AdocaoConectaSection.tsx'),
      'utf8'
    );
    expect(uiSrc).toContain('@/components/ui/fiorix-kit');
    expect(uiSrc).toContain('KpiCard');
    expect(uiSrc).toContain('DataFreshness');
    expect(uiSrc).toContain('EmptyState');
    expect(uiSrc).toContain('StatusBadge');
  });
});
