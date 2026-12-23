import { describe, expect, it, vi } from 'vitest';
import {
  CANONICAL_MODULES,
  getModuleByApi,
  getModuleByRoute,
} from '@/lib/plans/modules-catalog';
import { getStaticRolePermissions } from '@/lib/plans/plan-service';
import {
  evaluateOmegaEquivalence,
  getCategoryCounts,
} from '@/lib/plans/observation-mode';
import { ROUTE_ACCESS_INVENTORY } from '@/lib/access/route-access-inventory';
import { resumirSaudeFiorixIaBriefing } from '@/lib/infra-briefing/engine';
import type { FiorixIaEstatisticasDTO } from '@/lib/qualificacao-registral/fiorix-ia-corpus';
import {
  avaliarElegibilidadeRemocaoConectorLegado,
  LEGACY_CONNECTOR_PLACEHOLDER_IDS,
} from '../scripts/cleanup-legacy-connector';

vi.mock('@/lib/prisma', () => ({
  prisma: {},
}));

const QUALIFICACAO_PAGES: Array<{ file: string; route: string; moduleId: string }> = [
  {
    file: 'app/(dashboard)/qualificacao-registral/page.tsx',
    route: '/qualificacao-registral',
    moduleId: 'qualificacao.mesa',
  },
  {
    file: 'app/(dashboard)/qualificacao-registral/modelos-nota/page.tsx',
    route: '/qualificacao-registral/modelos-nota',
    moduleId: 'qualificacao.modelos_nota',
  },
  {
    file: 'app/(dashboard)/qualificacao-registral/base-ia/page.tsx',
    route: '/qualificacao-registral/base-ia',
    moduleId: 'qualificacao.base_ia',
  },
  {
    file: 'app/(dashboard)/qualificacao-registral/painel-oficial/page.tsx',
    route: '/qualificacao-registral/painel-oficial',
    moduleId: 'qualificacao.painel_oficial',
  },
];

const QUALIFICACAO_APIS: Array<{ file: string; api: string; moduleId: string }> = [
  { file: 'app/api/qualificacao-registral/fila/route.ts', api: '/api/qualificacao-registral/fila', moduleId: 'qualificacao.mesa' },
  { file: 'app/api/qualificacao-registral/dossie/route.ts', api: '/api/qualificacao-registral/dossie', moduleId: 'qualificacao.mesa' },
  { file: 'app/api/qualificacao-registral/contraditorio-webri/route.ts', api: '/api/qualificacao-registral/contraditorio-webri', moduleId: 'qualificacao.mesa' },
  { file: 'app/api/qualificacao-registral/documento-ocr/route.ts', api: '/api/qualificacao-registral/documento-ocr', moduleId: 'qualificacao.mesa' },
  { file: 'app/api/qualificacao-registral/dossie-fiorix/route.ts', api: '/api/qualificacao-registral/dossie-fiorix', moduleId: 'qualificacao.mesa' },
  { file: 'app/api/qualificacao-registral/anotacoes/route.ts', api: '/api/qualificacao-registral/anotacoes', moduleId: 'qualificacao.mesa' },
  { file: 'app/api/qualificacao-registral/gate/route.ts', api: '/api/qualificacao-registral/gate', moduleId: 'qualificacao.mesa' },
  { file: 'app/api/qualificacao-registral/exportar-docx/route.ts', api: '/api/qualificacao-registral/exportar-docx', moduleId: 'qualificacao.mesa' },
  { file: 'app/api/qualificacao-registral/modelos-nota/route.ts', api: '/api/qualificacao-registral/modelos-nota', moduleId: 'qualificacao.modelos_nota' },
  { file: 'app/api/qualificacao-registral/assistente-ia/route.ts', api: '/api/qualificacao-registral/assistente-ia', moduleId: 'qualificacao.base_ia' },
  { file: 'app/api/qualificacao-registral/painel-oficial/route.ts', api: '/api/qualificacao-registral/painel-oficial', moduleId: 'qualificacao.painel_oficial' },
  { file: 'app/api/qualificacao-registral/painel-oficial/export-csv/route.ts', api: '/api/qualificacao-registral/painel-oficial/export-csv', moduleId: 'qualificacao.painel_oficial' },
  { file: 'app/api/qualificacao-registral/outorgas/route.ts', api: '/api/qualificacao-registral/outorgas', moduleId: 'qualificacao.painel_oficial' },
  { file: 'app/api/qualificacao-registral/pre-analise/route.ts', api: '/api/qualificacao-registral/pre-analise', moduleId: 'qualificacao.mesa' },
  { file: 'app/api/qualificacao-registral/redigir-atos/route.ts', api: '/api/qualificacao-registral/redigir-atos', moduleId: 'qualificacao.mesa' },
  { file: 'app/api/qualificacao-registral/exportar-rtf/route.ts', api: '/api/qualificacao-registral/exportar-rtf', moduleId: 'qualificacao.mesa' },
  { file: 'app/api/qualificacao-registral/redigir-nota-devolutiva/route.ts', api: '/api/qualificacao-registral/redigir-nota-devolutiva', moduleId: 'qualificacao.mesa' },
  { file: 'app/api/qualificacao-registral/assertividade-webri/route.ts', api: '/api/qualificacao-registral/assertividade-webri', moduleId: 'qualificacao.mesa' },
  { file: 'app/api/qualificacao-registral/extrair-pre-robo/route.ts', api: '/api/qualificacao-registral/extrair-pre-robo', moduleId: 'qualificacao.mesa' },
  { file: 'app/api/qualificacao-registral/reexame-assistido/route.ts', api: '/api/qualificacao-registral/reexame-assistido', moduleId: 'qualificacao.mesa' },
];

