import { describe, expect, it } from 'vitest';
import type {
  QualificacaoContraditorioWebriDTO,
  QualificacaoDossieDTO,
} from '@/lib/qualificacao-registral/connector-bridge';
import {
  diagnosticarPendenciasAtosRobo,
  extrairDescartesOcr,
} from '@/lib/qualificacao-registral/atos-pendente-diagnostico';
import { executarPreAnaliseTituloMatricula } from '@/lib/qualificacao-registral/pre-analise-engine';

function buildDossie653480(overrides?: Partial<QualificacaoDossieDTO>): QualificacaoDossieDTO {
  return {
    processo: {
      id: 3100,
      webriIdentificador: '653480',
      protocoloLocal: 653480,
      numeroProtocoloExterno: '653480',
      naturezaDescricao: 'Certidão',
      roboStatus: 'CONCLUIDO',
      roboAtualizadoEm: '2026-12-23T15:29:00.000Z',
      dataBaseProtocolo: '2026-12-14T11:13:00.000Z',
      dataLimiteValidade: '2027-01-13T00:00:00.000Z',
      dataLimiteTemPendencia: false,
      encerradoEm: null,
      temResumoEscritura: true,
      matriculas: ['36915'],
      resumoEscrituraJson: null,
      verificacoesRoboJson: null,
      resumoEscrituraExtraidoEm: '2026-12-18T16:00:00.000Z',
    },
    documentos: [],
    matriculas: [
      {
        numeroMatricula: '36915',
        matriculaId: 36915,
        ordem: 0,
        origem: 'webri_ao_vivo',
        ultimoAtoSequencia: 5,
        ultimoAtoNumeroTipo: 'R.05',
        totalAtos: 5,
        ultimoAtoSequenciaWebri: 5,
        dataConsultaWebri: '2026-12-23T15:29:00.000Z',
        titulares: [],
        indisponibilidadesAtivas: [],
        indisponibilidadesBaixadas: [],
        filiacoes: [],
      },
    ],
    contraditorios: [],
    exameMaisRecente: null,
    pendencias: [
      {
        id: 101,
        arquivoOrigem: null,
        tipo: 'ATOS_PENDENTE',
        descricao: "Geração automática de atos não concluída para o modelo 'Alteração de dados do imóvel'.",
        status: 'Pendente',
        documentoPessoa: null,
        criadoEm: '2026-12-18T16:00:00.000Z',
        atualizadoEm: null,
      },
      {
        id: 102,
        arquivoOrigem: null,
        tipo: 'ATOS_PENDENTE',
        descricao: 'WebRI indisponível para conferir a sequência da matrícula 36995 (erro inesperado; detalhe no log).',
        status: 'Pendente',
        documentoPessoa: null,
        criadoEm: '2026-12-18T16:00:00.000Z',
        atualizadoEm: null,
      },
      {
        id: 103,
        arquivoOrigem: null,
        tipo: 'CONFERIR_CONTRADITORIO',
        descricao: 'Matrícula não resolvida pelo robô: confira a matrícula do imóvel do título.',
        status: 'Pendente',
        documentoPessoa: null,
        criadoEm: '2026-12-18T16:00:00.000Z',
        atualizadoEm: null,
      },
    ],
    atos: [],
    vvrResultados: [],
    avisosDegradacao: [
      'OCR do SiplanIA descartado em favor do WebRI: 36995 (erro provável de OCR em vez de 36915).',
    ],
    ...overrides,
  };
}

