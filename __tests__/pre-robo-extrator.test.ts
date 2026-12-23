import { describe, expect, it } from 'vitest';
import type {
  DocumentoTextoExtraidoSrvfilesDTO,
  QualificacaoDossieDTO,
} from '@/lib/qualificacao-registral/connector-bridge';
import { extrairExtratoContraditorio } from '@/lib/qualificacao-registral/partes-extrato-parser';
import {
  extrairMetadadosPreRoboDoResumo,
  extrairResumoEscrituraDeterministicoDeTexto,
  extrairTitularesResumoDeOcrMatriculaLv2,
  mesclarEnriquecimentoPreRoboNoDossie,
  precisaExtracaoPreRobo,
} from '@/lib/qualificacao-registral/pre-robo-extrator-engine';
import { montarContextoFactualRedacao7Ri } from '@/lib/qualificacao-registral/redator-atos-engine';

function buildDossieBase(overrides?: Partial<QualificacaoDossieDTO>): QualificacaoDossieDTO {
  return {
    processo: {
      id: 1_000_652_771,
      webriIdentificador: null,
      protocoloLocal: 652771,
      numeroProtocoloExterno: '652771',
      naturezaDescricao: 'Escritura Pública',
      roboStatus: 'aguardando',
      roboAtualizadoEm: null,
      dataBaseProtocolo: '2026-12-22T14:00:00.000Z',
      dataLimiteValidade: '2027-01-12',
      dataLimiteTemPendencia: false,
      encerradoEm: null,
      temResumoEscritura: false,
      matriculas: [],
      resumoEscrituraJson: null,
      verificacoesRoboJson: null,
      resumoEscrituraExtraidoEm: null,
    },
    documentos: [
      {
        id: 1,
        recepcaoProcessosId: 1_000_652_771,
        nomeArquivo: 'TRASLADO_P_56389682.pdf',
        caminhoArquivo:
          '\\\\SRVFILES\\imagens\\IMAGENS\\TITULOS-VISUALIZA\\00652000\\652771\\TRASLADO_P_56389682.pdf',
        origemArmazenamento: 'srvfiles_titulos_visualiza',
        isTitulo: true,
        isReurb: false,
        entrada: 1,
        qtdPaginasOcr: 0,
      },
    ],
    matriculas: [],
    contraditorios: [],
    exameMaisRecente: null,
    pendencias: [],
    atos: [],
    vvrResultados: [],
    avisosDegradacao: [],
    ...overrides,
  };
}

