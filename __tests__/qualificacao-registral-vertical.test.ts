import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROUTE_ACCESS_INVENTORY } from '@/lib/access/route-access-inventory';
import {
  qualificacaoContraditorioWebriInput,
  qualificacaoDocumentoOcrInput,
  qualificacaoDossieInput,
  qualificacaoFilaInput,
} from '@/lib/documental/contracts';
import {
  OFFICIAL_INFRA_MEMORIAL_ENTRIES,
  SERVERS_TOPOLOGY_7RI,
} from '@/lib/memorial-infraestrutura/catalog';
import { NAV_CATALOG_GROUPS } from '@/lib/nav-permissions/catalog';
import type { QualificacaoDossieDTO } from '@/lib/qualificacao-registral/connector-bridge';
import {
  mapearCaminhoSiplanParaConnector,
  mapearMatriculaLv2ParaConnector,
} from '@/lib/qualificacao-registral/document-viewer-bridge';
import { sortFilaQualificacao } from '@/lib/qualificacao-registral/fila-sort';
import {
  extrairExtratoContraditorio,
  parseParticipantesAto,
} from '@/lib/qualificacao-registral/partes-extrato-parser';
import {
  corrigirNumeroAtoNoTextoSiplania,
  detectarConteudoDeOutraPrenotacao,
  formatAtoMetadata,
  isTemplateIncompletoSiplania,
  montarMinutaConsolidadaAtos,
  parseAtoRichText,
  resolverNomeAtoSrei,
  resolverSequenciaAtosComWebri,
} from '@/lib/qualificacao-registral/ato-rtf-parser';
import {
  descreverOutrosAtosEditorWebri,
  normalizarContraditorioWebri,
} from '@/lib/qualificacao-registral/webri-contraditorio-normalizer';
import {
  agregarProdutividadeEscrevente,
  resolverJanelaProdutividadeBrt,
} from '@/lib/qualificacao-registral/produtividade-escrevente-engine';
import {
  TIPO_ANOTACAO_META,
  classificarAbaOperacional,
  montarTextoNotaDevolutivaLimpa,
  normalizarChecklist,
  normalizarExigencias,
  podeDesistirConferenciaDossie,
  podeEstornarConferidoDossie,
  podeEstornarDecisaoDossie,
  podeEstornarExigenciasDossie,
  statusCanonicoMeta,
  statusSeloCorClasses,
} from '@/lib/qualificacao-registral/dossie-workspace';
import {
  atualizarStatusReexameItem,
  avaliarResumoReexame,
  filtrarExigenciasPendentesReexame,
  formatarEventoReexameParaTrilha,
} from '@/lib/qualificacao-registral/reexame-engine';
import {
  gerarDocxMinutaQualificacao,
  gerarDocxNotaDevolutiva,
} from '@/lib/qualificacao-registral/generate-qualificacao-docx';
import {
  MODELOS_NOTA_SEED_7RI,
  avaliarVigenciaEfetivaModelo,
  converterModeloParaExigencia,
  importarAlertasParaExigencias,
  inferirFatorExigencia,
} from '@/lib/qualificacao-registral/modelos-nota-engine';
import {
  CORPUS_CANONICO_7RI,
  TIPO_NORMA_LABELS,
  combinarRankingRrf,
  formatarVectorSqlLiteral,
  inferirEsferaPorTipoNorma,
  mapearStatusRadarParaIa,
  particionarTextoEmDispositivos,
  validarCitacoesClosedBook,
  validarUrlOficialSegura,
} from '@/lib/qualificacao-registral/fiorix-ia-corpus';
import { filterNavigationByRole } from '@/lib/navigation/permissions';
import {
  agregarDevolucoesPorFator,
  agregarProdutividadeQualificadores,
  canAcessarPainelOficial,
  classificarUrgenciaPrazo,
  gerarCsvCorreicaoCgjSp,
  ordenarFilaGatePrioritaria,
  type PainelOficialDossieItemDTO,
} from '@/lib/qualificacao-registral/painel-oficial-engine';
import {
  avaliarProntidaoProducao,
  canGerenciarOutorgasRegistrais,
  podePapelRegistralAprovarWebri,
} from '@/lib/qualificacao-registral/outorgas-engine';
import {
  PRE_ANALISE_MOTOR_VERSAO,
  classificarFiltroPreQualificacao,
  classificarOnusAtivoMatricula,
  corresponderTransmitenteComTitular,
  ehExameSecaoAApenasDiligenciaInterna,
  ehExameSecaoFApenasGravameRealQuitacao,
  executarPreAnaliseTituloMatricula,
  perguntaExameIndicaAverbacaoConcreta,
  formatarResumoParecerParaTrilha,
  isPreQualificacaoDesatualizada,
  mesclarChecklistSugerido,
  mesclarExigenciasSemDuplicar,
  normalizarCorExameIa,
  normalizarNomeSemPreposicoes,
  normalizarSqlDigitos,
  parsePercentualNumerico,
  parseValorMonetarioBr,
  preQualificacaoVereditoMeta,
  resolverVereditoEfetivoFila,
  resumirPreAnaliseParaFila,
  rgsCoincidem,
  formatarSeloFontesLidas,
  selecionarCandidatosTriagemLote,
  validarCnpjMatematico,
  validarCpfMatematico,
  vincularModeloBiblioteca7Ri,
} from '@/lib/qualificacao-registral/pre-analise-engine';
import { planejarAtosDoProtocolo7Ri } from '@/lib/qualificacao-registral/redator-atos-engine';
import { avaliarProntidaoValidacaoFinal } from '@/lib/qualificacao-registral/validacao-rapida-engine';
import {
  calcularPainelAssertividade,
  classificarConcordanciaItem,
} from '@/lib/qualificacao-registral/assertividade-engine';