function buildBaseStats(overrides?: Partial<FiorixIaEstatisticasDTO>): FiorixIaEstatisticasDTO {
  return {
    pgvectorInstalado: true,
    totalNormas: 12,
    normasVigentes: 12,
    normasRevogadasOuSuspensas: 0,
    totalChunks: 208,
    chunksComEmbedding: 208,
    totalConsultasAuditadas: 40,
    embeddingProviderConfigurado: 'GEMINI',
    llmConfigurado: true,
    totalPrompts7Ri: 205,
    promptsComEmbedding: 205,
    tesesAcervo20252026: 2621,
    tesesAcervo20252026ComEmbedding: 1530,
    tesesAcervo20252026TopFreq3: 979,
    tesesAcervo20252026TopFreq3ComEmbedding: 788,
    totalAtosPadraoOuroWebri: 242,
    negociosPadraoOuroCobertos: 65,
    ...overrides,
  };
}

describe('Fase G — Governança RBAC Canônica, Higiene de Conectores e Saúde fiorix_ia', () => {
  it('1. registra os 4 módulos canônicos qualificacao.* em QUALIFICACAO_REGISTRAL sob OMEGA', () => {
    const ids = [
      'qualificacao.mesa',
      'qualificacao.modelos_nota',
      'qualificacao.base_ia',
      'qualificacao.painel_oficial',
    ];
    for (const id of ids) {
      const mod = CANONICAL_MODULES[id];
      expect(mod, `Módulo ${id} deve existir`).toBeDefined();
      expect(mod.category).toBe('QUALIFICACAO_REGISTRAL');
      expect(mod.defaultPlanTier).toBe('OMEGA');
    }
  });

  it('2. resolve sem ambiguidade as 4 páginas e as 20 APIs da Qualificação Registral', () => {
    for (const p of QUALIFICACAO_PAGES) {
      expect(getModuleByRoute(p.route)?.id).toBe(p.moduleId);
    }
    for (const a of QUALIFICACAO_APIS) {
      expect(getModuleByApi(a.api)?.id, `API ${a.api}`).toBe(a.moduleId);
    }
  });

  it('3. promove todas as 24 entradas de Qualificação Registral para CANONICAL no inventário', () => {
    const allQualificacaoEntries = Object.entries(ROUTE_ACCESS_INVENTORY).filter(([key]) =>
      key.includes('qualificacao-registral'),
    );
    expect(allQualificacaoEntries).toHaveLength(24);
    for (const [key, entry] of allQualificacaoEntries) {
      expect(entry.scope, `${key} deve ser CANONICAL`).toBe('CANONICAL');
      expect(entry.risk, `${key} deve ter risco HIGH`).toBe('HIGH');
      expect(entry.moduleId, `${key} deve ter moduleId válido`).toMatch(/^qualificacao\./);
    }
  });

  it('4. aplica matriz estática LGPD + Lei 8.935/94 art. 20 aos módulos qualificacao.*', () => {
    const modIds = [
      'qualificacao.mesa',
      'qualificacao.modelos_nota',
      'qualificacao.base_ia',
      'qualificacao.painel_oficial',
    ];

    for (const blockedRole of ['RH', 'VISITANTE', 'FINANCEIRO', 'DESCONHECIDO']) {
      for (const id of modIds) {
        expect(getStaticRolePermissions(blockedRole, id).size).toBe(0);
      }
    }

    for (const opRole of ['COLABORADOR', 'USER']) {
      expect(Array.from(getStaticRolePermissions(opRole, 'qualificacao.mesa')).sort()).toEqual([
        'create',
        'edit',
        'export',
        'view',
      ]);
      expect(Array.from(getStaticRolePermissions(opRole, 'qualificacao.modelos_nota'))).toEqual([
        'view',
      ]);
      expect(Array.from(getStaticRolePermissions(opRole, 'qualificacao.base_ia'))).toEqual([
        'view',
      ]);
      expect(getStaticRolePermissions(opRole, 'qualificacao.painel_oficial').size).toBe(0);
    }

    for (const govRole of ['SUBSTITUTO', 'ADMIN', 'MASTER']) {
      expect(
        Array.from(getStaticRolePermissions(govRole, 'qualificacao.painel_oficial')).sort(),
      ).toEqual(['admin', 'approve', 'export', 'view']);
    }
  });

  it('5. mantém equivalência OMEGA 100% e QUALIFICACAO_REGISTRAL com count === 4', () => {
    const matrix = evaluateOmegaEquivalence();
    expect(matrix.isOmegaFullyEquivalent).toBe(true);
    const qualCat = getCategoryCounts().find((c) => c.category === 'QUALIFICACAO_REGISTRAL');
    expect(qualCat?.count).toBe(4);
  });

  it('6. avaliarElegibilidadeRemocaoConectorLegado bloqueia conectores reais, ativos ou com FKs', () => {
    const zeroFks = {
      ConnectorSyncBatch: 0,
      ConnectorSourceStatus: 0,
      ConnectorSyncStaging: 0,
      ConnectorSyncRecord: 0,
      DocumentSearchRequest: 0,
      fiorix_connector_ha_nodes: 0,
    };

    expect(
      avaliarElegibilidadeRemocaoConectorLegado({
        id: LEGACY_CONNECTOR_PLACEHOLDER_IDS[0],
        enabled: false,
        fkCounts: zeroFks,
      }).podeRemover,
    ).toBe(true);

    expect(
      avaliarElegibilidadeRemocaoConectorLegado({
        id: 'conn_197ae152ff4e03e5a237c598',
        enabled: false,
        fkCounts: zeroFks,
      }).podeRemover,
    ).toBe(false);

    expect(
      avaliarElegibilidadeRemocaoConectorLegado({
        id: LEGACY_CONNECTOR_PLACEHOLDER_IDS[0],
        enabled: true,
        fkCounts: zeroFks,
      }).podeRemover,
    ).toBe(false);

    expect(
      avaliarElegibilidadeRemocaoConectorLegado({
        id: LEGACY_CONNECTOR_PLACEHOLDER_IDS[0],
        enabled: false,
        fkCounts: { ...zeroFks, fiorix_connector_ha_nodes: 1 },
      }).podeRemover,
    ).toBe(false);
  });

  it('7. resumirSaudeFiorixIaBriefing calcula percentuais e classifica OTIMO, PARCIAL e FALLBACK_FTS', () => {
    const otimo = resumirSaudeFiorixIaBriefing(buildBaseStats(), '2026-12-23T15:55:00.000Z');
    expect(otimo.situacao).toBe('OTIMO');
    expect(otimo.coberturaNormasPct).toBe(100);
    expect(otimo.coberturaPromptsPct).toBe(100);
    expect(otimo.coberturaTopFreq3Pct).toBe(80);
    expect(otimo.embeddingProviderConfigurado).toBe('GEMINI');

    const parcial = resumirSaudeFiorixIaBriefing(
      buildBaseStats({ tesesAcervo20252026TopFreq3ComEmbedding: 400 }),
      '2026-12-23T15:55:00.000Z',
    );
    expect(parcial.situacao).toBe('PARCIAL');
    expect(parcial.coberturaTopFreq3Pct).toBe(41);

    const fallback = resumirSaudeFiorixIaBriefing(
      buildBaseStats({ embeddingProviderConfigurado: null, chunksComEmbedding: 0 }),
      '2026-12-23T15:55:00.000Z',
    );
    expect(fallback.situacao).toBe('FALLBACK_FTS');
    expect(fallback.embeddingProviderConfigurado).toBe('NENHUM');
  });
});
