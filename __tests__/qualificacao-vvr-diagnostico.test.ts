import { describe, expect, it } from 'vitest';
import type { QualificacaoDossieDTO } from '@/lib/qualificacao-registral/connector-bridge';
import { executarPreAnaliseTituloMatricula } from '@/lib/qualificacao-registral/pre-analise-engine';
import {
  diagnosticarVvrDoProtocolo,
  formatarSqlSp,
  PMSP_VVR_CONSULTA_URL,
} from '@/lib/qualificacao-registral/vvr-diagnostico';

function buildDossieBase(overrides?: Partial<QualificacaoDossieDTO>): QualificacaoDossieDTO {
  return {
    processo: {
      id: 2040,
      webriIdentificador: '652756',
      protocoloLocal: 652756,
      numeroProtocoloExterno: '652756',
      naturezaDescricao: 'Venda e Compra Simples - Escritura',
      roboStatus: 'CONCLUIDO',
      roboAtualizadoEm: '2026-12-08T21:38:00.000Z',
      dataBaseProtocolo: '2026-12-08T11:01:00.000Z',
      dataLimiteValidade: '2027-01-07T00:00:00.000Z',
      dataLimiteTemPendencia: false,
      encerradoEm: null,
      temResumoEscritura: true,
      matriculas: ['247572'],
      resumoEscrituraJson: {
        imoveis: [{ matricula: '247572', contribuinte: '02702600255', observacao: 'área maior' }],
      },
      verificacoesRoboJson: null,
      resumoEscrituraExtraidoEm: '2026-12-08T21:38:00.000Z',
    },
    documentos: [],
    matriculas: [],
    contraditorios: [],
    exameMaisRecente: null,
    pendencias: [
      {
        id: 1,
        arquivoOrigem: null,
        tipo: 'ERRO_VVR',
        descricao:
          'Erro inesperado ao consultar VVR. Tente novamente; se o problema continuar, acione o suporte.',
        status: 'Pendente',
        documentoPessoa: null,
        criadoEm: '2026-12-08T21:35:08.576Z',
        atualizadoEm: null,
      },
    ],
    atos: [],
    vvrResultados: [],
    avisosDegradacao: [],
    ...overrides,
  };
}