describe('Mesa de Qualificação Registral — Fatia Vertical', () => {
  it('valida os 3 contratos de job read-only no documental', () => {
    const connectorId = 'conn-7ri-01';
    expect(
      qualificacaoFilaInput.safeParse({
        connectorId,
        type: 'qualificacao_fila',
        query: JSON.stringify({ limit: 30 }),
      }).success,
    ).toBe(true);
    expect(
      qualificacaoDossieInput.safeParse({
        connectorId,
        type: 'qualificacao_dossie',
        query: JSON.stringify({ recepcaoProcessoId: 10 }),
      }).success,
    ).toBe(true);
    expect(
      qualificacaoDocumentoOcrInput.safeParse({
        connectorId,
        type: 'qualificacao_documento_ocr',
        query: JSON.stringify({ recepcaoDocumentoId: 20, paginaInicial: 1, limitePaginas: 10 }),
      }).success,
    ).toBe(true);
    expect(
      qualificacaoContraditorioWebriInput.safeParse({
        connectorId,
        type: 'qualificacao_contraditorio_webri',
        query: JSON.stringify({ numeroProtocolo: '654142', matriculas: ['266433'] }),
      }).success,
    ).toBe(true);
  });

  it('registra página e 3 APIs no inventário de rotas e no catálogo sem liberar RH/VISITANTE', () => {
    for (const key of [
      'app/(dashboard)/qualificacao-registral/page.tsx',
      'app/(dashboard)/qualificacao-registral/modelos-nota/page.tsx',
      'app/(dashboard)/qualificacao-registral/base-ia/page.tsx',
      'app/(dashboard)/qualificacao-registral/painel-oficial/page.tsx',
      'app/api/qualificacao-registral/fila/route.ts',
      'app/api/qualificacao-registral/dossie/route.ts',
      'app/api/qualificacao-registral/contraditorio-webri/route.ts',
      'app/api/qualificacao-registral/documento-ocr/route.ts',
      'app/api/qualificacao-registral/dossie-fiorix/route.ts',
      'app/api/qualificacao-registral/anotacoes/route.ts',
      'app/api/qualificacao-registral/gate/route.ts',
      'app/api/qualificacao-registral/exportar-docx/route.ts',
      'app/api/qualificacao-registral/modelos-nota/route.ts',
      'app/api/qualificacao-registral/assistente-ia/route.ts',
      'app/api/qualificacao-registral/painel-oficial/route.ts',
      'app/api/qualificacao-registral/painel-oficial/export-csv/route.ts',
      'app/api/qualificacao-registral/outorgas/route.ts',
      'app/api/qualificacao-registral/pre-analise/route.ts',
    ]) {
      expect(ROUTE_ACCESS_INVENTORY[key]).toBeDefined();
    }

    const cvGroup = NAV_CATALOG_GROUPS.find((g) => g.id === 'cartorioVirtual');
    expect(cvGroup?.label).toBe('CERTIDÕES');
    expect(cvGroup?.items.some((i) => i.id === 'qualificacao_registral_mesa')).toBe(false);

    const qrGroup = NAV_CATALOG_GROUPS.find((g) => g.id === 'qualificacaoRegistral');
    expect(qrGroup?.label).toBe('QUALIFICAÇÃO REGISTRAL');
    const item = qrGroup?.items.find((i) => i.id === 'qualificacao_registral_mesa');
    expect(item?.label).toBe('Assistente Registral');
    expect(item?.href).toBe('/qualificacao-registral');
    expect(item?.structuralRoles).not.toContain('RH');
    expect(item?.structuralRoles).not.toContain('VISITANTE');

    const modelosItem = qrGroup?.items.find((i) => i.id === 'qualificacao_modelos_nota');
    expect(modelosItem?.label).toBe('Modelos de Nota');
    expect(modelosItem?.href).toBe('/qualificacao-registral/modelos-nota');
    expect(modelosItem?.structuralRoles).not.toContain('RH');
    expect(modelosItem?.structuralRoles).not.toContain('VISITANTE');

    const baseIaItem = qrGroup?.items.find((i) => i.id === 'qualificacao_base_ia');
    expect(baseIaItem?.label).toBe('Base Jurídica IA');
    expect(baseIaItem?.href).toBe('/qualificacao-registral/base-ia');
    expect(baseIaItem?.structuralRoles).not.toContain('RH');
    expect(baseIaItem?.structuralRoles).not.toContain('VISITANTE');

    const painelItem = qrGroup?.items.find((i) => i.id === 'qualificacao_painel_oficial');
    expect(painelItem?.label).toBe('Painel do Oficial');
    expect(painelItem?.href).toBe('/qualificacao-registral/painel-oficial');
    expect(painelItem?.structuralRoles).toEqual(['MASTER', 'ADMIN', 'SUBSTITUTO']);
    expect(painelItem?.structuralRoles).not.toContain('RH');
    expect(painelItem?.structuralRoles).not.toContain('VISITANTE');
    expect(painelItem?.structuralRoles).not.toContain('USER');
    expect(painelItem?.structuralRoles).not.toContain('COLABORADOR');
    expect(painelItem?.structuralRoles).not.toContain('FINANCEIRO');

    const colabGroups = filterNavigationByRole('COLABORADOR');
    expect(
      colabGroups.qualificacaoRegistral?.items.some(
        (i) => i.href === '/qualificacao-registral/painel-oficial',
      ),
    ).toBe(false);
    for (const role of ['SUBSTITUTO', 'ADMIN', 'MASTER']) {
      const roleGroups = filterNavigationByRole(role);
      expect(
        roleGroups.qualificacaoRegistral?.items.some(
          (i) => i.href === '/qualificacao-registral/painel-oficial',
        ),
      ).toBe(true);
    }
  });

  it('mapeia caminhos do SiplanIA e matrículas LV2 com proteção contra path traversal', () => {
    expect(
      mapearCaminhoSiplanParaConnector(
        '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\00654000\\654165\\003-certidao-matricula-casamento_Jose_e_Liduina.pdf',
      ),
    ).toMatchObject({
      rootId: 'titulos_visualiza',
      relativePath: '00654000\\654165\\003-certidao-matricula-casamento_Jose_e_Liduina.pdf',
      kind: 'pdf',
    });

    expect(
      mapearCaminhoSiplanParaConnector(
        '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\00654000\\654165\\scan.tif',
      ),
    ).toMatchObject({ rootId: 'titulos_visualiza', kind: 'ken_tif' });

    expect(
      mapearCaminhoSiplanParaConnector(
        '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\00654000\\654165\\foto.jpeg',
      ),
    ).toMatchObject({ rootId: 'titulos_visualiza', kind: 'image' });

    expect(
      mapearCaminhoSiplanParaConnector(
        'K:\\IMAGENS\\Titulos_Online\\AC\\AC001\\titulo.pdf',
      ),
    ).toMatchObject({
      rootId: 'titulos_online',
      relativePath: 'AC\\AC001\\titulo.pdf',
      kind: 'pdf',
    });

    expect(
      mapearCaminhoSiplanParaConnector(
        '\\\\srvfiles\\SIPLAN\\SiplanIA\\ArmazenamentoDocumentos\\00000000\\2\\001.pdf',
      ),
    ).toBeNull();

    expect(
      mapearCaminhoSiplanParaConnector(
        '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\..\\..\\secret.pdf',
      ),
    ).toBeNull();

    expect(mapearMatriculaLv2ParaConnector('266433')).toMatchObject({
      rootId: 'livro2',
      relativePath: '00266000\\00266433.KEN',
      fileName: '00266433.KEN',
      kind: 'ken_tif',
      bloco: '00266000',
    });

    expect(mapearMatriculaLv2ParaConnector('')).toBeNull();
    expect(mapearMatriculaLv2ParaConnector('0')).toBeNull();
    expect(mapearMatriculaLv2ParaConnector('abc')).toBeNull();
  });

  it('ordena a fila pelas 5 colunas clicáveis mantendo valores vazios sempre ao final', () => {
    const sample = [
      {
        id: 1,
        numeroProtocoloExterno: '654140',
        protocoloLocal: null,
        roboStatus: 'concluido',
        roboAtualizadoEm: '2026-12-21T13:23:00Z',
        matriculas: ['50481'],
        naturezaDescricao: 'Cancelamento de garantias',
        dataLimiteValidade: '2027-01-25',
        dataLimiteTemPendencia: false,
      },
      {
        id: 2,
        numeroProtocoloExterno: '654165',
        protocoloLocal: null,
        roboStatus: null,
        roboAtualizadoEm: null,
        matriculas: [],
        naturezaDescricao: null,
        dataLimiteValidade: null,
        dataLimiteTemPendencia: false,
      },
      {
        id: 3,
        numeroProtocoloExterno: '654142',
        protocoloLocal: null,
        roboStatus: 'em_andamento',
        roboAtualizadoEm: '2026-12-21T13:34:00Z',
        matriculas: ['266433'],
        naturezaDescricao: 'Venda e Compra Simples',
        dataLimiteValidade: '2027-01-15',
        dataLimiteTemPendencia: true,
      },
    ];

    expect(
      sortFilaQualificacao(sample, { key: 'protocolo', dir: 'desc' }).map((i) => i.id),
    ).toEqual([2, 3, 1]);
    expect(
      sortFilaQualificacao(sample, { key: 'protocolo', dir: 'asc' }).map((i) => i.id),
    ).toEqual([1, 3, 2]);

    expect(
      sortFilaQualificacao(sample, { key: 'status', dir: 'asc' }).map((i) => i.id),
    ).toEqual([1, 3, 2]);
    expect(
      sortFilaQualificacao(sample, { key: 'status', dir: 'desc' }).map((i) => i.id),
    ).toEqual([2, 3, 1]);

    expect(
      sortFilaQualificacao(sample, { key: 'matricula', dir: 'asc' }).map((i) => i.id),
    ).toEqual([1, 3, 2]);
    expect(
      sortFilaQualificacao(sample, { key: 'matricula', dir: 'desc' }).map((i) => i.id),
    ).toEqual([3, 1, 2]);

    expect(
      sortFilaQualificacao(sample, { key: 'natureza', dir: 'asc' }).map((i) => i.id),
    ).toEqual([1, 3, 2]);
    expect(
      sortFilaQualificacao(sample, { key: 'natureza', dir: 'desc' }).map((i) => i.id),
    ).toEqual([3, 1, 2]);

    expect(
      sortFilaQualificacao(sample, { key: 'prazo', dir: 'asc' }).map((i) => i.id),
    ).toEqual([3, 1, 2]);
    expect(
      sortFilaQualificacao(sample, { key: 'prazo', dir: 'desc' }).map((i) => i.id),
    ).toEqual([1, 3, 2]);
  });

  it('extrai partes do ato, tipos de participação e imóveis de resumo_escritura_json e ato_processo', () => {
    const resumo = {
      NegocioJuridicoPrincipal: 'Venda e Compra',
      NegociosJuridicosPrincipais: [
        { Nome: 'Venda e Compra', CodigoAtoSrei: '2.01.01.001', NomeAtoSrei: 'Compra e venda' },
      ],
      TabelionatoOrgaoOrigem: '12º Tabelião de Notas de SP',
      DataLavratura: '04/12/2026',
      ValorNegocio: 'R$ 500.000,00',
      InformacoesTitulo: { Livro: '4064', FolhaInicial: '265', FolhaFinal: '269' },
      Vendedores: [
        {
          Nome: 'CBR 222 EMPREENDIMENTOS IMOBILIÁRIOS LTDA',
          PapelPessoa: 'Outorgante',
          PapelWebRI: 'transmitente',
          Documentos: [{ Tipo: 'CNPJ', Numero: '58338945000106' }],
        },
      ],
      Compradores: [
        {
          Nome: 'GIOVANNA DI LORENZO NEPOMUCENO',
          PapelPessoa: 'Outorgado',
          PapelWebRI: 'adquirente',
          EstadoCivilWebRI: 'solteira',
          Documentos: [
            { Tipo: 'RG', Numero: '382700405' },
            { Tipo: 'CPF', Numero: '40879980885' },
          ],
        },
      ],
      Intervenientes: [
        {
          Nome: 'Norberto Luiz Mantovani Di Nardo',
          PapelPessoa: 'Declarante',
          PapelWebRI: '',
          Documentos: [{ Tipo: 'OAB', Numero: '368005' }],
        },
      ],
      Imoveis: [
        {
          Matricula: '131082',
          NumerContribuinte: '02807900011',
          ValorImovel: 'R$ 500.000,00',
          Endereco: 'Rua Teste, 100',
        },
      ],
    };

    const atos = [
      {
        id: 1,
        tipoAto: 'Registro',
        sequencia: 'R.05',
        participantes: JSON.stringify([
          {
            TipoParticipacao: 'Credor',
            Nome: 'Caixa Econômica Federal',
            Documentos: [{ Tipo: 'CNPJ', Numero: '00360305000104' }],
          },
          {
            TipoParticipacao: 'Outorgado',
            Nome: 'GIOVANNA DI LORENZO NEPOMUCENO',
            PercentualTransacao: 100,
            Documentos: [{ Tipo: 'CPF', Numero: '40879980885' }],
          },
        ]),
      },
    ];

    const parsed = extrairExtratoContraditorio(resumo, atos);
    expect(parsed.negocioPrincipal).toBe('Venda e Compra');
    expect(parsed.livroFolha).toBe('Livro 4064 · fls. 265–269');
    expect(parsed.imoveis[0]).toMatchObject({
      matricula: '131082',
      contribuinteSql: '02807900011',
    });
    // 3 do resumo + 1 nova (Caixa) do ato, com Giovanna enriquecida sem duplicar
    expect(parsed.partes).toHaveLength(4);
    expect(parsed.partes[0]).toMatchObject({
      tipoParticipacao: 'Transmitente',
      polo: 'transmitente',
      documentoNumero: '58338945000106',
    });
    expect(parsed.partes[1]).toMatchObject({
      tipoParticipacao: 'Adquirente',
      polo: 'adquirente',
      percentual: '100%',
      atoReferencia: 'R.05',
    });
    expect(parsed.partes[2]).toMatchObject({
      tipoParticipacao: 'Declarante',
      polo: 'interveniente',
    });
    expect(parsed.partes[3]).toMatchObject({
      nome: 'Caixa Econômica Federal',
      tipoParticipacao: 'Credor',
      origem: 'ato_processo',
    });

    expect(parseParticipantesAto('{json-invalido')).toEqual([]);
    expect(extrairExtratoContraditorio(null).partes).toEqual([]);
  });

  it('decodifica RTF real do SiplanIA (acentos, negrito, placeholders e tabela de custas) sem vazar markup', () => {
    const sampleRtf = [
      '{\\rtf1\\ansi\\ansicpg1252\\deff3\\adeflang1025',
      '{\\fonttbl{\\f0\\froman Times New Roman;}{\\f1\\fswiss Arial;}}',
      '{\\colortbl;\\red0\\green0\\blue255;}',
      '{\\stylesheet{\\s0 Normal;}{\\*\\cs15\\snext15 ListLabel 1;}}',
      '\\pard\\plain{\\f5\\b R 03, em (\\{registro_data_extenso\\}) -}{\\f5  (PRENOTA\\u199\\\'c7\\u195\\\'c3O n\\u176\\\'b0 654143 de 21/12/2026).}\\par',
      '\\pard\\plain{Pelo instrumento particular, com for\\u231\\\'e7a de escritura p\\u250\\\'fablica, autorizou o }{\\b\\ul cancelamento da aliena\\u231\\\'e7\\u227\\\'e3o fiduci\\u225\\\'e1ria}{ e do im\\u243\\\'f3vel (Aguardando Registro).}\\par',
      '\\trowd\\intbl{\\b Emolumentos:}\\cell{\\b Total:}\\cell\\row',
      '\\trowd\\intbl{\\u8195\\\'20 R$ 2.686,76}\\cell{R$ 3.450,00}\\cell\\row',
      '}',
    ].join('\n');

    const parsed = parseAtoRichText(sampleRtf);
    expect(parsed.isRtf).toBe(true);
    expect(parsed.plainText).not.toMatch(/\\rtf1|fonttbl|ListLabel|stylesheet/);
    expect(parsed.plainText).toContain('PRENOTAÇÃO n° 654143');
    expect(parsed.plainText).toContain('força de escritura pública');
    expect(parsed.plainText).toContain('alienação fiduciária');
    expect(parsed.plainText).toContain('imóvel');
    expect(parsed.placeholders).toContain('{registro_data_extenso}');
    expect(parsed.placeholders).toContain('(Aguardando Registro)');

    const tableBlock = parsed.blocks.find((b) => b.type === 'table');
    expect(tableBlock).toBeDefined();
    if (tableBlock && tableBlock.type === 'table') {
      expect(tableBlock.rows[0]).toEqual(['Emolumentos:', 'Total:']);
      expect(tableBlock.rows[1]).toEqual(['R$ 2.686,76', 'R$ 3.450,00']);
    }

    const rMeta = formatAtoMetadata({
      id: 2555,
      tipoAto: 'Registro',
      sequencia: '4',
      livro: '268434',
      ultimaVersaoOrigem: 'ia',
    });
    expect(rMeta).toMatchObject({
      codigoAto: 'R.04',
      tipoRotulo: 'Registro',
      matriculaNumero: '268434',
      matriculaFormatada: '268.434',
      livroRotulo: 'Livro 2 — Registro Geral',
      origemRotulo: 'Minuta gerada por IA',
      statusAssentamento: 'PRÉVIA / NÃO ASSENTADA',
    });

    const avMeta = formatAtoMetadata({
      id: 2556,
      tipoAto: 'Averbação',
      sequencia: '6',
      livro: '156269',
    });
    expect(avMeta).toMatchObject({
      codigoAto: 'Av.06',
      tipoRotulo: 'Averbação',
      matriculaNumero: '156269',
      matriculaFormatada: '156.269',
    });
  });

  it('gera .docx OOXML válidos (minuta e nota) sem vazar anotações internas e valida migration WORM/RLS', () => {
    expect(classificarAbaOperacional('EM_QUALIFICACAO')).toBe('sem_qualificacao');
    expect(classificarAbaOperacional('HOMOLOGADO_PARA_WEBRI')).toBe('aptos');
    expect(classificarAbaOperacional('DEVOLVIDO_NOTA')).toBe('exigencias');
    expect(classificarAbaOperacional(null)).toBe('sem_qualificacao');

    const checklist = normalizarChecklist([{ codigo: 'titulo_integridade', status: 'OK', observacao: 'ok' }]);
    expect(checklist).toHaveLength(7);
    expect(checklist.find((i) => i.codigo === 'titulo_integridade')?.status).toBe('OK');

    const textoNota = montarTextoNotaDevolutivaLimpa({
      numeroProtocolo: '654141',
      matriculas: ['6223'],
      naturezaTitulo: 'Escritura',
      exigencias: [
        {
          id: 'ex-1',
          fator: 'CONTINUIDADE',
          titulo: 'Apresentar certidão de casamento atualizada',
          descricao: 'Necessária para averbação prévia de estado civil.',
          baseLegal: 'LRP art. 195',
          conferirVigencia: true,
        },
      ],
    });
    expect(textoNota).toContain('[CONTINUIDADE]');
    expect(textoNota).toContain('conferir vigência normativa atual');

    const minutaDocx = gerarDocxMinutaQualificacao({
      tenantNome: '7º RI-SP',
      numeroProtocolo: '654141',
      matriculas: ['6223'],
      codigoAto: 'R.04',
      tipoAto: 'Registro',
      statusGateLabel: 'MINUTA / AGUARDANDO_QUALIFICADOR',
      hashSha256Conteudo: 'abc123',
      emitidoEm: new Date('2026-12-21T15:00:00Z'),
      textoOuRtf: 'Pelo presente instrumento, fica registrado o ato.',
    });
    expect(minutaDocx[0]).toBe(0x50); // P
    expect(minutaDocx[1]).toBe(0x4b); // K
    const minutaStr = new TextDecoder().decode(minutaDocx);
    expect(minutaStr).toContain('[MINUTA / AGUARDANDO_QUALIFICADOR]');
    expect(minutaStr).toContain('fica registrado o ato');
    expect(minutaStr).not.toContain('BLOCO INTERNO');

    const notaDocx = gerarDocxNotaDevolutiva({
      tenantNome: '7º RI-SP',
      numeroProtocolo: '654141',
      matriculas: ['6223'],
      exigencias: [
        {
          id: 'ex-1',
          fator: 'CONTINUIDADE',
          titulo: 'Certidão atualizada',
          descricao: 'Apresentar certidão.',
          baseLegal: 'LRP art. 195',
          conferirVigencia: true,
        },
      ],
      hashSha256Conteudo: 'def456',
      emitidoEm: new Date('2026-12-21T15:00:00Z'),
    });
    expect(notaDocx[0]).toBe(0x50);
    expect(notaDocx[1]).toBe(0x4b);
    const notaStr = new TextDecoder().decode(notaDocx);
    expect(notaStr).toContain('NOTA DEVOLUTIVA');
    expect(notaStr).toContain('Certidão atualizada');

    const migPath = path.join(
      process.cwd(),
      'supabase/migrations/20261221160000_create_fiorix_qualificacao_registral_dossies.sql',
    );
    const migSql = fs.readFileSync(migPath, 'utf8');
    const migSqlCode = migSql
      .split(/\r?\n/)
      .map((l) => l.replace(/--.*$/, ''))
      .join('\n');
    expect(migSqlCode).toContain('REVOKE ALL ON TABLE public.fiorix_qualificacao_dossies FROM PUBLIC, anon, authenticated;');
    expect(migSqlCode).toContain('ENABLE ROW LEVEL SECURITY;');
    expect(migSqlCode).not.toMatch(/FORCE\s+ROW\s+LEVEL\s+SECURITY/i);
    expect(migSqlCode).toContain('BEFORE UPDATE OR DELETE ON public.fiorix_qualificacao_anotacoes');
  });

  it('MesaQualificacaoClient mantém tema claro/escuro e bloqueia escrita em .KEN', () => {
    const clientPath = path.join(
      process.cwd(),
      'src/components/qualificacao-registral/MesaQualificacaoClient.tsx',
    );
    const src = fs.readFileSync(clientPath, 'utf8');
    expect(src).not.toMatch(/(?<!dark:)bg-\[#0B1020\]/);
    expect(src).toContain('dark:bg-[#0B1020]');
    expect(src).toContain('.KEN protegido · Somente leitura');
    expect(src).toContain('[PRÉVIA / NÃO ASSENTADA]');
    expect(src).not.toMatch(/<header[\s>]/i);
    expect(src).not.toMatch(/<nav[\s>]/i);
    expect(src).toContain('Na fila do robô');
    expect(src).toContain('Ocultar Certidões');
    expect(src).toContain('Carregar mais antigos');
    expect(src).toContain('Imagem .KEN');
    expect(src).toContain('Original');
    expect(src).toContain('construirUrlIframePdf');
    expect(src).toContain('aria-sort');
    expect(src).toContain('handleSortColumn');
    expect(src).toContain('Partes do Ato');
    expect(src).toContain('grid-cols-2');
    expect(src).toContain('painel3');
    expect(src).toContain('parseAtoRichText');
    expect(src).toContain('formatAtoMetadata');
    expect(src).toContain('Copiar texto');
    expect(src).toContain('/api/qualificacao-registral/contraditorio-webri');
    expect(src).toContain('Revalidar WebRI');
    expect(src).toContain('/api/qualificacao-registral/modelos-nota');
    expect(src).toContain('importarAlertasParaExigencias');

    const modelosClientPath = path.join(
      process.cwd(),
      'src/components/qualificacao-registral/ModelosNotaClient.tsx',
    );
    const modelosClientSrc = fs.readFileSync(modelosClientPath, 'utf8');
    expect(modelosClientSrc).not.toMatch(/<header[\s>]/i);
    expect(modelosClientSrc).not.toMatch(/<nav[\s>]/i);

    expect(src).toContain('roboFalha');
    expect(src).toContain('formatarResumoFalhaRobo');

    // Memorial dos Servidores atualizado na mesma entrega (AGENTS.md)
    expect(
      OFFICIAL_INFRA_MEMORIAL_ENTRIES.some(
        (e) => e.id === 'imp-2026-12-21-srvsiplania-diagnostico-erro-robo-v2649',
      ),
    ).toBe(true);
    expect(
      OFFICIAL_INFRA_MEMORIAL_ENTRIES.some(
        (e) => e.id === 'imp-2026-12-21-srvsiplania-cpf-titulares-matriculajson-v2650',
      ),
    ).toBe(true);
    const srvFiles = SERVERS_TOPOLOGY_7RI.find((s) => s.key === 'SRVFILES');
    expect(srvFiles?.engines).toMatch(/v2\.6\.\d+/);
  });

  it('Biblioteca de Modelos de Nota: trava de vigência, importação 1-clique com deduplicação e RLS da migração', () => {
    expect(MODELOS_NOTA_SEED_7RI).toHaveLength(12);

    const normaBase = {
      id: 'n-1',
      identificacao: 'PROVIMENTO 224/2026',
      titulo: 'Constrijud',
      status: 'VIGENTE',
      hashConteudo: 'hash-v1',
      fonteUrl: 'https://exemplo.gov.br',
    };
    expect(
      avaliarVigenciaEfetivaModelo({
        ativo: true,
        statusCuradoria: 'VIGENTE',
        normaHashValidado: 'hash-v1',
        normaRadar: normaBase,
      }).vigenciaEfetiva,
    ).toBe('VIGENTE');

    expect(
      avaliarVigenciaEfetivaModelo({
        ativo: true,
        statusCuradoria: 'VIGENTE',
        normaHashValidado: 'hash-v1',
        normaRadar: { ...normaBase, status: 'REVOGADA' },
      }).vigenciaEfetiva,
    ).toBe('REVISAO_NORMATIVA');

    expect(
      avaliarVigenciaEfetivaModelo({
        ativo: true,
        statusCuradoria: 'VIGENTE',
        normaHashValidado: 'hash-v1',
        normaRadar: { ...normaBase, hashConteudo: 'hash-v2' },
      }).vigenciaEfetiva,
    ).toBe('REVISAO_NORMATIVA');

    const exConvertida = converterModeloParaExigencia({
      id: 'm1',
      codigo: 'DISP-001',
      fator: 'DISPONIBILIDADE',
      titulo: 'Teste',
      descricao: 'Desc',
      baseLegal: 'LRP art. 186',
      conferirVigencia: false,
      normaRadarId: 'n-1',
      normaHashValidado: 'hash-v1',
      normaRadar: { ...normaBase, status: 'REVOGADA' },
      statusCuradoria: 'VIGENTE',
      vigenciaEfetiva: 'REVISAO_NORMATIVA',
      motivoRevisaoNormativa: 'Revogada',
      curadoPorNome: 'Curador',
      curadoEm: null,
      vezesUsada: 0,
      ativo: true,
      createdAt: '',
      updatedAt: '',
    });
    expect(exConvertida.conferirVigencia).toBe(true);

    expect(inferirFatorExigencia('Guia de ITBI ausente')).toBe('FISCAL_TRIBUTARIO');
    expect(inferirFatorExigencia('Procuração sem poderes específicos')).toBe(
      'QUALIFICACAO_REPRESENTACAO',
    );
    expect(inferirFatorExigencia('Divergência de SQL e área do imóvel')).toBe('ESPECIALIDADE');

    const dossieFake = {
      processo: { id: 1 } as never,
      documentos: [],
      matriculas: [],
      contraditorios: [],
      exameMaisRecente: {
        id: 10,
        naturezaNome: 'Compra e Venda',
        statusGeral: 'PENDENTE',
        resumoTexto: null,
        geradoNotaDevolutiva: false,
        geradoNotaRegistro: false,
        totalPerguntas: 2,
        perguntasCorretas: 0,
        perguntasIncorretas: 1,
        perguntasAtencao: 1,
        resumoDesatualizado: false,
        resumoGeradoEm: null,
        perguntas: [
          {
            id: 1,
            ordem: 1,
            perguntaTitulo: 'Guia de ITBI quitada?',
            perguntaTexto: null,
            perguntaObrigatoria: true,
            cor: 'vermelho',
            respostaIa: 'Guia não localizada nos anexos.',
            documentoEncontrado: '001.pdf',
            paginaEncontrado: 3,
            trechoDocumento: null,
            gerarAverbacao: false,
          },
          {
            id: 2,
            ordem: 2,
            perguntaTitulo: 'Estado civil confere?',
            perguntaTexto: null,
            perguntaObrigatoria: true,
            cor: 'verde',
            respostaIa: 'OK',
            documentoEncontrado: null,
            paginaEncontrado: null,
            trechoDocumento: null,
            gerarAverbacao: false,
          },
        ],
      },
      pendencias: [
        {
          id: 5,
          arquivoOrigem: 'titulo.pdf',
          tipo: 'Falta CPF do cônjuge',
          descricao: 'Informar CPF regular do cônjuge.',
          status: 'ABERTA',
          documentoPessoa: null,
          criadoEm: null,
          atualizadoEm: null,
        },
        {
          id: 6,
          arquivoOrigem: 'titulo.pdf',
          tipo: 'Resolvida',
          descricao: 'Já sanada.',
          status: 'RESOLVIDA',
          documentoPessoa: null,
          criadoEm: null,
          atualizadoEm: null,
        },
      ],
      atos: [],
      vvrResultados: [],
      avisosDegradacao: [],
    };

    const webriFake = {
      webriOk: true,
      consultadoEm: '2026-12-21T19:00:00.000Z',
      duracaoMs: 42,
      semaforo: 'VERMELHO' as const,
      protocoloConsultado: 654142,
      siplaniaRoboAtualizadoEm: null,
      matriculasConsultadas: [266433],
      protocoloAtual: null,
      matriculas: [],
      concorrentes: [],
      alertas: [
        {
          nivel: 'CRITICO' as const,
          codigo: 'CONCORRENTE_ANTERIOR_PRIORITARIO',
          titulo: 'Protocolo anterior #653832 em aberto na Mat. 266433',
          detalhe: 'Precedência legal (LRP arts. 186 e 191).',
          matricula: 266433,
          protocolo: 653832,
        },
        {
          nivel: 'ATENCAO' as const,
          codigo: 'SEM_MATRICULA_LV2',
          titulo: 'Ignorar na nota',
          detalhe: 'Operacional',
        },
      ],
      avisosDegradacao: [],
    };

    const imp1 = importarAlertasParaExigencias({
      dossie: dossieFake,
      contraditorioWebri: webriFake,
      existentes: [],
    });
    expect(imp1.novasExigencias).toHaveLength(3);
    expect(imp1.porOrigem).toEqual({ webri: 1, exameIa: 1, pendencias: 1 });
    expect(imp1.novasExigencias.map((e) => e.fator)).toEqual([
      'DISPONIBILIDADE',
      'FISCAL_TRIBUTARIO',
      'QUALIFICACAO_REPRESENTACAO',
    ]);

    const imp2 = importarAlertasParaExigencias({
      dossie: dossieFake,
      contraditorioWebri: webriFake,
      existentes: imp1.novasExigencias,
    });
    expect(imp2.novasExigencias).toHaveLength(0);
    expect(imp2.totalIgnoradasDuplicadas).toBe(3);

    const migModPath = path.join(
      process.cwd(),
      'supabase/migrations/20261221170000_create_fiorix_qualificacao_modelos_nota.sql',
    );
    const migModCode = fs
      .readFileSync(migModPath, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.replace(/--.*$/, ''))
      .join('\n');
    expect(migModCode).toContain(
      'REVOKE ALL ON TABLE public.fiorix_qualificacao_modelos_nota FROM PUBLIC, anon, authenticated;',
    );
    expect(migModCode).toContain('ENABLE ROW LEVEL SECURITY;');
    expect(migModCode).not.toMatch(/FORCE\s+ROW\s+LEVEL\s+SECURITY/i);
  });

  it('Base Vetorial fiorix_ia: corpus canônico, RRF, validação Closed-Book e migração pgvector', () => {
    expect(CORPUS_CANONICO_7RI.length).toBeGreaterThanOrEqual(10);
    const idents = CORPUS_CANONICO_7RI.map((n) => n.identificacao).join(' | ');
    expect(idents).toContain('6.015/1973');
    expect(idents).toContain('8.935/1994');
    expect(idents).toContain('10.406/2002');
    expect(idents).toContain('NSCGJ-SP');
    expect(idents).toContain('149/2023');
    expect(idents).toContain('224/2026');
    expect(idents).toContain('ITNs ONR 001 a 004');
    expect(idents).toContain('LC 214/2025');
    expect(idents).toContain('11.331/2002');

    expect(mapearStatusRadarParaIa('VALIDADO')).toBe('VIGENTE');
    expect(mapearStatusRadarParaIa('REVOGADA')).toBe('REVOGADO');
    expect(mapearStatusRadarParaIa('SUSPENSA')).toBe('SUSPENSO');
    expect(mapearStatusRadarParaIa('A_VALIDAR')).toBe('A_VALIDAR');

    expect(formatarVectorSqlLiteral([0.1, 0.2], 768)).toBeNull();
    expect(formatarVectorSqlLiteral(new Array(768).fill(0.01), 768)?.startsWith('[0.010000,')).toBe(
      true,
    );

    const rrf = combinarRankingRrf({
      ftsIds: ['a', 'b', 'c'],
      vectorIds: ['b', 'd', 'a'],
      k: 60,
    });
    expect(rrf.get('b')!).toBeGreaterThan(rrf.get('c')!);
    expect(rrf.get('a')!).toBeGreaterThan(rrf.get('d')!);

    const validados = validarCitacoesClosedBook(
      ['real-1', 'alucinacao-999'],
      [
        {
          id: 'real-1',
          normaId: 'n1',
          identificacao: 'LRP',
          tituloNorma: 'LRP',
          tipoNorma: 'LEI_FEDERAL',
          status: 'VIGENTE',
          codigoDispositivo: 'Art. 195',
          caminhoHierarquico: null,
          textoIntegral: 'Texto',
          resumoPratico: null,
          urlOficial: null,
          score: 0.9,
        },
      ],
    );
    expect(validados.map((v) => v.id)).toEqual(['real-1']);

    const baseIaClientPath = path.join(
      process.cwd(),
      'src/components/qualificacao-registral/BaseJuridicaIaClient.tsx',
    );
    const baseIaClientSrc = fs.readFileSync(baseIaClientPath, 'utf8');
    expect(baseIaClientSrc).not.toMatch(/<header[\s>]/i);
    expect(baseIaClientSrc).not.toMatch(/<nav[\s>]/i);

    const migIaPath = path.join(
      process.cwd(),
      'supabase/migrations/20261221180000_create_fiorix_ia_pgvector_engine.sql',
    );
    const migIaCode = fs
      .readFileSync(migIaPath, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.replace(/--.*$/, ''))
      .join('\n');
    expect(migIaCode).toContain('CREATE SCHEMA IF NOT EXISTS fiorix_ia;');
    expect(migIaCode).toContain('extensions.vector(768)');
    expect(migIaCode).toContain('USING hnsw');
    expect(migIaCode).toContain('REVOKE ALL ON TABLE fiorix_ia.ia_norma FROM PUBLIC, anon, authenticated;');
    expect(migIaCode).toContain('ENABLE ROW LEVEL SECURITY;');
    expect(migIaCode).not.toMatch(/FORCE\s+ROW\s+LEVEL\s+SECURITY/i);
  });

  it('Painel do Oficial & Correição CGJ-SP: urgência, priorização, fatores, CSV anti-Formula Injection e RBAC', () => {
    const now = new Date('2026-12-21T15:00:00.000Z');
    expect(classificarUrgenciaPrazo('2026-12-19T12:00:00.000Z', now).nivel).toBe('VENCIDO');
    expect(classificarUrgenciaPrazo('2026-12-21T12:00:00.000Z', now)).toMatchObject({
      nivel: 'URGENTE_3D',
      diasRestantes: 0,
      label: 'Vence hoje',
    });
    expect(classificarUrgenciaPrazo('2026-12-23T12:00:00.000Z', now).nivel).toBe('URGENTE_3D');
    expect(classificarUrgenciaPrazo('2026-12-26T12:00:00.000Z', now).nivel).toBe('ATENCAO_7D');
    expect(classificarUrgenciaPrazo('2027-01-05T12:00:00.000Z', now).nivel).toBe('NO_PRAZO');
    expect(classificarUrgenciaPrazo(null, now).nivel).toBe('SEM_PRAZO');

    const baseItem = (
      overrides: Partial<PainelOficialDossieItemDTO>,
    ): PainelOficialDossieItemDTO => ({
      id: 'd-1',
      recepcaoProcessoId: 100,
      numeroProtocolo: '654001',
      matriculas: ['266433'],
      naturezaTitulo: 'Escritura',
      dataLimiteValidade: null,
      urgencia: classificarUrgenciaPrazo(overrides.dataLimiteValidade ?? null, now),
      statusCanonico: 'EM_QUALIFICACAO',
      qualificadorAtualNome: 'Ana Escrevente',
      iniciadoEm: '2026-12-20T12:00:00.000Z',
      ultimaAtividadeEm: '2026-12-21T12:00:00.000Z',
      contraditorioAoVivoConfirmado: false,
      contraditorioConfirmadoPorNome: null,
      contraditorioConfirmadoEm: null,
      gateDecisao: null,
      gateUsuarioNome: null,
      gatePapelRegistral: null,
      gateHashMinutaAprovada: null,
      gateJustificativa: null,
      gateDecididoEm: null,
      minutaHashSha256: 'hash-minuta-abc123',
      notaDevolutivaHashSha256: null,
      qtdExigencias: 0,
      fatoresExigencia: [],
      checklistOk: 5,
      checklistTotal: 7,
      checklistImpeditivos: 0,
      qtdEventosWorm: 3,
      qtdExportacoesDocx: 1,
      ultimaExportacaoHash: 'hash-docx-xyz789',
      ultimaExportacaoNome: 'minuta.docx',
      ultimaExportacaoEm: '2026-12-21T13:00:00.000Z',
      ...overrides,
    });

    const ordenados = ordenarFilaGatePrioritaria([
      baseItem({ id: 'hom', statusCanonico: 'HOMOLOGADO_PARA_WEBRI', dataLimiteValidade: '2026-12-20T00:00:00Z' }),
      baseItem({ id: 'em-sem', statusCanonico: 'EM_QUALIFICACAO', dataLimiteValidade: null }),
      baseItem({ id: 'em-prazo', statusCanonico: 'EM_QUALIFICACAO', dataLimiteValidade: '2026-12-24T00:00:00Z' }),
      baseItem({ id: 'bloq-tarde', statusCanonico: 'BLOQUEADO_AGUARDANDO_QUALIFICADOR', dataLimiteValidade: '2026-12-29T00:00:00Z' }),
      baseItem({ id: 'bloq-cedo', statusCanonico: 'BLOQUEADO_AGUARDANDO_QUALIFICADOR', dataLimiteValidade: '2026-12-22T00:00:00Z' }),
    ]);
    expect(ordenados.map((x) => x.id)).toEqual([
      'bloq-cedo',
      'bloq-tarde',
      'em-prazo',
      'em-sem',
      'hom',
    ]);

    const fatores = agregarDevolucoesPorFator([
      'CONTINUIDADE',
      'CONTINUIDADE',
      'FISCAL_TRIBUTARIO',
      'ESPECIALIDADE',
    ]);
    expect(fatores).toHaveLength(6);
    expect(fatores[0]).toMatchObject({ fator: 'CONTINUIDADE', quantidade: 2, percentual: 50 });

    const prod = agregarProdutividadeQualificadores(
      [
        baseItem({ id: '1', qualificadorAtualNome: 'Ana', statusCanonico: 'HOMOLOGADO_PARA_WEBRI' }),
        baseItem({ id: '2', qualificadorAtualNome: 'Ana', statusCanonico: 'EM_QUALIFICACAO' }),
        baseItem({ id: '3', qualificadorAtualNome: 'Bruno', statusCanonico: 'DEVOLVIDO_NOTA' }),
      ],
      new Map([
        ['Ana', 7],
        ['Bruno', 2],
      ]),
    );
    expect(prod[0]).toMatchObject({
      qualificadorNome: 'Ana',
      totalDossies: 2,
      emAndamento: 1,
      homologados: 1,
      devolvidos: 0,
      eventosWorm: 7,
    });

    const csv = gerarCsvCorreicaoCgjSp([
      baseItem({
        numeroProtocolo: '=CMD|\' /C calc\'!A0',
        naturezaTitulo: '+1+1',
        qualificadorAtualNome: '-2+3',
        contraditorioConfirmadoPorNome: '@SUM(A1)',
        gateHashMinutaAprovada: 'sha256-aprovado',
      }),
    ]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain(';');
    expect(csv).toContain(`"'=CMD|' /C calc'!A0"`);
    expect(csv).toContain(`"'+1+1"`);
    expect(csv).toContain(`"'-2+3"`);
    expect(csv).toContain(`"'@SUM(A1)"`);
    expect(csv).toContain('hash-minuta-abc123');
    expect(csv).toContain('hash-docx-xyz789');

    expect(canAcessarPainelOficial({ papelSistema: 'MASTER', canHomologarGate: false })).toBe(true);
    expect(canAcessarPainelOficial({ papelSistema: 'ADMIN', canHomologarGate: false })).toBe(true);
    expect(canAcessarPainelOficial({ papelSistema: 'SUBSTITUTO', canHomologarGate: false })).toBe(true);
    expect(canAcessarPainelOficial({ papelSistema: 'COLABORADOR', canHomologarGate: true })).toBe(true);
    expect(canAcessarPainelOficial({ papelSistema: 'COLABORADOR', canHomologarGate: false })).toBe(false);
    expect(canAcessarPainelOficial({ papelSistema: 'USER', canHomologarGate: false })).toBe(false);
    expect(canAcessarPainelOficial({ papelSistema: 'RH', canHomologarGate: false })).toBe(false);
    expect(canAcessarPainelOficial({ papelSistema: 'VISITANTE', canHomologarGate: false })).toBe(false);

    const painelClientPath = path.join(
      process.cwd(),
      'src/components/qualificacao-registral/PainelOficialClient.tsx',
    );
    const painelClientSrc = fs.readFileSync(painelClientPath, 'utf8');
    expect(painelClientSrc).not.toMatch(/<header[\s>]/i);
    expect(painelClientSrc).not.toMatch(/<nav[\s>]/i);
    expect(painelClientSrc).toContain('dark:');
    expect(painelClientSrc).toContain('/qualificacao-registral?recepcaoProcessoId=');
    expect(painelClientSrc).toContain('/api/qualificacao-registral/painel-oficial/export-csv');

    // Textos visíveis substituem jargão "Gate" por linguagem clara ("Aprovação")
    expect(statusCanonicoMeta('BLOQUEADO_AGUARDANDO_QUALIFICADOR').shortLabel).toBe(
      'Aguard. aprovação',
    );
    expect(painelClientSrc).toContain('Fila de Aprovação');
    expect(painelClientSrc).toContain('Em Análise');
    expect(painelClientSrc).toContain("label: 'Andamentos'");
    expect(painelClientSrc).toContain('Histórico de Ações');
    expect(painelClientSrc).toContain(
      'Pronto para Correição da CGJ-SP · Histórico Protegido contra Alterações',
    );
    expect(painelClientSrc).not.toContain('Fila do Gate');
    expect(painelClientSrc).not.toContain('Gate Nominal');
    expect(painelClientSrc).not.toContain('WORM');
    expect(painelClientSrc).not.toContain('Formula Injection');
    expect(painelClientSrc).not.toContain('fiorix_qualificacao_anotacoes');

    const mesaClientSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/qualificacao-registral/MesaQualificacaoClient.tsx'),
      'utf8',
    );
    expect(mesaClientSrc).toContain('Atos/Aprovação');
    expect(mesaClientSrc).toContain('Aprovação Humana Obrigatória');
    expect(mesaClientSrc).toContain('Decisão de Aprovação Final');
    expect(mesaClientSrc).toContain('canHomologarGate');
    expect(mesaClientSrc).not.toContain('WORM append-only');
    expect(mesaClientSrc).toContain('Histórico protegido');

    const csvHeader = csv.split(/\r?\n/)[0] ?? '';
    expect(csvHeader).toContain('Decisão de Aprovação');
    expect(csvHeader).toContain('Responsável pela Aprovação');
    expect(csvHeader).toContain('Data da Aprovação (ISO)');
    expect(csvHeader).toContain('Registros de Auditoria');
    expect(csvHeader).not.toMatch(/gate/i);
    expect(csvHeader).not.toMatch(/worm/i);
  });

  it('Passo 6 — Outorgas nominais e checklist de prontidão em produção', () => {
    expect(podePapelRegistralAprovarWebri('OFICIAL', true)).toBe(true);
    expect(podePapelRegistralAprovarWebri('OFICIAL_SUBSTITUTO', true)).toBe(true);
    expect(podePapelRegistralAprovarWebri('ESCREVENTE_AUTORIZADO', true)).toBe(true);
    expect(podePapelRegistralAprovarWebri('CONFERENTE', true)).toBe(false);
    expect(podePapelRegistralAprovarWebri('OFICIAL', false)).toBe(false);

    expect(canGerenciarOutorgasRegistrais({ papelSistema: 'MASTER' })).toBe(true);
    expect(canGerenciarOutorgasRegistrais({ papelSistema: 'ADMIN' })).toBe(true);
    expect(canGerenciarOutorgasRegistrais({ papelSistema: 'SUBSTITUTO' })).toBe(true);
    expect(
      canGerenciarOutorgasRegistrais({
        papelSistema: 'COLABORADOR',
        papelRegistral: 'OFICIAL_SUBSTITUTO',
      }),
    ).toBe(true);
    expect(
      canGerenciarOutorgasRegistrais({
        papelSistema: 'COLABORADOR',
        papelRegistral: 'ESCREVENTE_AUTORIZADO',
      }),
    ).toBe(false);
    expect(canGerenciarOutorgasRegistrais({ papelSistema: 'RH' })).toBe(false);
    expect(canGerenciarOutorgasRegistrais({ papelSistema: 'VISITANTE' })).toBe(false);

    const inicial = avaliarProntidaoProducao({
      outorgasAprovadores: 0,
      modelosNotaAtivos: 12,
      normasRadarCount: 4,
      iaNormasCount: 10,
      iaChunksTotal: 23,
      iaChunksComVetor: 0,
      iaProvedorConfigurado: null,
      dossiesTotal: 1,
      dossiesComContraditorioConfirmado: 0,
      dossiesFinalizados: 0,
    });
    expect(inicial.concluidos).toBe(1);
    expect(inicial.percentualProntidao).toBe(25);
    expect(inicial.marcos.find((m) => m.codigo === 'outorgas')?.status).toBe('PENDENTE');
    expect(inicial.marcos.find((m) => m.codigo === 'base_ia')?.status).toBe('ATENCAO');
    expect(inicial.marcos.find((m) => m.codigo === 'ciclo_real')?.status).toBe('ATENCAO');

    const pronto = avaliarProntidaoProducao({
      outorgasAprovadores: 3,
      modelosNotaAtivos: 12,
      normasRadarCount: 4,
      iaNormasCount: 10,
      iaChunksTotal: 23,
      iaChunksComVetor: 23,
      iaProvedorConfigurado: 'GEMINI',
      dossiesTotal: 2,
      dossiesComContraditorioConfirmado: 1,
      dossiesFinalizados: 1,
    });
    expect(pronto.concluidos).toBe(4);
    expect(pronto.percentualProntidao).toBe(100);

    const painelClientSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/qualificacao-registral/PainelOficialClient.tsx'),
      'utf8',
    );
    expect(painelClientSrc).toContain("label: 'Equipe Autorizada'");
    expect(painelClientSrc).toContain('/api/qualificacao-registral/outorgas');
    expect(painelClientSrc).not.toMatch(/<header[\s>]/i);
    expect(painelClientSrc).not.toMatch(/<nav[\s>]/i);
    expect(painelClientSrc).not.toContain('WORM');
    expect(painelClientSrc).not.toContain('Gate Nominal');
    expect(painelClientSrc).toContain('Etapas de Ativação do Sistema');
    expect(painelClientSrc).not.toContain('Prontidão em Produção');
  });

  it('Passo 7 — Pré-qualificação Título × Matrícula (continuidade, disponibilidade, atos e deduplicação)', () => {
    const makeDossie = (overrides?: {
      titulares?: Array<{
        nome: string | null;
        documento: string | null;
        tipoDocumento: string | null;
        percentual: string | null;
        dataAtualizacao: string | null;
      }>;
      transmitenteNome?: string;
      transmitenteCpf?: string;
      ultimoSeq?: number;
    }) => ({
      processo: {
        id: 777,
        webriIdentificador: null,
        protocoloLocal: 655001,
        numeroProtocoloExterno: '655001',
        naturezaDescricao: 'Compra e Venda',
        roboStatus: 'concluido',
        roboAtualizadoEm: '2026-12-21T15:00:00Z',
        dataBaseProtocolo: '2026-12-21',
        dataLimiteValidade: '2027-01-20',
        dataLimiteTemPendencia: false,
        encerradoEm: null,
        temResumoEscritura: true,
        matriculas: ['266433'],
        resumoEscrituraJson: {
          NegocioJuridicoPrincipal: 'Compra e Venda',
          Vendedores: [
            {
              Nome: overrides?.transmitenteNome ?? 'João da Silva',
              PapelPessoa: 'Outorgante',
              PapelWebRI: 'transmitente',
              EstadoCivilWebRI: 'solteiro',
              Documentos: [
                { Tipo: 'CPF', Numero: overrides?.transmitenteCpf ?? '123.456.789-09' },
              ],
            },
          ],
          Compradores: [
            {
              Nome: 'Maria Oliveira',
              PapelPessoa: 'Outorgado',
              PapelWebRI: 'adquirente',
              EstadoCivilWebRI: 'solteira',
              Documentos: [{ Tipo: 'CPF', Numero: '987.654.321-00' }],
            },
          ],
        },
        verificacoesRoboJson: null,
        resumoEscrituraExtraidoEm: '2026-12-21T15:00:00Z',
      },
      documentos: [],
      matriculas: [
        {
          numeroMatricula: '266433',
          matriculaId: 1,
          ordem: 1,
          origem: 'LV2',
          ultimoAtoSequencia: overrides?.ultimoSeq ?? 5,
          ultimoAtoNumeroTipo: 'R.05',
          totalAtos: 5,
          ultimoAtoSequenciaWebri: overrides?.ultimoSeq ?? 5,
          dataConsultaWebri: '2026-12-21T15:00:00Z',
          titulares: overrides?.titulares ?? [
            {
              nome: 'João da Silva',
              documento: '12345678909',
              tipoDocumento: 'CPF',
              percentual: '100%',
              dataAtualizacao: null,
            },
          ],
          indisponibilidadesAtivas: [],
          indisponibilidadesBaixadas: [],
          filiacoes: [],
        },
      ],
      contraditorios: [],
      exameMaisRecente: null,
      pendencias: [],
      atos: [
        {
          id: 1,
          tipoAto: 'Registro',
          livro: '266433',
          sequencia: '1',
          origemRegistro: null,
          sreiAtoCatalogoId: null,
          dataRegistro: null,
          registradoEm: null,
          custas: null,
          notaRegistroTexto: null,
          ultimaVersaoTexto: null,
          ultimaVersaoOrigem: null,
          ultimaVersaoEm: null,
        },
      ],
      vvrResultados: [],
      avisosDegradacao: [],
    });

    const webriVerde = {
      webriOk: true,
      consultadoEm: '2026-12-21T15:00:00Z',
      duracaoMs: 40,
      semaforo: 'VERDE' as const,
      protocoloConsultado: 655001,
      siplaniaRoboAtualizadoEm: null,
      matriculasConsultadas: [266433],
      protocoloAtual: null,
      matriculas: [
        {
          matricula: 266433,
          complemento: null,
          cnm: null,
          situacao: 1,
          temContrLivro: false,
          bloqueioAtivo: false,
          dataBloqueio: null,
          dataBloqueioImovel: null,
          dataCancelIndisponibilidade: null,
          encerrada: false,
          livroEncerradoData: null,
          ultimoSeqAtoWebri: 5,
          ultimoCompleAtoWebri: null,
          ultimaDataAtoWebri: null,
          ultimaDataDigitacaoWebri: null,
          ultimoSeqAtoSiplania: 5,
          novoAtoAposSiplania: false,
        },
      ],
      concorrentes: [],
      alertas: [],
      avisosDegradacao: [],
    };

    // 1) Cenário limpo -> APTO_PARA_REVISAO e próxima sequência R.06
    const okRes = executarPreAnaliseTituloMatricula({
      dossie: makeDossie(),
      contraditorioWebri: webriVerde,
    });
    expect(okRes.veredito).toBe('APTO_PARA_REVISAO');
    expect(okRes.atosSugeridos[0]?.codigoPrevisto).toBe('R.06');

    // 2) Transmitente não encontrado -> CRITICO CONTINUIDADE
    const contRes = executarPreAnaliseTituloMatricula({
      dossie: makeDossie({ transmitenteNome: 'Carlos Inexistente', transmitenteCpf: '529.982.247-25' }),
      contraditorioWebri: webriVerde,
    });
    expect(contRes.veredito).toBe('EXIGENCIAS_DETECTADAS');
    expect(
      contRes.divergencias.some((d) => d.severidade === 'CRITICO' && d.fator === 'CONTINUIDADE'),
    ).toBe(true);

    // 3) Mesmo nome com CPF diferente -> CRITICO ESPECIALIDADE
    const espRes = executarPreAnaliseTituloMatricula({
      dossie: makeDossie({ transmitenteNome: 'João da Silva', transmitenteCpf: '555.666.777-88' }),
      contraditorioWebri: webriVerde,
    });
    expect(
      espRes.divergencias.some((d) => d.severidade === 'CRITICO' && d.fator === 'ESPECIALIDADE'),
    ).toBe(true);

    // 4) Concorrente anterior prioritário -> BLOQUEIO_PRIORIDADE_OU_ONUS
    const bloqRes = executarPreAnaliseTituloMatricula({
      dossie: makeDossie(),
      contraditorioWebri: {
        ...webriVerde,
        semaforo: 'VERMELHO',
        concorrentes: [
          {
            matricula: 266433,
            protocolo: 650000,
            numPrenotacao: null,
            protocoloEntidade: null,
            situacao: 'ABERTO',
            ativo: true,
            relacaoComAtual: 'ANTERIOR_PRIORITARIO',
            tipoPrenotacao: null,
            tipoPrenotacaoDesc: null,
            tipoEspecialBloqueio: false,
            dtRecep: null,
            dtPrenotacao: null,
            dtExpiraPrn: null,
            dtRetirada: null,
            dtDevolucao: null,
            dataUltimoRegistro: null,
            entrouAposRoboSiplania: false,
          },
        ],
      },
    });
    expect(bloqRes.veredito).toBe('BLOQUEIO_PRIORIDADE_OU_ONUS');

    // 5) Deduplicação e parecer sem jargões
    const merged1 = mesclarExigenciasSemDuplicar([], contRes.exigenciasSugeridas);
    expect(merged1.adicionadas).toBeGreaterThan(0);
    const merged2 = mesclarExigenciasSemDuplicar(merged1.merged, contRes.exigenciasSugeridas);
    expect(merged2.adicionadas).toBe(0);

    const parecer = formatarResumoParecerParaTrilha({
      ...okRes,
      modoAnalise: 'DETERMINISTICO',
      modoBuscaBaseIa: 'FTS_DETERMINISTICO',
      modeloLlm: 'deterministico-7ri',
      sinteseExecutiva: okRes.vereditoResumo,
      proximosPassos: [],
      fontesVerificadas: [],
      avisoVigencia: 'Conferir vigência.',
      duracaoMs: 12,
      geradoEm: '2026-12-21T15:00:00Z',
    });
    expect(parecer).not.toMatch(/worm|gate/i);

    const mesaSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/qualificacao-registral/MesaQualificacaoClient.tsx'),
      'utf8',
    );
    expect(mesaSrc).toContain('/api/qualificacao-registral/pre-analise');
    expect(mesaSrc).toContain('Analisar Título × Matrícula');
  });

  it('Passo 8 — Fluxo de Reexame (2ª Entrada): controle item a item, prazo LRP 205 e 2ª Nota Complementar', () => {
    const norm = normalizarExigencias([
      {
        id: 'ex-1',
        fator: 'FISCAL_TRIBUTARIO',
        titulo: 'Apresentar guia de ITBI quitada',
        descricao: 'Anexar guia e comprovante bancário.',
        baseLegal: 'LRP art. 289',
        conferirVigencia: true,
        statusReexame: 'ATENDIDA',
        observacaoReexame: 'SEGREDO_INTERNO_DO_ESCREVENTE_999',
        entradaOrigem: 1,
      },
      {
        id: 'ex-2',
        fator: 'CONTINUIDADE',
        titulo: 'Averbar certidão de casamento atualizada',
        descricao: 'Necessária para continuidade subjetiva.',
        baseLegal: 'LRP art. 195',
        conferirVigencia: true,
        statusReexame: 'PENDENTE',
      },
      {
        id: 'ex-3',
        fator: 'FORMALIDADE',
        titulo: 'Reconhecer firma no instrumento',
        descricao: 'Firma por semelhança.',
        baseLegal: 'LRP art. 221',
        conferirVigencia: true,
        statusReexame: 'DISPENSADA',
        observacaoReexame: 'Dispensa interna conferida',
      },
    ]);
    expect(norm[0]).toMatchObject({
      statusReexame: 'ATENDIDA',
      observacaoReexame: 'SEGREDO_INTERNO_DO_ESCREVENTE_999',
      entradaOrigem: 1,
    });

    const resumo = avaliarResumoReexame({
      statusCanonico: 'DEVOLVIDO_NOTA',
      exigencias: norm,
      dataLimiteValidade: '2027-01-20T00:00:00Z',
      contraditorioWebri: {
        webriOk: true,
        consultadoEm: '2026-12-21T15:00:00Z',
        duracaoMs: 30,
        semaforo: 'AMARELO',
        protocoloConsultado: 655001,
        siplaniaRoboAtualizadoEm: null,
        matriculasConsultadas: [266433],
        protocoloAtual: {
          protocolo: 655001,
          numPrenotacao: 655001,
          protocoloEntidade: null,
          situacao: 'RETIRADO_EM_EXIGENCIA',
          tipoPrenotacao: null,
          tipoPrenotacaoDesc: null,
          nuncaExpira: false,
          duvida: false,
          dtRecep: null,
          dtPrenotacao: null,
          dtExpiraPrn: '2027-01-10T00:00:00Z',
          dtExpiraReentrada: '2026-12-23T00:00:00Z',
          dataUltimaReentrada: '2026-12-21T12:00:00Z',
          dataLimitePermanenciaContraditorio: null,
          dtPrevisaoEntrega: null,
          dtRetirada: null,
          dtDevolucao: '2026-12-10T00:00:00Z',
          dtDevolucaoLimite: null,
          dtCancelamento: null,
          dtParalisacao: null,
          obsParalisacao: null,
          dtEnvioJudicial: null,
          dtCancelJudicial: null,
          dataUltimoRegistro: null,
          flagRetirada: true,
          flagRegParcial: false,
          flagCancelamento: false,
          flagCancelPedParte: false,
          flagExpiraPrn: false,
          deferido: false,
          aptoQualificacao: false,
          qtdTitulosLinhas: 1,
          qtdAtosTotal: 0,
          qtdAndamentoMax: 0,
          protocoloAnterior: null,
          protocoloPosterior: null,
        },
        matriculas: [],
        concorrentes: [],
        alertas: [],
        avisosDegradacao: [],
      },
      now: new Date('2026-12-21T15:00:00Z'),
    });
    expect(resumo.emReexame).toBe(true);
    expect(resumo.prazoLegalIso).toBe('2026-12-23T00:00:00Z');
    expect(resumo.urgenciaPrazo.nivel).toBe('URGENTE_3D');
    expect(resumo).toMatchObject({
      totalExigencias: 3,
      pendentes: 1,
      atendidas: 1,
      dispensadas: 1,
      todasSanadas: false,
      percentualSanado: 67,
    });

    const pendentes = filtrarExigenciasPendentesReexame(norm);
    expect(pendentes.map((e) => e.id)).toEqual(['ex-2']);

    const segundaNota = montarTextoNotaDevolutivaLimpa({
      numeroProtocolo: '655001',
      matriculas: ['266433'],
      exigencias: norm,
      modoReexame: true,
    });
    expect(segundaNota).toContain('NOTA DEVOLUTIVA COMPLEMENTAR (REEXAME)');
    expect(segundaNota).toContain('Averbar certidão de casamento atualizada');
    expect(segundaNota).not.toContain('Apresentar guia de ITBI quitada');
    expect(segundaNota).not.toContain('Reconhecer firma no instrumento');
    expect(segundaNota).not.toContain('SEGREDO_INTERNO_DO_ESCREVENTE_999');

    const atualizadas = atualizarStatusReexameItem(norm, 'ex-2', 'ATENDIDA', 'ok');
    expect(
      avaliarResumoReexame({ statusCanonico: 'EM_QUALIFICACAO', exigencias: atualizadas })
        .todasSanadas,
    ).toBe(true);

    const evento = formatarEventoReexameParaTrilha({ tipo: 'REENTRADA', resumo });
    expect(evento).not.toMatch(/worm|gate/i);

    const mesaSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/qualificacao-registral/MesaQualificacaoClient.tsx'),
      'utf8',
    );
    expect(mesaSrc).toContain('Registrar Reentrada (2ª Entrada)');
    expect(mesaSrc).toContain('Retomar para Aprovação Final');
  });

  it('Passo 9 — Memória Jurídica do 7º RI: particionamento, novos tipos e sanitização de URL', () => {
    expect(TIPO_NORMA_LABELS.COMUNICADO_CGJ_SP).toBe('Comunicado CGJ-SP');
    expect(TIPO_NORMA_LABELS.ENTENDIMENTO_7RI).toBe('Entendimento Interno 7º RI');
    expect(inferirEsferaPorTipoNorma('ENTENDIMENTO_7RI')).toBe('SERVENTIA');
    expect(inferirEsferaPorTipoNorma('COMUNICADO_CGJ_SP')).toBe('ESTADUAL_SP');
    expect(inferirEsferaPorTipoNorma('DECISAO_1VRP_CSM')).toBe('ESTADUAL_SP');

    expect(validarUrlOficialSegura('https://www.tjsp.jus.br/decisao')).toBe(
      'https://www.tjsp.jus.br/decisao',
    );
    expect(validarUrlOficialSegura('javascript:alert(1)')).toBeNull();
    expect(validarUrlOficialSegura('data:text/html,<script>x</script>')).toBeNull();
    expect(validarUrlOficialSegura('')).toBeNull();

    expect(particionarTextoEmDispositivos('')).toEqual([]);

    const articulado = particionarTextoEmDispositivos(
      [
        'Art. 1º Em títulos de compra e venda, observar a continuidade subjetiva.',
        '',
        'Art. 2º Divergências de estado civil exigem averbação prévia com certidão atualizada.',
      ].join('\n'),
    );
    expect(articulado).toHaveLength(2);
    expect(articulado[0].codigoDispositivo).toContain('Art. 1º');
    expect(articulado[1].codigoDispositivo).toContain('Art. 2º');

    const longo = particionarTextoEmDispositivos(
      'Parágrafo longo sobre qualificação registral e indisponibilidade. '.repeat(30),
      { maxCharsPorTrecho: 400 },
    );
    expect(longo.length).toBeGreaterThanOrEqual(2);
    expect(new Set(longo.map((c) => c.codigoDispositivo)).size).toBe(longo.length);

    const baseIaSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/qualificacao-registral/BaseJuridicaIaClient.tsx'),
      'utf8',
    );
    expect(baseIaSrc).toContain('Cadastrar Decisão / Entendimento');
    expect(baseIaSrc).toContain('cadastrar_memoria');
    expect(baseIaSrc).toContain('alterar_status');
    expect(baseIaSrc).not.toMatch(/<header[\s>]/i);
    expect(baseIaSrc).not.toMatch(/<nav[\s>]/i);
  });

  it('Desistência da conferência registral: regras, permissões, fila e preservação de histórico', () => {
    // Próprio responsável pode desistir nos status em aberto
    for (const status of [
      'EM_QUALIFICACAO',
      'PENDENTE_CONFERENCIA_VISUAL',
      'BLOQUEADO_AGUARDANDO_QUALIFICADOR',
    ] as const) {
      expect(
        podeDesistirConferenciaDossie({
          statusCanonico: status,
          qualificadorAtualId: 'user-1',
          usuarioAtualId: 'user-1',
          papelSistema: 'COLABORADOR',
          papelRegistral: 'SEM_OUTORGA',
        }),
      ).toEqual({
        permitido: true,
        motivoBloqueio: null,
        ehLiberacaoGerencial: false,
      });
    }

    // Outro colaborador comum é bloqueado
    const bloqueioTerceiro = podeDesistirConferenciaDossie({
      statusCanonico: 'EM_QUALIFICACAO',
      qualificadorAtualId: 'user-1',
      usuarioAtualId: 'user-2',
      papelSistema: 'COLABORADOR',
      papelRegistral: 'CONFERENTE',
    });
    expect(bloqueioTerceiro.permitido).toBe(false);
    expect(bloqueioTerceiro.ehLiberacaoGerencial).toBe(false);
    expect(bloqueioTerceiro.motivoBloqueio).toBeTruthy();

    // Perfis gerenciais e liderança registral podem liberar protocolo de terceiro
    for (const papelSistema of ['MASTER', 'ADMIN', 'SUBSTITUTO'] as const) {
      expect(
        podeDesistirConferenciaDossie({
          statusCanonico: 'EM_QUALIFICACAO',
          qualificadorAtualId: 'user-1',
          usuarioAtualId: 'user-admin',
          papelSistema,
          papelRegistral: 'SEM_OUTORGA',
        }),
      ).toEqual({
        permitido: true,
        motivoBloqueio: null,
        ehLiberacaoGerencial: true,
      });
    }
    for (const papelRegistral of ['OFICIAL', 'OFICIAL_SUBSTITUTO'] as const) {
      expect(
        podeDesistirConferenciaDossie({
          statusCanonico: 'EM_QUALIFICACAO',
          qualificadorAtualId: 'user-1',
          usuarioAtualId: 'user-oficial',
          papelSistema: 'COLABORADOR',
          papelRegistral,
        }),
      ).toEqual({
        permitido: true,
        motivoBloqueio: null,
        ehLiberacaoGerencial: true,
      });
    }

    // Bloqueado quando já liberado ou encerrado
    for (const status of [
      'AGUARDANDO_QUALIFICACAO',
      'HOMOLOGADO_PARA_WEBRI',
      'DEVOLVIDO_NOTA',
      'CONCLUIDO_WEBRI',
    ] as const) {
      expect(
        podeDesistirConferenciaDossie({
          statusCanonico: status,
          qualificadorAtualId: 'user-1',
          usuarioAtualId: 'user-1',
          papelSistema: 'MASTER',
          papelRegistral: 'OFICIAL',
        }).permitido,
      ).toBe(false);
    }

    expect(classificarAbaOperacional('AGUARDANDO_QUALIFICACAO')).toBe('sem_qualificacao');
    expect(statusCanonicoMeta('AGUARDANDO_QUALIFICACAO').shortLabel).toBe('Aguardando');
    expect(TIPO_ANOTACAO_META.DESISTENCIA.label).toBe('Desistência');

    // Ordenação da fila prioritária posiciona AGUARDANDO_QUALIFICACAO entre EM_QUALIFICACAO e DEVOLVIDO_NOTA
    const makeItem = (id: string, statusCanonico: 'EM_QUALIFICACAO' | 'AGUARDANDO_QUALIFICACAO' | 'DEVOLVIDO_NOTA') => ({
      id,
      recepcaoProcessoId: 1,
      numeroProtocolo: '654182',
      matriculas: ['13552'],
      naturezaTitulo: 'Compra e Venda',
      dataLimiteValidade: null,
      urgencia: { nivel: 'SEM_PRAZO' as const, diasRestantes: null, label: 'Sem prazo', badgeClass: '' },
      statusCanonico,
      qualificadorAtualNome: null,
      iniciadoEm: '2026-12-21T12:00:00Z',
      ultimaAtividadeEm: '2026-12-21T12:00:00Z',
      contraditorioAoVivoConfirmado: false,
      contraditorioConfirmadoPorNome: null,
      contraditorioConfirmadoEm: null,
      gateDecisao: null,
      gateUsuarioNome: null,
      gatePapelRegistral: null,
      gateHashMinutaAprovada: null,
      gateJustificativa: null,
      gateDecididoEm: null,
      minutaHashSha256: null,
      notaDevolutivaHashSha256: null,
      qtdExigencias: 0,
      fatoresExigencia: [],
      checklistOk: 0,
      checklistTotal: 7,
      checklistImpeditivos: 0,
      qtdEventosWorm: 1,
      qtdExportacoesDocx: 0,
      ultimaExportacaoHash: null,
      ultimaExportacaoNome: null,
      ultimaExportacaoEm: null,
    });
    const ordenado = ordenarFilaGatePrioritaria([
      makeItem('devolvido', 'DEVOLVIDO_NOTA'),
      makeItem('aguardando', 'AGUARDANDO_QUALIFICACAO'),
      makeItem('em', 'EM_QUALIFICACAO'),
    ]);
    expect(ordenado.map((i) => i.id)).toEqual(['em', 'aguardando', 'devolvido']);

    // Contrato de preservação de histórico na rota backend (jamais chama delete)
    const routeSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/qualificacao-registral/dossie-fiorix/route.ts'),
      'utf8',
    );
    expect(routeSrc).toContain('DESISTIR_CONFERENCIA');
    expect(routeSrc).toContain("tipoAnotacao: 'DESISTENCIA'");
    expect(routeSrc).not.toMatch(/\.delete\s*\(/);

    // Contrato de UI sem jargão WORM/Gate no modal de desistência
    const mesaSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/qualificacao-registral/MesaQualificacaoClient.tsx'),
      'utf8',
    );
    expect(mesaSrc).toContain('modal-desistencia-titulo');
    expect(mesaSrc).toContain('Desistir da conferência');
    expect(mesaSrc).toContain('Confirmar desistência');
    expect(mesaSrc).toContain('Assumir conferência');
    const modalSlice = mesaSrc.slice(mesaSrc.indexOf('modal-desistencia-titulo'));
    expect(modalSlice).not.toMatch(/\b(WORM|Gate|append-only)\b/i);
  });

  it('Estornar Conferido — valida RBAC, status permitidos e trilha de auditoria sem delete', () => {
    // Aprovador pode estornar próprio HOMOLOGADO_PARA_WEBRI ou CONCLUIDO_WEBRI
    for (const status of ['HOMOLOGADO_PARA_WEBRI', 'CONCLUIDO_WEBRI'] as const) {
      expect(
        podeEstornarConferidoDossie({
          statusCanonico: status,
          qualificadorAtualId: 'user-1',
          gateUsuarioId: 'user-1',
          usuarioAtualId: 'user-1',
          papelSistema: 'COLABORADOR',
          papelRegistral: 'AUXILIAR',
          canHomologarGate: false,
        }),
      ).toEqual({
        permitido: true,
        motivoBloqueio: null,
        ehEstornoGerencial: false,
      });
    }

    // Perfil gerencial / outorga pode estornar aprovação de outro usuário
    for (const overrides of [
      { papelSistema: 'MASTER', papelRegistral: 'AUXILIAR', canHomologarGate: false },
      { papelSistema: 'ADMIN', papelRegistral: 'AUXILIAR', canHomologarGate: false },
      { papelSistema: 'COLABORADOR', papelRegistral: 'OFICIAL_SUBSTITUTO', canHomologarGate: false },
      { papelSistema: 'COLABORADOR', papelRegistral: 'ESCREVENTE_AUTORIZADO', canHomologarGate: true },
    ]) {
      expect(
        podeEstornarConferidoDossie({
          statusCanonico: 'HOMOLOGADO_PARA_WEBRI',
          qualificadorAtualId: 'user-1',
          gateUsuarioId: 'user-1',
          usuarioAtualId: 'user-2',
          ...overrides,
        }),
      ).toEqual({
        permitido: true,
        motivoBloqueio: null,
        ehEstornoGerencial: true,
      });
    }

    // Usuário comum sem outorga não pode estornar aprovação de terceiro
    const bloqueioTerceiro = podeEstornarConferidoDossie({
      statusCanonico: 'HOMOLOGADO_PARA_WEBRI',
      qualificadorAtualId: 'user-1',
      gateUsuarioId: 'user-1',
      usuarioAtualId: 'user-2',
      papelSistema: 'COLABORADOR',
      papelRegistral: 'AUXILIAR',
      canHomologarGate: false,
    });
    expect(bloqueioTerceiro.permitido).toBe(false);
    expect(bloqueioTerceiro.ehEstornoGerencial).toBe(false);
    expect(bloqueioTerceiro.motivoBloqueio).toBeTruthy();

    // Status não conferidos são bloqueados mesmo para MASTER/OFICIAL
    for (const status of [
      'AGUARDANDO_QUALIFICACAO',
      'EM_QUALIFICACAO',
      'PENDENTE_CONFERENCIA_VISUAL',
      'BLOQUEADO_AGUARDANDO_QUALIFICADOR',
      'DEVOLVIDO_NOTA',
    ] as const) {
      expect(
        podeEstornarConferidoDossie({
          statusCanonico: status,
          qualificadorAtualId: 'user-1',
          gateUsuarioId: 'user-1',
          usuarioAtualId: 'user-1',
          papelSistema: 'MASTER',
          papelRegistral: 'OFICIAL',
          canHomologarGate: true,
        }).permitido,
      ).toBe(false);
    }

    expect(TIPO_ANOTACAO_META.ESTORNO.label).toBe('Estorno');

    const routeSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/qualificacao-registral/dossie-fiorix/route.ts'),
      'utf8',
    );
    expect(routeSrc).toContain('ESTORNAR_CONFERIDO');
    expect(routeSrc).toContain("tipoAnotacao: 'ESTORNO'");
    expect(routeSrc).not.toMatch(/\.delete\s*\(/);

    const mesaSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/qualificacao-registral/MesaQualificacaoClient.tsx'),
      'utf8',
    );
    expect(mesaSrc).toContain('modal-estorno-titulo');
    expect(mesaSrc).toContain('Confirmar estorno');
    expect(mesaSrc).toContain('Estornar Conferido');
  });

  it('Estornar Exigências (DEVOLVIDO_NOTA) — valida RBAC, status permitidos e trilha de auditoria sem delete', () => {
    // Responsável próprio pode estornar DEVOLVIDO_NOTA
    expect(
      podeEstornarExigenciasDossie({
        statusCanonico: 'DEVOLVIDO_NOTA',
        qualificadorAtualId: 'user-1',
        gateUsuarioId: null,
        usuarioAtualId: 'user-1',
        papelSistema: 'COLABORADOR',
        papelRegistral: 'AUXILIAR',
        canHomologarGate: false,
      }),
    ).toEqual({
      permitido: true,
      motivoBloqueio: null,
      ehEstornoGerencial: false,
    });

    // Perfil gerencial / outorga pode estornar exigências de outro usuário
    for (const overrides of [
      { papelSistema: 'MASTER', papelRegistral: 'AUXILIAR', canHomologarGate: false },
      { papelSistema: 'ADMIN', papelRegistral: 'AUXILIAR', canHomologarGate: false },
      { papelSistema: 'COLABORADOR', papelRegistral: 'OFICIAL_SUBSTITUTO', canHomologarGate: false },
      { papelSistema: 'COLABORADOR', papelRegistral: 'ESCREVENTE_AUTORIZADO', canHomologarGate: true },
    ]) {
      expect(
        podeEstornarExigenciasDossie({
          statusCanonico: 'DEVOLVIDO_NOTA',
          qualificadorAtualId: 'user-1',
          gateUsuarioId: 'user-1',
          usuarioAtualId: 'user-2',
          ...overrides,
        }),
      ).toEqual({
        permitido: true,
        motivoBloqueio: null,
        ehEstornoGerencial: true,
      });
    }

    // Terceiro sem outorga é bloqueado
    expect(
      podeEstornarExigenciasDossie({
        statusCanonico: 'DEVOLVIDO_NOTA',
        qualificadorAtualId: 'user-1',
        gateUsuarioId: 'user-1',
        usuarioAtualId: 'user-2',
        papelSistema: 'COLABORADOR',
        papelRegistral: 'AUXILIAR',
        canHomologarGate: false,
      }).permitido,
    ).toBe(false);

    // Status não devolvidos são bloqueados em podeEstornarExigenciasDossie
    for (const status of [
      'AGUARDANDO_QUALIFICACAO',
      'EM_QUALIFICACAO',
      'HOMOLOGADO_PARA_WEBRI',
      'CONCLUIDO_WEBRI',
    ] as const) {
      expect(
        podeEstornarExigenciasDossie({
          statusCanonico: status,
          qualificadorAtualId: 'user-1',
          gateUsuarioId: 'user-1',
          usuarioAtualId: 'user-1',
          papelSistema: 'MASTER',
          papelRegistral: 'OFICIAL',
          canHomologarGate: true,
        }).permitido,
      ).toBe(false);
    }

    // Helper unificado diferencia CONFERIDO e EXIGENCIAS
    expect(
      podeEstornarDecisaoDossie({
        statusCanonico: 'DEVOLVIDO_NOTA',
        qualificadorAtualId: 'user-1',
        usuarioAtualId: 'user-1',
        papelSistema: 'COLABORADOR',
      }).tipoEstorno,
    ).toBe('EXIGENCIAS');
    expect(
      podeEstornarDecisaoDossie({
        statusCanonico: 'HOMOLOGADO_PARA_WEBRI',
        qualificadorAtualId: 'user-1',
        usuarioAtualId: 'user-1',
        papelSistema: 'COLABORADOR',
      }).tipoEstorno,
    ).toBe('CONFERIDO');
    expect(
      podeEstornarDecisaoDossie({
        statusCanonico: 'EM_QUALIFICACAO',
        qualificadorAtualId: 'user-1',
        usuarioAtualId: 'user-1',
        papelSistema: 'MASTER',
      }),
    ).toMatchObject({ permitido: false, tipoEstorno: null });

    const routeSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/qualificacao-registral/dossie-fiorix/route.ts'),
      'utf8',
    );
    expect(routeSrc).toContain('ESTORNAR_EXIGENCIAS');
    expect(routeSrc).not.toMatch(/\.delete\s*\(/);

    const mesaSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/qualificacao-registral/MesaQualificacaoClient.tsx'),
      'utf8',
    );
    expect(mesaSrc).toContain('Estornar Exigências');

    const painelSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/qualificacao-registral/PainelOficialClient.tsx'),
      'utf8',
    );
    expect(painelSrc).toContain('ESTORNAR_EXIGENCIAS');
  });

  it('Outros atos no Editor WebRI — descreve alerta jurídico não bloqueante e preserva semáforo', () => {
    expect(descreverOutrosAtosEditorWebri([])).toBeNull();
    expect(descreverOutrosAtosEditorWebri(null)).toBeNull();

    const resumoUm = descreverOutrosAtosEditorWebri([
      {
        atoId: 9015,
        matricula: 166925,
        seqAto: 15,
        compleAto: null,
        tipoAtoPrefix: 'R.',
        codigoAto: 'R. 15',
        negocioNome: 'Compra e venda',
        protocoloVinculado: 654579,
        dataDigitacao: '2026-12-28T09:00:00-03:00',
        dataVersao: null,
        versao: 1,
        impresso: false,
      },
    ]);
    expect(resumoUm?.titulo).toBe(
      'Há 1 outro ato em elaboração no Editor WebRI na Matrícula 166925',
    );
    expect(resumoUm?.avisoJuridicoDestaque).toContain('não impedem');
    expect(resumoUm?.orientacaoJuridica).toContain('Lei nº 6.015/1973');

    const normalizado = normalizarContraditorioWebri({
      webriOk: true,
      consultadoEm: '2026-12-29T20:00:00.000Z',
      duracaoMs: 42,
      semaforo: 'VERDE',
      protocoloConsultado: 651331,
      siplaniaRoboAtualizadoEm: null,
      matriculasConsultadas: [166925],
      protocoloAtual: {
        protocolo: 651331,
        numPrenotacao: 651331,
        protocoloEntidade: null,
        situacao: 'ABERTO',
        minutasEmDigitacao: [
          {
            atoId: 9013,
            matricula: 166925,
            seqAto: 13,
            compleAto: null,
            dataDigitacao: null,
            dataVersao: null,
            versao: 1,
            impresso: false,
            valorAtoTotal: 0,
            conferido: false,
            verificado: false,
            registradoUsuario: false,
          },
        ],
        tipoPrenotacao: 1,
        tipoPrenotacaoDesc: 'PRENOTADO',
        nuncaExpira: false,
        duvida: false,
        dtRecep: null,
        dtPrenotacao: null,
        dtExpiraPrn: null,
        dtExpiraReentrada: null,
        dataUltimaReentrada: null,
        dataLimitePermanenciaContraditorio: null,
        dtPrevisaoEntrega: null,
        dtRetirada: null,
        dtDevolucao: null,
        dtDevolucaoLimite: null,
        dtCancelamento: null,
        dtParalisacao: null,
        obsParalisacao: null,
        dtEnvioJudicial: null,
        dtCancelJudicial: null,
        dataUltimoRegistro: null,
        flagRetirada: false,
        flagRegParcial: false,
        flagCancelamento: false,
        flagCancelPedParte: false,
        flagExpiraPrn: false,
        deferido: false,
        aptoQualificacao: false,
        qtdTitulosLinhas: 1,
        qtdAtosTotal: 0,
        qtdAndamentoMax: 0,
        protocoloAnterior: null,
        protocoloPosterior: null,
      },
      matriculas: [],
      concorrentes: [],
      outrosAtosEditorMatricula: [
        {
          atoId: 9013,
          matricula: 166925,
          seqAto: 13,
          compleAto: null,
          tipoAtoPrefix: 'R.',
          codigoAto: 'R. 13',
          negocioNome: null,
          protocoloVinculado: 651331,
          dataDigitacao: null,
          dataVersao: null,
          versao: 1,
          impresso: false,
        },
        {
          atoId: 9020,
          matricula: 166925,
          seqAto: 20,
          compleAto: null,
          tipoAtoPrefix: 'Av.',
          codigoAto: 'Av. 20',
          negocioNome: null,
          protocoloVinculado: null,
          dataDigitacao: null,
          dataVersao: null,
          versao: 1,
          impresso: false,
        },
        {
          atoId: 9015,
          matricula: 166925,
          seqAto: 15,
          compleAto: null,
          tipoAtoPrefix: 'R.',
          codigoAto: 'R. 15',
          negocioNome: null,
          protocoloVinculado: 654579,
          dataDigitacao: null,
          dataVersao: null,
          versao: 1,
          impresso: false,
        },
      ],
      alertas: [
        {
          nivel: 'INFO',
          codigo: 'OUTROS_ATOS_EDITOR_WEBRI',
          titulo: 'Há 2 outros atos em elaboração no Editor WebRI na Matrícula 166925',
          detalhe: 'Estes atos não impedem a redação.',
          matricula: 166925,
        },
      ],
      avisosDegradacao: [],
    });

    expect(normalizado.semaforo).toBe('VERDE');
    expect(normalizado.outrosAtosEditorMatricula?.map((x) => x.codigoAto)).toEqual([
      'R. 15',
      'Av. 20',
    ]);
  });

  it('Produtividade do Escrevente — calcula janelas BRT, KPIs, estorno e garante anti-IDOR', () => {
    const fixedNow = new Date('2026-12-29T18:00:00.000Z'); // 15:00 BRT
    const janelaHoje = resolverJanelaProdutividadeBrt({ periodo: 'hoje', now: fixedNow });
    expect(janelaHoje.modoGrafico).toBe('HORARIO');
    expect(janelaHoje.dataRef).toBe('2026-12-29');
    expect(janelaHoje.chavesBuckets).toHaveLength(12);
    expect(janelaHoje.label).toBe('Hoje (29/12/2026)');

    const janela7d = resolverJanelaProdutividadeBrt({ periodo: '7d', now: fixedNow });
    expect(janela7d.modoGrafico).toBe('DIARIO');
    expect(janela7d.chavesBuckets).toHaveLength(7);

    const janelaData = resolverJanelaProdutividadeBrt({
      periodo: 'data',
      dataRef: '2026-12-28',
      now: fixedNow,
    });
    expect(janelaData.modoGrafico).toBe('HORARIO');
    expect(janelaData.label).toBe('Dia 28/12/2026');

    const resultado = agregarProdutividadeEscrevente({
      escrevente: {
        id: 'esc-1',
        nome: 'Maria Escrevente',
        papelRegistral: 'ESCREVENTE_AUTORIZADO',
        papelSistema: 'COLABORADOR',
        tenantNome: '7º RI São Paulo',
      },
      janela: janelaHoje,
      anotacoes: [
        // Protocolo 651001: homologado hoje às 10:15 BRT
        {
          dossieId: 'd-1',
          numeroProtocolo: '651001',
          naturezaTitulo: 'Compra e Venda',
          matriculas: ['12345'],
          statusCanonico: 'HOMOLOGADO_PARA_WEBRI',
          tipoAnotacao: 'LIBERACAO',
          texto: 'Homologado para lavratura.',
          createdAt: new Date('2026-12-29T13:15:00.000Z'),
        },
        // Protocolo 651002: homologado às 09:00 BRT e estornado às 11:00 BRT -> deve contar como Em análise!
        {
          dossieId: 'd-2',
          numeroProtocolo: '651002',
          naturezaTitulo: 'Escritura',
          matriculas: ['99999'],
          statusCanonico: 'EM_QUALIFICACAO',
          tipoAnotacao: 'LIBERACAO',
          texto: 'Homologado.',
          createdAt: new Date('2026-12-29T12:00:00.000Z'),
        },
        {
          dossieId: 'd-2',
          numeroProtocolo: '651002',
          naturezaTitulo: 'Escritura',
          matriculas: ['99999'],
          statusCanonico: 'EM_QUALIFICACAO',
          tipoAnotacao: 'ESTORNO',
          texto: 'Estornado para ajuste.',
          createdAt: new Date('2026-12-29T14:00:00.000Z'),
        },
        // Protocolo 651003: nota devolutiva às 14:20 BRT
        {
          dossieId: 'd-3',
          numeroProtocolo: '651003',
          naturezaTitulo: 'Partilha',
          matriculas: ['54321'],
          statusCanonico: 'DEVOLVIDO_NOTA',
          tipoAnotacao: 'EXIGENCIA',
          texto: 'Nota emitida.',
          createdAt: new Date('2026-12-29T17:20:00.000Z'),
        },
        // Protocolo 651004: em análise ativa às 11:30 BRT -> deve constar!
        {
          dossieId: 'd-4',
          numeroProtocolo: '651004',
          naturezaTitulo: 'Doação',
          matriculas: ['77777'],
          statusCanonico: 'EM_QUALIFICACAO',
          tipoAnotacao: 'CONFERENCIA',
          texto: 'Conferindo documentação.',
          createdAt: new Date('2026-12-29T14:30:00.000Z'),
        },
        // Protocolo 651005: devolvido à fila (AGUARDANDO_QUALIFICACAO / DESISTENCIA) -> deve ser excluído!
        {
          dossieId: 'd-5',
          numeroProtocolo: '651005',
          naturezaTitulo: 'Escritura',
          matriculas: ['88888'],
          statusCanonico: 'AGUARDANDO_QUALIFICACAO',
          tipoAnotacao: 'DESISTENCIA',
          texto: 'Devolvido à fila.',
          createdAt: new Date('2026-12-29T15:00:00.000Z'),
        },
      ],
      dossies: [],
      exportacoes: [
        {
          dossieId: 'd-1',
          numeroProtocolo: '651001',
          naturezaTitulo: 'Compra e Venda',
          matriculas: ['12345'],
          statusCanonico: 'HOMOLOGADO_PARA_WEBRI',
          tipoDocumento: 'MINUTA_ATO',
          createdAt: new Date('2026-12-29T13:20:00.000Z'),
        },
      ],
      now: fixedNow,
    });

    // 651002 (estornado) e 651005 (desistência/aguardando) não constam no relatório
    expect(resultado.kpis.protocolosTrabalhados).toBe(3);
    expect(resultado.kpis.conferidosHomologados).toBe(1);
    expect(resultado.kpis.notasDevolutivas).toBe(1);
    expect(resultado.kpis.emAndamento).toBe(1);
    expect(resultado.kpis.documentosExportados).toBe(1);
    expect(resultado.kpis.totalEventos).toBe(4);
    expect(resultado.kpis.taxaConclusaoPct).toBe(67);
    expect(resultado.protocolosDetalhados.map((p) => p.numeroProtocolo)).toEqual([
      '651003',
      '651004',
      '651001',
    ]);
    expect(resultado.escrevente.papelRegistralLabel).toBe('Escrevente Autorizado');
    expect(resultado.serieGrafico.find((p) => p.chave === '10')?.conferidos).toBe(1);
    expect(resultado.serieGrafico.find((p) => p.chave === '11')?.emAnalise).toBe(1);
    expect(resultado.serieGrafico.find((p) => p.chave === '14')?.notasDevolutivas).toBe(1);

    // Contrato anti-IDOR da rota pessoal
    const routeSrc = fs.readFileSync(
      path.join(
        process.cwd(),
        'src/app/api/qualificacao-registral/produtividade-escrevente/route.ts',
      ),
      'utf8',
    );
    expect(routeSrc).toContain('requireQualificacaoAccess');
    expect(routeSrc).toContain('usuarioId: ctx.user.id');
    expect(routeSrc).toContain('tenantId: ctx.tenantId');
    expect(routeSrc).not.toMatch(/sp\.get\(['"]userId['"]\)/);
  });

  it('Sequência de atos pelo WebRI ao vivo — corrige R.111/R.112 poluídos para R.13/R.14', () => {
    const atosSiplania = [
      {
        id: 1,
        tipoAto: 'Registro',
        livro: '166925',
        sequencia: '111',
        origemRegistro: 'IA',
        sreiAtoCatalogoId: null,
        dataRegistro: null,
        registradoEm: null,
        custas: null,
        notaRegistroTexto: null,
        ultimaVersaoTexto:
          'Registro 111/166925 Em 06 de abril de 2022\nPela Escritura Pública do 1ºTabelião de Notas de São Paulo, datado de 25 de janeiro de 2024,',
        ultimaVersaoOrigem: 'ia',
        ultimaVersaoEm: null,
      },
      {
        id: 2,
        tipoAto: 'Registro',
        livro: '166925',
        sequencia: '112',
        origemRegistro: 'IA',
        sreiAtoCatalogoId: 20,
        dataRegistro: null,
        registradoEm: null,
        custas: null,
        notaRegistroTexto: null,
        ultimaVersaoTexto: 'Registro 112/166925 — Partilha por óbito válida e completa.',
        ultimaVersaoOrigem: 'ia',
        ultimaVersaoEm: null,
      },
    ];

    const matriculasWebri = [
      {
        matricula: 166925,
        complemento: null,
        cnm: null,
        situacao: 0,
        temContrLivro: false,
        bloqueioAtivo: false,
        dataBloqueio: null,
        dataBloqueioImovel: null,
        dataCancelIndisponibilidade: null,
        encerrada: false,
        livroEncerradoData: null,
        ultimoSeqAtoWebri: 12,
        ultimoCompleAtoWebri: null,
        ultimaDataAtoWebri: '2026-10-01T10:00:00-03:00',
        ultimaDataDigitacaoWebri: '2026-09-25T10:00:00-03:00',
        ultimoSeqAtoSiplania: 110,
        novoAtoAposSiplania: false,
      },
    ];

    const minutasProto = [
      {
        atoId: 9013,
        matricula: 166925,
        seqAto: 13,
        compleAto: null,
        dataDigitacao: null,
        dataVersao: null,
        versao: 1,
        impresso: false,
        valorAtoTotal: 0,
        conferido: false,
        verificado: false,
        registradoUsuario: false,
      },
    ];

    const resolucao = resolverSequenciaAtosComWebri(atosSiplania, {
      matriculasWebri,
      minutasProtocoloWebri: minutasProto,
      matriculaFallback: '166925',
    });

    expect(resolucao[1].codigoAtoSiplania).toBe('R.111');
    expect(resolucao[1].codigoAtoEfetivo).toBe('R.13');
    expect(resolucao[1].corrigidoPeloWebri).toBe(true);
    expect(resolucao[1].ultimoAtoRegistradoWebri).toBe(12);

    expect(resolucao[2].codigoAtoSiplania).toBe('R.112');
    expect(resolucao[2].codigoAtoEfetivo).toBe('R.14');
    expect(resolucao[2].corrigidoPeloWebri).toBe(true);

    // Ajusta apenas o número do ato no cabeçalho sem alterar a matrícula 166925
    expect(
      corrigirNumeroAtoNoTextoSiplania(
        'Registro 111/166925 — texto de R. 111 sobre Mat. 166925',
        resolucao[1],
      ),
    ).toBe('Registro 13/166925 — texto de R. 13 sobre Mat. 166925');

    const consolidado = montarMinutaConsolidadaAtos(atosSiplania, {
      resolucaoSequenciaPorAtoId: resolucao,
    });
    expect(consolidado.itens.map((i) => i.codigoAto)).toEqual(['R.13', 'R.14']);
    expect(consolidado.itens[1].textoPlano).toContain('Registro 14/166925');

    const planejados = planejarAtosDoProtocolo7Ri({
      dossie: {
        processo: {
          id: 651331,
          webriIdentificador: null,
          protocoloLocal: 651331,
          numeroProtocoloExterno: '651331',
          naturezaDescricao: 'Escritura',
          roboStatus: 'CONCLUIDO',
          roboAtualizadoEm: null,
          dataBaseProtocolo: null,
          dataLimiteValidade: null,
          dataLimiteTemPendencia: false,
          encerradoEm: null,
          temResumoEscritura: false,
          matriculas: ['166925'],
          resumoEscrituraJson: null,
          verificacoesRoboJson: null,
          resumoEscrituraExtraidoEm: null,
        },
        documentos: [],
        matriculas: [
          {
            numeroMatricula: '166925',
            matriculaId: 1,
            ordem: 1,
            origem: null,
            ultimoAtoSequencia: 110,
            ultimoAtoNumeroTipo: 'R. 110',
            totalAtos: 110,
            ultimoAtoSequenciaWebri: 110,
            dataConsultaWebri: null,
            titulares: [],
            indisponibilidadesAtivas: [],
            indisponibilidadesBaixadas: [],
            filiacoes: [],
          },
        ],
        contraditorios: [],
        exameMaisRecente: null,
        pendencias: [],
        atos: atosSiplania,
        vvrResultados: [],
        avisosDegradacao: [],
      },
      contraditorioWebri: {
        webriOk: true,
        consultadoEm: '2026-12-29T20:30:00.000Z',
        duracaoMs: 30,
        semaforo: 'VERDE',
        protocoloConsultado: 651331,
        siplaniaRoboAtualizadoEm: null,
        matriculasConsultadas: [166925],
        protocoloAtual: {
          protocolo: 651331,
          numPrenotacao: 651331,
          protocoloEntidade: null,
          situacao: 'ABERTO',
          minutasEmDigitacao: minutasProto,
          tipoPrenotacao: 1,
          tipoPrenotacaoDesc: 'PRENOTADO',
          nuncaExpira: false,
          duvida: false,
          dtRecep: null,
          dtPrenotacao: null,
          dtExpiraPrn: null,
          dtExpiraReentrada: null,
          dataUltimaReentrada: null,
          dataLimitePermanenciaContraditorio: null,
          dtPrevisaoEntrega: null,
          dtRetirada: null,
          dtDevolucao: null,
          dtDevolucaoLimite: null,
          dtCancelamento: null,
          dtParalisacao: null,
          obsParalisacao: null,
          dtEnvioJudicial: null,
          dtCancelJudicial: null,
          dataUltimoRegistro: null,
          flagRetirada: false,
          flagRegParcial: false,
          flagCancelamento: false,
          flagCancelPedParte: false,
          flagExpiraPrn: false,
          deferido: false,
          aptoQualificacao: false,
          qtdTitulosLinhas: 1,
          qtdAtosTotal: 0,
          qtdAndamentoMax: 0,
          protocoloAnterior: null,
          protocoloPosterior: null,
        },
        matriculas: matriculasWebri,
        concorrentes: [],
        alertas: [],
        avisosDegradacao: [],
      },
    });
    expect(planejados.filter((p) => p.origem === 'SIPLANIA_EXISTENTE').map((p) => p.codigoPrevisto)).toEqual([
      'R.13',
      'R.14',
    ]);
  });

  it('Bloqueio de conteúdo de outra prenotação — oculta texto estranho e template contaminado', () => {
    // Suporta formato com e sem ponto de milhar
    expect(
      detectarConteudoDeOutraPrenotacao(
        'R. 15, em (aguardando registro!)- (PRENOTAÇÃO nº 654.579 de 28/12/2026). Compra e venda...',
        '651331',
      ),
    ).toMatchObject({
      pertenceAOutraPrenotacao: true,
      protocoloEncontrado: '654579',
    });

    expect(
      detectarConteudoDeOutraPrenotacao(
        'R. 13, em (aguardando registro!)- (PRENOTAÇÃO nº 651.331 de 25/11/2026). Partilha...',
        '651331',
      ).pertenceAOutraPrenotacao,
    ).toBe(false);

    expect(
      isTemplateIncompletoSiplania(
        'R. 15 - (PRENOTAÇÃO nº 654579 de 28/12/2026). Texto de outra escritura.',
        '651331',
      ),
    ).toBe(true);

    const consolidado = montarMinutaConsolidadaAtos(
      [
        {
          id: 77,
          tipoAto: 'Registro',
          livro: '166925',
          sequencia: '15',
          ultimaVersaoTexto:
            'R. 15 - (PRENOTAÇÃO nº 654.579 de 28/12/2026). Dados sigilosos de terceiro.',
        },
      ],
      { protocoloAtual: '651331' },
    );
    expect(consolidado.qtdIncompletos).toBe(1);
    expect(consolidado.itens[0].conteudoDeOutraPrenotacao).toBe(true);
    expect(consolidado.itens[0].protocoloEstranhoDetectado).toBe('654579');
    expect(consolidado.itens[0].textoOriginal).toBe('');
    expect(consolidado.itens[0].textoPlano).not.toContain('Dados sigilosos de terceiro');
    expect(consolidado.itens[0].textoPlano).toContain('outra prenotação (654579)');

    // Contrato da UI: oculta parsed.blocks quando templateQuebrado é true e protege atosEditorWebri
    const mesaSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/qualificacao-registral/MesaQualificacaoClient.tsx'),
      'utf8',
    );
    expect(mesaSrc).toContain('detectarConteudoDeOutraPrenotacao');
    expect(mesaSrc).toContain('atosWebriOutrasPrenotacoes');
    expect(mesaSrc).toContain('templateQuebrado ? null');
  });

  it('Base Jurídica IA — indexa trechos A_VALIDAR e avalia prontidão sobre trechos ativos', () => {
    const engineSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/lib/qualificacao-registral/fiorix-ia-engine.ts'),
      'utf8',
    );
    expect(engineSrc).toContain("AND c.status IN ('VIGENTE', 'A_VALIDAR')");
    expect(engineSrc).toContain('ativos_total');
    expect(engineSrc).toContain('ativos_com_emb');

    const outorgasServerSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/lib/qualificacao-registral/outorgas-server.ts'),
      'utf8',
    );
    expect(outorgasServerSrc).toContain('iaStats.chunksAtivos');
    expect(outorgasServerSrc).toContain('iaStats.chunksAtivosComEmbedding');
  });

  it('Fase 1 — Motor Determinístico 2.0 (CPF/CNPJ, frações, SQL/VVR, ITBI/ITCMD, procuração, modelos 7º RI e checklist)', () => {
    // 1) Validação matemática oficial de CPF e CNPJ
    expect(validarCpfMatematico('123.456.789-09')).toBe(true);
    expect(validarCpfMatematico('987.654.321-00')).toBe(true);
    expect(validarCpfMatematico('123.456.789-00')).toBe(false);
    expect(validarCpfMatematico('111.111.111-11')).toBe(false);
    expect(validarCnpjMatematico('11.222.333/0001-81')).toBe(true);
    expect(validarCnpjMatematico('11.222.333/0001-80')).toBe(false);
    expect(validarCnpjMatematico('00.000.000/0000-00')).toBe(false);

    // 2) Parsers numéricos auxiliares
    expect(parsePercentualNumerico('50%')).toBe(50);
    expect(parsePercentualNumerico('33,33%')).toBe(33.33);
    expect(parsePercentualNumerico('1/2')).toBe(50);
    expect(parsePercentualNumerico('1/4')).toBe(25);
    expect(parseValorMonetarioBr('R$ 850.000,00')).toBe(850000);
    expect(parseValorMonetarioBr('850000.50')).toBe(850000.5);
    expect(normalizarSqlDigitos('012.345.006-7')).toBe('123450067');

    const baseWebriVerde = {
      webriOk: true,
      consultadoEm: '2026-12-21T18:00:00Z',
      duracaoMs: 30,
      semaforo: 'VERDE' as const,
      protocoloConsultado: 655002,
      siplaniaRoboAtualizadoEm: null,
      matriculasConsultadas: [266433],
      protocoloAtual: null,
      matriculas: [],
      concorrentes: [],
      alertas: [],
      avisosDegradacao: [],
    };

    const makeBaseDossie = (overrides?: {
      natureza?: string;
      vendedorCpf?: string;
      vendedorPct?: string;
      titularPct?: string;
      sqlTitulo?: string;
      sqlVvr?: string;
      valorNegocio?: string;
      valorVvr?: string;
      docs?: Array<{ nome: string; isTitulo?: boolean; qtdPaginasOcr?: number }>;
      temProcurador?: boolean;
    }) => ({
      processo: {
        id: 888,
        webriIdentificador: null,
        protocoloLocal: 655002,
        numeroProtocoloExterno: '655002',
        naturezaDescricao: overrides?.natureza ?? 'Venda e Compra - Instrumento Particular',
        roboStatus: 'concluido',
        roboAtualizadoEm: '2026-12-21T18:00:00Z',
        dataBaseProtocolo: '2026-12-21',
        dataLimiteValidade: '2027-01-20',
        dataLimiteTemPendencia: false,
        encerradoEm: null,
        temResumoEscritura: true,
        matriculas: ['266433'],
        resumoEscrituraJson: {
          NegocioJuridicoPrincipal: overrides?.natureza ?? 'Venda e Compra',
          ValorNegocio: overrides?.valorNegocio ?? 'R$ 500.000,00',
          Vendedores: [
            {
              Nome: 'João da Silva',
              PapelPessoa: 'Outorgante',
              PapelWebRI: 'transmitente',
              EstadoCivilWebRI: 'solteiro',
              PercentualTransacao: overrides?.vendedorPct ?? '100%',
              Documentos: [
                { Tipo: 'CPF', Numero: overrides?.vendedorCpf ?? '123.456.789-09' },
              ],
            },
          ],
          Compradores: [
            {
              Nome: 'Maria Oliveira',
              PapelPessoa: 'Outorgado',
              PapelWebRI: 'adquirente',
              EstadoCivilWebRI: 'solteira',
              PercentualTransacao: '100%',
              Documentos: [{ Tipo: 'CPF', Numero: '987.654.321-00' }],
            },
          ],
          ...(overrides?.temProcurador
            ? {
                Intervenientes: [
                  {
                    Nome: 'Paulo Procurador',
                    PapelPessoa: 'Procurador',
                    PapelWebRI: 'procurador',
                    Documentos: [{ Tipo: 'CPF', Numero: '529.982.247-25' }],
                  },
                ],
              }
            : {}),
          Imoveis: [
            {
              Matricula: '266433',
              NumerContribuinte: overrides?.sqlTitulo ?? '123.456.789-0',
              ValorImovel: overrides?.valorNegocio ?? 'R$ 500.000,00',
            },
          ],
        },
        verificacoesRoboJson: null,
        resumoEscrituraExtraidoEm: '2026-12-21T18:00:00Z',
      },
      documentos: (overrides?.docs ?? []).map((d, idx) => ({
        id: idx + 1,
        recepcaoProcessosId: 888,
        nomeArquivo: d.nome,
        caminhoArquivo: `/docs/${d.nome}`,
        origemArmazenamento: 'SRVFILES',
        isTitulo: d.isTitulo ?? idx === 0,
        isReurb: false,
        entrada: 1,
        qtdPaginasOcr: d.qtdPaginasOcr ?? 3,
      })),
      matriculas: [
        {
          numeroMatricula: '266433',
          matriculaId: 1,
          ordem: 1,
          origem: 'LV2',
          ultimoAtoSequencia: 4,
          ultimoAtoNumeroTipo: 'R.04',
          totalAtos: 4,
          ultimoAtoSequenciaWebri: 4,
          dataConsultaWebri: '2026-12-21T18:00:00Z',
          titulares: [
            {
              nome: 'João da Silva',
              documento: '12345678909',
              tipoDocumento: 'CPF',
              percentual: overrides?.titularPct ?? '100%',
              dataAtualizacao: null,
            },
          ],
          indisponibilidadesAtivas: [],
          indisponibilidadesBaixadas: [],
          filiacoes: [],
        },
      ],
      contraditorios: [],
      exameMaisRecente: null,
      pendencias: [],
      atos: [],
      vvrResultados: overrides?.sqlVvr || overrides?.valorVvr
        ? [
            {
              id: 1,
              recepcaoDocumentosId: 1,
              matricula: '266433',
              numeroContribuinte: overrides.sqlVvr ?? '123.456.789-0',
              valorVenalReferencia: overrides.valorVvr ?? 'R$ 500.000,00',
              endereco: 'Rua Teste, 100',
              possuiErro: false,
              mensagemErro: null,
              dataConsulta: '2026-12-21T18:00:00Z',
            },
          ]
        : [],
      avisosDegradacao: [],
    });

    // 3) CPF inválido -> PENDENTE_CONFERENCIA_VISUAL + CRITICO ESP-002
    const cpfInv = executarPreAnaliseTituloMatricula({
      dossie: makeBaseDossie({ vendedorCpf: '123.456.789-00' }),
      contraditorioWebri: baseWebriVerde,
    });
    expect(cpfInv.veredito).toBe('PENDENTE_CONFERENCIA_VISUAL');
    expect(
      cpfInv.divergencias.some(
        (d) => d.severidade === 'CRITICO' && d.codigoModelo7Ri === 'ESP-002' && d.titulo.includes('dígito verificador'),
      ),
    ).toBe(true);

    // 4) Fração transmitida > fração do titular -> BLOQUEIO_PRIORIDADE_OU_ONUS (DISPONIBILIDADE)
    const fracRes = executarPreAnaliseTituloMatricula({
      dossie: makeBaseDossie({ vendedorPct: '100%', titularPct: '50%' }),
      contraditorioWebri: baseWebriVerde,
    });
    expect(fracRes.veredito).toBe('BLOQUEIO_PRIORIDADE_OU_ONUS');
    expect(
      fracRes.divergencias.some((d) => d.fator === 'DISPONIBILIDADE' && d.titulo.includes('Fração transmitida')),
    ).toBe(true);

    // 5) SQL divergente + Valor abaixo do VVR (alerta interno, sem incluirNaNota)
    const sqlRes = executarPreAnaliseTituloMatricula({
      dossie: makeBaseDossie({
        sqlTitulo: '111.222.333-4',
        sqlVvr: '999.888.777-6',
        valorNegocio: 'R$ 300.000,00',
        valorVvr: 'R$ 600.000,00',
      }),
      contraditorioWebri: baseWebriVerde,
    });
    expect(
      sqlRes.divergencias.some((d) => d.fator === 'ESPECIALIDADE' && d.codigoModelo7Ri === 'ESP-001' && d.titulo.includes('SQL')),
    ).toBe(true);
    const vvrAlert = sqlRes.divergencias.find((d) => d.titulo.includes('Valor Venal de Referência'));
    expect(vvrAlert?.severidade).toBe('ATENCAO');
    expect(vvrAlert?.incluirNaNota).toBe(false);

    // 6) Compra e Venda com anexos sem ITBI -> FISC-001; Partilha sem ITCMD -> FISC-001; Procurador sem anexo -> QUAL-001
    const itbiRes = executarPreAnaliseTituloMatricula({
      dossie: makeBaseDossie({
        natureza: 'Venda e Compra - Instrumento Particular',
        docs: [{ nome: 'contrato.pdf', isTitulo: true, qtdPaginasOcr: 5 }],
        temProcurador: true,
      }),
      contraditorioWebri: baseWebriVerde,
    });
    expect(itbiRes.modelos7RiVinculados).toContain('FISC-001');
    expect(itbiRes.modelos7RiVinculados).toContain('QUAL-001');
    expect(
      itbiRes.divergencias.some((d) => d.codigoModelo7Ri === 'QUAL-001' && d.incluirNaNota),
    ).toBe(true);

    const partilhaRes = executarPreAnaliseTituloMatricula({
      dossie: makeBaseDossie({
        natureza: 'Escritura de Partilha',
        docs: [{ nome: 'escritura_partilha.pdf', isTitulo: true, qtdPaginasOcr: 10 }],
      }),
      contraditorioWebri: baseWebriVerde,
    });
    expect(
      partilhaRes.divergencias.some((d) => d.codigoModelo7Ri === 'FISC-001' && d.titulo.includes('ITCMD')),
    ).toBe(true);

    // 7) Checklist sugerido (7 itens): quando há divergência visual (ex.: DV de CPF inválido) ou sem WebRI ao vivo,
    //    conferencia_ken_ocr permanece travado em PENDENTE com exigeConferenciaVisual=true
    expect(partilhaRes.checklistSugerido).toHaveLength(7);
    const kenItem = partilhaRes.checklistSugerido.find((c) => c.codigo === 'conferencia_ken_ocr');
    expect(kenItem?.statusSugerido).toBe('PENDENTE');
    expect(kenItem?.exigeConferenciaVisual).toBe(true);

    const partilhaSemWebri = executarPreAnaliseTituloMatricula({
      dossie: makeBaseDossie({
        natureza: 'Escritura de Partilha',
        docs: [{ nome: 'escritura_partilha.pdf', isTitulo: true, qtdPaginasOcr: 10 }],
      }),
      contraditorioWebri: null,
    });
    const kenSemWebri = partilhaSemWebri.checklistSugerido.find(
      (c) => c.codigo === 'conferencia_ken_ocr',
    );
    expect(kenSemWebri?.statusSugerido).toBe('PENDENTE');
    expect(kenSemWebri?.exigeConferenciaVisual).toBe(true);

    const checklistAtual = partilhaRes.checklistSugerido.map((c) => ({
      codigo: c.codigo,
      titulo: c.titulo,
      baseLegal: c.baseLegal,
      status: c.codigo === 'cadeia_continuidade' ? ('OK' as const) : ('PENDENTE' as const),
      observacao: c.codigo === 'cadeia_continuidade' ? 'Conferido manualmente' : '',
    }));
    const mesclado = mesclarChecklistSugerido(checklistAtual, partilhaRes.checklistSugerido);
    const cadeia = mesclado.merged.find((c) => c.codigo === 'cadeia_continuidade');
    expect(cadeia?.status).toBe('OK');
    expect(cadeia?.observacao).toBe('Conferido manualmente');
    expect(mesclado.preservados).toBeGreaterThanOrEqual(1);

    // 8) Vínculo automático de modelo 7º RI
    const modVinc = vincularModeloBiblioteca7Ri({
      fator: 'FISCAL_TRIBUTARIO',
      titulo: 'Ausência de guia de ITBI',
      detalhe: 'Apresentar guia quitada.',
    });
    expect(modVinc?.codigo).toBe('FISC-001');

    // 9) Contrato anti-alucinação em pre-analise-server.ts
    const serverSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/lib/qualificacao-registral/pre-analise-server.ts'),
      'utf8',
    );
    expect(serverSrc).toContain('listarModelosNotaTenant');
    expect(serverSrc).toContain('achadosJuridicosAdicionais');
    expect(serverSrc).toContain('validarCitacoesClosedBook');
  });

  it('Fase 2 — Pré-Qualificação Automática em Lote na Fila (seleção, selos, desatualização, migration RLS e rotas)', () => {
    const mkFila = (id: number, roboStatus: string, natureza = 'Venda e Compra', roboAtualizadoEm = '2026-12-21T18:00:00Z') => ({
      id,
      webriIdentificador: null,
      protocoloLocal: 655000 + id,
      numeroProtocoloExterno: String(655000 + id),
      naturezaDescricao: natureza,
      roboStatus,
      roboAtualizadoEm,
      dataBaseProtocolo: '2026-12-21',
      dataLimiteValidade: null,
      dataLimiteTemPendencia: false,
      encerradoEm: null,
      temResumoEscritura: true,
      matriculas: ['266433'],
    });

    const mkResumo = (id: number, veredito: 'APTO_PARA_REVISAO' | 'EXIGENCIAS_DETECTADAS' | 'BLOQUEIO_PRIORIDADE_OU_ONUS' | 'PENDENTE_CONFERENCIA_VISUAL', roboAtualizadoEm = '2026-12-21T18:00:00Z') => ({
      recepcaoProcessoId: id,
      numeroProtocolo: String(655000 + id),
      roboAtualizadoEm,
      veredito,
      vereditoLabel: veredito,
      coberturaPct: 80,
      coberturaFaixa: 'ALTA' as const,
      criticos: veredito === 'APTO_PARA_REVISAO' ? 0 : 1,
      atencao: 0,
      ok: 2,
      exigencias: veredito === 'EXIGENCIAS_DETECTADAS' ? 2 : 0,
      atos: 1,
      webriSemaforo: 'VERDE',
      modelos7Ri: ['FISC-001'],
      executadoPorNome: 'Teste',
      geradoEm: '2026-12-21T18:05:00Z',
    });

    // Seleção de candidatos em lote
    const fila = [
      mkFila(1, 'concluido'), // elegível (sem pré-análise)
      mkFila(2, 'concluido'), // já analisado e atualizado -> pula
      mkFila(3, 'concluido', 'Venda e Compra', '2026-12-21T19:00:00Z'), // desatualizado -> inclui!
      mkFila(4, 'concluido', 'Certidão de Inteiro Teor'), // oculto se ocultarCertidoes=true
      mkFila(5, 'concluido'), // finalizado humano -> pula
      mkFila(6, 'aguardando'), // robô não concluído -> pula
    ];
    const preQual = {
      2: mkResumo(2, 'APTO_PARA_REVISAO', '2026-12-21T18:00:00Z'),
      3: mkResumo(3, 'EXIGENCIAS_DETECTADAS', '2026-12-21T18:00:00Z'),
    };
    const dossies = {
      5: { statusCanonico: 'HOMOLOGADO_PARA_WEBRI' },
    };

    const selecionados = selecionarCandidatosTriagemLote({
      fila,
      dossiesPorProcesso: dossies,
      preQualPorProcesso: preQual,
      ocultarCertidoes: true,
      reprocessarTodos: false,
      maxItens: 10,
    });
    expect(selecionados.map((i) => i.id)).toEqual([1, 3]);

    const reprocessar = selecionarCandidatosTriagemLote({
      fila,
      dossiesPorProcesso: dossies,
      preQualPorProcesso: preQual,
      ocultarCertidoes: false,
      reprocessarTodos: true,
      maxItens: 10,
    });
    expect(reprocessar.map((i) => i.id)).toEqual([1, 2, 3, 4]);

    // Classificação, desatualização e selos sem jargões WORM/Gate
    expect(isPreQualificacaoDesatualizada(preQual[3], '2026-12-21T19:00:00Z')).toBe(true);
    expect(isPreQualificacaoDesatualizada(preQual[2], '2026-12-21T18:00:00Z')).toBe(false);
    expect(classificarFiltroPreQualificacao(undefined)).toBe('nao_analisado');
    expect(classificarFiltroPreQualificacao(preQual[2])).toBe('pre_apto');
    expect(classificarFiltroPreQualificacao(preQual[3])).toBe('pre_exigencia');
    expect(classificarFiltroPreQualificacao(mkResumo(9, 'BLOQUEIO_PRIORIDADE_OU_ONUS'))).toBe('bloqueio');
    expect(classificarFiltroPreQualificacao(mkResumo(10, 'PENDENTE_CONFERENCIA_VISUAL'))).toBe('conf_visual');

    for (const v of [
      'APTO_PARA_REVISAO',
      'EXIGENCIAS_DETECTADAS',
      'BLOQUEIO_PRIORIDADE_OU_ONUS',
      'PENDENTE_CONFERENCIA_VISUAL',
    ] as const) {
      const m = preQualificacaoVereditoMeta(v);
      expect(m.shortLabel.length).toBeGreaterThan(2);
      expect(m.tooltipBase).not.toMatch(/\b(WORM|Gate)\b/i);
    }

    const r = resumirPreAnaliseParaFila({
      recepcaoProcessoId: 77,
      numeroProtocolo: '655077',
      roboAtualizadoEm: '2026-12-21T18:00:00Z',
      webriSemaforo: 'VERDE',
      usuarioNome: 'Escrevente Teste',
      analise: {
        veredito: 'APTO_PARA_REVISAO',
        vereditoLabel: 'Apto para revisão final',
        vereditoResumo: 'Sem pendências.',
        divergencias: [],
        checagensOk: [],
        atosSugeridos: [],
        exigenciasSugeridas: [],
        checklistSugerido: [],
        nivelConfianca: {
          percentual: 85,
          faixa: 'ALTA',
          label: 'Cobertura 85% (Alta)',
          itensVerificadosAuto: 4,
          itensTotal: 5,
          motivosReducao: [],
        },
        modelos7RiVinculados: ['FISC-001'],
        consultaBaseIaSugerida: '',
        contadores: { criticos: 0, atencao: 0, ok: 3, atos: 1 },
        modoAnalise: 'DETERMINISTICO',
        modoBuscaBaseIa: 'FTS_DETERMINISTICO',
        modeloLlm: 'deterministico-7ri',
        sinteseExecutiva: 'OK',
        proximosPassos: [],
        fontesVerificadas: [],
        avisoVigencia: '',
        duracaoMs: 120,
        geradoEm: '2026-12-21T18:05:00Z',
      },
    });
    expect(r.coberturaPct).toBe(85);
    expect(r.modelos7Ri).toEqual(['FISC-001']);

    // Contrato da migration SQL (RLS deny-by-default sem FORCE)
    const migPath = path.join(
      process.cwd(),
      'supabase/migrations/20261221210000_create_fiorix_ia_pre_qualificacao_fila.sql',
    );
    const migSql = fs.readFileSync(migPath, 'utf8');
    const migActiveSql = migSql
      .split(/\r?\n/)
      .map((line) => line.replace(/--.*$/, ''))
      .join('\n');
    expect(migActiveSql).toContain('fiorix_ia.ia_pre_qualificacao_fila');
    expect(migActiveSql).toContain('UNIQUE (tenant_id, recepcao_processo_id)');
    expect(migActiveSql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(migActiveSql).toContain('REVOKE ALL ON TABLE fiorix_ia.ia_pre_qualificacao_fila');
    expect(migActiveSql).not.toMatch(/FORCE ROW LEVEL SECURITY/i);

    // Contratos das rotas e UI
    const routeSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/qualificacao-registral/pre-analise/route.ts'),
      'utf8',
    );
    expect(routeSrc).toContain('por_protocolo');
    expect(routeSrc).toContain('isSameOriginRequest');
    expect(routeSrc).toContain('export async function GET');

    const filaRouteSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/qualificacao-registral/fila/route.ts'),
      'utf8',
    );
    expect(filaRouteSrc).toContain('preQualificacoesPorProcesso');

    const mesaSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/qualificacao-registral/MesaQualificacaoClient.tsx'),
      'utf8',
    );
    expect(mesaSrc).toContain('autoPreQualTentadosRef');
    expect(mesaSrc).not.toContain('Pré-qualificando novos protocolos');
    expect(mesaSrc).toContain('Situação do Protocolo');
    expect(mesaSrc).not.toContain('Pré-Qualificar Pré-Robô');
    expect(mesaSrc).not.toContain('Pré-Qualificar Lidos');
    expect(
      formatarSeloFontesLidas({
        percentual: 100,
        faixa: 'ALTA',
        itensVerificadosAuto: 5,
        itensTotal: 5,
      }),
    ).toBe('Fontes lidas: 100% (5/5)');
    expect(formatarSeloFontesLidas({ percentual: 65, faixa: 'MEDIA' })).toBe(
      'Fontes lidas: 65% · parcial',
    );
    expect(formatarSeloFontesLidas({ percentual: 40, faixa: 'BAIXA' })).toBe(
      'Fontes lidas: 40% · incompleto',
    );
  });

  it('Fase 3 — Mesa de Validação Final Rápida (3 passos, travas de aprovação, Modo Apoio e Nota Devolutiva)', () => {
    const chkLimpo = [
      { codigo: 'a', titulo: 'Item A', baseLegal: '', status: 'OK' as const, observacao: '' },
    ];
    const chkImp = [
      { codigo: 'a', titulo: 'Item A', baseLegal: '', status: 'IMPEDITIVO' as const, observacao: '' },
    ];
    const ex = {
      id: 'ex-1',
      fator: 'FISCAL_TRIBUTARIO' as const,
      titulo: 'Falta ITBI',
      descricao: 'Apresentar guia.',
      baseLegal: 'LRP art. 289',
      conferirVigencia: true,
    };

    // 1) Faltando Passo 1, Passo 2, outorga e minuta -> bloqueia aprovação
    const bloq = avaliarProntidaoValidacaoFinal({
      dossieIniciado: false,
      statusCanonico: null,
      canHomologar: false,
      contraditorioAoVivoConfirmado: false,
      webriSemaforo: 'VERMELHO',
      kenVisualConfirmado: false,
      checklist: chkImp,
      exigencias: [],
      temMinutaPrincipal: false,
      preAnalise: { veredito: 'PENDENTE_CONFERENCIA_VISUAL', exigenciasSugeridas: [], atosSugeridos: [] },
    });
    expect(bloq.podeAprovarWebri).toBe(false);
    expect(bloq.bloqueiosAprovacao.length).toBeGreaterThanOrEqual(5);
    expect(bloq.recomendacao).toBe('CONFERENCIA_VISUAL');
    expect(bloq.passos[0].status).toBe('ALERTA');
    expect(bloq.passos[1].status).toBe('ALERTA');

    // 2) Escrevente autorizado com Passos 1 e 2 OK e minuta -> libera Aprovar para WebRI
    const pronto = avaliarProntidaoValidacaoFinal({
      dossieIniciado: true,
      statusCanonico: 'EM_QUALIFICACAO',
      canHomologar: true,
      contraditorioAoVivoConfirmado: true,
      webriSemaforo: 'VERDE',
      kenVisualConfirmado: true,
      checklist: chkLimpo,
      exigencias: [],
      temMinutaPrincipal: true,
      preAnalise: { veredito: 'APTO_PARA_REVISAO', exigenciasSugeridas: [], atosSugeridos: [] },
    });
    expect(pronto.podeAprovarWebri).toBe(true);
    expect(pronto.bloqueiosAprovacao).toEqual([]);
    expect(pronto.recomendacao).toBe('APROVAR_WEBRI');
    expect(pronto.passosConcluidos).toBe(2);

    // 3) Perfil em Modo Apoio com Passos 1 e 2 OK -> envia para Fila de Aprovação
    const apoio = avaliarProntidaoValidacaoFinal({
      dossieIniciado: true,
      statusCanonico: 'EM_QUALIFICACAO',
      canHomologar: false,
      contraditorioAoVivoConfirmado: true,
      webriSemaforo: 'VERDE',
      kenVisualConfirmado: true,
      checklist: chkLimpo,
      exigencias: [],
      temMinutaPrincipal: true,
      preAnalise: null,
    });
    expect(apoio.podeAprovarWebri).toBe(false);
    expect(apoio.podeEnviarParaAprovacao).toBe(true);

    // 4) Com exigências -> recomenda EMITIR_NOTA e libera podeEmitirNota
    const nota = avaliarProntidaoValidacaoFinal({
      dossieIniciado: true,
      statusCanonico: 'EM_QUALIFICACAO',
      canHomologar: true,
      contraditorioAoVivoConfirmado: false,
      webriSemaforo: 'VERDE',
      kenVisualConfirmado: false,
      checklist: chkLimpo,
      exigencias: [ex],
      temMinutaPrincipal: true,
      preAnalise: null,
    });
    expect(nota.recomendacao).toBe('EMITIR_NOTA');
    expect(nota.podeEmitirNota).toBe(true);

    // 5) Finalizado -> 3/3 (100%)
    const fin = avaliarProntidaoValidacaoFinal({
      dossieIniciado: true,
      statusCanonico: 'HOMOLOGADO_PARA_WEBRI',
      canHomologar: true,
      contraditorioAoVivoConfirmado: true,
      webriSemaforo: 'VERDE',
      kenVisualConfirmado: true,
      checklist: chkLimpo,
      exigencias: [],
      temMinutaPrincipal: true,
      preAnalise: null,
    });
    expect(fin.jaFinalizado).toBe(true);
    expect(fin.passosConcluidos).toBe(3);
    expect(fin.percentualProgresso).toBe(100);

    // 6) Zero jargão WORM/Gate na engine e na nova aba
    const engineSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/lib/qualificacao-registral/validacao-rapida-engine.ts'),
      'utf8',
    );
    expect(engineSrc.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')).not.toMatch(/\b(WORM|Gate)\b/);

    const mesaSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/qualificacao-registral/MesaQualificacaoClient.tsx'),
      'utf8',
    );
    const startIdx = mesaSrc.indexOf("copilotTab === 'validacao' && (");
    const endIdx = mesaSrc.indexOf("copilotTab === 'contraditorio' && (", startIdx);
    expect(startIdx).toBeGreaterThan(-1);
    expect(endIdx).toBeGreaterThan(startIdx);
    const tabSlice = mesaSrc.slice(startIdx, endIdx);
    expect(tabSlice).toContain('Aprovar para WebRI');
    expect(tabSlice).toContain('Enviar p/ Fila de Aprovação');
    expect(tabSlice).toContain('Registrar Devolução');
    expect(tabSlice).not.toMatch(/\b(WORM|Gate)\b/);
  });

  it('Fase 4 — Painel de Assertividade Real & Aprendizado Contínuo 7º RI', () => {
    // 1) Sem protocolos comparados -> taxas nulas (jamais simula 100%)
    const vazio = calcularPainelAssertividade({
      comparacoes: [],
      totalFinalizadosNoPeriodo: 3,
    });
    expect(vazio.totalProtocolosComparados).toBe(0);
    expect(vazio.semPreQualificacaoCount).toBe(3);
    expect(vazio.taxaAssertividadeGeralPct).toBeNull();
    expect(vazio.taxaConcordanciaExataPct).toBeNull();
    expect(vazio.taxaSemFalsoNegativoPct).toBeNull();

    // 2) Classificação dos 5 cenários reais
    const baseComp = {
      recepcaoProcessoId: 1,
      numeroProtocolo: '655100',
      naturezaTitulo: 'Compra e Venda',
      qualificadorNome: 'Escrevente 1',
      decididoEm: '2026-12-21T18:00:00Z',
      exigenciasFinais: [],
      vereditoIaLabel: 'Apto para revisão final',
      coberturaPct: 85,
      fatoresIa: [],
      modelos7RiIa: [],
    };

    const cExatoApto = {
      ...baseComp,
      recepcaoProcessoId: 1,
      statusFinal: 'HOMOLOGADO_PARA_WEBRI' as const,
      vereditoIa: 'APTO_PARA_REVISAO' as const,
    };
    const cExatoDev = {
      ...baseComp,
      recepcaoProcessoId: 2,
      numeroProtocolo: '655102',
      statusFinal: 'DEVOLVIDO_NOTA' as const,
      vereditoIa: 'EXIGENCIAS_DETECTADAS' as const,
      vereditoIaLabel: 'Exigências detectadas',
      fatoresIa: ['FISCAL_TRIBUTARIO' as const],
      exigenciasFinais: [{ fator: 'FISCAL_TRIBUTARIO' as const, titulo: 'Falta ITBI' }],
    };
    const cAjuste = {
      ...baseComp,
      recepcaoProcessoId: 3,
      numeroProtocolo: '655103',
      statusFinal: 'DEVOLVIDO_NOTA' as const,
      vereditoIa: 'EXIGENCIAS_DETECTADAS' as const,
      vereditoIaLabel: 'Exigências detectadas',
      fatoresIa: ['FISCAL_TRIBUTARIO' as const],
      exigenciasFinais: [
        { fator: 'FISCAL_TRIBUTARIO' as const, titulo: 'Falta ITBI' },
        { fator: 'CONTINUIDADE' as const, titulo: 'Estado civil desatualizado' },
      ],
    };
    const cFalsoPos = {
      ...baseComp,
      recepcaoProcessoId: 4,
      numeroProtocolo: '655104',
      naturezaTitulo: 'Escritura de Partilha',
      statusFinal: 'HOMOLOGADO_PARA_WEBRI' as const,
      vereditoIa: 'EXIGENCIAS_DETECTADAS' as const,
      vereditoIaLabel: 'Exigências detectadas',
      fatoresIa: ['QUALIFICACAO_REPRESENTACAO' as const],
    };
    const cFalsoNeg = {
      ...baseComp,
      recepcaoProcessoId: 5,
      numeroProtocolo: '655105',
      naturezaTitulo: 'Escritura de Partilha',
      statusFinal: 'DEVOLVIDO_NOTA' as const,
      vereditoIa: 'APTO_PARA_REVISAO' as const,
      exigenciasFinais: [{ fator: 'CONTINUIDADE' as const, titulo: 'Falta averbação de óbito' }],
    };
    const cVisual = {
      ...baseComp,
      recepcaoProcessoId: 6,
      numeroProtocolo: '655106',
      statusFinal: 'HOMOLOGADO_PARA_WEBRI' as const,
      vereditoIa: 'PENDENTE_CONFERENCIA_VISUAL' as const,
      vereditoIaLabel: 'Pendente conferência visual',
    };

    expect(classificarConcordanciaItem(cExatoApto)).toBe('CONCORDANCIA_TOTAL');
    expect(classificarConcordanciaItem(cExatoDev)).toBe('CONCORDANCIA_TOTAL');
    expect(classificarConcordanciaItem(cAjuste)).toBe('ACERTO_COM_AJUSTE');
    expect(classificarConcordanciaItem(cFalsoPos)).toBe('FALSO_POSITIVO');
    expect(classificarConcordanciaItem(cFalsoNeg)).toBe('FALSO_NEGATIVO');
    expect(classificarConcordanciaItem(cVisual)).toBe('CONFERENCIA_VISUAL_CONFIRMADA');

    const painel = calcularPainelAssertividade({
      comparacoes: [cExatoApto, cExatoDev, cAjuste, cFalsoPos, cFalsoNeg, cVisual],
      totalFinalizadosNoPeriodo: 7,
    });
    expect(painel.totalProtocolosComparados).toBe(6);
    expect(painel.semPreQualificacaoCount).toBe(1);
    expect(painel.concordanciaTotal).toBe(2);
    expect(painel.acertoComAjuste).toBe(1);
    expect(painel.conferenciaVisualConfirmada).toBe(1);
    expect(painel.falsosPositivos).toBe(1);
    expect(painel.falsosNegativos).toBe(1);
    // Base direcional = 5 (exclui conferência visual)
    expect(painel.taxaAssertividadeGeralPct).toBe(60); // (2 + 1) / 5
    expect(painel.taxaConcordanciaExataPct).toBe(40); // 2 / 5
    expect(painel.taxaSemFalsoNegativoPct).toBe(80); // 4 / 5
    expect(painel.porNatureza.find((n) => n.natureza === 'Compra e Venda')?.taxaAssertividadePct).toBe(100);
    expect(painel.porNatureza.find((n) => n.natureza === 'Escritura de Partilha')?.taxaAssertividadePct).toBe(0);

    // Rascunho de entendimento 7º RI válido e sem jargões WORM/Gate
    expect(painel.divergenciasRecentes).toHaveLength(3);
    for (const div of painel.divergenciasRecentes) {
      expect(div.rascunhoEntendimento7Ri.textoIntegral.length).toBeGreaterThanOrEqual(60);
      expect(div.rascunhoEntendimento7Ri.textoIntegral).not.toMatch(/\b(WORM|Gate)\b/);
    }

    // Contratos de integração no servidor e na UI
    const serverSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/lib/qualificacao-registral/painel-oficial-server.ts'),
      'utf8',
    );
    expect(serverSrc).toContain('ia_pre_qualificacao_fila');
    expect(serverSrc).toContain('calcularPainelAssertividade');

    const painelSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/qualificacao-registral/PainelOficialClient.tsx'),
      'utf8',
    );
    expect(painelSrc).toContain('Assertividade da Qualificação Automática');
    expect(painelSrc).toContain('Salvar como Entendimento 7º RI');
    expect(painelSrc).toContain('cadastrar_memoria');
    expect(painelSrc).toContain('ENTENDIMENTO_7RI');
    expect(painelSrc).not.toMatch(/<header[\s>]/i);
    expect(painelSrc).not.toMatch(/<nav[\s>]/i);
    expect(painelSrc).not.toContain('WORM');
  });

  it('Calibração real 7º RI — ônus não impeditivos, concorrentes consolidados, SQL multi-imóvel e avisos do robô', () => {
    // 1) Classificação de ônus ativos
    const servidao = classificarOnusAtivoMatricula({
      tipo: 'IMOVEL',
      categoria: 'SERVIDAO',
      descricao: 'Servidão gratuita em favor da SABESP.',
    });
    expect(servidao.classificacao).toBe('ONUS_NAO_IMPEDITIVO');
    expect(servidao.severidade).toBe('ATENCAO');
    expect(servidao.incluirNaNota).toBe(false);

    const hipoteca = classificarOnusAtivoMatricula({
      tipo: 'IMOVEL',
      categoria: 'HIPOTECA',
      descricao: 'Hipoteca em favor da Caixa Econômica Federal.',
    });
    expect(hipoteca.classificacao).toBe('GRAVAME_REAL_CONFERENCIA');
    expect(hipoteca.severidade).toBe('ATENCAO');
    expect(hipoteca.incluirNaNota).toBe(false);

    const cnib = classificarOnusAtivoMatricula({
      tipo: 'INDISPONIBILIDADE',
      categoria: 'CNIB',
      descricao: 'Ordem judicial de indisponibilidade.',
    });
    expect(cnib.classificacao).toBe('IMPEDITIVO_JUDICIAL');
    expect(cnib.severidade).toBe('CRITICO');
    expect(cnib.incluirNaNota).toBe(true);

    // 2) Protocolo juridicamente limpo com servidão SABESP + avisos internos do robô + multi-imóvel SQL -> APTO_PARA_REVISAO
    const resLimpo = executarPreAnaliseTituloMatricula({
      dossie: {
        processo: {
          id: 901,
          webriIdentificador: null,
          protocoloLocal: 654901,
          numeroProtocoloExterno: '654901',
          naturezaDescricao: 'Escritura de Partilha',
          roboStatus: 'concluido',
          roboAtualizadoEm: '2026-12-21T19:00:00Z',
          dataBaseProtocolo: '2026-12-21',
          dataLimiteValidade: null,
          dataLimiteTemPendencia: false,
          encerradoEm: null,
          temResumoEscritura: true,
          matriculas: ['242449', '151413'],
          resumoEscrituraJson: {
            NegocioJuridicoPrincipal: 'Escritura de Partilha',
            Vendedores: [
              {
                Nome: 'João da Silva',
                PapelPessoa: 'Outorgante',
                PapelWebRI: 'transmitente',
                EstadoCivilWebRI: 'solteiro',
                Documentos: [{ Tipo: 'CPF', Numero: '123.456.789-09' }],
              },
            ],
            Imoveis: [
              { Matricula: '242449', NumerContribuinte: '116.314.0105-9' },
              { Matricula: '151413', NumerContribuinte: '054.159.0110-8' },
            ],
          },
          verificacoesRoboJson: null,
          resumoEscrituraExtraidoEm: '2026-12-21T19:00:00Z',
        },
        documentos: [],
        matriculas: [
          {
            numeroMatricula: '242449',
            matriculaId: 1,
            ordem: 1,
            origem: 'LV2',
            ultimoAtoSequencia: 5,
            ultimoAtoNumeroTipo: 'R.05',
            totalAtos: 5,
            ultimoAtoSequenciaWebri: 5,
            dataConsultaWebri: '2026-12-21T19:00:00Z',
            titulares: [
              {
                nome: 'João da Silva',
                documento: '12345678909',
                tipoDocumento: 'CPF',
                percentual: '100%',
                dataAtualizacao: null,
              },
            ],
            indisponibilidadesAtivas: [
              {
                tipo: 'IMOVEL',
                categoria: 'ONUS',
                nomeTitular: null,
                descricao: 'Servidão gratuita em favor da SABESP.',
                atoReferencia: 'Av.02',
                textoAtoCompleto: null,
                ativa: true,
                dataAtualizacao: null,
              },
            ],
            indisponibilidadesBaixadas: [],
            filiacoes: [],
          },
          {
            numeroMatricula: '151413',
            matriculaId: 2,
            ordem: 2,
            origem: 'LV2',
            ultimoAtoSequencia: 3,
            ultimoAtoNumeroTipo: 'R.03',
            totalAtos: 3,
            ultimoAtoSequenciaWebri: 3,
            dataConsultaWebri: '2026-12-21T19:00:00Z',
            titulares: [],
            indisponibilidadesAtivas: [],
            indisponibilidadesBaixadas: [],
            filiacoes: [],
          },
        ],
        contraditorios: [],
        exameMaisRecente: null,
        pendencias: [
          { id: 1, arquivoOrigem: null, tipo: 'CONFERIR_CONTRADITORIO', descricao: 'Aviso 1', status: 'ABERTA', documentoPessoa: null, criadoEm: null, atualizadoEm: null },
          { id: 2, arquivoOrigem: null, tipo: 'CONFERIR_CONTRADITORIO', descricao: 'Aviso 2', status: 'ABERTA', documentoPessoa: null, criadoEm: null, atualizadoEm: null },
          { id: 3, arquivoOrigem: null, tipo: 'ERRO_PROCESSAMENTO', descricao: 'Órgão emissor não cadastrado', status: 'ABERTA', documentoPessoa: null, criadoEm: null, atualizadoEm: null },
        ],
        atos: [],
        vvrResultados: [
          {
            id: 1,
            recepcaoDocumentosId: 1,
            matricula: '242449',
            numeroContribuinte: '11631401059',
            valorVenalReferencia: 'R$ 500.000,00',
            endereco: 'Rua A',
            possuiErro: false,
            mensagemErro: null,
            dataConsulta: null,
          },
        ],
        avisosDegradacao: [],
      },
      contraditorioWebri: {
        webriOk: true,
        consultadoEm: '2026-12-21T19:00:00Z',
        duracaoMs: 40,
        semaforo: 'VERDE',
        protocoloConsultado: 654901,
        siplaniaRoboAtualizadoEm: null,
        matriculasConsultadas: [242449],
        protocoloAtual: null,
        matriculas: [],
        concorrentes: [],
        alertas: [],
        avisosDegradacao: [],
      },
    });
    expect(resLimpo.veredito).toBe('APTO_PARA_REVISAO');
    expect(resLimpo.exigenciasSugeridas).toHaveLength(0);
    expect(resLimpo.checagensOk.some((o) => o.titulo.includes('Prioridade e disponibilidade'))).toBe(true);
    expect(resLimpo.divergencias.some((d) => d.titulo.includes('CONFERIR_CONTRADITORIO (2x)'))).toBe(true);

    // 3) Consolidação de 10 protocolos anteriores na mesma matrícula em 1 único alerta
    const muitos = Array.from({ length: 10 }, (_, idx) => ({
      matricula: 266369,
      protocolo: 653000 + idx,
      numPrenotacao: null,
      protocoloEntidade: null,
      situacao: 'ABERTO' as const,
      ativo: true,
      relacaoComAtual: 'ANTERIOR_PRIORITARIO' as const,
      tipoPrenotacao: null,
      tipoPrenotacaoDesc: null,
      tipoEspecialBloqueio: false,
      dtRecep: null,
      dtPrenotacao: null,
      dtExpiraPrn: null,
      dtRetirada: null,
      dtDevolucao: null,
      dataUltimoRegistro: null,
      entrouAposRoboSiplania: false,
    }));
    const resConc = executarPreAnaliseTituloMatricula({
      dossie: {
        processo: {
          id: 902,
          webriIdentificador: null,
          protocoloLocal: 654902,
          numeroProtocoloExterno: '654902',
          naturezaDescricao: 'Venda e Compra',
          roboStatus: 'concluido',
          roboAtualizadoEm: '2026-12-21T19:00:00Z',
          dataBaseProtocolo: '2026-12-21',
          dataLimiteValidade: null,
          dataLimiteTemPendencia: false,
          encerradoEm: null,
          temResumoEscritura: true,
          matriculas: ['266369'],
          resumoEscrituraJson: {},
          verificacoesRoboJson: null,
          resumoEscrituraExtraidoEm: null,
        },
        documentos: [],
        matriculas: [],
        contraditorios: [],
        exameMaisRecente: null,
        pendencias: [],
        atos: [],
        vvrResultados: [],
        avisosDegradacao: [],
      },
      contraditorioWebri: {
        webriOk: true,
        consultadoEm: '2026-12-21T19:00:00Z',
        duracaoMs: 40,
        semaforo: 'VERMELHO',
        protocoloConsultado: 654902,
        siplaniaRoboAtualizadoEm: null,
        matriculasConsultadas: [266369],
        protocoloAtual: null,
        matriculas: [],
        concorrentes: muitos,
        alertas: [],
        avisosDegradacao: [],
      },
    });
    const alertasAnt = resConc.divergencias.filter((d) =>
      d.titulo.includes('protocolos anteriores em aberto na Mat. 266369'),
    );
    expect(alertasAnt).toHaveLength(1);
    expect(alertasAnt[0].titulo).toBe('10 protocolos anteriores em aberto na Mat. 266369');
  });

  it('mapeia cor do selo de acordo com seu significado (Verde, Vermelho, Amarelo, Laranja, Azul, Roxo, Cinza e status semânticos)', () => {
    // Cores explícitas
    expect(statusSeloCorClasses('Verde')).toContain('emerald');
    expect(statusSeloCorClasses('VERDE')).toContain('emerald');
    expect(statusSeloCorClasses('Green')).toContain('emerald');
    expect(statusSeloCorClasses('Vermelho')).toContain('rose');
    expect(statusSeloCorClasses('VERMELHA')).toContain('rose');
    expect(statusSeloCorClasses('Red')).toContain('rose');
    expect(statusSeloCorClasses('Amarelo')).toContain('amber');
    expect(statusSeloCorClasses('YELLOW')).toContain('amber');
    expect(statusSeloCorClasses('Laranja')).toContain('orange');
    expect(statusSeloCorClasses('Orange')).toContain('orange');
    expect(statusSeloCorClasses('Azul')).toContain('sky');
    expect(statusSeloCorClasses('Blue')).toContain('sky');
    expect(statusSeloCorClasses('Roxo')).toContain('purple');
    expect(statusSeloCorClasses('Purple')).toContain('purple');
    expect(statusSeloCorClasses('Cinza')).toContain('slate');

    // Positivos / conformes
    for (const s of ['Concluído', 'Aprovado', 'OK', 'Vigente', 'Sem pendências', 'Sem erros', 'Gravado', 'Livre']) {
      expect(statusSeloCorClasses(s), s).toContain('emerald');
    }

    // Negativos / críticos (precedência antes dos positivos)
    for (const s of [
      'Reprovado',
      'Inapto',
      'Inválido',
      'Incorreto',
      'Não conforme',
      'Revogada',
      'Suspensa',
      'IMPEDITIVO',
      'Erro',
      'Falha',
      'Bloqueado',
    ]) {
      expect(statusSeloCorClasses(s), s).toContain('rose');
    }

    // Atenção / parcial / pendência
    for (const s of [
      'Pendente',
      'Atenção',
      'Aprovado com ressalvas',
      'Concluído com pendências',
      'A_VALIDAR',
      'Alterada',
    ]) {
      expect(statusSeloCorClasses(s), s).toContain('amber');
    }

    // Informativo / em andamento
    for (const s of ['INFO', 'Em andamento', 'Em análise', 'EM_QUALIFICACAO']) {
      expect(statusSeloCorClasses(s), s).toContain('sky');
    }

    // Conferência visual
    expect(statusSeloCorClasses('Conferência visual')).toContain('orange');

    // Neutro / N/A / vazio
    for (const s of ['N_A', 'N/A', 'Não se aplica', 'SEM_SITUACAO', 'Texto qualquer desconhecido', null, undefined, '']) {
      expect(statusSeloCorClasses(s), String(s)).toContain('slate');
    }
  });

  it('corrige continuidade do protocolo real 651853 (preposições, RG sem DV, DOCUMENTO_NOVO_PROTOCOLO, cônjuge anuente e partilha)', () => {
    expect(normalizarNomeSemPreposicoes('FABIANA DE OMENA DEOGENES PESSOA')).toBe(
      normalizarNomeSemPreposicoes('FABIANA OMENA DEOGENES PESSOA'),
    );
    expect(rgsCoincidem('23635770', '236357700')).toBe(true);
    expect(rgsCoincidem('18582668', '185826684')).toBe(true);
    expect(rgsCoincidem('123456', '1234567')).toBe(false);

    // 1) Caso real do protocolo 651853 (Mat. 144.277, R. 03)
    const res651853 = executarPreAnaliseTituloMatricula({
      dossie: {
        processo: {
          id: 1051,
          webriIdentificador: null,
          protocoloLocal: 651853,
          numeroProtocoloExterno: '651853',
          naturezaDescricao: 'Escritura',
          roboStatus: 'concluido',
          roboAtualizadoEm: '2026-12-16T14:04:06.200Z',
          dataBaseProtocolo: '2026-11-30',
          dataLimiteValidade: '2026-12-29',
          dataLimiteTemPendencia: false,
          encerradoEm: null,
          temResumoEscritura: true,
          matriculas: ['144277'],
          resumoEscrituraJson: {
            NegocioJuridicoPrincipal: 'Compra e Venda',
            Vendedores: [
              {
                Nome: 'EDUARDO PIERETTI PESSOA',
                PapelPessoa: 'Outorgante',
                CasadoCom: 'FABIANA OMENA DEOGENES PESSOA',
                EstadoCivilWebRI: 'casado',
                Documentos: [
                  { Tipo: 'RG', Numero: '18582668' },
                  { Tipo: 'CPF', Numero: '11581157843' },
                ],
              },
              {
                Nome: 'FABIANA OMENA DEOGENES PESSOA',
                PapelPessoa: 'Outorgante',
                CasadoCom: 'EDUARDO PIERETTI PESSOA',
                EstadoCivilWebRI: 'casado',
                Documentos: [
                  { Tipo: 'RG', Numero: '23635770' },
                  { Tipo: 'CPF', Numero: '19480620898' },
                ],
              },
            ],
            Compradores: [
              {
                Nome: 'VIVIANE MARIA DA COSTA',
                PapelPessoa: 'Outorgado',
                EstadoCivilWebRI: 'solteiro',
                Documentos: [
                  { Tipo: 'RG', Numero: '275266461' },
                  { Tipo: 'CPF', Numero: '24548470867' },
                ],
              },
              {
                Nome: 'VAGNO HERMES DA SILVA',
                PapelPessoa: 'Outorgado',
                EstadoCivilWebRI: 'solteiro',
                Documentos: [
                  { Tipo: 'RG', Numero: '24520245' },
                  { Tipo: 'CPF', Numero: '18314061875' },
                ],
              },
            ],
          },
          verificacoesRoboJson: null,
          resumoEscrituraExtraidoEm: null,
        },
        documentos: [
          {
            id: 1,
            recepcaoProcessosId: 1051,
            nomeArquivo: '651853_titulo.pdf',
            caminhoArquivo: 'K:/doc/651853_titulo.pdf',
            origemArmazenamento: 'SIPLANIA',
            isTitulo: true,
            isReurb: false,
            entrada: 1,
            qtdPaginasOcr: 20,
          },
        ],
        matriculas: [
          {
            numeroMatricula: '144277',
            matriculaId: 144277,
            ordem: 1,
            origem: 'titulo',
            ultimoAtoSequencia: 5,
            ultimoAtoNumeroTipo: 'Av.5',
            totalAtos: 6,
            ultimoAtoSequenciaWebri: 7,
            dataConsultaWebri: '2026-12-21T19:00:00Z',
            titulares: [
              {
                nome: 'FABIANA DE OMENA DEOGENES PESSOA',
                documento: '236357700',
                tipoDocumento: 'RG',
                percentual: '50%',
                dataAtualizacao: '2026-12-01T11:29:16.318Z',
              },
              {
                nome: 'EDUARDO PIERETTI PESSOA',
                documento: '185826684',
                tipoDocumento: 'RG',
                percentual: '50%',
                dataAtualizacao: '2026-12-01T11:29:16.318Z',
              },
            ],
            indisponibilidadesAtivas: [],
            indisponibilidadesBaixadas: [],
            filiacoes: [],
          },
        ],
        contraditorios: [],
        exameMaisRecente: null,
        pendencias: [
          {
            id: 1,
            tipo: 'DOCUMENTO_NOVO_PROTOCOLO',
            status: 'Pendente',
            descricao: 'O robô acrescentou 1 arquivo(s) a este protocolo.',
            arquivoOrigem: '651853',
            documentoPessoa: null,
            criadoEm: null,
            atualizadoEm: null,
          },
        ],
        atos: [],
        vvrResultados: [],
        avisosDegradacao: [],
      },
      contraditorioWebri: {
        webriOk: true,
        consultadoEm: '2026-12-21T19:00:00Z',
        duracaoMs: 40,
        semaforo: 'VERDE',
        protocoloConsultado: 651853,
        siplaniaRoboAtualizadoEm: '2026-12-16T14:04:06.200Z',
        matriculasConsultadas: [144277],
        protocoloAtual: null,
        matriculas: [],
        concorrentes: [],
        alertas: [],
        avisosDegradacao: [],
      },
    });

    expect(res651853.motorVersao).toBe(PRE_ANALISE_MOTOR_VERSAO);
    expect(res651853.veredito).toBe('APTO_PARA_REVISAO');
    expect(res651853.exigenciasSugeridas).toHaveLength(0);
    expect(
      res651853.divergencias.some((d) => d.titulo.includes('não localizado')),
    ).toBe(false);
    expect(
      res651853.divergencias.some(
        (d) =>
          d.origem === 'ROBO_SIPLANIA' &&
          d.titulo.includes('DOCUMENTO_NOVO_PROTOCOLO') &&
          d.incluirNaNota === false,
      ),
    ).toBe(true);
    expect(
      res651853.checklistSugerido.find((c) => c.codigo === 'cadeia_continuidade')?.statusSugerido,
    ).toBe('OK');
    expect(
      res651853.checklistSugerido.find((c) => c.codigo === 'onus_cnib_constrijud')?.statusSugerido,
    ).toBe('OK');

    // Invalidação automática de cache de motor v1
    expect(
      isPreQualificacaoDesatualizada(
        {
          motorVersao: 1,
          recepcaoProcessoId: 1051,
          numeroProtocolo: '651853',
          roboAtualizadoEm: '2026-12-16T14:04:06.200Z',
          veredito: 'EXIGENCIAS_DETECTADAS',
          vereditoLabel: 'Exigências detectadas',
          coberturaPct: 100,
          coberturaFaixa: 'ALTA',
          criticos: 1,
          atencao: 1,
          ok: 2,
          exigencias: 2,
          atos: 5,
          webriSemaforo: 'VERDE',
          modelos7Ri: ['CONT-002'],
          executadoPorNome: 'Teste',
          geradoEm: '2026-12-21T22:24:37.326Z',
        },
        '2026-12-16T14:04:06.200Z',
      ),
    ).toBe(true);

    // 2) Cônjuge anuente (RICARDO + GRACIELE) não gera CRITICO "não localizado"
    const resConjuge = executarPreAnaliseTituloMatricula({
      dossie: {
        processo: {
          id: 3308,
          webriIdentificador: null,
          protocoloLocal: 654191,
          numeroProtocoloExterno: '654191',
          naturezaDescricao: 'Venda e Compra Simples - Escritura',
          roboStatus: 'concluido',
          roboAtualizadoEm: '2026-12-21T18:00:00Z',
          dataBaseProtocolo: '2026-12-21',
          dataLimiteValidade: null,
          dataLimiteTemPendencia: false,
          encerradoEm: null,
          temResumoEscritura: true,
          matriculas: ['37044'],
          resumoEscrituraJson: {
            Vendedores: [
              {
                Nome: 'RICARDO ENEAS DE LIMA',
                PapelPessoa: 'Outorgante',
                CasadoCom: 'GRACIELE NUNES GAGNO ENEAS',
                EstadoCivilWebRI: 'casado',
                Documentos: [
                  { Tipo: 'RG', Numero: '362929488' },
                  { Tipo: 'CPF', Numero: '25485532802' },
                ],
              },
              {
                Nome: 'GRACIELE NUNES GAGNO ENEAS',
                PapelPessoa: 'Outorgante',
                CasadoCom: 'RICARDO ENEAS DE LIMA',
                EstadoCivilWebRI: 'casada',
                Documentos: [
                  { Tipo: 'RG', Numero: '37773434' },
                  { Tipo: 'CPF', Numero: '07422790733' },
                ],
              },
            ],
          },
          verificacoesRoboJson: null,
          resumoEscrituraExtraidoEm: null,
        },
        documentos: [],
        matriculas: [
          {
            numeroMatricula: '37044',
            matriculaId: 37044,
            ordem: 1,
            origem: 'titulo',
            ultimoAtoSequencia: 8,
            ultimoAtoNumeroTipo: null,
            totalAtos: 8,
            ultimoAtoSequenciaWebri: 8,
            dataConsultaWebri: null,
            titulares: [
              {
                nome: 'RICARDO ENEAS DE LIMA',
                documento: '362929488',
                tipoDocumento: 'RG',
                percentual: '100%',
                dataAtualizacao: null,
              },
            ],
            indisponibilidadesAtivas: [],
            indisponibilidadesBaixadas: [],
            filiacoes: [],
          },
        ],
        contraditorios: [],
        exameMaisRecente: null,
        pendencias: [],
        atos: [],
        vvrResultados: [],
        avisosDegradacao: [],
      },
      contraditorioWebri: null,
    });
    expect(
      resConjuge.divergencias.some(
        (d) =>
          d.severidade === 'CRITICO' && d.titulo.includes('GRACIELE NUNES GAGNO ENEAS'),
      ),
    ).toBe(false);
    expect(
      resConjuge.divergencias.some(
        (d) =>
          d.fator === 'QUALIFICACAO_REPRESENTACAO' &&
          d.titulo.includes('Cônjuge anuente "GRACIELE NUNES GAGNO ENEAS"') &&
          d.incluirNaNota === false,
      ),
    ).toBe(true);

    // 3) Escritura de Partilha consolida cadeia sucessória como ATENCAO (não CRITICO)
    const resPartilha = executarPreAnaliseTituloMatricula({
      dossie: {
        processo: {
          id: 3290,
          webriIdentificador: null,
          protocoloLocal: 654180,
          numeroProtocoloExterno: '654180',
          naturezaDescricao: 'Escritura de Partilha',
          roboStatus: 'concluido',
          roboAtualizadoEm: '2026-12-21T18:00:00Z',
          dataBaseProtocolo: '2026-12-21',
          dataLimiteValidade: null,
          dataLimiteTemPendencia: false,
          encerradoEm: null,
          temResumoEscritura: true,
          matriculas: ['195362'],
          resumoEscrituraJson: {
            Vendedores: [
              { Nome: 'REMY DE OLIVEIRA SILVA', PapelPessoa: 'Outorgante', Documentos: [{ Tipo: 'CPF', Numero: '07218230849' }] },
              { Nome: 'JULIANA HIERRO SILVA', PapelPessoa: 'Outorgante', Documentos: [{ Tipo: 'CPF', Numero: '30686450850' }] },
              { Nome: 'MARCELO HIERRO SILVA', PapelPessoa: 'Outorgante', Documentos: [{ Tipo: 'CPF', Numero: '28989762880' }] },
            ],
          },
          verificacoesRoboJson: null,
          resumoEscrituraExtraidoEm: null,
        },
        documentos: [],
        matriculas: [
          {
            numeroMatricula: '195362',
            matriculaId: 195362,
            ordem: 1,
            origem: 'titulo',
            ultimoAtoSequencia: 4,
            ultimoAtoNumeroTipo: null,
            totalAtos: 4,
            ultimoAtoSequenciaWebri: 4,
            dataConsultaWebri: null,
            titulares: [
              {
                nome: 'Carmen Hierro Torné',
                documento: '52571609',
                tipoDocumento: 'RG',
                percentual: '50%',
                dataAtualizacao: null,
              },
            ],
            indisponibilidadesAtivas: [],
            indisponibilidadesBaixadas: [],
            filiacoes: [],
          },
        ],
        contraditorios: [],
        exameMaisRecente: null,
        pendencias: [],
        atos: [],
        vvrResultados: [],
        avisosDegradacao: [],
      },
      contraditorioWebri: null,
    });
    expect(
      resPartilha.divergencias.filter(
        (d) => d.fator === 'CONTINUIDADE' && d.severidade === 'CRITICO',
      ),
    ).toHaveLength(0);
    expect(
      resPartilha.divergencias.some(
        (d) =>
          d.fator === 'CONTINUIDADE' &&
          d.severidade === 'ATENCAO' &&
          d.incluirNaNota === false &&
          d.titulo.includes('cadeia sucessória/aquisitiva de 3 outorgante(s)'),
      ),
    ).toBe(true);

    // 4) Terceiro realmente estranho em Compra e Venda continua CRITICO
    const resEstranho = executarPreAnaliseTituloMatricula({
      dossie: {
        processo: {
          id: 9999,
          webriIdentificador: null,
          protocoloLocal: 659999,
          numeroProtocoloExterno: '659999',
          naturezaDescricao: 'Venda e Compra Simples - Escritura',
          roboStatus: 'concluido',
          roboAtualizadoEm: '2026-12-21T18:00:00Z',
          dataBaseProtocolo: '2026-12-21',
          dataLimiteValidade: null,
          dataLimiteTemPendencia: false,
          encerradoEm: null,
          temResumoEscritura: true,
          matriculas: ['144277'],
          resumoEscrituraJson: {
            Vendedores: [
              {
                Nome: 'TERCEIRO ESTRANHO DA SILVA',
                PapelPessoa: 'Outorgante',
                Documentos: [{ Tipo: 'CPF', Numero: '52998224725' }],
              },
            ],
          },
          verificacoesRoboJson: null,
          resumoEscrituraExtraidoEm: null,
        },
        documentos: [],
        matriculas: [
          {
            numeroMatricula: '144277',
            matriculaId: 144277,
            ordem: 1,
            origem: 'titulo',
            ultimoAtoSequencia: 5,
            ultimoAtoNumeroTipo: null,
            totalAtos: 5,
            ultimoAtoSequenciaWebri: 5,
            dataConsultaWebri: null,
            titulares: [
              {
                nome: 'FABIANA DE OMENA DEOGENES PESSOA',
                documento: '236357700',
                tipoDocumento: 'RG',
                percentual: '50%',
                dataAtualizacao: null,
              },
            ],
            indisponibilidadesAtivas: [],
            indisponibilidadesBaixadas: [],
            filiacoes: [],
          },
        ],
        contraditorios: [],
        exameMaisRecente: null,
        pendencias: [],
        atos: [],
        vvrResultados: [],
        avisosDegradacao: [],
      },
      contraditorioWebri: null,
    });
    expect(
      resEstranho.divergencias.some(
        (d) =>
          d.fator === 'CONTINUIDADE' &&
          d.severidade === 'CRITICO' &&
          d.incluirNaNota === true &&
          d.titulo.includes('TERCEIRO ESTRANHO DA SILVA'),
      ),
    ).toBe(true);

    // 5) CPF divergente entre dois CPFs reais continua gerando cpfCnpjDivergente = true
    const matchCpfDiv = corresponderTransmitenteComTitular(
      {
        nome: 'JOAO DE SOUZA',
        documentoTipo: 'CPF',
        documentoNumero: '123.456.789-09',
        documentos: [{ tipo: 'CPF', numero: '123.456.789-09' }],
      },
      [
        {
          matricula: '100',
          nome: 'JOAO SOUZA',
          documento: '98765432100',
          tipoDocumento: 'CPF',
          percentual: '100%',
        },
      ],
    );
    expect(matchCpfDiv?.cpfCnpjDivergente).toBe(true);

    // 6) Titular enriquecido com CPF/CNPJ de public.matriculajson casa na prioridade #1 (CPF_CNPJ_EXATO)
    const matchEnriquecido = corresponderTransmitenteComTitular(
      {
        nome: 'FABIANA OMENA DEOGENES PESSOA',
        documentoTipo: 'CPF',
        documentoNumero: '19480620898',
        documentos: [
          { tipo: 'CPF', numero: '19480620898' },
          { tipo: 'RG', numero: '23635770' },
        ],
      },
      [
        {
          matricula: '144277',
          nome: 'FABIANA DE OMENA DEOGENES PESSOA',
          documento: '236357700',
          tipoDocumento: 'RG',
          documentos: [
            { tipo: 'CPF', numero: '194.806.208-98' },
            { tipo: 'RG', numero: '23.635.770-0-SSP/SP' },
          ],
          percentual: '50%',
        },
      ],
    );
    expect(matchEnriquecido).toMatchObject({
      tipoMatch: 'CPF_CNPJ_EXATO',
      cpfCnpjDivergente: false,
    });
  });

  it('consolida múltiplos atos (Compra e Venda + Alienação Fiduciária) no .docx e bloqueia boilerplate vazio do SiplanIA', () => {
    expect(resolverNomeAtoSrei(10)).toBe('Compra e venda');
    expect(resolverNomeAtoSrei(63)).toBe('Alienação fiduciária');
    expect(resolverNomeAtoSrei(null, 'Hipoteca')).toBe('Hipoteca');

    const textoR06Real =
      'R 06, em (Aguardando Registro) - (PRENOTAÇÃO nº 651853 de 30/11/2026). Pelo instrumento particular de 19/11/2026, EDUARDO e FABIANA VENDERAM a VIVIANE e VAGNO pelo valor de R$ 1.050.000,00.';
    const boilerplateR07Siplania =
      'Registro 7/144277 Em 06 de abril de 2022\nPela Escritura Pública do 1ºTabelião de Notas de São Paulo, datado de 25 de janeiro de 2024,\nEmolumentos: | Estado: | Total:\nR$ […] | R$ […] | R$ […]';
    const textoR07WebriReal =
      'R. 07, em (aguardando registro!)- (PRENOTAÇÃO nº 651.853 de 30/11/2026). Pelo instrumento particular de 19/11/2026, VIVIANE MARIA DA COSTA e VAGNO HERMES DA SILVA ALIENARAM FIDUCIARIAMENTE o imóvel ao BANCO SANTANDER (BRASIL) S/A, para garantia da dívida de R$400.000,00.';

    expect(isTemplateIncompletoSiplania(textoR06Real)).toBe(false);
    expect(isTemplateIncompletoSiplania(textoR07WebriReal)).toBe(false);
    expect(isTemplateIncompletoSiplania(boilerplateR07Siplania)).toBe(true);
    expect(isTemplateIncompletoSiplania('')).toBe(true);

    const atos = [
      {
        id: 622,
        tipoAto: 'Registro',
        sequencia: '6',
        livro: '144277',
        sreiAtoCatalogoId: 10,
        ultimaVersaoTexto: textoR06Real,
        notaRegistroTexto: textoR06Real,
      },
      {
        id: 623,
        tipoAto: 'Registro',
        sequencia: '7',
        livro: '144277',
        sreiAtoCatalogoId: 63,
        ultimaVersaoTexto: boilerplateR07Siplania,
        notaRegistroTexto: boilerplateR07Siplania,
      },
    ];

    // Sem override: inclui R.06 e R.07 com aviso pendente (jamais imprime texto falso de 2022/2024)
    const consSemOverride = montarMinutaConsolidadaAtos(atos);
    expect(consSemOverride.itens).toHaveLength(2);
    expect(consSemOverride.qtdIncompletos).toBe(1);
    expect(consSemOverride.textoConsolidado).toContain('R.06 — Registro — Compra e venda');
    expect(consSemOverride.textoConsolidado).toContain('R.07 — Registro — Alienação fiduciária');
    expect(consSemOverride.textoConsolidado).toContain('MINUTA PENDENTE');
    expect(consSemOverride.textoConsolidado).not.toContain('06 de abril de 2022');

    // Com override manual no R.07: exporta os dois atos completos no .docx
    const consComOverride = montarMinutaConsolidadaAtos(atos, {
      overridesPorAtoId: { 623: textoR07WebriReal },
    });
    expect(consComOverride.qtdIncompletos).toBe(0);
    expect(consComOverride.textoConsolidado).toContain('ALIENARAM FIDUCIARIAMENTE');

    const docxBytes = gerarDocxMinutaQualificacao({
      tenantNome: '7º Oficial de Registro de Imóveis de São Paulo',
      numeroProtocolo: '651853',
      matriculas: ['144277'],
      statusGateLabel: 'HOMOLOGADO_PARA_WEBRI',
      hashSha256Conteudo: 'abc123',
      emitidoEm: new Date('2026-12-21T23:00:00Z'),
      textoOuRtf: '',
      atos: consComOverride.itens.map((i) => ({
        codigoAto: i.codigoAto,
        tipoAto: i.tipoAto,
        nomeNegocio: i.nomeNegocio,
        matricula: i.matricula,
        textoOuRtf: i.textoOuRtf,
        templateIncompleto: i.templateIncompleto,
      })),
    });
    const xmlText = Buffer.from(docxBytes).toString('utf8');
    expect(xmlText).toContain('R.06');
    expect(xmlText).toContain('Compra e venda');
    expect(xmlText).toContain('R.07');
    expect(xmlText).toContain('Alienação fiduciária');
    expect(xmlText).toContain('ALIENARAM FIDUCIARIAMENTE');
  });

  it('motor v4: elimina os 5 falsos bloqueios reais preservando todas as travas de segurança', () => {
    expect(PRE_ANALISE_MOTOR_VERSAO).toBeGreaterThanOrEqual(4);
    expect(normalizarCorExameIa('Vermelha')).toBe('VERMELHO');
    expect(normalizarCorExameIa('amarela')).toBe('AMARELO');
    expect(normalizarCorExameIa('Verde')).toBe('VERDE');
    expect(normalizarCorExameIa('red')).toBe('VERMELHO');
    expect(normalizarCorExameIa('green')).toBe('VERDE');

    const baseWebriVerde = (protocolo: number, mat: number) => ({
      webriOk: true,
      consultadoEm: '2026-12-22T16:40:00Z',
      duracaoMs: 30,
      semaforo: 'VERDE' as const,
      protocoloConsultado: protocolo,
      siplaniaRoboAtualizadoEm: '2026-12-22T16:00:00Z',
      matriculasConsultadas: [mat],
      protocoloAtual: null,
      matriculas: [],
      concorrentes: [],
      alertas: [],
      avisosDegradacao: [],
    });

    // 1) Caso 654301 — Partilha com casal co-titular na mesma matrícula (25% + 25% = 50%)
    const res654301 = executarPreAnaliseTituloMatricula({
      dossie: {
        processo: {
          id: 3377,
          webriIdentificador: null,
          protocoloLocal: 654301,
          numeroProtocoloExterno: '654301',
          naturezaDescricao: 'Escritura de Partilha',
          roboStatus: 'concluido',
          roboAtualizadoEm: '2026-12-22T16:24:00Z',
          dataBaseProtocolo: '2026-12-22',
          dataLimiteValidade: '2027-01-21',
          dataLimiteTemPendencia: false,
          encerradoEm: null,
          temResumoEscritura: true,
          matriculas: ['246384'],
          resumoEscrituraJson: {
            NegocioJuridicoPrincipal: 'Partilha por óbito',
            Vendedores: [
              {
                Nome: 'IZILDA GIORGE PERDUCA',
                PapelPessoa: 'Outorgante',
                PapelWebRI: 'transmitente',
                EstadoCivil: 'viúvo',
                CasadoCom: 'Pedro Felice Perduca',
                CPFConjuge: '24368954815',
                PercentualTransacao: '50%',
                Documentos: [{ Tipo: 'CPF', Numero: '28387779806' }],
              },
              {
                Nome: 'PEDRO FELICE PERDUCA',
                PapelPessoa: 'Outorgante',
                PapelWebRI: 'transmitente',
                EstadoCivil: 'casado',
                CasadoCom: 'Izilda Giorge Perduca',
                CPFConjuge: '28387779806',
                PercentualTransacao: null,
                Documentos: [{ Tipo: 'CPF', Numero: '24368954815' }],
              },
            ],
          },
          verificacoesRoboJson: null,
          resumoEscrituraExtraidoEm: null,
        },
        documentos: [{ id: 23512, recepcaoProcessosId: 3377, nomeArquivo: 'partilha.pdf', caminhoArquivo: null, origemArmazenamento: null, isTitulo: true, isReurb: false, entrada: 1, qtdPaginasOcr: 10 }],
        matriculas: [
          {
            numeroMatricula: '246384',
            matriculaId: null,
            ordem: 1,
            origem: 'contraditorio',
            totalAtos: 4,
            ultimoAtoSequencia: 3,
            ultimoAtoNumeroTipo: 'R.03',
            ultimoAtoSequenciaWebri: 3,
            dataConsultaWebri: null,
            titulares: [
              { nome: 'PEDRO FELICE PERDUCA', documento: '24368954815', tipoDocumento: 'CPF', percentual: '25%', dataAtualizacao: null },
              { nome: 'IZILDA GIORGE PERDUCA', documento: '28387779806', tipoDocumento: 'CPF', percentual: '25%', dataAtualizacao: null },
              { nome: 'PAULO DOMENICO PERDUCA', documento: '57587906800', tipoDocumento: 'CPF', percentual: '25%', dataAtualizacao: null },
              { nome: 'MARY GOMES MATOS PERDUCA', documento: '70150397887', tipoDocumento: 'CPF', percentual: '25%', dataAtualizacao: null },
            ],
            indisponibilidadesAtivas: [],
            indisponibilidadesBaixadas: [],
            filiacoes: [],
          },
        ],
        contraditorios: [],
        exameMaisRecente: null,
        pendencias: [],
        atos: [],
        vvrResultados: [],
        avisosDegradacao: [],
      },
      contraditorioWebri: baseWebriVerde(654301, 246384),
    });
    expect(res654301.veredito).not.toBe('BLOQUEIO_PRIORIDADE_OU_ONUS');
    expect(
      res654301.checagensOk.some((ok) => ok.titulo.includes('compatível com a soma do casal')),
    ).toBe(true);

    // Contra-exemplo 654301: 75% > 50% do casal continua BLOQUEIO_PRIORIDADE_OU_ONUS
    const res654301Excesso = executarPreAnaliseTituloMatricula({
      dossie: {
        processo: {
          id: 3377,
          webriIdentificador: null,
          protocoloLocal: 654301,
          numeroProtocoloExterno: '654301',
          naturezaDescricao: 'Escritura de Partilha',
          roboStatus: 'concluido',
          roboAtualizadoEm: '2026-12-22T16:24:00Z',
          dataBaseProtocolo: '2026-12-22',
          dataLimiteValidade: '2027-01-21',
          dataLimiteTemPendencia: false,
          encerradoEm: null,
          temResumoEscritura: true,
          matriculas: ['246384'],
          resumoEscrituraJson: {
            Vendedores: [
              {
                Nome: 'IZILDA GIORGE PERDUCA',
                PapelPessoa: 'Outorgante',
                EstadoCivil: 'viúvo',
                CasadoCom: 'Pedro Felice Perduca',
                CPFConjuge: '24368954815',
                PercentualTransacao: '75%',
                Documentos: [{ Tipo: 'CPF', Numero: '28387779806' }],
              },
            ],
          },
          verificacoesRoboJson: null,
          resumoEscrituraExtraidoEm: null,
        },
        documentos: [{ id: 23512, recepcaoProcessosId: 3377, nomeArquivo: 'partilha.pdf', caminhoArquivo: null, origemArmazenamento: null, isTitulo: true, isReurb: false, entrada: 1, qtdPaginasOcr: 10 }],
        matriculas: [
          {
            numeroMatricula: '246384',
            matriculaId: null,
            ordem: 1,
            origem: 'contraditorio',
            totalAtos: 4,
            ultimoAtoSequencia: 3,
            ultimoAtoNumeroTipo: 'R.03',
            ultimoAtoSequenciaWebri: 3,
            dataConsultaWebri: null,
            titulares: [
              { nome: 'PEDRO FELICE PERDUCA', documento: '24368954815', tipoDocumento: 'CPF', percentual: '25%', dataAtualizacao: null },
              { nome: 'IZILDA GIORGE PERDUCA', documento: '28387779806', tipoDocumento: 'CPF', percentual: '25%', dataAtualizacao: null },
            ],
            indisponibilidadesAtivas: [],
            indisponibilidadesBaixadas: [],
            filiacoes: [],
          },
        ],
        contraditorios: [],
        exameMaisRecente: null,
        pendencias: [],
        atos: [],
        vvrResultados: [],
        avisosDegradacao: [],
      },
      contraditorioWebri: baseWebriVerde(654301, 246384),
    });
    expect(res654301Excesso.veredito).toBe('BLOQUEIO_PRIORIDADE_OU_ONUS');

    // 2) Caso 654292 — Doação com "100%" apenas sintetizado no ato_processo (resumo=null)
    const build654292 = (pctResumo: string | null) =>
      executarPreAnaliseTituloMatricula({
        dossie: {
          processo: {
            id: 3368,
            webriIdentificador: null,
            protocoloLocal: 654292,
            numeroProtocoloExterno: '654292',
            naturezaDescricao: 'Escritura',
            roboStatus: 'concluido',
            roboAtualizadoEm: '2026-12-22T15:08:00Z',
            dataBaseProtocolo: '2026-12-22',
            dataLimiteValidade: '2027-01-21',
            dataLimiteTemPendencia: false,
            encerradoEm: null,
            temResumoEscritura: true,
            matriculas: ['125449'],
            resumoEscrituraJson: {
              NegocioJuridicoPrincipal: 'Doação',
              Vendedores: [
                {
                  Nome: 'RUBENS SIMONCELLO',
                  PapelPessoa: 'Outorgante',
                  PapelWebRI: 'doador(a)',
                  EstadoCivil: 'viúvo',
                  PercentualTransacao: pctResumo,
                  Documentos: [{ Tipo: 'CPF', Numero: '00748684891' }],
                },
              ],
            },
            verificacoesRoboJson: null,
            resumoEscrituraExtraidoEm: null,
          },
          documentos: [{ id: 23462, recepcaoProcessosId: 3368, nomeArquivo: 'doacao_itcmd.pdf', caminhoArquivo: null, origemArmazenamento: null, isTitulo: true, isReurb: false, entrada: 1, qtdPaginasOcr: 10 }],
          matriculas: [
            {
              numeroMatricula: '125449',
              matriculaId: null,
              ordem: 1,
              origem: 'contraditorio',
              totalAtos: 6,
              ultimoAtoSequencia: 5,
              ultimoAtoNumeroTipo: 'R.05',
              ultimoAtoSequenciaWebri: 5,
              dataConsultaWebri: null,
              titulares: [
                { nome: 'RUBENS SIMONCELLO', documento: '00748684891', tipoDocumento: 'CPF', percentual: '1/2', dataAtualizacao: null },
                { nome: 'MARGARETE SIMONCELLO NANNINI', documento: '03235784896', tipoDocumento: 'CPF', percentual: '1/2', dataAtualizacao: null },
              ],
              indisponibilidadesAtivas: [],
              indisponibilidadesBaixadas: [],
              filiacoes: [],
            },
          ],
          contraditorios: [],
          exameMaisRecente: null,
          pendencias: [],
          atos: [
            {
              id: 2676,
              tipoAto: 'Registro',
              livro: '2',
              sequencia: '6',
              origemRegistro: 'ia',
              sreiAtoCatalogoId: 13,
              dataRegistro: null,
              registradoEm: null,
              participantes: [
                {
                  Nome: 'RUBENS SIMONCELLO',
                  TipoParticipacao: 'Outorgante',
                  PercentualTransacao: '100%',
                  Documentos: [{ Tipo: 'CPF', Numero: '00748684891' }],
                },
              ],
              matriculaRef: '125449',
              custas: null,
              notaRegistroTexto: null,
              ultimaVersaoTexto: null,
              ultimaVersaoOrigem: null,
              ultimaVersaoEm: null,
            },
          ],
          vvrResultados: [],
          avisosDegradacao: [],
        },
        contraditorioWebri: baseWebriVerde(654292, 125449),
      });

    const res654292Ato = build654292(null);
    expect(res654292Ato.veredito).not.toBe('BLOQUEIO_PRIORIDADE_OU_ONUS');
    expect(
      res654292Ato.divergencias.some(
        (d) =>
          d.severidade === 'ATENCAO' &&
          d.titulo.includes('Conferir fração ideal transmitida por RUBENS SIMONCELLO'),
      ),
    ).toBe(true);

    // Contra-exemplo 654292: "100%" explícito no resumoEscrituraJson continua BLOQUEIO_PRIORIDADE_OU_ONUS
    const res654292Resumo = build654292('100%');
    expect(res654292Resumo.veredito).toBe('BLOQUEIO_PRIORIDADE_OU_ONUS');

    // 3) Casos 654289 e 654287 — Matrícula-mãe 65628 (20+ fracionários + Seção C Verde + construtora + protocolos + ITBI Vermelha)
    const fracionarios65628 = Array.from({ length: 24 }, (_, idx) => ({
      nome: `COMPRADOR FRACIONARIO ${idx + 1}`,
      documento: null,
      tipoDocumento: null,
      percentual: '0,001410%',
      dataAtualizacao: null,
    }));

    const build65628 = (opts: { corSecaoH: 'Vermelha' | 'Verde'; tipoEspecialBloqueio?: boolean; matriculaComum?: boolean }) =>
      executarPreAnaliseTituloMatricula({
        dossie: {
          processo: {
            id: opts.corSecaoH === 'Vermelha' ? 3359 : 3357,
            webriIdentificador: null,
            protocoloLocal: opts.corSecaoH === 'Vermelha' ? 654289 : 654287,
            numeroProtocoloExterno: opts.corSecaoH === 'Vermelha' ? '654289' : '654287',
            naturezaDescricao: 'Venda e Compra Simples - Instrumento',
            roboStatus: 'concluido',
            roboAtualizadoEm: '2026-12-22T14:36:00Z',
            dataBaseProtocolo: '2026-12-22',
            dataLimiteValidade: '2027-01-21',
            dataLimiteTemPendencia: false,
            encerradoEm: null,
            temResumoEscritura: true,
            matriculas: ['65628'],
            resumoEscrituraJson: {
              NegocioJuridicoPrincipal: 'Compra e Venda',
              Imoveis: [
                {
                  Matricula: '65628',
                  Descricao: opts.matriculaComum
                    ? 'Prédio e terreno situados na Rua X, nº 100, Mooca, São Paulo/SP.'
                    : 'Futura unidade autônoma apartamento nº 1408, localizado no 14º pavimento, da Torre B - Subcondomínio 2, integrante do empreendimento denominado CONDOMÍNIO PLANO & ESTAÇÃO MOOCA.',
                },
              ],
              Vendedores: [
                {
                  Nome: 'PLANO DANÚBIO EMPREENDIMENTOS IMOBILIÁRIOS LTDA',
                  PapelPessoa: 'Outorgante',
                  Documentos: [{ Tipo: 'CNPJ', Numero: '24375478000164' }],
                },
                {
                  Nome: 'PLANO & PLANO DESENVOLVIMENTO IMOBILIÁRIO S.A.',
                  PapelPessoa: 'Outorgante',
                  Documentos: [{ Tipo: 'CNPJ', Numero: '24230275000180' }],
                },
              ],
              Intervenientes: [
                {
                  Nome: 'CAIXA ECONÔMICA FEDERAL',
                  PapelPessoa: 'Credor',
                  Documentos: [{ Tipo: 'CNPJ', Numero: '00360305000104' }],
                },
              ],
            },
            verificacoesRoboJson: null,
            resumoEscrituraExtraidoEm: null,
          },
          documentos: [{ id: 23422, recepcaoProcessosId: 3359, nomeArquivo: 'contrato_caixa.pdf', caminhoArquivo: null, origemArmazenamento: null, isTitulo: true, isReurb: false, entrada: 1, qtdPaginasOcr: 20 }],
          matriculas: [
            {
              numeroMatricula: '65628',
              matriculaId: null,
              ordem: 1,
              origem: 'contraditorio',
              totalAtos: opts.matriculaComum ? 3 : 100,
              ultimoAtoSequencia: opts.matriculaComum ? 2 : 90,
              ultimoAtoNumeroTipo: null,
              ultimoAtoSequenciaWebri: null,
              dataConsultaWebri: null,
              titulares: opts.matriculaComum
                ? [{ nome: 'PLANO DANÚBIO EMPREENDIMENTOS IMOBILIÁRIOS LTDA', documento: '24375478000164', tipoDocumento: 'CNPJ', percentual: '100%', dataAtualizacao: null }]
                : fracionarios65628,
              indisponibilidadesAtivas: opts.matriculaComum
                ? []
                : [{ tipo: 'IMOVEL', categoria: 'HIPOTECA', nomeTitular: null, descricao: 'Hipoteca n. 23 com cancelamento parcial autorizado pela CEF quanto ao apartamento n. 908 (torre B).', atoReferencia: 'Hipoteca n. 23', textoAtoCompleto: null, ativa: true, dataAtualizacao: null }],
              indisponibilidadesBaixadas: [],
              filiacoes: [],
            },
          ],
          contraditorios: [],
          exameMaisRecente: {
            id: 1,
            naturezaNome: 'Compra e Venda',
            statusGeral: opts.corSecaoH === 'Vermelha' ? 'Reprovado' : 'Concluído',
            resumoTexto: null,
            geradoNotaDevolutiva: false,
            geradoNotaRegistro: false,
            totalPerguntas: 2,
            perguntasCorretas: opts.corSecaoH === 'Vermelha' ? 1 : 2,
            perguntasIncorretas: opts.corSecaoH === 'Vermelha' ? 1 : 0,
            perguntasAtencao: 0,
            resumoDesatualizado: false,
            resumoGeradoEm: null,
            perguntas: [
              {
                id: 1,
                ordem: 1,
                perguntaTitulo: 'Compra e Venda - SEÇÃO C — ALIENANTE (ESPECIALIDADE SUBJETIVA E CONTINUIDADE)',
                perguntaTexto: null,
                perguntaObrigatoria: true,
                cor: 'Verde',
                respostaIa: 'O alienante é PLANO DANÚBIO EMPREENDIMENTOS IMOBILIÁRIOS LTDA, CNPJ 24.375.478/0001-64, que figura como proprietário na matrícula 65.628 pelo R.07 e R.08 (incorporação imobiliária). Encadeamento registral perfeito. | Não localizado nos documentos qualquer notícia de recuperação judicial ou falência. | Há intervenientes e anuentes no título: PLANO & PLANO DESENVOLVIMENTO IMOBILIÁRIO S.A., CNPJ 24.230.275/0001-80, como CONSTRUTORA e FIADORA.',
                documentoEncontrado: null,
                paginaEncontrado: null,
                trechoDocumento: null,
                gerarAverbacao: false,
              },
              {
                id: 2,
                ordem: 2,
                perguntaTitulo: 'Compra e Venda - SEÇÃO H — TRIBUTOS, CERTIDÕES E DECLARAÇÕES',
                perguntaTexto: null,
                perguntaObrigatoria: true,
                cor: opts.corSecaoH,
                respostaIa: 'Não localizado. O contrato menciona a apresentação do comprovante de recolhimento do ITBI, mas o documento em si não foi juntado aos autos.',
                documentoEncontrado: null,
                paginaEncontrado: null,
                trechoDocumento: null,
                gerarAverbacao: false,
              },
            ],
          },
          pendencias: [],
          atos: [],
          vvrResultados: [],
          avisosDegradacao: [],
        },
        contraditorioWebri: {
          ...baseWebriVerde(opts.corSecaoH === 'Vermelha' ? 654289 : 654287, 65628),
          semaforo: 'VERMELHO',
          concorrentes: [
            {
              matricula: 65628,
              protocolo: 653901,
              numPrenotacao: 653901,
              protocoloEntidade: null,
              situacao: 'ABERTO',
              ativo: true,
              relacaoComAtual: 'ANTERIOR_PRIORITARIO',
              tipoPrenotacao: 1,
              tipoPrenotacaoDesc: 'PRENOTADO',
              tipoEspecialBloqueio: Boolean(opts.tipoEspecialBloqueio),
              dtRecep: null,
              dtPrenotacao: '2026-12-17T11:01:00-03:00',
              dtExpiraPrn: null,
              dtRetirada: null,
              dtDevolucao: null,
              dataUltimoRegistro: null,
              entrouAposRoboSiplania: false,
            },
          ],
        },
      });

    // 654289: Motor v9 (Ajuste 4) rebaixa ITBI declarado no contrato mas sem guia no OCR para ATENCAO interna (sem falso OK!)
    const res654289 = build65628({ corSecaoH: 'Vermelha' });
    expect(res654289.veredito).toBe('APTO_PARA_REVISAO');
    expect(
      res654289.divergencias.some(
        (d) =>
          d.origem === 'EXAME_IA' &&
          d.severidade === 'ATENCAO' &&
          d.incluirNaNota === false &&
          d.titulo.includes('SEÇÃO H') &&
          d.detalhe.includes('Conferir guia ITBI no arquivo/Prefeitura'),
      ),
    ).toBe(true);
    expect(
      res654289.checagensOk.some((ok) => ok.titulo.includes('ITBI identificado')),
    ).toBe(false);
    expect(
      res654289.checagensOk.some((ok) => ok.titulo.includes('PLANO DANÚBIO')),
    ).toBe(true);
    expect(
      res654289.divergencias.some(
        (d) => d.severidade === 'ATENCAO' && d.titulo.includes('PLANO & PLANO') && d.incluirNaNota === false,
      ),
    ).toBe(true);

    // 654287: sai de BLOQUEIO para APTO_PARA_REVISAO (com avisos internos ATENCAO)
    const res654287 = build65628({ corSecaoH: 'Verde' });
    expect(res654287.veredito).toBe('APTO_PARA_REVISAO');
    expect(
      res654287.divergencias.some(
        (d) => d.severidade === 'ATENCAO' && d.titulo.includes('matrícula-mãe 65628'),
      ),
    ).toBe(true);
    expect(
      res654287.checagensOk.some((ok) => ok.titulo.includes('ITBI identificado')),
    ).toBe(false);

    // Contra-exemplo 1: tipoEspecialBloqueio na matrícula-mãe continua BLOQUEIO_PRIORIDADE_OU_ONUS
    expect(build65628({ corSecaoH: 'Verde', tipoEspecialBloqueio: true }).veredito).toBe(
      'BLOQUEIO_PRIORIDADE_OU_ONUS',
    );
    // Contra-exemplo 2: protocolo anterior em matrícula comum continua BLOQUEIO_PRIORIDADE_OU_ONUS
    expect(build65628({ corSecaoH: 'Verde', matriculaComum: true }).veredito).toBe(
      'BLOQUEIO_PRIORIDADE_OU_ONUS',
    );

    // 4) Caso 654280 — Matrícula-mãe 266433 (CBR 222 100% presente + construtora/procurador + protocolos)
    const build654280 = (incluirCbr222: boolean) =>
      executarPreAnaliseTituloMatricula({
        dossie: {
          processo: {
            id: 3352,
            webriIdentificador: null,
            protocoloLocal: 654280,
            numeroProtocoloExterno: '654280',
            naturezaDescricao: 'Inst.Particular sem Financimento',
            roboStatus: 'concluido',
            roboAtualizadoEm: '2026-12-22T14:11:00Z',
            dataBaseProtocolo: '2026-12-22',
            dataLimiteValidade: '2027-01-21',
            dataLimiteTemPendencia: false,
            encerradoEm: null,
            temResumoEscritura: true,
            matriculas: ['266433'],
            resumoEscrituraJson: {
              NegocioJuridicoPrincipal: 'Compra e Venda',
              Imoveis: [
                {
                  Matricula: '266433',
                  Descricao:
                    'Futura unidade autônoma apartamento nº 307, Torre 1, bloco 03, subcondomínio 3, empreendimento VIVAZ ALTO DO PARI.',
                },
              ],
              Vendedores: [
                ...(incluirCbr222
                  ? [
                      {
                        Nome: 'CBR 222 EMPREENDIMENTOS IMOBILIÁRIOS LTDA',
                        PapelPessoa: 'Outorgante',
                        Documentos: [{ Tipo: 'CNPJ', Numero: '58338945000106' }],
                      },
                    ]
                  : []),
                {
                  Nome: 'IGOR FRANCISCO VIEIRA',
                  PapelPessoa: 'Outorgante',
                  Documentos: [{ Tipo: 'CPF', Numero: '01195482671' }],
                },
                {
                  Nome: 'CYRELA CONSTRUTORA LTDA',
                  PapelPessoa: 'Outorgante',
                  Documentos: [{ Tipo: 'CNPJ', Numero: '66703554000163' }],
                },
              ],
              Intervenientes: [
                {
                  Nome: 'CAIXA ECONÔMICA FEDERAL',
                  PapelPessoa: 'Credor',
                  Documentos: [{ Tipo: 'CNPJ', Numero: '00360305000104' }],
                },
              ],
            },
            verificacoesRoboJson: null,
            resumoEscrituraExtraidoEm: null,
          },
          documentos: [{ id: 23397, recepcaoProcessosId: 3352, nomeArquivo: 'contrato_itbi.pdf', caminhoArquivo: null, origemArmazenamento: null, isTitulo: true, isReurb: false, entrada: 1, qtdPaginasOcr: 29 }],
          matriculas: [
            {
              numeroMatricula: '266433',
              matriculaId: null,
              ordem: 1,
              origem: 'contraditorio',
              totalAtos: 8,
              ultimoAtoSequencia: 7,
              ultimoAtoNumeroTipo: 'AV.07',
              ultimoAtoSequenciaWebri: 7,
              dataConsultaWebri: null,
              titulares: [
                { nome: 'CBR 222 EMPREENDIMENTOS IMOBILIÁRIOS LTDA.', documento: '58338945000106', tipoDocumento: 'CNPJ', percentual: '100%', dataAtualizacao: null },
              ],
              indisponibilidadesAtivas: [
                { tipo: 'IMOVEL', categoria: 'HIPOTECA', nomeTitular: null, descricao: 'Hipoteca da totalidade das frações ideais das 799 unidades autônomas em favor da Caixa Econômica Federal, destinado à construção do empreendimento.', atoReferencia: 'R.06', textoAtoCompleto: null, ativa: true, dataAtualizacao: null },
              ],
              indisponibilidadesBaixadas: [],
              filiacoes: [],
            },
          ],
          contraditorios: [],
          exameMaisRecente: {
            id: 2,
            naturezaNome: 'Compra e Venda',
            statusGeral: 'Concluído',
            resumoTexto: null,
            geradoNotaDevolutiva: false,
            geradoNotaRegistro: false,
            totalPerguntas: 1,
            perguntasCorretas: 1,
            perguntasIncorretas: 0,
            perguntasAtencao: 0,
            resumoDesatualizado: false,
            resumoGeradoEm: null,
            perguntas: [
              {
                id: 10,
                ordem: 1,
                perguntaTitulo: 'Compra e Venda - SEÇÃO C — ALIENANTE (ESPECIALIDADE SUBJETIVA E CONTINUIDADE)',
                perguntaTexto: null,
                perguntaObrigatoria: true,
                cor: 'Verde',
                respostaIa: 'A alienante é CBR 222 EMPREENDIMENTOS IMOBILIÁRIOS LTDA. (CNPJ 58.338.945/0001-06), que figura como proprietária na matrícula 266.433. Construtora e fiadora: CYRELA CONSTRUTORA LTDA (CNPJ 66.703.554/0001-63). Procurador: IGOR FRANCISCO VIEIRA (CPF 011.954.826-71).',
                documentoEncontrado: null,
                paginaEncontrado: null,
                trechoDocumento: null,
                gerarAverbacao: false,
              },
            ],
          },
          pendencias: [],
          atos: [],
          vvrResultados: [],
          avisosDegradacao: [],
        },
        contraditorioWebri: {
          ...baseWebriVerde(654280, 266433),
          semaforo: 'VERMELHO',
          concorrentes: [
            {
              matricula: 266433,
              protocolo: 654178,
              numPrenotacao: 654178,
              protocoloEntidade: null,
              situacao: 'ABERTO',
              ativo: true,
              relacaoComAtual: 'ANTERIOR_PRIORITARIO',
              tipoPrenotacao: 1,
              tipoPrenotacaoDesc: 'PRENOTADO',
              tipoEspecialBloqueio: false,
              dtRecep: null,
              dtPrenotacao: '2026-12-21T11:02:00-03:00',
              dtExpiraPrn: null,
              dtRetirada: null,
              dtDevolucao: null,
              dataUltimoRegistro: null,
              entrouAposRoboSiplania: false,
            },
          ],
        },
      });

    const res654280 = build654280(true);
    expect(res654280.veredito).toBe('APTO_PARA_REVISAO');
    expect(
      res654280.checagensOk.some(
        (ok) => ok.titulo.includes('Incorporadora/proprietária') && ok.titulo.includes('CYRELA CONSTRUTORA'),
      ),
    ).toBe(false);
    expect(
      res654280.checagensOk.some(
        (ok) => ok.titulo.includes('Incorporadora/proprietária') && ok.titulo.includes('IGOR FRANCISCO VIEIRA'),
      ),
    ).toBe(false);
    expect(
      res654280.divergencias.some(
        (d) =>
          d.severidade === 'ATENCAO' &&
          d.incluirNaNota === false &&
          d.titulo.includes('Conferir papel de "CYRELA CONSTRUTORA'),
      ),
    ).toBe(true);
    expect(
      res654280.divergencias.some(
        (d) =>
          d.severidade === 'ATENCAO' &&
          d.incluirNaNota === false &&
          d.titulo.includes('Conferir papel de "IGOR FRANCISCO VIEIRA'),
      ),
    ).toBe(true);

    // Contra-exemplo 654280: sem CBR 222 no polo transmitente continua CRITICO de continuidade
    const res654280SemProp = build654280(false);
    expect(
      res654280SemProp.divergencias.some(
        (d) => d.fator === 'CONTINUIDADE' && d.severidade === 'CRITICO',
      ),
    ).toBe(true);
  });

  it('motor v5: corrige falsos bloqueios (654312, 654316/654299) e preserva travas reais (654318 e ônus judiciais)', () => {
    expect(PRE_ANALISE_MOTOR_VERSAO).toBeGreaterThanOrEqual(5);

    const baseWebriVerde = (protocolo: number, mat: number) => ({
      webriOk: true,
      consultadoEm: '2026-12-22T18:45:00Z',
      duracaoMs: 25,
      semaforo: 'VERDE' as const,
      protocoloConsultado: protocolo,
      siplaniaRoboAtualizadoEm: '2026-12-22T18:00:00Z',
      matriculasConsultadas: [mat],
      protocoloAtual: null,
      matriculas: [],
      concorrentes: [],
      alertas: [],
      avisosDegradacao: [],
    });

    const baseProc = (id: number, protocolo: string, mat: string, natureza: string, resumo: unknown) => ({
      id,
      webriIdentificador: null,
      protocoloLocal: Number(protocolo),
      numeroProtocoloExterno: protocolo,
      naturezaDescricao: natureza,
      naturezaSiplanId: null,
      roboStatus: 'concluido',
      roboAtualizadoEm: '2026-12-22T18:00:00Z',
      dataBaseProtocolo: '2026-12-22',
      dataLimiteValidade: '2027-01-21',
      dataLimiteTemPendencia: false,
      encerradoEm: null,
      temResumoEscritura: true,
      matriculas: [mat],
      resumoEscrituraJson: resumo,
      verificacoesRoboJson: null,
      resumoEscrituraExtraidoEm: null,
    });

    // 1) Positivo 654312 — mesma pessoa nos dois polos (herdeira Outorgante sem % e Outorgada 100%)
    const resumo654312 = {
      NegocioJuridicoPrincipal: 'Adjudicação por óbito',
      Imoveis: [{ Matricula: '241797', Descricao: 'Parte ideal de 20% da casa' }],
      Vendedores: [
        { Nome: 'LAURA MUNIZ PALOMARES', PapelPessoa: 'Outorgante', Documentos: [{ Tipo: 'CPF', Numero: '53988194883' }] },
        { Nome: 'ROGERIO GONÇALVES PALOMARES', PapelPessoa: 'Outorgante', PapelWebRI: 'transmitente', Documentos: [{ Tipo: 'CPF', Numero: '21672599806' }] },
      ],
      Compradores: [
        { Nome: 'LAURA MUNIZ PALOMARES', PapelPessoa: 'Outorgado', PercentualTransacao: '100%', Documentos: [{ Tipo: 'CPF', Numero: '53988194883' }] },
      ],
    };
    const atos654312 = [
      {
        id: 2700,
        tipoAto: 'Registro',
        livro: '2',
        sequencia: '6',
        origemRegistro: null,
        sreiAtoCatalogoId: 4,
        dataRegistro: null,
        registradoEm: null,
        matriculaRef: '241797',
        custas: null,
        notaRegistroTexto: null,
        ultimaVersaoTexto: null,
        ultimaVersaoOrigem: null,
        ultimaVersaoEm: null,
        participantes: [
          { TipoParticipacao: 'Outorgante', Nome: 'LAURA MUNIZ PALOMARES', Documentos: [{ Tipo: 'CPF', Numero: '53988194883' }] },
          { TipoParticipacao: 'Outorgante', PercentualTransacao: '10%', Nome: 'ROGERIO GONÇALVES PALOMARES', Documentos: [{ Tipo: 'CPF', Numero: '21672599806' }] },
          { TipoParticipacao: 'Outorgado', PercentualTransacao: '100%', Nome: 'LAURA MUNIZ PALOMARES', Documentos: [{ Tipo: 'CPF', Numero: '53988194883' }] },
        ],
      },
    ];

    const parsed654312 = extrairExtratoContraditorio(resumo654312, atos654312);
    const lauraTr = parsed654312.partes.find((p) => p.nome === 'LAURA MUNIZ PALOMARES' && p.polo === 'transmitente');
    const lauraAdq = parsed654312.partes.find((p) => p.nome === 'LAURA MUNIZ PALOMARES' && p.polo === 'adquirente');
    expect(lauraTr?.percentual).toBeNull();
    expect(lauraAdq?.percentual).toBe('100%');

    const res654312 = executarPreAnaliseTituloMatricula({
      dossie: {
        processo: baseProc(3391, '654312', '241797', 'Escritura de Partilha', resumo654312),
        documentos: [{ id: 23604, recepcaoProcessosId: 3391, nomeArquivo: 'traslado_partilha.pdf', caminhoArquivo: null, origemArmazenamento: null, isTitulo: true, isReurb: false, entrada: 1, qtdPaginasOcr: 6 }],
        matriculas: [
          {
            numeroMatricula: '241797',
            matriculaId: null,
            ordem: 1,
            origem: 'contraditorio',
            totalAtos: 6,
            ultimoAtoSequencia: 5,
            ultimoAtoNumeroTipo: 'R.05',
            ultimoAtoSequenciaWebri: 5,
            dataConsultaWebri: null,
            titulares: [
              { nome: 'ROGERIO GONÇALVES PALOMARES', documento: '21672599806', tipoDocumento: 'CPF', percentual: '10%', dataAtualizacao: null },
            ],
            indisponibilidadesAtivas: [],
            indisponibilidadesBaixadas: [],
            filiacoes: [],
          },
        ],
        contraditorios: [],
        exameMaisRecente: null,
        pendencias: [],
        atos: atos654312,
        vvrResultados: [],
        avisosDegradacao: [],
      },
      contraditorioWebri: baseWebriVerde(654312, 241797),
    });
    expect(res654312.veredito).toBe('EXIGENCIAS_DETECTADAS');
    expect(res654312.divergencias.some((d) => d.titulo.includes('ultrapassa 100%'))).toBe(false);
    expect(res654312.divergencias.some((d) => d.titulo.includes('ITCMD'))).toBe(true);

    // Negativo de segurança: dois transmitentes distintos somando 110% (mesmo polo) -> BLOQUEIO
    const resExcessoReal = executarPreAnaliseTituloMatricula({
      dossie: {
        processo: baseProc(9991, '659991', '241797', 'Compra e Venda', {
          Vendedores: [
            { Nome: 'TRANSMITENTE A', PapelPessoa: 'Outorgante', PercentualTransacao: '60%', Documentos: [{ Tipo: 'CPF', Numero: '21672599806' }] },
            { Nome: 'TRANSMITENTE B', PapelPessoa: 'Outorgante', PercentualTransacao: '50%', Documentos: [{ Tipo: 'CPF', Numero: '53988194883' }] },
          ],
          Compradores: [
            { Nome: 'COMPRADOR C', PapelPessoa: 'Outorgado', PercentualTransacao: '100%', Documentos: [{ Tipo: 'CPF', Numero: '00427138973' }] },
          ],
        }),
        documentos: [{ id: 1, recepcaoProcessosId: 9991, nomeArquivo: 'titulo.pdf', caminhoArquivo: null, origemArmazenamento: null, isTitulo: true, isReurb: false, entrada: 1, qtdPaginasOcr: 1 }],
        matriculas: [
          {
            numeroMatricula: '241797',
            matriculaId: null,
            ordem: 1,
            origem: 'contraditorio',
            totalAtos: 5,
            ultimoAtoSequencia: 5,
            ultimoAtoNumeroTipo: 'R.05',
            ultimoAtoSequenciaWebri: 5,
            dataConsultaWebri: null,
            titulares: [
              { nome: 'TRANSMITENTE A', documento: '21672599806', tipoDocumento: 'CPF', percentual: '60%', dataAtualizacao: null },
              { nome: 'TRANSMITENTE B', documento: '53988194883', tipoDocumento: 'CPF', percentual: '50%', dataAtualizacao: null },
            ],
            indisponibilidadesAtivas: [],
            indisponibilidadesBaixadas: [],
            filiacoes: [],
          },
        ],
        contraditorios: [],
        exameMaisRecente: null,
        pendencias: [],
        atos: [],
        vvrResultados: [],
        avisosDegradacao: [],
      },
      contraditorioWebri: baseWebriVerde(659991, 241797),
    });
    expect(resExcessoReal.veredito).toBe('BLOQUEIO_PRIORIDADE_OU_ONUS');
    expect(
      resExcessoReal.divergencias.some(
        (d) => d.severidade === 'CRITICO' && d.titulo.includes('ultrapassa 100%') && d.titulo.includes('110.00%'),
      ),
    ).toBe(true);

    // 2) Positivo 654316 / 654299 — SEÇÃO F vermelha apenas por AF com Interveniente Quitante SPDA
    const respostaSecaoFSpda =
      'Não localizado ônus não impeditivo do tipo hipoteca convencional, penhora em execução comum, arresto, servidão, usufruto ou arrolamento fiscal incidente sobre o imóvel. | Consta da matrícula 80.594 a alienação fiduciária registrada sob R.06 em favor da SPDA HABITAÇÃO - FIDC. Não há penhora em execução fiscal, cláusula de inalienabilidade, hipoteca cedular rural, hipoteca do SFH, indisponibilidade averbada ou sequestro criminal. | Não localizado requerimento do interessado nem autorização do credor fiduciário com firma reconhecida para cancelamento prévio da alienação fiduciária R.06 (arts. 250 e 251 da LRP). O título prevê na cláusula 2.2 que o INTERVENIENTE QUITANTE autoriza o cancelamento do ônus. | Não localizada averbação de extensão de garantia, intimação, consolidação ou leilão.';

    expect(
      ehExameSecaoFApenasGravameRealQuitacao({
        titulo: 'Compra e Venda - SEÇÃO F — ÔNUS E GRAVAMES',
        respostaIa: respostaSecaoFSpda,
        totalIndisponibilidadesImpeditivas: 0,
      }),
    ).toBe(true);

    const buildCasoSecaoF = (params: {
      respostaF: string;
      indisponibilidadesAtivas?: Array<{
        tipo: string;
        categoria: string;
        nomeTitular: string | null;
        descricao: string;
        atoReferencia: string;
        textoAtoCompleto: string | null;
        ativa: boolean;
        dataAtualizacao: string | null;
      }>;
    }) =>
      executarPreAnaliseTituloMatricula({
        dossie: {
          processo: baseProc(3364, '654316', '80594', 'Instrumento Particular com Força Escritura Pública', {
            Vendedores: [
              { Nome: 'WILCILENE RIBEIRO MELO', PapelPessoa: 'Outorgante', PapelWebRI: 'transmitente', Documentos: [{ Tipo: 'CPF', Numero: '26073763867' }] },
            ],
            Compradores: [
              { Nome: 'GEOVANNI VIEIRA DOS SANTOS', PapelPessoa: 'Outorgado', PapelWebRI: 'adquirente', Documentos: [{ Tipo: 'CPF', Numero: '54004812801' }] },
            ],
          }),
          documentos: [{ id: 23436, recepcaoProcessosId: 3364, nomeArquivo: '654316_titulo.pdf', caminhoArquivo: null, origemArmazenamento: null, isTitulo: true, isReurb: false, entrada: 1, qtdPaginasOcr: 19 }],
          matriculas: [
            {
              numeroMatricula: '80594',
              matriculaId: null,
              ordem: 1,
              origem: 'contraditorio',
              totalAtos: 11,
              ultimoAtoSequencia: 10,
              ultimoAtoNumeroTipo: 'AV.10',
              ultimoAtoSequenciaWebri: 10,
              dataConsultaWebri: null,
              titulares: [
                { nome: 'WILCILENE RIBEIRO MELO', documento: '26073763867', tipoDocumento: 'CPF', percentual: '100%', dataAtualizacao: null },
              ],
              indisponibilidadesAtivas: params.indisponibilidadesAtivas ?? [
                { tipo: 'IMOVEL', categoria: 'ONUS', nomeTitular: null, descricao: 'Alienação fiduciária em garantia à SPDA HABITAÇÃO.', atoReferencia: 'R.06', textoAtoCompleto: null, ativa: true, dataAtualizacao: null },
              ],
              indisponibilidadesBaixadas: [],
              filiacoes: [],
            },
          ],
          contraditorios: [],
          exameMaisRecente: {
            id: 1,
            naturezaNome: 'Compra e Venda',
            statusGeral: 'Reprovado',
            resumoTexto: null,
            geradoNotaDevolutiva: false,
            geradoNotaRegistro: false,
            totalPerguntas: 2,
            perguntasCorretas: 0,
            perguntasIncorretas: 2,
            perguntasAtencao: 0,
            resumoDesatualizado: false,
            resumoGeradoEm: null,
            perguntas: [
              {
                id: 1,
                ordem: 1,
                perguntaTitulo: 'Compra e Venda - SEÇÃO F — ÔNUS E GRAVAMES',
                perguntaTexto: null,
                perguntaObrigatoria: true,
                cor: 'Vermelha',
                respostaIa: params.respostaF,
                documentoEncontrado: 'Análise_Matrícula_80594.txt',
                paginaEncontrado: 1,
                trechoDocumento: null,
                gerarAverbacao: false,
              },
              {
                id: 2,
                ordem: 2,
                perguntaTitulo: 'Compra e Venda - SEÇÃO H — TRIBUTOS, CERTIDÕES E DECLARAÇÕES',
                perguntaTexto: null,
                perguntaObrigatoria: true,
                cor: 'Vermelha',
                respostaIa: 'Não localizado comprovante quitado de ITBI.',
                documentoEncontrado: '654316_titulo.pdf',
                paginaEncontrado: 13,
                trechoDocumento: null,
                gerarAverbacao: false,
              },
            ],
          },
          pendencias: [],
          atos: [],
          vvrResultados: [],
          avisosDegradacao: [],
        },
        contraditorioWebri: baseWebriVerde(654316, 80594),
      });

    const res654316 = buildCasoSecaoF({ respostaF: respostaSecaoFSpda });
    expect(res654316.veredito).toBe('EXIGENCIAS_DETECTADAS');
    expect(
      res654316.divergencias.some(
        (d) =>
          d.origem === 'EXAME_IA' &&
          d.fator === 'DISPONIBILIDADE' &&
          d.severidade === 'ATENCAO' &&
          d.incluirNaNota === true &&
          d.titulo.includes('SEÇÃO F'),
      ),
    ).toBe(true);
    expect(res654316.exigenciasSugeridas.some((e) => e.titulo.includes('SEÇÃO F'))).toBe(true);

    // Negativos de segurança para SEÇÃO F — TODOS devem manter BLOQUEIO_PRIORIDADE_OU_ONUS
    const resPenhoraFiscal = buildCasoSecaoF({
      respostaF: 'Alienação fiduciária R.06. Consta penhora em execução fiscal da União (AV.08).',
      indisponibilidadesAtivas: [],
    });
    expect(resPenhoraFiscal.veredito).toBe('BLOQUEIO_PRIORIDADE_OU_ONUS');

    const resAdversativaCnib = buildCasoSecaoF({
      respostaF: 'Alienação fiduciária R.06. Não há penhora, mas consta indisponibilidade CNIB averbada (AV.09).',
      indisponibilidadesAtivas: [],
    });
    expect(resAdversativaCnib.veredito).toBe('BLOQUEIO_PRIORIDADE_OU_ONUS');

    const resConsolidacaoLeilao = buildCasoSecaoF({
      respostaF: 'Alienação fiduciária R.06 com consolidação da propriedade em favor do credor (AV.09) e leilão designado.',
      indisponibilidadesAtivas: [],
    });
    expect(resConsolidacaoLeilao.veredito).toBe('BLOQUEIO_PRIORIDADE_OU_ONUS');

    const resLv2Indisponibilidade = buildCasoSecaoF({
      respostaF: respostaSecaoFSpda,
      indisponibilidadesAtivas: [
        { tipo: 'INDISPONIBILIDADE', categoria: 'INDISPONIBILIDADE', nomeTitular: 'WILCILENE', descricao: 'Ordem CNIB ativa.', atoReferencia: 'AV.11', textoAtoCompleto: null, ativa: true, dataAtualizacao: null },
      ],
    });
    expect(resLv2Indisponibilidade.veredito).toBe('BLOQUEIO_PRIORIDADE_OU_ONUS');

    // 3) Negativo de segurança 654318 — prioridade WebRI em matrícula divergente do título
    const res654318 = executarPreAnaliseTituloMatricula({
      dossie: {
        processo: baseProc(3367, '654318', '86960', 'Instrumento Particular com Força Escritura Pública', {
          Imoveis: [{ Matricula: '86960', Descricao: 'Apto 34-C' }],
          Vendedores: [
            { Nome: 'KATIA AZEVEDO DA SILVA', PapelPessoa: 'Outorgante', PapelWebRI: 'transmitente', Documentos: [{ Tipo: 'CPF', Numero: '00427138973' }] },
          ],
          Compradores: [
            { Nome: 'VITORIA BEATRIZ', PapelPessoa: 'Outorgado', PapelWebRI: 'adquirente', Documentos: [{ Tipo: 'CPF', Numero: '49727145817' }] },
          ],
        }),
        documentos: [{ id: 23460, recepcaoProcessosId: 3367, nomeArquivo: '654318_titulo.pdf', caminhoArquivo: null, origemArmazenamento: null, isTitulo: true, isReurb: false, entrada: 1, qtdPaginasOcr: 19 }],
        matriculas: [
          {
            numeroMatricula: '86960',
            matriculaId: null,
            ordem: 1,
            origem: 'contraditorio',
            totalAtos: 7,
            ultimoAtoSequencia: 6,
            ultimoAtoNumeroTipo: 'R.06',
            ultimoAtoSequenciaWebri: 6,
            dataConsultaWebri: null,
            titulares: [
              { nome: 'KATIA AZEVEDO DA SILVA', documento: '00427138973', tipoDocumento: 'CPF', percentual: '100%', dataAtualizacao: null },
            ],
            indisponibilidadesAtivas: [],
            indisponibilidadesBaixadas: [],
            filiacoes: [],
          },
        ],
        contraditorios: [],
        exameMaisRecente: null,
        pendencias: [],
        atos: [],
        vvrResultados: [],
        avisosDegradacao: [],
      },
      contraditorioWebri: {
        ...baseWebriVerde(654318, 86960),
        semaforo: 'VERMELHO',
        matriculasConsultadas: [86960, 88210],
        concorrentes: [
          {
            matricula: 88210,
            protocolo: 654317,
            numPrenotacao: 654317,
            protocoloEntidade: null,
            situacao: 'ABERTO',
            ativo: true,
            relacaoComAtual: 'ANTERIOR_PRIORITARIO',
            tipoPrenotacao: 1,
            tipoPrenotacaoDesc: 'PRENOTADO',
            tipoEspecialBloqueio: false,
            dtRecep: '2026-12-22T11:21:00-03:00',
            dtPrenotacao: '2026-12-22T11:21:00-03:00',
            dtExpiraPrn: '2027-01-26',
            dtRetirada: null,
            dtDevolucao: null,
            dataUltimoRegistro: null,
            entrouAposRoboSiplania: false,
          },
        ],
      },
    });
    expect(res654318.veredito).toBe('BLOQUEIO_PRIORIDADE_OU_ONUS');
    const div654318 = res654318.divergencias.find(
      (d) => d.origem === 'WEBRI_AO_VIVO' && d.severidade === 'CRITICO',
    );
    expect(div654318?.titulo).toContain('654317');
    expect(div654318?.titulo).toContain('88210');
    expect(div654318?.detalhe).toContain('não figura no dossiê/extrato do título');
    expect(div654318?.detalhe).toContain('86960');
  });

  it('motor v6/v7: filtra minutas não registradas (652756/654307/654305), preserva novo ato real (266368/266369) e higieniza ERRO_VVR/SEÇÃO A/averbações fantasma', () => {
    expect(PRE_ANALISE_MOTOR_VERSAO).toBeGreaterThanOrEqual(8);

    // 1) isTemplateIncompletoSiplania detecta [NÃO INFORMADO:] e [PENDÊNCIA DE ANÁLISE:]
    expect(
      isTemplateIncompletoSiplania(
        'R.06, em (Aguardando Registro) - (PRENOTAÇÃO n° 607007 de [NÃO INFORMADO: data da prenotação]).',
      ),
    ).toBe(true);
    expect(
      isTemplateIncompletoSiplania(
        'R.06, em (08/12/2026) - [PENDÊNCIA DE ANÁLISE: conferir dado].',
      ),
    ).toBe(true);

    // 2) Helpers puros SEÇÃO A e averbação concreta
    expect(
      ehExameSecaoAApenasDiligenciaInterna({
        titulo: 'Compra e Venda - SEÇÃO A — TRIAGEM E ANÁLISE PRÉVIA DA MATRÍCULA',
        respostaIa:
          'Imóvel em São Paulo/SP. A CNIB não foi consultada (cnib.consultada=false). O indicador pessoal é diligência interna. Livro nº 1 - Protocolo não fornecido.',
      }),
    ).toBe(true);
    expect(
      ehExameSecaoAApenasDiligenciaInterna({
        titulo: 'Compra e Venda - SEÇÃO A — TRIAGEM E ANÁLISE PRÉVIA DA MATRÍCULA',
        respostaIa: 'Matrícula fora da circunscrição territorial do 7º RI. CNIB não foi consultada.',
      }),
    ).toBe(false);
    expect(
      ehExameSecaoAApenasDiligenciaInterna({
        titulo: 'Compra e Venda - SEÇÃO A — TRIAGEM E ANÁLISE PRÉVIA DA MATRÍCULA',
        respostaIa: 'Consta indisponibilidade localizada na CNIB.',
      }),
    ).toBe(false);
    expect(
      perguntaExameIndicaAverbacaoConcreta(
        'NÃO APLICÁVEL. Não consta alteração. | NÃO CONSTA Certidão de Dados Cadastrais.',
      ),
    ).toBe(false);
    expect(
      perguntaExameIndicaAverbacaoConcreta('Necessária averbação prévia de casamento.'),
    ).toBe(true);

    // 3) Positivo 652756 — minuta não registrada no WebRI (seq 6 sem DataAto)
    const dossie652756 = {
      processo: {
        id: 2040,
        webriIdentificador: null,
        protocoloLocal: 652756,
        numeroProtocoloExterno: '652756',
        naturezaDescricao: 'Venda e Compra Simples - Escritura',
        naturezaSiplanId: 178,
        roboStatus: 'concluido',
        roboAtualizadoEm: '2026-12-08T21:38:15.199Z',
        dataBaseProtocolo: '2026-12-08',
        dataLimiteValidade: '2027-01-07',
        dataLimiteTemPendencia: false,
        encerradoEm: null,
        temResumoEscritura: true,
        matriculas: ['247572'],
        resumoEscrituraJson: {
          NegocioJuridicoPrincipal: 'Compra e Venda',
          Imoveis: [{ Matricula: '247572', Descricao: 'Apartamento 1506' }],
          Vendedores: [
            { Nome: 'CAIXA ECONÔMICA FEDERAL', PapelPessoa: 'Outorgante', Documentos: [{ Tipo: 'CNPJ', Numero: '00360305000104' }] },
          ],
          Compradores: [
            { Nome: 'VINICIUS QUEIROS MONTEIRO', PapelPessoa: 'Outorgado', Documentos: [{ Tipo: 'CPF', Numero: '41855595850' }] },
          ],
        },
        verificacoesRoboJson: null,
        resumoEscrituraExtraidoEm: null,
      },
      documentos: [{ id: 10912, recepcaoProcessosId: 2040, nomeArquivo: 'Minuta_FGTS.pdf', caminhoArquivo: null, origemArmazenamento: null, isTitulo: true, isReurb: false, entrada: 1, qtdPaginasOcr: 7 }],
      matriculas: [
        {
          numeroMatricula: '247572',
          matriculaId: null,
          ordem: 1,
          origem: 'contraditorio',
          totalAtos: 6,
          ultimoAtoSequencia: 5,
          ultimoAtoNumeroTipo: 'AV.05',
          ultimoAtoSequenciaWebri: 5,
          dataConsultaWebri: null,
          titulares: [
            { nome: 'CAIXA ECONÔMICA FEDERAL - CEF', documento: '00360305000104', tipoDocumento: 'CNPJ', percentual: '100%', dataAtualizacao: null },
          ],
          indisponibilidadesAtivas: [],
          indisponibilidadesBaixadas: [],
          filiacoes: [],
        },
      ],
      contraditorios: [],
      exameMaisRecente: {
        id: 10,
        naturezaNome: 'Compra e Venda',
        statusGeral: 'Concluído com alerta',
        resumoTexto: null,
        geradoNotaDevolutiva: false,
        geradoNotaRegistro: false,
        totalPerguntas: 4,
        perguntasCorretas: 3,
        perguntasIncorretas: 0,
        perguntasAtencao: 1,
        resumoDesatualizado: false,
        resumoGeradoEm: null,
        perguntas: [
          {
            id: 1,
            ordem: 1,
            perguntaTitulo: 'Compra e Venda - SEÇÃO A — TRIAGEM E ANÁLISE PRÉVIA DA MATRÍCULA',
            perguntaTexto: null,
            perguntaObrigatoria: true,
            cor: 'Amarela',
            respostaIa: 'A CNIB não foi consultada (cnib.consultada=false). O indicador pessoal é diligência interna.',
            documentoEncontrado: null,
            paginaEncontrado: null,
            trechoDocumento: null,
            gerarAverbacao: false,
          },
          {
            id: 2,
            ordem: 2,
            perguntaTitulo: 'Compra e Venda - SEÇÃO C — ALIENANTE',
            perguntaTexto: null,
            perguntaObrigatoria: true,
            cor: 'Verde',
            respostaIa: 'Sim. Perfeito encadeamento entre título e matrícula.',
            documentoEncontrado: null,
            paginaEncontrado: null,
            trechoDocumento: null,
            gerarAverbacao: true,
          },
          {
            id: 3,
            ordem: 3,
            perguntaTitulo: 'Compra e Venda - SEÇÃO H — TRIBUTOS, CERTIDÕES E DECLARAÇÕES',
            perguntaTexto: null,
            perguntaObrigatoria: true,
            cor: 'Verde',
            respostaIa: 'Não localizado. Não foi apresentada a guia do ITBI quitada.',
            documentoEncontrado: null,
            paginaEncontrado: null,
            trechoDocumento: null,
            gerarAverbacao: false,
          },
          {
            id: 4,
            ordem: 4,
            perguntaTitulo: 'Compra e Venda - SEÇÃO L — ATOS AUXILIARES',
            perguntaTexto: null,
            perguntaObrigatoria: true,
            cor: 'Verde',
            respostaIa: 'NÃO CONSTA. | NÃO APLICÁVEL.',
            documentoEncontrado: null,
            paginaEncontrado: null,
            trechoDocumento: null,
            gerarAverbacao: true,
          },
        ],
      },
      pendencias: [
        { id: 3066, recepcaoProcessoId: 2040, arquivoOrigem: null, tipo: 'ERRO_VVR', descricao: 'Erro inesperado ao consultar VVR. Acione o suporte.', status: 'Pendente', documentoPessoa: null, criadoEm: null, atualizadoEm: null },
      ],
      atos: [
        {
          id: 1308,
          tipoAto: 'Registro',
          livro: '2',
          sequencia: '6',
          origemRegistro: null,
          sreiAtoCatalogoId: 10,
          dataRegistro: null,
          registradoEm: null,
          matriculaRef: '247572',
          custas: null,
          notaRegistroTexto: null,
          ultimaVersaoTexto: 'R 06, em (08/12/2026) - (PRENOTAÇÃO n° 607007 de 08/12/2026).',
          ultimaVersaoOrigem: 'ia',
          ultimaVersaoEm: null,
          participantes: [],
        },
      ],
      vvrResultados: [],
      avisosDegradacao: [],
    };

    const webriMinuta652756 = {
      webriOk: true,
      consultadoEm: '2026-12-22T20:10:00Z',
      duracaoMs: 30,
      semaforo: 'VERMELHO' as const,
      protocoloConsultado: 652756,
      siplaniaRoboAtualizadoEm: '2026-12-08T21:38:15.199Z',
      matriculasConsultadas: [247572],
      protocoloAtual: null,
      matriculas: [
        {
          matricula: 247572,
          complemento: null,
          cnm: null,
          situacao: 0,
          temContrLivro: false,
          bloqueioAtivo: false,
          dataBloqueio: null,
          dataBloqueioImovel: null,
          dataCancelIndisponibilidade: null,
          encerrada: false,
          livroEncerradoData: null,
          ultimoSeqAtoWebri: 6,
          ultimoCompleAtoWebri: null,
          ultimaDataAtoWebri: null,
          ultimaDataDigitacaoWebri: '2026-12-17T09:46:00-03:00',
          ultimoSeqAtoSiplania: 5,
          novoAtoAposSiplania: true,
        },
      ],
      concorrentes: [],
      alertas: [],
      avisosDegradacao: [],
    };

    const res652756 = executarPreAnaliseTituloMatricula({
      dossie: dossie652756,
      contraditorioWebri: webriMinuta652756,
    });
    expect(res652756.veredito).toBe('APTO_PARA_REVISAO');
    expect(res652756.atosSugeridos.filter((a) => a.origem === 'SIPLANIA')[0]?.codigoPrevisto).toBe('R.06');
    expect(res652756.atosSugeridos.filter((a) => a.origem === 'EXAME_IA_AVERBACAO')).toHaveLength(0);
    expect(res652756.exigenciasSugeridas).toHaveLength(0);
    expect(res652756.divergencias.some((d) => d.titulo.includes('ERRO_VVR') || d.titulo.includes('Consulta automática do VVR'))).toBe(true);
    expect(res652756.divergencias.some((d) => d.incluirNaNota && d.titulo.includes('SEÇÃO A'))).toBe(false);
    expect(res652756.divergencias.some((d) => d.incluirNaNota && d.titulo.includes('VVR'))).toBe(false);
    expect(res652756.divergencias.some((d) => d.titulo.includes('minuta/ato em digitação'))).toBe(true);

    const plano652756 = planejarAtosDoProtocolo7Ri({
      dossie: dossie652756,
      contraditorioWebri: webriMinuta652756,
    });
    expect(plano652756).toHaveLength(1);
    expect(plano652756[0]?.templateIncompletoOriginal).toBe(true);

    // 4) Negativo de segurança (266368/266369) — ato registrado real com DataAto continua PENDENTE_CONFERENCIA_VISUAL
    const resNovoAtoReal = executarPreAnaliseTituloMatricula({
      dossie: dossie652756,
      contraditorioWebri: {
        ...webriMinuta652756,
        matriculas: [
          {
            ...webriMinuta652756.matriculas[0],
            matricula: 266369,
            ultimoSeqAtoWebri: 12,
            ultimaDataAtoWebri: '2026-12-16T14:40:00-03:00',
            ultimaDataDigitacaoWebri: '2026-12-16T09:16:00-03:00',
            ultimoSeqAtoSiplania: 9,
            novoAtoAposSiplania: true,
          },
        ],
      },
    });
    expect(resNovoAtoReal.veredito).toBe('PENDENTE_CONFERENCIA_VISUAL');
    const divReal = resNovoAtoReal.divergencias.find(
      (d) => d.origem === 'WEBRI_AO_VIVO' && d.severidade === 'CRITICO',
    );
    expect(divReal?.detalhe).toContain('16/12/2026');
    expect(divReal?.detalhe).toContain('atualize a Mat. 266369 no SiplanIA');

    // 5) Negativo de segurança — SEÇÃO A com defeito real mantém incluirNaNota: true
    const dossieSecaoAReal = {
      ...dossie652756,
      exameMaisRecente: {
        ...dossie652756.exameMaisRecente,
        perguntas: [
          {
            ...dossie652756.exameMaisRecente.perguntas[0],
            respostaIa: 'Matrícula fora da circunscrição do 7º RI. CNIB não foi consultada.',
          },
        ],
      },
    };
    const resSecaoAReal = executarPreAnaliseTituloMatricula({
      dossie: dossieSecaoAReal,
      contraditorioWebri: webriMinuta652756,
    });
    expect(
      resSecaoAReal.divergencias.some(
        (d) => d.origem === 'EXAME_IA' && d.titulo.includes('SEÇÃO A') && d.incluirNaNota === true,
      ),
    ).toBe(true);

    // 6) Positivo — averbação concreta real é preservada com matrícula preenchida
    const dossieAverbReal = {
      ...dossie652756,
      exameMaisRecente: {
        ...dossie652756.exameMaisRecente,
        perguntas: [
          {
            ...dossie652756.exameMaisRecente.perguntas[1],
            respostaIa: 'Necessária averbação prévia de casamento.',
          },
        ],
      },
    };
    const resAverbReal = executarPreAnaliseTituloMatricula({
      dossie: dossieAverbReal,
      contraditorioWebri: webriMinuta652756,
    });
    expect(
      resAverbReal.atosSugeridos.some(
        (a) => a.origem === 'EXAME_IA_AVERBACAO' && a.matricula === '247572',
      ),
    ).toBe(true);
  });

  it('motor v9: permite APTO_PARA_REVISAO com dataLimiteTemPendencia quando sem exigências, mas mantém trava para robô não concluído e bloqueio real', () => {
    expect(PRE_ANALISE_MOTOR_VERSAO).toBeGreaterThanOrEqual(9);

    const makeBaseDossie = (overrides?: {
      dataLimiteTemPendencia?: boolean;
      roboStatus?: string;
    }) => ({
      processo: {
        id: 888001,
        webriIdentificador: null,
        protocoloLocal: 654665,
        numeroProtocoloExterno: '654665',
        naturezaDescricao: 'Compra e Venda',
        roboStatus: overrides?.roboStatus ?? 'concluido',
        roboAtualizadoEm: '2026-12-28T18:00:00Z',
        dataBaseProtocolo: '2026-12-28',
        dataLimiteValidade: '2027-01-27',
        dataLimiteTemPendencia: overrides?.dataLimiteTemPendencia ?? false,
        encerradoEm: null,
        temResumoEscritura: true,
        matriculas: ['230432'],
        resumoEscrituraJson: {
          NegocioJuridicoPrincipal: 'Compra e Venda',
          Vendedores: [
            {
              Nome: 'João da Silva',
              PapelPessoa: 'Outorgante',
              PapelWebRI: 'transmitente',
              EstadoCivilWebRI: 'solteiro',
              Documentos: [{ Tipo: 'CPF', Numero: '123.456.789-09' }],
            },
          ],
          Compradores: [
            {
              Nome: 'Maria Oliveira',
              PapelPessoa: 'Outorgado',
              PapelWebRI: 'adquirente',
              EstadoCivilWebRI: 'solteira',
              Documentos: [{ Tipo: 'CPF', Numero: '987.654.321-00' }],
            },
          ],
        },
        verificacoesRoboJson: null,
        resumoEscrituraExtraidoEm: '2026-12-28T18:00:00Z',
      },
      documentos: [],
      matriculas: [
        {
          numeroMatricula: '230432',
          matriculaId: 1,
          ordem: 1,
          origem: 'LV2',
          ultimoAtoSequencia: 5,
          ultimoAtoNumeroTipo: 'R.05',
          totalAtos: 5,
          ultimoAtoSequenciaWebri: 5,
          dataConsultaWebri: '2026-12-28T18:00:00Z',
          titulares: [
            {
              nome: 'João da Silva',
              documento: '12345678909',
              tipoDocumento: 'CPF',
              percentual: '100%',
              dataAtualizacao: null,
            },
          ],
          indisponibilidadesAtivas: [],
          indisponibilidadesBaixadas: [],
          filiacoes: [],
        },
      ],
      contraditorios: [],
      exameMaisRecente: null,
      pendencias: [],
      atos: [
        {
          id: 1,
          tipoAto: 'Registro',
          livro: '230432',
          sequencia: '1',
          origemRegistro: null,
          sreiAtoCatalogoId: null,
          dataRegistro: null,
          registradoEm: null,
          custas: null,
          notaRegistroTexto: null,
          ultimaVersaoTexto: null,
          ultimaVersaoOrigem: null,
          ultimaVersaoEm: null,
        },
      ],
      vvrResultados: [],
      avisosDegradacao: [],
    });

    const webriOk = {
      webriOk: true,
      consultadoEm: '2026-12-28T18:00:00Z',
      duracaoMs: 40,
      semaforo: 'VERDE' as const,
      protocoloConsultado: 654665,
      siplaniaRoboAtualizadoEm: null,
      matriculasConsultadas: [230432],
      protocoloAtual: null,
      matriculas: [
        {
          matricula: 230432,
          complemento: null,
          cnm: null,
          situacao: 1,
          temContrLivro: false,
          bloqueioAtivo: false,
          dataBloqueio: null,
          dataBloqueioImovel: null,
          dataCancelIndisponibilidade: null,
          encerrada: false,
          livroEncerradoData: null,
          ultimoSeqAtoWebri: 5,
          ultimoCompleAtoWebri: null,
          ultimaDataAtoWebri: null,
          ultimaDataDigitacaoWebri: null,
          ultimoSeqAtoSiplania: 5,
          novoAtoAposSiplania: false,
        },
      ],
      concorrentes: [],
      alertas: [],
      avisosDegradacao: [],
    };

    // 1. Motor v9: dataLimiteTemPendencia sozinha não impede APTO_PARA_REVISAO (prazo oficial vem do WebRI)
    const resPendencia = executarPreAnaliseTituloMatricula({
      dossie: makeBaseDossie({ dataLimiteTemPendencia: true, roboStatus: 'concluido' }),
      contraditorioWebri: webriOk,
    });
    expect(resPendencia.veredito).toBe('APTO_PARA_REVISAO');

    // 2. Na fila do robô sem exameMaisRecente -> jamais APTO_PARA_REVISAO
    const resAguardando = executarPreAnaliseTituloMatricula({
      dossie: makeBaseDossie({ dataLimiteTemPendencia: false, roboStatus: 'AGUARDANDO' }),
      contraditorioWebri: webriOk,
    });
    expect(resAguardando.veredito).toBe('PENDENTE_CONFERENCIA_VISUAL');

    // 3. Bloqueio real de disponibilidade continua prevalecendo sobre Pendência
    const resBloqueio = executarPreAnaliseTituloMatricula({
      dossie: makeBaseDossie({ dataLimiteTemPendencia: true, roboStatus: 'concluido' }),
      contraditorioWebri: {
        ...webriOk,
        semaforo: 'VERMELHO' as const,
        matriculas: [
          {
            ...webriOk.matriculas[0],
            bloqueioAtivo: true,
          },
        ],
      },
    });
    expect(resBloqueio.veredito).toBe('BLOQUEIO_PRIORIDADE_OU_ONUS');

    // 4. Cache antigo APTO_PARA_REVISAO é corrigido imediatamente na fila
    const cacheAntigo = {
      motorVersao: 7,
      recepcaoProcessoId: 888001,
      numeroProtocolo: '654665',
      roboAtualizadoEm: null,
      veredito: 'APTO_PARA_REVISAO' as const,
      vereditoLabel: 'Apto para revisão final',
      coberturaPct: 80,
      coberturaFaixa: 'ALTA' as const,
      criticos: 0,
      atencao: 0,
      ok: 3,
      exigencias: 0,
      atos: 1,
      webriSemaforo: 'VERDE',
      modelos7Ri: [],
      executadoPorNome: 'Teste',
      geradoEm: '2026-12-28T18:00:00Z',
    };
    expect(
      resolverVereditoEfetivoFila(cacheAntigo, {
        dataLimiteTemPendencia: true,
        roboStatus: 'concluido',
      }),
    ).toBe('APTO_PARA_REVISAO');
    expect(
      resolverVereditoEfetivoFila(cacheAntigo, {
        dataLimiteTemPendencia: false,
        roboStatus: 'AGUARDANDO',
      }),
    ).toBe('PENDENTE_CONFERENCIA_VISUAL');
    expect(
      resolverVereditoEfetivoFila(cacheAntigo, {
        dataLimiteTemPendencia: false,
        roboStatus: 'concluido',
      }),
    ).toBe('APTO_PARA_REVISAO');
  });

  it('motor v11: preenche automaticamente os 7 itens do checklist com travas seguras e marca N_A fiscal apenas em atos sem transmissão', () => {
    expect(PRE_ANALISE_MOTOR_VERSAO).toBeGreaterThanOrEqual(11);

    const makeDossie = (natureza: string): QualificacaoDossieDTO => ({
      processo: {
        id: 991,
        webriIdentificador: null,
        protocoloLocal: 651331,
        numeroProtocoloExterno: '651331',
        naturezaDescricao: natureza,
        roboStatus: 'CONCLUIDO',
        roboAtualizadoEm: '2026-12-29T10:00:00Z',
        dataBaseProtocolo: '2026-11-25T08:02:00Z',
        dataLimiteValidade: '2027-01-05',
        dataLimiteTemPendencia: false,
        encerradoEm: null,
        temResumoEscritura: true,
        resumoEscrituraJson: {
          TipoAto: natureza,
          Vendedores: [],
          Compradores: [],
        },
        verificacoesRoboJson: null,
        resumoEscrituraExtraidoEm: '2026-12-29T10:00:00Z',
        matriculas: ['166925'],
      },
      documentos: [
        {
          id: 1,
          recepcaoProcessosId: 991,
          nomeArquivo: 'traslado.pdf',
          caminhoArquivo: '/docs/traslado.pdf',
          origemArmazenamento: 'SRVFILES',
          isTitulo: true,
          isReurb: false,
          entrada: 1,
          qtdPaginasOcr: 4,
        },
      ],
      matriculas: [
        {
          numeroMatricula: '166925',
          matriculaId: 1,
          ordem: 1,
          origem: 'LV2',
          ultimoAtoSequencia: 12,
          ultimoAtoNumeroTipo: 'Av.12',
          totalAtos: 12,
          ultimoAtoSequenciaWebri: 12,
          dataConsultaWebri: '2026-12-29T12:00:00Z',
          titulares: [],
          indisponibilidadesAtivas: [],
          indisponibilidadesBaixadas: [],
          filiacoes: [],
        },
      ],
      contraditorios: [],
      exameMaisRecente: null,
      pendencias: [],
      atos: [],
      vvrResultados: [],
      avisosDegradacao: [],
    });

    const webriOk = {
      webriOk: true,
      consultadoEm: '2026-12-29T12:00:00Z',
      duracaoMs: 30,
      semaforo: 'VERDE' as const,
      protocoloConsultado: 651331,
      siplaniaRoboAtualizadoEm: '2026-12-29T10:00:00Z',
      matriculasConsultadas: [166925],
      protocoloAtual: null,
      matriculas: [
        {
          matricula: 166925,
          complemento: null,
          cnm: null,
          situacao: 0,
          temContrLivro: false,
          bloqueioAtivo: false,
          dataBloqueio: null,
          dataBloqueioImovel: null,
          dataCancelIndisponibilidade: null,
          encerrada: false,
          livroEncerradoData: null,
          ultimoSeqAtoWebri: 12,
          ultimoCompleAtoWebri: null,
          ultimaDataAtoWebri: '2026-10-21T15:11:00-03:00',
          ultimaDataDigitacaoWebri: null,
          ultimoSeqAtoSiplania: 12,
          novoAtoAposSiplania: false,
        },
      ],
      concorrentes: [],
      alertas: [],
      avisosDegradacao: [],
    };

    const rerrat = executarPreAnaliseTituloMatricula({
      dossie: makeDossie('Rerratificação de termos de contrato'),
      contraditorioWebri: webriOk,
    });
    expect(rerrat.checklistSugerido).toHaveLength(7);
    const byCodeR = new Map(rerrat.checklistSugerido.map((c) => [c.codigo, c]));
    expect(byCodeR.get('titulo_integridade')?.statusSugerido).toBe('OK');
    expect(byCodeR.get('conferencia_ken_ocr')?.statusSugerido).toBe('OK');
    expect(byCodeR.get('cadeia_continuidade')?.statusSugerido).toBe('OK');
    expect(byCodeR.get('especialidade_obj_subj')?.statusSugerido).toBe('OK');
    expect(byCodeR.get('estado_civil_representacao')?.statusSugerido).toBe('OK');
    expect(byCodeR.get('onus_cnib_constrijud')?.statusSugerido).toBe('OK');
    expect(byCodeR.get('fiscal_emolumentos')?.statusSugerido).toBe('N_A');

    // Compra e venda sem guia/ITBI comprovado continua travada em PENDENTE
    const cv = executarPreAnaliseTituloMatricula({
      dossie: makeDossie('Venda e Compra - Escritura'),
      contraditorioWebri: webriOk,
    });
    const fiscalCv = cv.checklistSugerido.find((c) => c.codigo === 'fiscal_emolumentos');
    expect(fiscalCv?.statusSugerido).toBe('PENDENTE');
  });
});
