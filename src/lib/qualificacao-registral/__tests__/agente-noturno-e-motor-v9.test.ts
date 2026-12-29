import { describe, expect, it } from 'vitest';
import { shouldPreemptQueuedJob } from '@/lib/documental/store';
import {
  PRE_ANALISE_MOTOR_VERSAO,
  ehExameAmareloApenasConferenciaInformativa,
  ehExameItemOperacionalCustas,
  ehExameSecaoHItbiDeclaradoNoTitulo,
  executarPreAnaliseTituloMatricula,
  resolverVereditoEfetivoFila,
} from '@/lib/qualificacao-registral/pre-analise-engine';
import {
  AGENTE_NOTURNO_TETO_DIARIO_PADRAO,
  calcularCicloNoiteBrt,
  calcularLimiteDiarioRestante,
  converterChecklistSugeridoParaDossie,
  dossieJaPreparadoParaVersao,
  isJanelaNoturnaQualificacaoBrt,
  montarTextoMinutaConsolidadaAgente,
  podePrepararDossieAutomaticamente,
} from '@/lib/qualificacao-registral/agente-noturno-engine';
import type {
  QualificacaoContraditorioWebriDTO,
  QualificacaoDossieDTO,
} from '@/lib/qualificacao-registral/connector-bridge';
import type { AtoGerado7RiDTO } from '@/lib/qualificacao-registral/redator-atos-engine';

