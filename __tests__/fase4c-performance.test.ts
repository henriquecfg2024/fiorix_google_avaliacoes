import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildProdutividadeQueryUrl,
  invalidateProdutividadeTenantCache,
  produtividadeLatestDateCache,
  produtividadeTenantCache,
  resolveDefaultProdutividadePeriod,
} from '@/lib/bi-produtividade-cache';
import {
  montarResumoVisaoGeralCartorioVirtual,
  obterResumoAuxiliarVisaoGeralCartorioVirtual,
  resetarSandboxCartorioVirtualParaTestes,
} from '@/lib/cartorio-virtual/repository';

const ROOT = path.resolve(__dirname, '..');
const ALLOWED_ROUTE_EXPORTS = new Set([
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
  'dynamic',
  'revalidate',
  'runtime',
  'preferredRegion',
  'maxDuration',
  'fetchCache',
  'dynamicParams',
]);

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function extractExportedNames(source: string): string[] {
  const names: string[] = [];
  const re = /^export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_]+)/gm;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    names.push(match[1]);
  }
  return names;
}

describe('Fase 4C — Performance no Servidor & Modularização de Telas Gigantes', () => {
  it('resolveDefaultProdutividadePeriod devolve o mês da data mais recente ou null para entradas inválidas', () => {
    expect(resolveDefaultProdutividadePeriod('2026-12-19')).toEqual({
      dataInicio: '2026-12-01',
      dataFim: '2026-12-19',
    });
    expect(resolveDefaultProdutividadePeriod('2026-07-01')).toEqual({
      dataInicio: '2026-07-01',
      dataFim: '2026-07-01',
    });
    expect(resolveDefaultProdutividadePeriod(null)).toEqual({
      dataInicio: null,
      dataFim: null,
    });
    expect(resolveDefaultProdutividadePeriod('19/12/2026')).toEqual({
      dataInicio: null,
      dataFim: null,
    });
  });

  it('buildProdutividadeQueryUrl usa periodo=auto sem datas e preserva dataInicio/dataFim/refresh', () => {
    expect(buildProdutividadeQueryUrl({})).toBe('/api/bi/produtividade/data?periodo=auto');
    expect(buildProdutividadeQueryUrl({ forceRefresh: true })).toBe(
      '/api/bi/produtividade/data?periodo=auto&refresh=true',
    );
    expect(
      buildProdutividadeQueryUrl({ startDate: '2026-11-01', endDate: '2026-11-30' }),
    ).toBe('/api/bi/produtividade/data?dataInicio=2026-11-01&dataFim=2026-11-30');
    expect(
      buildProdutividadeQueryUrl({
        startDate: '2026-11-01',
        endDate: '2026-11-30',
        forceRefresh: true,
      }),
    ).toBe('/api/bi/produtividade/data?dataInicio=2026-11-01&dataFim=2026-11-30&refresh=true');
    // Ignora data inválida sem enviar parâmetro malformado
    expect(buildProdutividadeQueryUrl({ startDate: 'invalido', endDate: '2026-12-10' })).toBe(
      '/api/bi/produtividade/data?dataFim=2026-12-10',
    );
  });

  it('invalidateProdutividadeTenantCache limpa tanto dados quanto cache de data mais recente com isolamento por tenant', () => {
    produtividadeTenantCache.clear();
    produtividadeLatestDateCache.clear();

    produtividadeTenantCache.set('tenant-a::2026-12-01::2026-12-19', [{ TOTAL: 1 }]);
    produtividadeTenantCache.set('tenant-b::2026-12-01::2026-12-19', [{ TOTAL: 2 }]);
    produtividadeLatestDateCache.set('tenant-a', '2026-12-19');
    produtividadeLatestDateCache.set('tenant-b', '2026-12-18');

    invalidateProdutividadeTenantCache('tenant-a');

    expect(produtividadeTenantCache.get('tenant-a::2026-12-01::2026-12-19')).toBeUndefined();
    expect(produtividadeLatestDateCache.get('tenant-a')).toBeUndefined();
    expect(produtividadeTenantCache.get('tenant-b::2026-12-01::2026-12-19')).toEqual([
      { TOTAL: 2 },
    ]);
    expect(produtividadeLatestDateCache.get('tenant-b')).toBe('2026-12-18');

    invalidateProdutividadeTenantCache();
    expect(produtividadeTenantCache.size).toBe(0);
    expect(produtividadeLatestDateCache.size).toBe(0);
  });

  it('mantém rotas API de BI compatíveis com Next.js App Router (apenas exports permitidos)', () => {
    for (const relPath of [
      'src/app/api/bi/produtividade/data/route.ts',
      'src/app/api/bi/metas/data/route.ts',
    ]) {
      const src = readRepoFile(relPath);
      const exported = extractExportedNames(src);
      expect(exported.length).toBeGreaterThan(0);
      for (const name of exported) {
        expect(ALLOWED_ROUTE_EXPORTS.has(name), `${relPath} exporta "${name}" inválido`).toBe(
          true,
        );
      }
    }
  });

  it('preserva a otimização SQL de Metas com semi-join (alvo) e DISTINCT ON sem NOT EXISTS correlacionado', () => {
    const src = readRepoFile('src/app/api/bi/metas/data/route.ts');
    expect(src).toContain('WITH alvo AS');
    expect(src).toContain('DISTINCT ON (p.pedido)');
    expect(src).not.toMatch(/\bNOT\s+EXISTS\b/i);
  });

  it('garante obterResumoAuxiliarVisaoGeralCartorioVirtual e montagem de resumo com contagens leves', async () => {
    const tenantId = 'tenant-fase4c-cv';
    resetarSandboxCartorioVirtualParaTestes(tenantId);

    const auxiliar = await obterResumoAuxiliarVisaoGeralCartorioVirtual(tenantId);
    expect(auxiliar.anotacoesAbertas).toBeGreaterThanOrEqual(0);
    expect(auxiliar.lotesImpressaoGerados).toBeGreaterThanOrEqual(0);
    expect(typeof auxiliar.contagemAnotacoesPorPedido).toBe('object');

    const resumoLeve = montarResumoVisaoGeralCartorioVirtual({
      pedidos: [],
      anotacoesAbertas: 7,
      lotesImpressaoGerados: 17,
      migracaoPendente: false,
      ambienteSintetico: true,
    });
    expect(resumoLeve.anotacoesAbertas).toBe(7);
    expect(resumoLeve.lotesImpressaoGerados).toBe(17);

    // Compatibilidade legada com arrays
    const resumoLegado = montarResumoVisaoGeralCartorioVirtual({
      pedidos: [],
      anotacoes: [],
      lotes: [],
      migracaoPendente: false,
      ambienteSintetico: true,
    });
    expect(resumoLegado.anotacoesAbertas).toBe(0);
    expect(resumoLegado.lotesImpressaoGerados).toBe(0);
  });

  it('garante que /cartorio-virtual não carrega mais lotes completos nem anotações completas na abertura', () => {
    const cvPageSrc = readRepoFile('src/app/(dashboard)/cartorio-virtual/page.tsx');
    expect(cvPageSrc).toContain('obterResumoAuxiliarVisaoGeralCartorioVirtual');
    expect(cvPageSrc).not.toContain('listarLotesImpressaoCartorioVirtual');
    expect(cvPageSrc).not.toContain('listarAnotacoesCartorioVirtual');
  });

  it('garante carregamento sob demanda (next/dynamic) nas telas gigantes otimizadas e redução de PerformanceSrvsqlClient', () => {
    const perfSrc = readRepoFile('src/components/operacoes/PerformanceSrvsqlClient.tsx');
    expect(perfSrc).toContain("import dynamic from 'next/dynamic'");
    expect(perfSrc).toContain('SrvsqlSqlBloqueiosTab');
    expect(perfSrc).toContain('SrvsqlServicosTab');
    expect(perfSrc).toContain('SrvsqlIncidentesTab');
    expect(perfSrc).toContain('SrvsqlColetaAcessoTab');
    expect(perfSrc.split(/\r?\n/).length).toBeLessThan(2000);

    const prodPageSrc = readRepoFile('src/app/(dashboard)/bi/produtividade/page.tsx');
    expect(prodPageSrc).toContain('import dynamic from "next/dynamic"');
    expect(prodPageSrc).toContain('ProdutividadeEquipePanel');
    expect(prodPageSrc).toContain('buildProdutividadeQueryUrl');
    expect(prodPageSrc).toContain('hasTenantData');

    const cvClientSrc = readRepoFile(
      'src/components/cartorio-virtual/VisaoGeralDinamicaClient.tsx',
    );
    expect(cvClientSrc).toContain('import dynamic from "next/dynamic"');
    expect(cvClientSrc).toContain('CardSelecaoLotePedidos');
    expect(cvClientSrc).toContain('pedidosPaginados');
  });
});