function buildWebriOk(
  overrides?: Partial<QualificacaoContraditorioWebriDTO>,
): QualificacaoContraditorioWebriDTO {
  return {
    webriOk: true,
    consultadoEm: '2026-12-23T15:29:00.000Z',
    duracaoMs: 120,
    semaforo: 'VERDE',
    protocoloConsultado: 653480,
    siplaniaRoboAtualizadoEm: '2026-12-23T15:29:00.000Z',
    matriculasConsultadas: [36915],
    protocoloAtual: {
      protocolo: 653480,
      numPrenotacao: 653480,
      protocoloEntidade: null,
      situacao: 'RETIRADO_EM_EXIGENCIA',
      faseOperacionalWebri: 'RETIRADO_EM_EXIGENCIA',
      tipoPrenotacao: 1,
      tipoPrenotacaoDesc: 'PRENOTACAO',
      nuncaExpira: false,
      duvida: false,
      dtRecep: '2026-12-14',
      dtPrenotacao: '2026-12-14',
      dtExpiraPrn: '2027-01-13',
      dtExpiraReentrada: null,
      dataUltimaReentrada: null,
      dataLimitePermanenciaContraditorio: null,
      dtPrevisaoEntrega: '2027-01-13',
      dtRetirada: null,
      dtDevolucao: '2026-12-18',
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
      qtdAndamentoMax: 1,
      protocoloAnterior: null,
      protocoloPosterior: null,
    },
    matriculas: [
      {
        matricula: 36915,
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
        ultimaDataAtoWebri: '2024-01-10',
        ultimaDataDigitacaoWebri: '2024-01-10',
        ultimoSeqAtoSiplania: 5,
        novoAtoAposSiplania: false,
      },
    ],
    concorrentes: [],
    alertas: [],
    avisosDegradacao: [],
    ...overrides,
  };
}