function makeDossieBase(overrides?: Partial<QualificacaoDossieDTO>): QualificacaoDossieDTO {
  return {
    processo: {
      id: 990001,
      webriIdentificador: null,
      protocoloLocal: 654661,
      numeroProtocoloExterno: '654661',
      naturezaDescricao: 'Compra e Venda',
      roboStatus: 'concluido',
      roboAtualizadoEm: '2026-12-29T10:00:00Z',
      dataBaseProtocolo: '2026-12-29',
      dataLimiteValidade: '2027-01-20',
      dataLimiteTemPendencia: false,
      encerradoEm: null,
      temResumoEscritura: true,
      matriculas: ['141976'],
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
      resumoEscrituraExtraidoEm: '2026-12-29T10:00:00Z',
      ...(overrides?.processo ?? {}),
    },
    documentos: overrides?.documentos ?? [],
    matriculas: overrides?.matriculas ?? [
      {
        numeroMatricula: '141976',
        matriculaId: 1,
        ordem: 1,
        origem: 'LV2',
        ultimoAtoSequencia: 5,
        ultimoAtoNumeroTipo: 'R.05',
        totalAtos: 5,
        ultimoAtoSequenciaWebri: 5,
        dataConsultaWebri: '2026-12-29T10:00:00Z',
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
    contraditorios: overrides?.contraditorios ?? [],
    exameMaisRecente: overrides?.exameMaisRecente ?? null,
    pendencias: overrides?.pendencias ?? [],
    atos: overrides?.atos ?? [
      {
        id: 1,
        tipoAto: 'Registro',
        livro: '141976',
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
    vvrResultados: overrides?.vvrResultados ?? [],
    avisosDegradacao: overrides?.avisosDegradacao ?? [],
  };
}

const WEBRI_LIMPO: QualificacaoContraditorioWebriDTO = {
  webriOk: true,
  consultadoEm: '2026-12-29T10:00:00Z',
  duracaoMs: 35,
  semaforo: 'VERDE',
  protocoloConsultado: 654661,
  siplaniaRoboAtualizadoEm: null,
  matriculasConsultadas: [141976],
  protocoloAtual: null,
  matriculas: [
    {
      matricula: 141976,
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

describe('Motor v9 — Calibração dos 4 ajustes', () => {
  it('expoe PRE_ANALISE_MOTOR_VERSAO >= 9', () => {
    expect(PRE_ANALISE_MOTOR_VERSAO).toBeGreaterThanOrEqual(9);
  });

  it('Ajuste 1: dataLimiteTemPendencia nao rebaixa APTO_PARA_REVISAO, mas robo nao concluido continua travando', () => {
    const resPend = executarPreAnaliseTituloMatricula({
      dossie: makeDossieBase({
        processo: {
          ...makeDossieBase().processo,
          dataLimiteTemPendencia: true,
          roboStatus: 'concluido',
        },
      }),
      contraditorioWebri: WEBRI_LIMPO,
    });
    expect(resPend.veredito).toBe('APTO_PARA_REVISAO');

    const resAguard = executarPreAnaliseTituloMatricula({
      dossie: makeDossieBase({
        processo: {
          ...makeDossieBase().processo,
          dataLimiteTemPendencia: false,
          roboStatus: 'AGUARDANDO',
        },
      }),
      contraditorioWebri: WEBRI_LIMPO,
    });
    expect(resAguard.veredito).toBe('PENDENTE_CONFERENCIA_VISUAL');

    const resumoApto = {
      motorVersao: 9,
      recepcaoProcessoId: 990001,
      numeroProtocolo: '654661',
      roboAtualizadoEm: null,
      veredito: 'APTO_PARA_REVISAO' as const,
      vereditoLabel: 'Apto para revisão final',
      coberturaPct: 90,
      coberturaFaixa: 'ALTA' as const,
      criticos: 0,
      atencao: 0,
      ok: 4,
      exigencias: 0,
      atos: 1,
      webriSemaforo: 'VERDE',
      modelos7Ri: [],
      executadoPorNome: 'Teste',
      geradoEm: '2026-12-29T10:00:00Z',
    };
    expect(
      resolverVereditoEfetivoFila(resumoApto, {
        dataLimiteTemPendencia: true,
        roboStatus: 'concluido',
      }),
    ).toBe('APTO_PARA_REVISAO');
    expect(
      resolverVereditoEfetivoFila(resumoApto, {
        dataLimiteTemPendencia: false,
        roboStatus: 'AGUARDANDO',
      }),
    ).toBe('PENDENTE_CONFERENCIA_VISUAL');
  });

  it('Ajuste 2: VERSAO_TITULO_AMBIGUA, ENVIO_CONTRADITORIO e MATRICULA_BARRADA sao avisos internos (incluirNaNota: false)', () => {
    const res = executarPreAnaliseTituloMatricula({
      dossie: makeDossieBase({
        pendencias: [
          {
            id: 1,
            tipo: 'VERSAO_TITULO_AMBIGUA',
            descricao: 'Múltiplas versões de PDF no ingresso.',
            status: 'ABERTA',
            arquivoOrigem: 'titulo.pdf',
            documentoPessoa: null,
            criadoEm: null,
            atualizadoEm: null,
          },
          {
            id: 2,
            tipo: 'ENVIO_CONTRADITORIO',
            descricao: 'Falha transitória ao consultar contraditório.',
            status: 'ABERTA',
            arquivoOrigem: null,
            documentoPessoa: null,
            criadoEm: null,
            atualizadoEm: null,
          },
          {
            id: 3,
            tipo: 'MATRICULA_BARRADA',
            descricao: 'Matrícula fora do recorte automático.',
            status: 'ABERTA',
            arquivoOrigem: null,
            documentoPessoa: null,
            criadoEm: null,
            atualizadoEm: null,
          },
        ],
      }),
      contraditorioWebri: WEBRI_LIMPO,
    });
    expect(res.veredito).toBe('APTO_PARA_REVISAO');
    expect(res.divergencias.every((d) => d.incluirNaNota === false)).toBe(true);
  });

  it('Ajuste 3: levantamento de custas e amarelo informativo em Cancelamento nao viram exigencia de Nota', () => {
    expect(
      ehExameItemOperacionalCustas({
        titulo: 'Levantamento para cálculo de custas',
        respostaIa: 'Confirmar valor da base de cálculo para lançamento interno.',
      }),
    ).toBe(true);
    expect(
      ehExameItemOperacionalCustas({
        titulo: 'Levantamento para cálculo de custas',
        respostaIa: 'Irregularidade grave detectada no recolhimento.',
      }),
    ).toBe(false);

    expect(
      ehExameAmareloApenasConferenciaInformativa({
        titulo: 'Conferência documental do cancelamento',
        respostaIa: 'Apenas confirmar protocolo interno da baixa.',
        naturezaDescricao: 'Cancelamento de garantias',
      }),
    ).toBe(true);
    expect(
      ehExameAmareloApenasConferenciaInformativa({
        titulo: 'Conferência documental do cancelamento',
        respostaIa: 'Divergência no número da matrícula e ausência de assinatura.',
        naturezaDescricao: 'Cancelamento de garantias',
      }),
    ).toBe(false);

    const res = executarPreAnaliseTituloMatricula({
      dossie: makeDossieBase({
        processo: {
          ...makeDossieBase().processo,
          naturezaDescricao: 'Cancelamento de garantias',
        },
        exameMaisRecente: {
          id: 1,
          naturezaNome: 'Cancelamento de garantias',
          statusGeral: 'Atenção',
          resumoTexto: null,
          geradoNotaDevolutiva: false,
          geradoNotaRegistro: false,
          totalPerguntas: 2,
          perguntasCorretas: 0,
          perguntasIncorretas: 0,
          perguntasAtencao: 2,
          resumoDesatualizado: false,
          resumoGeradoEm: null,
          perguntas: [
            {
              id: 1,
              ordem: 1,
              perguntaTitulo: 'Levantamento para cálculo de custas',
              perguntaTexto: null,
              perguntaObrigatoria: false,
              cor: 'AMARELO',
              respostaIa: 'Verificar tabela de emolumentos aplicável.',
              documentoEncontrado: null,
              paginaEncontrado: null,
              trechoDocumento: null,
              gerarAverbacao: false,
            },
            {
              id: 2,
              ordem: 2,
              perguntaTitulo: 'Conferência geral',
              perguntaTexto: null,
              perguntaObrigatoria: false,
              cor: 'AMARELO',
              respostaIa: 'Conferir rotina interna de arquivo.',
              documentoEncontrado: null,
              paginaEncontrado: null,
              trechoDocumento: null,
              gerarAverbacao: false,
            },
          ],
        },
      }),
      contraditorioWebri: WEBRI_LIMPO,
    });
    expect(res.veredito).toBe('APTO_PARA_REVISAO');
    expect(res.divergencias.every((d) => d.incluirNaNota === false)).toBe(true);
  });

  it('Ajuste 4: SECAO H com ITBI declarado no contrato mas guia ausente no OCR rebaixa para ATENCAO interna', () => {
    expect(
      ehExameSecaoHItbiDeclaradoNoTitulo({
        titulo: 'SEÇÃO H — TRIBUTOS',
        respostaIa:
          'O contrato declara recolhimento e quitação do ITBI, porém a guia não foi localizada nos anexos.',
      }),
    ).toBe(true);
    expect(
      ehExameSecaoHItbiDeclaradoNoTitulo({
        titulo: 'SEÇÃO H — TRIBUTOS',
        respostaIa: 'O ITBI não foi recolhido e há valor inferior ao devido.',
      }),
    ).toBe(false);

    const resDeclarado = executarPreAnaliseTituloMatricula({
      dossie: makeDossieBase({
        exameMaisRecente: {
          id: 10,
          naturezaNome: 'Compra e Venda',
          statusGeral: 'Reprovado',
          resumoTexto: null,
          geradoNotaDevolutiva: false,
          geradoNotaRegistro: false,
          totalPerguntas: 1,
          perguntasCorretas: 0,
          perguntasIncorretas: 1,
          perguntasAtencao: 0,
          resumoDesatualizado: false,
          resumoGeradoEm: null,
          perguntas: [
            {
              id: 10,
              ordem: 1,
              perguntaTitulo: 'SEÇÃO H — TRIBUTOS (ITBI)',
              perguntaTexto: null,
              perguntaObrigatoria: true,
              cor: 'VERMELHO',
              respostaIa:
                'O título declara apresentação e quitação do ITBI, mas a guia não foi localizada nos anexos OCR.',
              documentoEncontrado: 'contrato.pdf',
              paginaEncontrado: 4,
              trechoDocumento: null,
              gerarAverbacao: false,
            },
          ],
        },
      }),
      contraditorioWebri: WEBRI_LIMPO,
    });
    expect(resDeclarado.veredito).toBe('APTO_PARA_REVISAO');
    const divTributo = resDeclarado.divergencias.find((d) => d.origem === 'EXAME_IA');
    expect(divTributo?.severidade).toBe('ATENCAO');
    expect(divTributo?.incluirNaNota).toBe(false);
    expect(divTributo?.detalhe).toContain('Conferir guia ITBI no arquivo/Prefeitura');

    const resNaoRecolhido = executarPreAnaliseTituloMatricula({
      dossie: makeDossieBase({
        exameMaisRecente: {
          id: 11,
          naturezaNome: 'Compra e Venda',
          statusGeral: 'Reprovado',
          resumoTexto: null,
          geradoNotaDevolutiva: false,
          geradoNotaRegistro: false,
          totalPerguntas: 1,
          perguntasCorretas: 0,
          perguntasIncorretas: 1,
          perguntasAtencao: 0,
          resumoDesatualizado: false,
          resumoGeradoEm: null,
          perguntas: [
            {
              id: 11,
              ordem: 1,
              perguntaTitulo: 'SEÇÃO H — TRIBUTOS (ITBI)',
              perguntaTexto: null,
              perguntaObrigatoria: true,
              cor: 'VERMELHO',
              respostaIa: 'O ITBI não foi recolhido; falta de pagamento comprovada.',
              documentoEncontrado: null,
              paginaEncontrado: null,
              trechoDocumento: null,
              gerarAverbacao: false,
            },
          ],
        },
      }),
      contraditorioWebri: WEBRI_LIMPO,
    });
    expect(resNaoRecolhido.veredito).toBe('EXIGENCIAS_DETECTADAS');
  });
});

describe('Agente Noturno Engine', () => {
  it('detecta janela noturna 22h00-06h30 BRT com exatidao', () => {
    // BRT = UTC-3
    expect(isJanelaNoturnaQualificacaoBrt(new Date('2026-12-30T01:00:00Z'))).toBe(true); // 22:00 BRT
    expect(isJanelaNoturnaQualificacaoBrt(new Date('2026-12-30T02:59:00Z'))).toBe(true); // 23:59 BRT
    expect(isJanelaNoturnaQualificacaoBrt(new Date('2026-12-30T03:00:00Z'))).toBe(true); // 00:00 BRT
    expect(isJanelaNoturnaQualificacaoBrt(new Date('2026-12-30T09:29:00Z'))).toBe(true); // 06:29 BRT
    expect(isJanelaNoturnaQualificacaoBrt(new Date('2026-12-30T09:30:00Z'))).toBe(false); // 06:30 BRT
    expect(isJanelaNoturnaQualificacaoBrt(new Date('2026-12-30T15:00:00Z'))).toBe(false); // 12:00 BRT
    expect(isJanelaNoturnaQualificacaoBrt(new Date('2026-12-30T00:59:00Z'))).toBe(false); // 21:59 BRT
  });

  it('agrupa mesma madrugada no mesmo ciclo_noite_brt', () => {
    const noite = calcularCicloNoiteBrt(new Date('2026-12-30T02:30:00Z')); // 23:30 de 29/12 BRT
    const madrugada = calcularCicloNoiteBrt(new Date('2026-12-30T06:15:00Z')); // 03:15 de 30/12 BRT
    expect(noite).toBe('2026-12-29');
    expect(madrugada).toBe('2026-12-29');
  });

  it('nunca permite sobrescrever dossie assumido, em andamento ou homologado por humano', () => {
    expect(podePrepararDossieAutomaticamente(null).permitido).toBe(true);
    expect(
      podePrepararDossieAutomaticamente({
        statusCanonico: 'AGUARDANDO_QUALIFICACAO',
        qualificadorAtualId: null,
        gateDecisao: null,
        contraditorioAoVivoConfirmado: false,
      }).permitido,
    ).toBe(true);
    expect(
      podePrepararDossieAutomaticamente({
        statusCanonico: 'AGUARDANDO_QUALIFICACAO',
        qualificadorAtualId: 'user-123',
      }).permitido,
    ).toBe(false);
    for (const status of [
      'EM_QUALIFICACAO',
      'PENDENTE_CONFERENCIA_VISUAL',
      'BLOQUEADO_AGUARDANDO_QUALIFICADOR',
      'HOMOLOGADO_PARA_WEBRI',
      'DEVOLVIDO_NOTA',
      'CONCLUIDO_WEBRI',
    ]) {
      expect(
        podePrepararDossieAutomaticamente({ statusCanonico: status, qualificadorAtualId: null })
          .permitido,
      ).toBe(false);
    }
    expect(
      podePrepararDossieAutomaticamente({
        statusCanonico: 'AGUARDANDO_QUALIFICACAO',
        gateDecisao: 'APROVADO',
      }).permitido,
    ).toBe(false);
    expect(
      podePrepararDossieAutomaticamente({
        statusCanonico: 'AGUARDANDO_QUALIFICACAO',
        contraditorioAoVivoConfirmado: true,
      }).permitido,
    ).toBe(false);
  });

  it('evita reprocessamento redundante via dossieJaPreparadoParaVersao', () => {
    const preQualV9 = {
      motorVersao: 9,
      recepcaoProcessoId: 1,
      numeroProtocolo: '100',
      roboAtualizadoEm: '2026-12-29T10:00:00Z',
      veredito: 'APTO_PARA_REVISAO' as const,
      vereditoLabel: 'Apto',
      coberturaPct: 90,
      coberturaFaixa: 'ALTA' as const,
      criticos: 0,
      atencao: 0,
      ok: 3,
      exigencias: 0,
      atos: 1,
      webriSemaforo: 'VERDE',
      modelos7Ri: [],
      executadoPorNome: 'Agente',
      geradoEm: '2026-12-29T10:00:00Z',
    };
    expect(
      dossieJaPreparadoParaVersao({
        dossie: {
          statusCanonico: 'AGUARDANDO_QUALIFICACAO',
          qualificadorAtualId: null,
          minutaTexto: 'R.01 minuta salva',
          notaDevolutivaTexto: null,
        },
        preQualResumo: preQualV9,
        motorVersaoAtual: 9,
        roboAtualizadoEm: '2026-12-29T10:00:00Z',
      }),
    ).toBe(true);
    expect(
      dossieJaPreparadoParaVersao({
        dossie: {
          statusCanonico: 'AGUARDANDO_QUALIFICACAO',
          qualificadorAtualId: null,
          minutaTexto: 'R.01 minuta salva',
          notaDevolutivaTexto: null,
        },
        preQualResumo: { ...preQualV9, motorVersao: 8 },
        motorVersaoAtual: 9,
        roboAtualizadoEm: '2026-12-29T10:00:00Z',
      }),
    ).toBe(false);
    expect(
      dossieJaPreparadoParaVersao({
        dossie: {
          statusCanonico: 'AGUARDANDO_QUALIFICACAO',
          qualificadorAtualId: null,
          minutaTexto: null,
          notaDevolutivaTexto: null,
        },
        preQualResumo: preQualV9,
        motorVersaoAtual: 9,
        roboAtualizadoEm: '2026-12-29T10:00:00Z',
      }),
    ).toBe(false);
  });

  it('calcula limite diario restante, converte checklist e consolida minuta', () => {
    expect(calcularLimiteDiarioRestante(35, AGENTE_NOTURNO_TETO_DIARIO_PADRAO)).toBe(65);
    expect(calcularLimiteDiarioRestante(120, 100)).toBe(0);

    const checklist = converterChecklistSugeridoParaDossie([
      {
        codigo: 'cadeia_continuidade',
        titulo: 'Cadeia',
        baseLegal: 'LRP art. 195',
        statusSugerido: 'OK',
        observacao: 'Transmitente confere com titular.',
        evidencia: 'R.05',
        exigeConferenciaVisual: false,
      },
    ]);
    const item = checklist.find((i) => i.codigo === 'cadeia_continuidade');
    expect(item?.status).toBe('OK');
    expect(item?.observacao).toContain('R.05');

    const consolidada = montarTextoMinutaConsolidadaAgente([
      {
        chaveLocal: '1',
        atoSiplaniaId: 1,
        ordem: 1,
        tipoAto: 'REGISTRO',
        codigoPrevisto: 'R.06',
        matricula: '141976',
        nomeNegocio: 'Compra e Venda',
        motivo: 'Ato principal',
        origem: 'SIPLANIA_EXISTENTE',
        promptSlugUtilizado: null,
        promptNomeUtilizado: null,
        codigoItn004: null,
        modeloLlm: 'gemini:gemini-2.5-flash',
        textoMinuta: 'R.06, em ...',
        rtfPronto: '',
        linter: { score: 95, aprovado: true, problemas: [] },
        pendenciasMarcadas: [],
        naoInformadosMarcados: [],
        geradoEm: '2026-12-29T10:00:00Z',
      } as unknown as AtoGerado7RiDTO,
    ]);
    expect(consolidada).toContain('ATO 1: R.06 — Matrícula 141976');
    expect(consolidada).toContain('R.06, em ...');
  });

  it('nunca permite preempcao/exclusao mutua de jobs qualificacao_* ou read_document_chunk', () => {
    expect(shouldPreemptQueuedJob('qualificacao_dossie', 'queued')).toBe(false);
    expect(shouldPreemptQueuedJob('qualificacao_dossie', 'running')).toBe(false);
    expect(shouldPreemptQueuedJob('qualificacao_contraditorio_webri', 'queued')).toBe(false);
    expect(shouldPreemptQueuedJob('qualificacao_fila', 'queued')).toBe(false);
    expect(shouldPreemptQueuedJob('read_document_chunk', 'queued')).toBe(false);
    expect(shouldPreemptQueuedJob('search', 'queued')).toBe(true);
    expect(shouldPreemptQueuedJob('list_directory', 'queued')).toBe(true);
  });
});
