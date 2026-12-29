import { describe, expect, it } from 'vitest';
import type { QualificacaoProcessoFilaDTO } from '@/lib/qualificacao-registral/connector-bridge';
import {
  deveOcultarNaFilaPadraoAberta,
  isReentradaAbertaAposDossie,
} from '@/lib/qualificacao-registral/dossie-workspace';
import { selecionarCandidatosTriagemLote } from '@/lib/qualificacao-registral/pre-analise-engine';

function makeItem(
  id: number,
  situacao?: 'ABERTO' | 'REGISTRADO' | 'RETIRADO_EM_EXIGENCIA' | 'CANCELADO' | 'EXPIRADO' | 'PARALISADO_OU_JUDICIAL',
): QualificacaoProcessoFilaDTO {
  return {
    id,
    webriIdentificador: null,
    protocoloLocal: id,
    numeroProtocoloExterno: String(id),
    naturezaDescricao: 'Escritura',
    roboStatus: 'CONCLUIDO',
    roboAtualizadoEm: '2026-12-29T10:00:00.000Z',
    dataBaseProtocolo: '2026-12-20T10:00:00.000Z',
    dataLimiteValidade: '2027-01-15',
    dataLimiteTemPendencia: false,
    encerradoEm: null,
    temResumoEscritura: true,
    matriculas: ['12345'],
    webriResumo: situacao
      ? {
          protocolo: id,
          situacao,
          faseOperacionalWebri: situacao === 'ABERTO' ? 'EM_ANALISE' : situacao,
          qtdMinutasSemRegistro: 0,
          qtdAtosRegistrados: situacao === 'REGISTRADO' ? 1 : 0,
          valorTotalDeposito: 0,
          saldoDisponivel: 0,
          valorTotalMinutas: 0,
          valorComplementoPendente: 0,
          enviarCustasArisp: false,
          dtExpiraPrn: '2027-01-22',
          dtDevolucao: situacao === 'RETIRADO_EM_EXIGENCIA' ? '2026-12-22' : null,
          dataUltimoRegistro: situacao === 'REGISTRADO' ? '2026-12-28T12:00:00.000Z' : null,
        }
      : null,
  };
}

describe('fila-economia-ia-webri', () => {
  it('oculta conferidos/homologados, qualificados (WebRI), registrados, devolvidos, cancelados, expirados e paralisados da fila padrão', () => {
    expect(deveOcultarNaFilaPadraoAberta({ webriSituacao: 'REGISTRADO' })).toBe(true);
    expect(deveOcultarNaFilaPadraoAberta({ webriSituacao: 'RETIRADO_EM_EXIGENCIA' })).toBe(true);
    expect(deveOcultarNaFilaPadraoAberta({ webriSituacao: 'CANCELADO' })).toBe(true);
    expect(deveOcultarNaFilaPadraoAberta({ webriSituacao: 'EXPIRADO' })).toBe(true);
    expect(deveOcultarNaFilaPadraoAberta({ webriSituacao: 'PARALISADO_OU_JUDICIAL' })).toBe(true);
    expect(deveOcultarNaFilaPadraoAberta({ webriFaseCodigo: 'REGISTRADO' })).toBe(true);
    expect(deveOcultarNaFilaPadraoAberta({ webriFaseCodigo: 'DEVOLVIDO' })).toBe(true);
    expect(deveOcultarNaFilaPadraoAberta({ webriFaseCodigo: 'ENCERRADO_WEBRI' })).toBe(true);
    expect(deveOcultarNaFilaPadraoAberta({ webriFaseCodigo: 'AGUARDANDO_PAGAMENTO' })).toBe(true);
    expect(deveOcultarNaFilaPadraoAberta({ webriFaseCodigo: 'QUALIFICADO' })).toBe(true);
    expect(deveOcultarNaFilaPadraoAberta({ webriFaseCodigo: 'DEPOSITO_COBERTO' })).toBe(true);
    expect(deveOcultarNaFilaPadraoAberta({ statusCanonico: 'HOMOLOGADO_PARA_WEBRI' })).toBe(true);
    expect(deveOcultarNaFilaPadraoAberta({ statusCanonico: 'CONCLUIDO_WEBRI' })).toBe(true);
    expect(deveOcultarNaFilaPadraoAberta({ statusCanonico: 'DEVOLVIDO_NOTA' })).toBe(true);
  });

  it('mantém visíveis protocolos abertos e reentradas abertas no WebRI', () => {
    expect(deveOcultarNaFilaPadraoAberta({ webriSituacao: 'ABERTO' })).toBe(false);
    expect(deveOcultarNaFilaPadraoAberta({ webriFaseCodigo: 'EM_ANALISE' })).toBe(false);
    expect(deveOcultarNaFilaPadraoAberta({ webriFaseCodigo: 'MINUTA_WEBRI' })).toBe(false);
    expect(deveOcultarNaFilaPadraoAberta({})).toBe(false);
  });

  it('exclui da triagem automática IA protocolos finalizados/devolvidos via webriResumo mesmo sem webriWorkflowPorProtocolo', () => {
    const fila = [
      makeItem(651298, 'REGISTRADO'),
      makeItem(651297, 'RETIRADO_EM_EXIGENCIA'),
      makeItem(651296, 'CANCELADO'),
      makeItem(651295, 'EXPIRADO'),
      makeItem(654900, 'ABERTO'),
      makeItem(654901),
    ];

    const candidatos = selecionarCandidatosTriagemLote({
      fila,
      dossiesPorProcesso: {},
      preQualPorProcesso: {},
      maxItens: 20,
    });

    expect(candidatos.map((c) => c.id)).toEqual([654900, 654901]);
  });

  it('reabre na fila e na triagem dossiê DEVOLVIDO_NOTA que reentrou no WebRI após a última atividade', () => {
    // Reentrada posterior à última atividade do dossiê -> volta para a fila aberta
    expect(
      isReentradaAbertaAposDossie({
        statusCanonico: 'DEVOLVIDO_NOTA',
        webriSituacao: 'ABERTO',
        webriDataUltimaReentrada: '2026-12-23T16:15:48-03:00',
        dossieUltimaAtividadeEm: '2026-12-10T14:00:00.000Z',
      }),
    ).toBe(true);
    expect(
      deveOcultarNaFilaPadraoAberta({
        statusCanonico: 'DEVOLVIDO_NOTA',
        webriSituacao: 'ABERTO',
        webriDataUltimaReentrada: '2026-12-23T16:15:48-03:00',
        dossieUltimaAtividadeEm: '2026-12-10T14:00:00.000Z',
      }),
    ).toBe(false);

    // Nova devolução posterior no WebRI -> volta a ocultar
    expect(
      deveOcultarNaFilaPadraoAberta({
        statusCanonico: 'DEVOLVIDO_NOTA',
        webriSituacao: 'RETIRADO_EM_EXIGENCIA',
        webriDataUltimaReentrada: '2026-12-23T16:15:48-03:00',
        dossieUltimaAtividadeEm: '2026-12-10T14:00:00.000Z',
      }),
    ).toBe(true);

    // Dossiê já trabalhado DEPOIS da reentrada -> mantém oculto como devolvido
    expect(
      deveOcultarNaFilaPadraoAberta({
        statusCanonico: 'DEVOLVIDO_NOTA',
        webriSituacao: 'ABERTO',
        webriDataUltimaReentrada: '2026-12-23T16:15:48-03:00',
        dossieUltimaAtividadeEm: '2026-12-28T10:00:00.000Z',
      }),
    ).toBe(true);
  });
});