describe('atos-pendente-diagnostico — diagnóstico inteligente de ATOS_PENDENTE', () => {
  it('extrai pares de descarte de OCR corretamente', () => {
    expect(
      extrairDescartesOcr([
        'OCR do SiplanIA descartado em favor do WebRI: 36995 (erro provável de OCR em vez de 36915).',
      ]),
    ).toEqual([{ ocrDescartado: '36995', webriCorreta: '36915' }]);
  });

  it('resolve os 3 avisos históricos do caso real 653480 como SUPRIDO_PELO_FIORIX preservando logs brutos', () => {
    const res = diagnosticarPendenciasAtosRobo({
      dossie: buildDossie653480(),
      contraditorioWebri: buildWebriOk(),
    });

    expect(res.totalSupridos).toBe(3);
    expect(res.totalAcaoAssistida).toBe(0);
    expect(res.totalAtencao).toBe(0);
    expect(res.pendenciaIdsTratados).toEqual([101, 102, 103]);

    const itemWebri = res.itens.find((i) => i.categoria === 'WEBRI_SEQUENCIA');
    expect(itemWebri?.statusVisual).toBe('SUPRIDO_PELO_FIORIX');
    expect(itemWebri?.tituloCurto).toContain('36915');
    expect(itemWebri?.tituloCurto).toContain('36995');
    expect(itemWebri?.mensagemBruta).toContain('36995');

    const itemMat = res.itens.find((i) => i.categoria === 'MATRICULA_NAO_RESOLVIDA');
    expect(itemMat?.statusVisual).toBe('SUPRIDO_PELO_FIORIX');
    expect(itemMat?.explicacaoClara).toContain('36915');
  });

  it('classifica modelo não gerado em protocolo ativo sem minuta como ACAO_ASSISTIDA_FIORIX', () => {
    const webriAtivo = buildWebriOk({
      protocoloAtual: {
        ...buildWebriOk().protocoloAtual!,
        situacao: 'ABERTO',
        faseOperacionalWebri: 'EM_ANALISE',
      },
    });
    const res = diagnosticarPendenciasAtosRobo({
      dossie: buildDossie653480({
        pendencias: [buildDossie653480().pendencias[0]],
      }),
      contraditorioWebri: webriAtivo,
      temMinutaFiorix: false,
    });
    expect(res.itens[0].statusVisual).toBe('ACAO_ASSISTIDA_FIORIX');
    expect(res.itens[0].suprido).toBe(false);
    expect(res.itens[0].acaoSugerida).toBe('ABRIR_ATOS');
  });

  it('mantém WebRI indisponível como ATENCAO_CONFERENCIA quando WebRI está offline', () => {
    const res = diagnosticarPendenciasAtosRobo({
      dossie: buildDossie653480({
        pendencias: [buildDossie653480().pendencias[1]],
      }),
      contraditorioWebri: null,
    });
    expect(res.itens[0].statusVisual).toBe('ATENCAO_CONFERENCIA');
    expect(res.itens[0].suprido).toBe(false);
    expect(res.itens[0].acaoSugerida).toBe('REVALIDAR_WEBRI');
  });

  it('mantém percentual dividido igualmente como ATENCAO_CONFERENCIA com 100% de segurança', () => {
    const res = diagnosticarPendenciasAtosRobo({
      dossie: buildDossie653480({
        pendencias: [
          {
            id: 201,
            arquivoOrigem: null,
            tipo: 'ATOS_PENDENTE',
            descricao:
              'Percentual dividido igualmente entre FULANO A, FULANO B (sem base no título nem na matrícula) — conferir no ato.',
            status: 'Pendente',
            documentoPessoa: null,
            criadoEm: null,
            atualizadoEm: null,
          },
        ],
      }),
      contraditorioWebri: buildWebriOk(),
      temMinutaFiorix: true,
    });
    expect(res.itens[0].categoria).toBe('PERCENTUAL_DIVIDIDO');
    expect(res.itens[0].statusVisual).toBe('ATENCAO_CONFERENCIA');
    expect(res.itens[0].suprido).toBe(false);
  });

  it('classifica ausência de modelo de nota devolutiva no SiplanIA como SUPRIDO_PELO_FIORIX', () => {
    const res = diagnosticarPendenciasAtosRobo({
      dossie: buildDossie653480({
        pendencias: [
          {
            id: 202,
            arquivoOrigem: null,
            tipo: 'ATOS_PENDENTE',
            descricao:
              "Nenhum modelo de 'nota devolutiva' cadastrado para 'Compra e Venda' — gere a nota manualmente na tela de Exame.",
            status: 'Pendente',
            documentoPessoa: null,
            criadoEm: null,
            atualizadoEm: null,
          },
        ],
      }),
      contraditorioWebri: buildWebriOk(),
    });
    expect(res.itens[0].categoria).toBe('MODELO_NOTA_AUSENTE');
    expect(res.itens[0].statusVisual).toBe('SUPRIDO_PELO_FIORIX');
    expect(res.itens[0].acaoSugerida).toBe('ABRIR_NOTA');
  });

  it('mantém ATOS_PENDENTE desconhecido como ATENCAO_CONFERENCIA', () => {
    const res = diagnosticarPendenciasAtosRobo({
      dossie: buildDossie653480({
        pendencias: [
          {
            id: 203,
            arquivoOrigem: null,
            tipo: 'ATOS_PENDENTE',
            descricao: 'Falha inédita no motor externo de minutas.',
            status: 'Pendente',
            documentoPessoa: null,
            criadoEm: null,
            atualizadoEm: null,
          },
        ],
      }),
      contraditorioWebri: buildWebriOk(),
    });
    expect(res.itens[0].categoria).toBe('OUTRO_ATOS_PENDENTE');
    expect(res.itens[0].statusVisual).toBe('ATENCAO_CONFERENCIA');
    expect(res.itens[0].suprido).toBe(false);
  });

  it('integra no motor de pré-análise: 653480 gera checagem OK e percentual dividido mantém alerta', () => {
    const pre653480 = executarPreAnaliseTituloMatricula({
      dossie: buildDossie653480(),
      contraditorioWebri: buildWebriOk(),
    });
    expect(
      pre653480.checagensOk.some((c) =>
        c.titulo.includes('supridos pelo FIORIX / WebRI ao vivo'),
      ),
    ).toBe(true);
    expect(
      pre653480.divergencias.some((d) => /ATOS_PENDENTE/.test(d.titulo)),
    ).toBe(false);

    const preFracoes = executarPreAnaliseTituloMatricula({
      dossie: buildDossie653480({
        pendencias: [
          {
            id: 301,
            arquivoOrigem: null,
            tipo: 'ATOS_PENDENTE',
            descricao:
              'Percentual dividido igualmente entre A, B (sem base no título nem na matrícula) — conferir no ato.',
            status: 'Pendente',
            documentoPessoa: null,
            criadoEm: null,
            atualizadoEm: null,
          },
        ],
      }),
      contraditorioWebri: buildWebriOk(),
    });
    expect(
      preFracoes.divergencias.some(
        (d) => d.titulo.includes('frações/percentuais') && d.incluirNaNota === false,
      ),
    ).toBe(true);
  });
});