describe('vvr-diagnostico — diagnóstico inteligente de ERRO_VVR do SiplanIA', () => {
  it('formata SQL de 11 dígitos da Prefeitura de SP', () => {
    expect(formatarSqlSp('02702600255')).toEqual({
      digitos: '02702600255',
      formatado: '027.026.0025-5',
    });
    expect(formatarSqlSp('027.026.0025-5')).toEqual({
      digitos: '02702600255',
      formatado: '027.026.0025-5',
    });
    expect(PMSP_VVR_CONSULTA_URL).toContain('itbi.prefeitura.sp.gov.br');
  });

  it('diagnostica 652756 com SQL em área maior + Declaração de Isenção ITBI-IV anexada', () => {
    const dossie = buildDossieBase({
      documentos: [
        {
          id: 10906,
          recepcaoProcessosId: 2040,
          nomeArquivo: 'declaracao_isencao_itbi_iv_1612985801_1_1796242230_56374362.pdf',
          caminhoArquivo: '\\\\srvfiles\\x\\declaracao_isencao_itbi_iv.pdf',
          origemArmazenamento: 'srvfiles',
          isTitulo: false,
          isReurb: false,
          entrada: 1,
          qtdPaginasOcr: 1,
        },
      ],
    });

    const diag = diagnosticarVvrDoProtocolo(dossie);
    expect(diag.temErroVvrRobo).toBe(true);
    expect(diag.ehAreaMaior).toBe(true);
    expect(diag.sqls[0]?.formatado).toBe('027.026.0025-5');
    expect(diag.docIsencaoItbi?.id).toBe(10906);
    expect(diag.statusVisual).toBe('INFO_AREA_MAIOR_OU_ISENCAO');
    expect(diag.explicacaoClara).toContain('não é erro do FIORIX');
    expect(diag.explicacaoClara).toContain('Declaração de Isenção de ITBI-IV');

    const pre = executarPreAnaliseTituloMatricula({ dossie });
    expect(pre.divergencias.some((d) => d.origem === 'FISCAL_VVR' && d.severidade === 'ATENCAO')).toBe(false);
    expect(pre.checagensOk.some((c) => c.origem === 'FISCAL_VVR' && c.titulo.includes('Isenção ITBI-IV'))).toBe(true);
  });

  it('mantém ATENCAO_CONFERENCIA_MANUAL para ERRO_VVR genérico sem área maior nem anexo ITBI', () => {
    const base = buildDossieBase();
    const dossie = buildDossieBase({
      processo: {
        ...base.processo,
        resumoEscrituraJson: { imoveis: [{ matricula: '100001', contribuinte: '01234567890' }] },
      },
      documentos: [],
    });

    const diag = diagnosticarVvrDoProtocolo(dossie);
    expect(diag.ehAreaMaior).toBe(false);
    expect(diag.docIsencaoItbi).toBeNull();
    expect(diag.statusVisual).toBe('ATENCAO_CONFERENCIA_MANUAL');

    const pre = executarPreAnaliseTituloMatricula({ dossie });
    expect(pre.divergencias.some((d) => d.origem === 'FISCAL_VVR' && d.severidade === 'ATENCAO' && d.incluirNaNota === false)).toBe(true);
  });

  it('retorna statusVisual OK quando há valorVenalReferencia válido', () => {
    const dossie = buildDossieBase({
      pendencias: [],
      vvrResultados: [
        {
          id: 1,
          recepcaoDocumentosId: 10912,
          matricula: '247572',
          numeroContribuinte: '02702600255',
          valorVenalReferencia: 'R$ 160.300,00',
          endereco: 'Rua Cesário Alvim, 770',
          possuiErro: false,
          mensagemErro: null,
          dataConsulta: '2026-12-08T21:35:08.000Z',
        },
      ],
    });
    const diag = diagnosticarVvrDoProtocolo(dossie);
    expect(diag.statusVisual).toBe('OK');
  });

  it('marca ERRO_VVR como SUPRIDO_CONFERIDO quando homologado, checklist fiscal OK/N_A ou ato sem incidência de ITBI', () => {
    const base = buildDossieBase();
    const dossieComErro = buildDossieBase({
      processo: {
        ...base.processo,
        naturezaDescricao: 'Venda e Compra Simples - Escritura',
        resumoEscrituraJson: { imoveis: [{ matricula: '100001', contribuinte: '05308101698' }] },
      },
      documentos: [],
    });

    // Homologado -> SUPRIDO_CONFERIDO
    const diagHom = diagnosticarVvrDoProtocolo(dossieComErro, null, {
      statusCanonico: 'HOMOLOGADO_PARA_WEBRI',
    });
    expect(diagHom.statusVisual).toBe('SUPRIDO_CONFERIDO');
    expect(diagHom.suprido).toBe(true);
    expect(diagHom.qtdPendenciasErroVvr).toBe(1);
    expect(diagHom.badgeLabel).toBe('Suprido · Fiscal validado');

    // Checklist fiscal OK -> SUPRIDO_CONFERIDO
    const diagChkOk = diagnosticarVvrDoProtocolo(dossieComErro, null, {
      fiscalChecklistStatus: 'OK',
    });
    expect(diagChkOk.statusVisual).toBe('SUPRIDO_CONFERIDO');
    expect(diagChkOk.suprido).toBe(true);

    // Checklist fiscal N_A -> SUPRIDO_CONFERIDO
    const diagChkNa = diagnosticarVvrDoProtocolo(dossieComErro, null, {
      fiscalChecklistStatus: 'N_A',
    });
    expect(diagChkNa.statusVisual).toBe('SUPRIDO_CONFERIDO');
    expect(diagChkNa.badgeLabel).toBe('Suprido · Ato sem ITBI');

    // Ato sem incidência de ITBI (ex.: Rerratificação 651331) -> SUPRIDO_CONFERIDO e sem alerta na pré-análise
    const dossieRerrat = buildDossieBase({
      processo: {
        ...base.processo,
        naturezaDescricao: 'Rerratificação de termos de contrato com garantia de imóvel',
        resumoEscrituraJson: { imoveis: [{ matricula: '166925', contribuinte: '05308101698' }] },
      },
      documentos: [],
    });
    const diagRerrat = diagnosticarVvrDoProtocolo(dossieRerrat);
    expect(diagRerrat.ehAtoSemIncidenciaItbi).toBe(true);
    expect(diagRerrat.statusVisual).toBe('SUPRIDO_CONFERIDO');
    expect(diagRerrat.suprido).toBe(true);
    expect(diagRerrat.badgeLabel).toBe('Suprido · Ato sem ITBI');

    const preRerrat = executarPreAnaliseTituloMatricula({ dossie: dossieRerrat });
    expect(
      preRerrat.divergencias.some((d) => d.origem === 'FISCAL_VVR' && d.severidade === 'ATENCAO'),
    ).toBe(false);
    expect(preRerrat.checagensOk.some((c) => c.origem === 'FISCAL_VVR')).toBe(true);
  });

  it('reconhece anexo iptu_2026.pdf (docIptuOuVvr) como INFO_AREA_MAIOR_OU_ISENCAO suprido', () => {
    const base = buildDossieBase();
    const dossieIptu = buildDossieBase({
      processo: {
        ...base.processo,
        resumoEscrituraJson: { imoveis: [{ matricula: '100001', contribuinte: '05308101698' }] },
      },
      documentos: [
        {
          id: 99,
          recepcaoProcessosId: 2040,
          nomeArquivo: 'iptu_2026.pdf',
          caminhoArquivo: '\\\\srvfiles\\x\\iptu_2026.pdf',
          origemArmazenamento: 'srvfiles',
          isTitulo: false,
          isReurb: false,
          entrada: 1,
          qtdPaginasOcr: 1,
        },
      ],
    });
    const diag = diagnosticarVvrDoProtocolo(dossieIptu);
    expect(diag.docIptuOuVvr?.id).toBe(99);
    expect(diag.statusVisual).toBe('INFO_AREA_MAIOR_OU_ISENCAO');
    expect(diag.suprido).toBe(true);
    expect(diag.tituloCurto).toContain('IPTU / VVR anexado');
  });
});