describe('Fase C — Motor Pré-Robô (SRVFILES + Backup OCR LV2)', () => {
  it('precisaExtracaoPreRobo detecta dossiê sem resumo ou com resumo vazio', () => {
    const vazio = buildDossieBase();
    expect(precisaExtracaoPreRobo(vazio)).toBe(true);

    const objVazio = buildDossieBase({
      processo: { ...buildDossieBase().processo, resumoEscrituraJson: {} },
    });
    expect(precisaExtracaoPreRobo(objVazio)).toBe(true);

    const preenchido = buildDossieBase({
      processo: {
        ...buildDossieBase().processo,
        resumoEscrituraJson: {
          NegocioJuridicoPrincipal: 'Venda e Compra',
          Imoveis: [{ Matricula: '42212' }],
        },
      },
    });
    expect(precisaExtracaoPreRobo(preenchido)).toBe(false);
  });

  it('extrairResumoEscrituraDeterministicoDeTexto produz contrato canônico lido por extrairExtratoContraditorio', () => {
    const docs: DocumentoTextoExtraidoSrvfilesDTO[] = [
      {
        nomeArquivo: 'TRASLADO_P_56389682.pdf',
        caminhoArquivo: 'mock',
        isTitulo: true,
        tamanhoBytes: 383420,
        paginasLidas: 9,
        totalPaginasArquivo: 9,
        totalCharsOriginal: 1200,
        truncado: false,
        metodoExtracao: 'pdf_native_unpdf',
        paginas: [],
        texto: `
          5º Tabelião de Notas de Santo André
          Livro 1234, folhas 55 a 60. Lavrada em 10/12/2026.
          ESCRITURA PÚBLICA DE INVENTÁRIO E PARTILHA
          DE CUJUS: FULANA EXEMPLO SILVA, brasileira, viúva, portadora do CPF 111.222.333-44.
          HERDEIRO: BELTRANO EXEMPLO SILVA, brasileiro, solteiro, RG 12.345.678-9, CPF 555.666.777-88.
          PRÉDIO RESIDENCIAL situado na Rua Fernandes Vieira, nº 173, encerrando a área de 86,00 m²,
          descrito na matrícula n.º 42.212 do 7º Oficial de Registro de Imóveis de São Paulo/SP.
          IPTU sob o nº 029.023.0048-4, com valor venal de referência total de R$ 371.768,00.
        `,
      },
    ];

    const resumo = extrairResumoEscrituraDeterministicoDeTexto({
      documentos: docs,
      naturezaFallback: 'Escritura Pública',
      textoMatriculasBackup: '[MATRÍCULA LV2 42212]\nPROPRIETÁRIO: FULANA EXEMPLO SILVA',
    });

    expect(resumo.NegocioJuridicoPrincipal).toBe('Inventário e Partilha');
    expect(resumo.TabelionatoOrgaoOrigem).toContain('Tabelião de Notas');
    expect(resumo.ValorNegocio).toBe('R$ 371.768,00');
    expect(resumo.InformacoesTitulo.Livro).toBe('1234');
    expect(resumo.InformacoesTitulo.FolhaInicial).toBe('55');
    expect(resumo.Imoveis[0]?.Matricula).toBe('42212');
    expect(resumo.Imoveis[0]?.NumerContribuinte).toBe('029.023.0048-4');
    expect(resumo._textoTituloTrecho).toContain('42.212');
    expect(resumo._textoMatriculasBackup).toContain('42212');

    // Garante compatibilidade exata com `partes-extrato-parser.ts`
    const extrato = extrairExtratoContraditorio(resumo, []);
    expect(extrato.negocioPrincipal).toBe('Inventário e Partilha');
    expect(extrato.imoveis[0]?.matricula).toBe('42212');
    expect(extrato.imoveis[0]?.contribuinteSql).toBe('029.023.0048-4');
    expect(extrato.partes.length).toBeGreaterThanOrEqual(2);
    expect(extrato.partes.some((p) => p.documentoNumero === '111.222.333-44')).toBe(true);
    expect(extrato.partes.some((p) => p.documentoNumero === '555.666.777-88')).toBe(true);
  });

  it('extrairTitularesResumoDeOcrMatriculaLv2 separa ônus ativos de cancelados e identifica último ato', () => {
    const ocr = `
      MATRÍCULA Nº 42.212
      PROPRIETÁRIA: MARIA EXEMPLO, brasileira, solteira, CPF 111.222.333-44.
      R. 01 - em 10/01/2018 - Venda e Compra.
      Av. 02 - em 15/02/2019 - PENHORA trabalhista em favor de credor teste.
      R. 03 - em 20/03/2020 - ALIENAÇÃO FIDUCIÁRIA em favor do Banco Exemplo S/A.
      Av. 04 - em 10/05/2025 - CANCELAMENTO da penhora constante da Av. 02.
    `;

    const res = extrairTitularesResumoDeOcrMatriculaLv2(ocr, '42212');
    expect(res.titulares.length).toBe(1);
    expect(res.titulares[0]?.documento).toBe('111.222.333-44');
    expect(res.ultimoAtoNumeroTipo).toBe('Av. 04');
    expect(res.ultimoAtoSequencia).toBe(4);
    expect(res.totalAtos).toBe(4);
    expect(res.indisponibilidadesAtivas.some((i) => i.atoReferencia === 'R. 03')).toBe(true);
    expect(res.indisponibilidadesBaixadas.some((i) => i.atoReferencia === 'Av. 02')).toBe(true);
    expect(res.indisponibilidadesAtivas.some((i) => i.atoReferencia === 'Av. 02')).toBe(false);
  });

  it('mesclarEnriquecimentoPreRoboNoDossie e montarContextoFactualRedacao7Ri integram trechos Pré-Robô', () => {
    const base = buildDossieBase();
    const meta = {
      origem: 'PRE_ROBO_SRVFILES_DETERMINISTICO' as const,
      extraidoEm: '2026-12-23T14:00:00.000Z',
      documentosLidos: 2,
      paginasLidas: 10,
      matriculasBackupLidas: 1,
      matriculasDescobertas: ['42212'],
      modeloLlm: null,
      avisos: [],
      duracaoMs: 480,
    };

    const enr = mesclarEnriquecimentoPreRoboNoDossie(base, {
      aplicado: true,
      resumoEscrituraJson: {
        Vendedores: [],
        Compradores: [],
        Intervenientes: [],
        Imoveis: [{ Matricula: '42212', NumerContribuinte: '029.023.0048-4' }],
        NegociosJuridicosPrincipais: [
          { Nome: 'Inventário e Partilha', CodigoAtoSrei: null, NomeAtoSrei: null },
        ],
        NegocioJuridicoPrincipal: 'Inventário e Partilha',
        ValorNegocio: 'R$ 371.768,00',
        TabelionatoOrgaoOrigem: '5º Tabelião de Notas',
        DataLavratura: '10/12/2026',
        InformacoesTitulo: {
          Livro: '1234',
          FolhaInicial: '55',
          FolhaFinal: '60',
          OrgaoEmissor: '5º Tabelião de Notas',
          DataEmissao: '10/12/2026',
        },
        _origemFiorixPreRobo: meta,
        _textoTituloTrecho: 'TRECHO_DO_TITULO_652771',
        _textoMatriculasBackup: 'TRECHO_OCR_MATRICULA_42212',
      },
      matriculasEnriquecidas: [
        {
          numeroMatricula: '42212',
          qtdPaginas: 3,
          textoCompleto: 'OCR MAT 42212',
          titulares: [
            {
              nome: 'MARIA EXEMPLO',
              documento: '111.222.333-44',
              tipoDocumento: 'CPF',
              documentos: [{ tipo: 'CPF', numero: '111.222.333-44' }],
              percentual: '100%',
              dataAtualizacao: null,
            },
          ],
          indisponibilidadesAtivas: [],
          indisponibilidadesBaixadas: [],
          filiacoes: [],
          ultimoAtoNumeroTipo: 'Av. 04',
          ultimoAtoSequencia: 4,
          totalAtos: 4,
          fonteBackup: 'supabase_storage_v1',
        },
      ],
      paginasPorDocumentoNome: { 'traslado_p_56389682.pdf': 9 },
      metadados: meta,
    });

    expect(enr.processo.temResumoEscritura).toBe(true);
    expect(enr.processo.matriculas).toContain('42212');
    expect(enr.matriculas[0]?.titulares[0]?.nome).toBe('MARIA EXEMPLO');
    expect(enr.documentos[0]?.qtdPaginasOcr).toBe(9);
    expect(extrairMetadadosPreRoboDoResumo(enr.processo.resumoEscrituraJson)?.duracaoMs).toBe(480);

    const ctx = montarContextoFactualRedacao7Ri({
      dossie: enr,
      atoPlanejado: {
        chaveLocal: 'teste',
        atoSiplaniaId: null,
        ordem: 1,
        tipoAto: 'REGISTRO',
        codigoPrevisto: 'R. 05',
        matricula: '42212',
        nomeNegocio: 'Inventário e Partilha',
        motivo: 'Partilha extrajudicial',
        origem: 'INFERIDO_TITULO_PRE_WEBRI',
        templateIncompletoOriginal: true,
        promptSlugPreferido: null,
        termoBuscaPrompt: 'Inventário e Partilha',
      },
    });
    expect(ctx.contextoTexto).toContain('TRECHO_DO_TITULO_652771');
    expect(ctx.contextoTexto).toContain('TRECHO_OCR_MATRICULA_42212');
    expect(ctx.contextoTexto).not.toContain('"_textoTituloTrecho"');
  });
});
