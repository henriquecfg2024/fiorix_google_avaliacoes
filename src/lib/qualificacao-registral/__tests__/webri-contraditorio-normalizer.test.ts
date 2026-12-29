import { describe, expect, it } from 'vitest';
import type { QualificacaoContraditorioWebriDTO } from '@/lib/qualificacao-registral/connector-bridge';
import { normalizarContraditorioWebri } from '@/lib/qualificacao-registral/webri-contraditorio-normalizer';

function makeBaseContraditorio(
  overrides: Partial<QualificacaoContraditorioWebriDTO> = {},
): QualificacaoContraditorioWebriDTO {
  return {
    webriOk: true,
    consultadoEm: '2026-12-29T19:21:00.000Z',
    duracaoMs: 32,
    semaforo: 'VERMELHO',
    protocoloConsultado: 651331,
    siplaniaRoboAtualizadoEm: '2026-12-23T12:00:00.000Z',
    matriculasConsultadas: [166925],
    protocoloAtual: {
      protocolo: 651331,
      numPrenotacao: 651331,
      protocoloEntidade: 'AC016953850',
      situacao: 'ABERTO',
      faseOperacionalWebri: 'MINUTA_EM_DIGITACAO',
      minutasEmDigitacao: [
        {
          atoId: 5436225,
          matricula: 166925,
          seqAto: 13,
          compleAto: null,
          dataDigitacao: '2026-12-21T09:27:00-03:00',
          dataVersao: '2026-12-21T09:27:00-03:00',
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
      dtRecep: '2026-11-25T08:02:00-03:00',
      dtPrenotacao: '2026-11-25T08:02:00-03:00',
      dtExpiraPrn: '2026-12-23',
      dtExpiraReentrada: '2027-01-05',
      dataUltimaReentrada: '2026-12-23T16:15:48-03:00',
      dataLimitePermanenciaContraditorio: '2026-12-28',
      dtPrevisaoEntrega: '2027-01-05',
      dtRetirada: null,
      dtDevolucao: null,
      dtDevolucaoLimite: '2027-01-05',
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
        ultimaDataDigitacaoWebri: '2026-10-13T13:23:00-03:00',
        ultimoSeqAtoSiplania: 110,
        novoAtoAposSiplania: false,
      },
    ],
    concorrentes: [
      {
        matricula: 166925,
        protocolo: 654579,
        numPrenotacao: 654579,
        protocoloEntidade: null,
        situacao: 'ABERTO',
        ativo: true,
        relacaoComAtual: 'POSTERIOR_CONCORRENTE',
        tipoPrenotacao: 1,
        tipoPrenotacaoDesc: 'PRENOTADO',
        tipoEspecialBloqueio: false,
        dtRecep: '2026-12-28T08:18:00-03:00',
        dtPrenotacao: '2026-12-28T08:18:00-03:00',
        dtExpiraPrn: '2027-01-28',
        dtRetirada: null,
        dtDevolucao: null,
        dataUltimoRegistro: null,
        entrouAposRoboSiplania: true,
      },
    ],
    alertas: [
      {
        nivel: 'CRITICO',
        codigo: 'NOVO_PROTOCOLO_POS_ROBO',
        titulo: 'Protocolo 654579 ingressou na Mat. 166925 APÓS o robô do SiplanIA',
        detalhe: 'Entrada em 28/12/2026 08:18 (PRENOTADO). Janela cega horária detectada ao vivo.',
        matricula: 166925,
        protocolo: 654579,
      },
    ],
    avisosDegradacao: [],
    ...overrides,
  };
}

describe('webri-contraditorio-normalizer', () => {
  it('rebaixa protocolo posterior comum pós-robô (654579) para ATENCAO/AMARELO sem falso alerta crítico', () => {
    const res = normalizarContraditorioWebri(makeBaseContraditorio());

    expect(res.semaforo).toBe('AMARELO');
    expect(res.alertas).toHaveLength(1);
    expect(res.alertas[0]).toMatchObject({
      nivel: 'ATENCAO',
      codigo: 'CONCORRENTE_POSTERIOR',
      protocolo: 654579,
      matricula: 166925,
    });
    expect(res.alertas[0]?.titulo).toContain('Protocolo posterior 654579');
    expect(res.alertas[0]?.detalhe).toContain('LRP arts. 186 e 191');

    // Preserva o último ato realmente registrado no WebRI (12) mesmo com lixo do SiplanIA (110) e minuta 13
    const mat = res.matriculas[0];
    expect(mat?.ultimoSeqAtoWebri).toBe(12);
    expect(mat?.ultimaDataAtoWebri).toBe('2026-10-21T15:11:00-03:00');
    expect(mat?.possuiMinutaNaoRegistrada).toBe(true);
  });

  it('mantém CRITICO/VERMELHO para protocolo pós-robô anterior prioritário, bloqueio/dúvida ou já registrado', () => {
    // 1) Anterior prioritário
    const resAnterior = normalizarContraditorioWebri(
      makeBaseContraditorio({
        concorrentes: [
          {
            ...makeBaseContraditorio().concorrentes[0]!,
            relacaoComAtual: 'ANTERIOR_PRIORITARIO',
          },
        ],
      }),
    );
    expect(resAnterior.semaforo).toBe('VERMELHO');
    expect(resAnterior.alertas[0]?.nivel).toBe('CRITICO');
    expect(resAnterior.alertas[0]?.codigo).toBe('NOVO_PROTOCOLO_POS_ROBO');

    // 2) Bloqueio / Indisponibilidade / Dúvida
    const resBloqueio = normalizarContraditorioWebri(
      makeBaseContraditorio({
        concorrentes: [
          {
            ...makeBaseContraditorio().concorrentes[0]!,
            tipoEspecialBloqueio: true,
          },
        ],
      }),
    );
    expect(resBloqueio.semaforo).toBe('VERMELHO');
    expect(resBloqueio.alertas[0]?.nivel).toBe('CRITICO');

    // 3) Já registrado
    const resRegistrado = normalizarContraditorioWebri(
      makeBaseContraditorio({
        concorrentes: [
          {
            ...makeBaseContraditorio().concorrentes[0]!,
            situacao: 'REGISTRADO',
            ativo: false,
          },
        ],
      }),
    );
    expect(resRegistrado.semaforo).toBe('VERMELHO');
    expect(resRegistrado.alertas[0]?.nivel).toBe('CRITICO');
  });
});
