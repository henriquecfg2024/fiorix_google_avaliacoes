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
import { montarMatrizReal, normalizarRegistro } from '@/lib/bi/produtividade-helpers';
import {
  cleanServiceName,
  sortRecordsList,
  type SenhaRecord,
} from '@/lib/espera/espera-client-helpers';
import { gerarHtmlComprovanteIndividualA4 } from '@/lib/holerites/comprovante-impressao-html';
import type { HoleriteArmazenadoRHItem } from '@/app/actions/holerites';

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
    expect(prodPageSrc).toContain('ProdutividadeVisaoGeralSection');
    expect(prodPageSrc).toContain('ProdutividadeServicosSection');
    expect(prodPageSrc).toContain('buildProdutividadeQueryUrl');
    expect(prodPageSrc).toContain('hasTenantData');
    expect(prodPageSrc.split(/\r?\n/).length).toBeLessThan(2000);

    const esperaClientSrc = readRepoFile('src/components/espera/GestaoEsperaClient.tsx');
    expect(esperaClientSrc).toContain("import dynamic from 'next/dynamic'");
    expect(esperaClientSrc).toContain('EsperaAoVivoTab');
    expect(esperaClientSrc).toContain('EsperaPicoTab');
    expect(esperaClientSrc).toContain('EsperaAgentesTab');
    expect(esperaClientSrc.split(/\r?\n/).length).toBeLessThan(2000);

    const holeriteSrc = readRepoFile('src/components/rh/HoleriteUploader.tsx');
    expect(holeriteSrc).toContain('import dynamic from "next/dynamic"');
    expect(holeriteSrc).toContain('HoleriteFaltantesTab');
    expect(holeriteSrc).toContain('HoleriteChecklistCltTab');
    expect(holeriteSrc).toContain('HoleriteModaisSecundarios');
    expect(holeriteSrc.split(/\r?\n/).length).toBeLessThan(2000);

    const cvClientSrc = readRepoFile(
      'src/components/cartorio-virtual/VisaoGeralDinamicaClient.tsx',
    );
    expect(cvClientSrc).toContain('import dynamic from "next/dynamic"');
    expect(cvClientSrc).toContain('CardSelecaoLotePedidos');
    expect(cvClientSrc).toContain('pedidosPaginados');
  });

  it('valida helpers puros extraídos na Parte 2 (Produtividade, Espera e Comprovante A4 de Holerite)', () => {
    const digital = normalizarRegistro(
      {
        DATA: '2026-12-14',
        HORA: '10:30',
        HORA_NUM: 10,
        DIA_SEMANA: 'Segunda-feira',
        PEDIDO: '#640861',
        NOME: 'eProtocolo',
        TIPO: 'TÍTULO',
        QUANTIDADE: 2,
      },
      0,
    );
    const presencial = normalizarRegistro(
      {
        DATA: '2026-12-14',
        HORA: '10:45',
        HORA_NUM: 10,
        DIA_SEMANA: 'Segunda-feira',
        PEDIDO: '640862',
        NOME: 'Balcão Maria',
        TIPO: 'CERTIDÃO',
        QUANTIDADE: 1,
      },
      1,
    );
    expect(digital.canal).toBe('Digital ONR');
    expect(digital.numero).toBe('640861');
    expect(presencial.canal).toBe('Presencial');
    expect(presencial.tipo).toBe('CERTIDÃO');

    const { matrizHeatmapAtiva, entradasForaDoMapa } = montarMatrizReal([digital, presencial]);
    expect(entradasForaDoMapa).toBe(0);
    expect(matrizHeatmapAtiva.Seg[10].count).toBe(3);
    expect(matrizHeatmapAtiva.Seg[10].level).toBe(4);

    expect(cleanServiceName('Certidões Prontas')).toBe('RETIRADA DE CERTIDÃO');
    expect(cleanServiceName('Protocolo')).toBe('PROTOCOLO DE TÍTULOS');

    const baseRecord: Omit<SenhaRecord, 'id' | 'senha' | 'tempoEsperaMin'> = {
      servico: 'PROTOCOLO DE TÍTULOS',
      fila: 'PROTOCOLO DE TÍTULOS',
      emissao: '09:00',
      chamada: '09:10',
      guiche: '01',
      atendente: 'Ana',
      situacao: 'Finalizado',
    };
    const lista: SenhaRecord[] = [
      { ...baseRecord, id: '1', senha: 'A1', tempoEsperaMin: 25 },
      { ...baseRecord, id: '2', senha: 'A2', tempoEsperaMin: 5 },
      { ...baseRecord, id: '3', senha: 'A3', tempoEsperaMin: 12 },
    ];
    expect(sortRecordsList(lista, 'tempoEsperaMin', 'asc').map((r) => r.tempoEsperaMin)).toEqual([
      5, 12, 25,
    ]);
    expect(sortRecordsList(lista, 'tempoEsperaMin', 'desc').map((r) => r.tempoEsperaMin)).toEqual([
      25, 12, 5,
    ]);

    const itemHolerite: HoleriteArmazenadoRHItem = {
      id: 'hol-1',
      usuarioId: 'usr-1',
      registroGestor: 42,
      colaborador: 'João <script>alert(1)</script> & Silva',
      setor: 'Registro',
      cargo: 'Escrevente',
      cpfMascarado: '***.123.456-**',
      temCpfCadastrado: true,
      mes: 11,
      ano: 2026,
      mesAno: '11/2026',
      competenciaTitulo: 'Novembro/2026',
      tipoFolha: 'MENSAL',
      prazoLegalCltIso: '2026-12-07',
      prazoLegalCltBr: '07/12/2026',
      entregueNoPrazoClt: true,
      diasAtrasoClt: 0,
      dataUpload: '04/12/2026 10:00',
      uploadedBy: 'RH Master',
      visualizacoes: 1,
      acessosTitular: 1,
      inspecoesRh: 0,
      primeiraVisualizacaoBr: '05/12/2026 09:00',
      cienciaConfirmadaEmBr: '05/12/2026 09:05',
      cienciaIp: '10.0.0.10',
      cienciaComprovanteHash: 'ciencia-sha256-xyz',
      status: 'Ciente',
      arquivoNome: '12345678900_11-2026.pdf',
      hash: 'pdf-sha256-abc123',
    };
    const html = gerarHtmlComprovanteIndividualA4(itemHolerite);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; Silva');
    expect(html).toContain('pdf-sha256-abc123');
    expect(html).toContain('ciencia-sha256-xyz');
  });
});
