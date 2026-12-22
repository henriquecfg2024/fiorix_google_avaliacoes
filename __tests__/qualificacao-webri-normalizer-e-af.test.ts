import { describe, expect, it } from 'vitest';
import type {
  QualificacaoContraditorioWebriDTO,
  QualificacaoDossieDTO,
} from '@/lib/qualificacao-registral/connector-bridge';
import { planejarAtosDoProtocolo7Ri } from '@/lib/qualificacao-registral/redator-atos-engine';
import {
  classificarWorkflowTarefasWebri,
  mesclarResumoWebriNaFila,
  normalizarContraditorioWebri,
} from '@/lib/qualificacao-registral/webri-contraditorio-normalizer';
import { classificarAbaOperacional } from '@/lib/qualificacao-registral/dossie-workspace';

function makeDossieMinimo(params: {
  naturezaDescricao: string;
  resumoEscrituraJson?: unknown;
  ultimoAtoSeq?: number;
}): QualificacaoDossieDTO {
  return {
    processo: {
      id: 9001,
      webriIdentificador: '652756',
      protocoloLocal: 652756,
      numeroProtocoloExterno: '652756',
      naturezaDescricao: params.naturezaDescricao,
      roboStatus: 'CONCLUIDO',
      roboAtualizadoEm: '2026-12-08T21:38:00.000Z',
      dataBaseProtocolo: '2026-12-08T11:01:00.000Z',
      dataLimiteValidade: '2027-01-07T00:00:00.000Z',
      dataLimiteTemPendencia: false,
      encerradoEm: null,
      temResumoEscritura: true,
      matriculas: ['247572'],
      resumoEscrituraJson: params.resumoEscrituraJson ?? null,
      verificacoesRoboJson: null,
      resumoEscrituraExtraidoEm: '2026-12-08T21:38:00.000Z',
    },
    documentos: [],
    matriculas: [
      {
        numeroMatricula: '247572',
        matriculaId: 1,
        ordem: 1,
        origem: 'extrato',
        ultimoAtoSequencia: params.ultimoAtoSeq ?? 5,
        ultimoAtoNumeroTipo: 'R. 05',
        totalAtos: 5,
        ultimoAtoSequenciaWebri: params.ultimoAtoSeq ?? 5,
        dataConsultaWebri: '2026-12-08T21:38:00.000Z',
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
  };
}

describe('webri-contraditorio-normalizer e redator AF', () => {
  it('rebaixa falso VERMELHO de minuta sem DataAto (connector legado v2.6.50) para VERDE com alerta INFO', () => {
    const raw: QualificacaoContraditorioWebriDTO = {
      webriOk: true,
      consultadoEm: '2026-12-22T20:12:00.000Z',
      duracaoMs: 15,
      semaforo: 'VERMELHO',
      protocoloConsultado: 652756,
      siplaniaRoboAtualizadoEm: '2026-12-08T21:38:00.000Z',
      matriculasConsultadas: [247572],
      protocoloAtual: {
        protocolo: 652756,
        numPrenotacao: 652756,
        protocoloEntidade: 'AC017083892',
        situacao: 'ABERTO',
        tipoPrenotacao: 1,
        tipoPrenotacaoDesc: 'PRENOTADO',
        nuncaExpira: false,
        duvida: false,
        dtRecep: '2026-12-08T08:01:00-03:00',
        dtPrenotacao: '2026-12-08T08:01:00-03:00',
        dtExpiraPrn: '2027-01-10',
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
      matriculas: [
        {
          matricula: 247572,
          complemento: null,
          cnm: '124594.2.0247572-20',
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
      alertas: [
        {
          nivel: 'CRITICO',
          codigo: 'NOVO_ATO_APOS_SIPLANIA',
          titulo: 'Novo ato detectado na Matrícula 247572 após o SiplanIA',
          detalhe: 'Protocolo #652756 · WebRI está na sequência 6 enquanto o SiplanIA registra 5.',
          matricula: 247572,
        },
      ],
      avisosDegradacao: [],
    };

    const norm = normalizarContraditorioWebri(raw, [
      {
        idTarefa: 1,
        tarefa: 'QUALIFICAÇÃO',
        situacao: 'FINALIZADA',
        responsavel: 'DiegoMoura',
        dataAbertura: '2026-12-17T16:03:00Z',
        dataFinalizacao: '2026-12-17T16:03:00Z',
      },
      {
        idTarefa: 2,
        tarefa: 'AGUARDANDO PAGAMENTO',
        situacao: 'AGUARDANDO',
        responsavel: 'Ricardomarcal',
        dataAbertura: null,
        dataFinalizacao: null,
      },
    ]);

    expect(norm.semaforo).toBe('VERDE');
    expect(norm.matriculas[0]?.novoAtoAposSiplania).toBe(false);
    expect(norm.matriculas[0]?.possuiMinutaNaoRegistrada).toBe(true);
    expect(norm.protocoloAtual?.faseOperacionalWebri).toBe('AGUARDANDO_COMPLEMENTO_DEPOSITO');
    expect(norm.alertas.some((a) => a.codigo === 'NOVO_ATO_APOS_SIPLANIA')).toBe(false);
    expect(norm.alertas.some((a) => a.codigo === 'MINUTA_NAO_REGISTRADA_WEBRI' && a.nivel === 'INFO')).toBe(true);
    expect(norm.alertas.some((a) => a.codigo === 'AGUARDANDO_COMPLEMENTO_DEPOSITO' && a.nivel === 'INFO')).toBe(true);
    expect(norm.alertas.every((a) => !/#\d{4,9}/.test(a.titulo) && !/#\d{4,9}/.test(a.detalhe))).toBe(true);
  });

  it('preserva VERMELHO quando há ato efetivamente registrado (ultimaDataAtoWebri preenchida)', () => {
    const raw: QualificacaoContraditorioWebriDTO = {
      webriOk: true,
      consultadoEm: '2026-12-22T20:12:00.000Z',
      duracaoMs: 15,
      semaforo: 'VERMELHO',
      protocoloConsultado: 654310,
      siplaniaRoboAtualizadoEm: '2026-12-12T10:00:00.000Z',
      matriculasConsultadas: [266368],
      protocoloAtual: null,
      matriculas: [
        {
          matricula: 266368,
          complemento: null,
          cnm: '124594.2.0266368-86',
          situacao: 0,
          temContrLivro: false,
          bloqueioAtivo: false,
          dataBloqueio: null,
          dataBloqueioImovel: null,
          dataCancelIndisponibilidade: null,
          encerrada: false,
          livroEncerradoData: null,
          ultimoSeqAtoWebri: 11,
          ultimoCompleAtoWebri: null,
          ultimaDataAtoWebri: '2026-12-14T10:57:00-03:00',
          ultimaDataDigitacaoWebri: '2026-12-12T09:28:00-03:00',
          ultimoSeqAtoSiplania: 10,
          novoAtoAposSiplania: true,
        },
      ],
      concorrentes: [],
      alertas: [
        {
          nivel: 'CRITICO',
          codigo: 'NOVO_ATO_APOS_SIPLANIA',
          titulo: 'Novo ato detectado na Matrícula 266368 após o SiplanIA',
          detalhe: 'WebRI está na sequência 11 enquanto o SiplanIA registra 10.',
          matricula: 266368,
        },
      ],
      avisosDegradacao: [],
    };

    const norm = normalizarContraditorioWebri(raw);
    expect(norm.semaforo).toBe('VERMELHO');
    expect(norm.matriculas[0]?.novoAtoAposSiplania).toBe(true);
    expect(norm.alertas.some((a) => a.codigo === 'NOVO_ATO_APOS_SIPLANIA' && a.nivel === 'CRITICO')).toBe(true);
  });

  it('classifica workflow de tarefas WebRI priorizando AGUARDANDO PAGAMENTO em aberto', () => {
    const r1 = classificarWorkflowTarefasWebri([
      {
        idTarefa: 1,
        tarefa: 'QUALIFICAÇÃO',
        situacao: 'FINALIZADA',
        responsavel: 'DiegoMoura',
        dataAbertura: null,
        dataFinalizacao: '2026-12-17T16:03:00Z',
      },
      {
        idTarefa: 2,
        tarefa: 'AGUARDANDO PAGAMENTO',
        situacao: 'AGUARDANDO',
        responsavel: 'Ricardomarcal',
        dataAbertura: null,
        dataFinalizacao: null,
      },
    ]);
    expect(r1?.faseCodigo).toBe('AGUARDANDO_PAGAMENTO');
    expect(r1?.faseLabel).toBe('WebRI: Aguard. Pagamento');

    const r2 = classificarWorkflowTarefasWebri([
      {
        idTarefa: 1,
        tarefa: 'QUALIFICAÇÃO',
        situacao: 'FINALIZADA',
        responsavel: 'DiegoMoura',
        dataAbertura: null,
        dataFinalizacao: '2026-12-17T16:03:00Z',
      },
    ]);
    expect(r2?.faseCodigo).toBe('QUALIFICADO');
  });

  it('não planeja R. 07 Alienação fiduciária fantasma para contrato 652756 (SEM FINANCIAMENTO + FGTS)', () => {
    const dossie = makeDossieMinimo({
      naturezaDescricao: 'Venda e Compra Simples - Escritura',
      resumoEscrituraJson: {
        naturezaDocumento:
          'CONTRATO DE VENDA E COMPRA DE IMÓVEL RESIDENCIAL URBANO SEM FINANCIAMENTO, COM UTILIZAÇÃO DOS RECURSOS DA CONTA VINCULADA DO FUNDO DE GARANTIA DO TEMPO DE SERVIÇO - FGTS',
        negocios: [{ nome: 'Compra e Venda', valor: '160300.00' }],
      },
    });
    const plano = planejarAtosDoProtocolo7Ri({ dossie });
    expect(plano.map((p) => p.nomeNegocio)).toEqual(['Compra e venda']);
    expect(plano[0]?.codigoPrevisto).toBe('R. 06');
  });

  it('continua planejando R. 07 Alienação fiduciária quando há financiamento com garantia fiduciária (Lei 9.514/97)', () => {
    const dossie = makeDossieMinimo({
      naturezaDescricao: 'Instrumento Particular com Força de Escritura Pública',
      resumoEscrituraJson: {
        naturezaDocumento:
          'CONTRATO DE COMPRA E VENDA DE IMÓVEL COM FINANCIAMENTO E ALIENAÇÃO FIDUCIÁRIA EM GARANTIA (LEI Nº 9.514/97)',
        negocios: [{ nome: 'Compra e Venda', valor: '350000.00' }],
      },
    });
    const plano = planejarAtosDoProtocolo7Ri({ dossie });
    expect(plano.map((p) => p.nomeNegocio)).toEqual(['Compra e venda', 'Alienação fiduciária']);
    expect(plano[1]?.codigoPrevisto).toBe('R. 07');
  });

  it('mescla estado ao vivo do SRVSQL na fila e classifica corretamente todas as abas operacionais', () => {
    const agPgto = mesclarResumoWebriNaFila(
      {
        protocolo: 652756,
        situacao: 'ABERTO',
        faseOperacionalWebri: 'AGUARDANDO_COMPLEMENTO_DEPOSITO',
        qtdMinutasSemRegistro: 1,
        qtdAtosRegistrados: 0,
        valorTotalDeposito: 80.14,
        saldoDisponivel: 80.14,
        valorTotalMinutas: 2001.17,
        valorComplementoPendente: 1921.03,
        enviarCustasArisp: true,
        dtExpiraPrn: '2027-01-11',
        dtDevolucao: null,
        dataUltimoRegistro: null,
      },
      {
        faseCodigo: 'QUALIFICADO',
        faseLabel: 'WebRI: Qualificado',
        responsavel: 'DiegoMoura',
        atualizadoEm: '2026-12-17T16:03:00Z',
      },
    );
    expect(agPgto?.faseCodigo).toBe('AGUARDANDO_PAGAMENTO');
    expect(agPgto?.responsavel).toBe('DiegoMoura');
    expect(agPgto?.valorComplementoPendente).toBe(1921.03);
    expect(agPgto?.origem).toBe('SRVSQL_AO_VIVO');
    expect(classificarAbaOperacional(undefined, agPgto?.faseCodigo)).toBe('aguardando_pagamento');

    const coberto = mesclarResumoWebriNaFila(
      {
        protocolo: 654332,
        situacao: 'ABERTO',
        faseOperacionalWebri: 'MINUTA_PRONTA_DEPOSITO_COBERTO',
        qtdMinutasSemRegistro: 2,
        qtdAtosRegistrados: 0,
        valorTotalDeposito: 2049.7,
        saldoDisponivel: 2049.7,
        valorTotalMinutas: 2041.22,
        valorComplementoPendente: 0,
        enviarCustasArisp: false,
        dtExpiraPrn: '2027-01-26',
        dtDevolucao: null,
        dataUltimoRegistro: null,
      },
      null,
    );
    expect(classificarAbaOperacional(undefined, coberto?.faseCodigo)).toBe('aptos');

    const reg = mesclarResumoWebriNaFila(
      {
        protocolo: 600237,
        situacao: 'REGISTRADO',
        faseOperacionalWebri: 'REGISTRADO',
        qtdMinutasSemRegistro: 0,
        qtdAtosRegistrados: 1,
        valorTotalDeposito: 0,
        saldoDisponivel: 0,
        valorTotalMinutas: 0,
        valorComplementoPendente: 0,
        enviarCustasArisp: false,
        dtExpiraPrn: null,
        dtDevolucao: null,
        dataUltimoRegistro: '2025-07-22T17:28:00-03:00',
      },
      null,
    );
    expect(classificarAbaOperacional(undefined, reg?.faseCodigo)).toBe('aptos');

    expect(classificarAbaOperacional(undefined, 'DEVOLVIDO')).toBe('exigencias');
    expect(classificarAbaOperacional(undefined, 'ENCERRADO_WEBRI')).toBe('encerrados_webri');
    expect(classificarAbaOperacional(undefined, 'MINUTA_WEBRI')).toBe('sem_qualificacao');
    // Retrocompatibilidade sem o 2º argumento
    expect(classificarAbaOperacional('HOMOLOGADO_PARA_WEBRI')).toBe('aptos');
    expect(classificarAbaOperacional('DEVOLVIDO_NOTA')).toBe('exigencias');
    expect(classificarAbaOperacional(null)).toBe('sem_qualificacao');
  });
});
