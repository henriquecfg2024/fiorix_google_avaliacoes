/**
 * Motor puro do Agente Noturno de Qualificação 100% Automatizada (browser + server safe).
 *
 * Não importa Prisma, `node:crypto` nem módulos exclusivos de servidor.
 *
 * Garantias jurídicas (Lei nº 8.935/1994, art. 20):
 *  - Prepara análise calibrada (Motor v9), checklist registral, Minuta(s) de Ato(s)
 *    (nos protocolos `Apto`) e rascunho de Nota Devolutiva (nos protocolos com `Exigência`);
 *  - Nunca homologa/assina juridicamente;
 *  - Nunca atribui o dossiê a um escrevente humano (`qualificadorAtualId: null`);
 *  - Nunca sobrescreve dossiê já assumido, editado ou finalizado por escrevente humano.
 */

import {
  criarChecklistPadrao,
  type ChecklistItemQualificacao,
  type StatusCanonicoQualificacao,
} from './dossie-workspace';
import type {
  PreAnaliseChecklistSugestaoDTO,
  PreQualificacaoFilaResumoDTO,
} from './pre-analise-engine';
import type { AtoGerado7RiDTO } from './redator-atos-engine';

export const AGENTE_NOTURNO_USER_ID = 'system-agente-noturno-qualificacao';
export const AGENTE_NOTURNO_USER_NAME = 'Agente Noturno FIORIX';
export const AGENTE_NOTURNO_JANELA_LABEL = '22h00–06h30 (BRT)';
export const AGENTE_NOTURNO_TETO_DIARIO_PADRAO = 100;

export type AgenteNoturnoModo = 'NOTURNO_AUTOMATICO' | 'MANUAL_SOB_DEMANDA';

export interface HorarioBrtDTO {
  dataIso: string; // YYYY-MM-DD
  hora: number; // 0..23
  minuto: number; // 0..59
  minutosDoDia: number; // 0..1439
}

export interface AgenteNoturnoRunResumoDTO {
  id: string;
  cicloNoiteBrt: string;
  modo: AgenteNoturnoModo;
  acionadoPorNome: string;
  iniciadoEm: string;
  concluidoEm: string;
  duracaoMs: number;
  totalFila: number;
  pendentesAntes: number;
  processados: number;
  concluidos: number;
  aptosComMinuta: number;
  exigenciasComNota: number;
  puladosHumano: number;
  puladosFinalizadosWebri: number;
  puladosJaPreparados: number;
  chamadasLlm: number;
  falhas: number;
  restantesEstimados: number;
  custoEstimadoUsd: number;
  tetoRestanteDia: number;
}

export interface AgenteNoturnoStatusDTO {
  janelaLabel: string;
  emJanelaNoturna: boolean;
  cicloNoiteAtualBrt: string;
  motorVersao: number;
  tetoDiarioLlm: number;
  usadosCicloAtualLlm: number;
  tetoRestanteDia: number;
  resumoCicloAtual: {
    processados: number;
    aptosComMinuta: number;
    exigenciasComNota: number;
    puladosHumano: number;
    falhas: number;
    custoEstimadoUsd: number;
  };
  ultimaExecucao: AgenteNoturnoRunResumoDTO | null;
  ultimasExecucoes: AgenteNoturnoRunResumoDTO[];
}

export interface AgenteNoturnoItemResultadoDTO {
  recepcaoProcessoId: number;
  numeroProtocolo: string;
  veredito: string;
  acao: 'APTO_COM_MINUTA' | 'EXIGENCIA_COM_NOTA';
  modeloRedacao: string;
  usouLlm: boolean;
}

export interface CicloAgenteNoturnoResult {
  ok: true;
  skipped: boolean;
  reason?: string;
  modo: AgenteNoturnoModo;
  cicloNoiteBrt: string;
  totalFila: number;
  pendentesAntes: number;
  processados: number;
  concluidos: number;
  aptosComMinuta: number;
  exigenciasComNota: number;
  puladosHumano: number;
  puladosFinalizadosWebri: number;
  puladosJaPreparados: number;
  chamadasLlm: number;
  falhas: number;
  usadosPreRobo: number;
  restantesEstimados: number;
  custoEstimadoUsd: number;
  tetoRestanteDia: number;
  duracaoMs: number;
  itens: AgenteNoturnoItemResultadoDTO[];
}

const BRT_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function formatPartsBrt(date: Date): HorarioBrtDTO {
  const parts = BRT_FORMATTER.formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? '00';
  const year = pick('year');
  const month = pick('month');
  const day = pick('day');
  let hora = Number.parseInt(pick('hour'), 10);
  if (!Number.isFinite(hora) || hora === 24) hora = 0;
  let minuto = Number.parseInt(pick('minute'), 10);
  if (!Number.isFinite(minuto)) minuto = 0;
  return {
    dataIso: `${year}-${month}-${day}`,
    hora,
    minuto,
    minutosDoDia: hora * 60 + minuto,
  };
}

/**
 * Obtém data e hora corrente no fuso oficial de São Paulo (`America/Sao_Paulo`).
 */
export function obterHorarioAtualBrt(now: Date = new Date()): HorarioBrtDTO {
  return formatPartsBrt(now);
}

/**
 * Janela noturna automática do Agente de Qualificação: `22h00–06h30` BRT.
 */
export function isJanelaNoturnaQualificacaoBrt(now: Date = new Date()): boolean {
  const { minutosDoDia } = obterHorarioAtualBrt(now);
  return minutosDoDia >= 22 * 60 || minutosDoDia < 6 * 60 + 30;
}

/**
 * Identificador do ciclo noturno (`YYYY-MM-DD` em BRT).
 * Entre `00h00` e `11h59` BRT, pertence à noite iniciada na véspera (`22h00`),
 * consolidando o teto diário de IA da mesma madrugada.
 */
export function calcularCicloNoiteBrt(now: Date = new Date()): string {
  const brt = obterHorarioAtualBrt(now);
  if (brt.hora < 12) {
    const shifted = new Date(now.getTime() - 12 * 60 * 60 * 1000);
    return formatPartsBrt(shifted).dataIso;
  }
  return brt.dataIso;
}

/**
 * Trava absoluta de proteção ao trabalho humano:
 * permite preparar automaticamente apenas dossiês inexistentes ou em estado
 * `AGUARDANDO_QUALIFICACAO` sem responsável, sem gate e sem contraditório humano.
 */
export function podePrepararDossieAutomaticamente(
  dossie:
    | {
        statusCanonico?: StatusCanonicoQualificacao | string | null;
        qualificadorAtualId?: string | null;
        gateDecisao?: string | null;
        contraditorioAoVivoConfirmado?: boolean | null;
      }
    | null
    | undefined,
): { permitido: boolean; motivo: string } {
  if (!dossie) {
    return { permitido: true, motivo: 'dossie_novo' };
  }
  if (dossie.qualificadorAtualId && String(dossie.qualificadorAtualId).trim().length > 0) {
    return { permitido: false, motivo: 'assumido_por_escrevente' };
  }
  if (dossie.statusCanonico !== 'AGUARDANDO_QUALIFICACAO') {
    return { permitido: false, motivo: 'status_em_andamento_ou_finalizado' };
  }
  if (
    Boolean(dossie.gateDecisao && String(dossie.gateDecisao).trim().length > 0) ||
    Boolean(dossie.contraditorioAoVivoConfirmado)
  ) {
    return { permitido: false, motivo: 'gate_ou_contraditorio_humano' };
  }
  return { permitido: true, motivo: 'aguardando_atualizacao_automatica' };
}

/**
 * Evita regerar análise/LLM quando o protocolo já foi preparado pelo Agente Noturno
 * na mesma versão do motor, para o mesmo snapshot do robô SiplanIA e com minuta/nota salva.
 */
export function dossieJaPreparadoParaVersao(params: {
  dossie:
    | {
        statusCanonico?: StatusCanonicoQualificacao | string | null;
        qualificadorAtualId?: string | null;
        minutaTexto?: string | null;
        notaDevolutivaTexto?: string | null;
      }
    | null
    | undefined;
  preQualResumo: PreQualificacaoFilaResumoDTO | null | undefined;
  motorVersaoAtual: number;
  roboAtualizadoEm: string | null | undefined;
  dataUltimaReentrada?: string | null;
}): boolean {
  const { dossie, preQualResumo, motorVersaoAtual, roboAtualizadoEm, dataUltimaReentrada } = params;
  if (!dossie || !preQualResumo) return false;
  if (dossie.statusCanonico !== 'AGUARDANDO_QUALIFICACAO') return false;
  if (dossie.qualificadorAtualId && String(dossie.qualificadorAtualId).trim().length > 0) {
    return false;
  }
  if ((preQualResumo.motorVersao ?? 1) < motorVersaoAtual) return false;
  if (dataUltimaReentrada) {
    const reentradaMs = Date.parse(dataUltimaReentrada);
    const geradoMs = preQualResumo.geradoEm ? Date.parse(preQualResumo.geradoEm) : Number.NaN;
    if (Number.isFinite(reentradaMs) && (!Number.isFinite(geradoMs) || reentradaMs > geradoMs)) {
      return false;
    }
  }
  if ((preQualResumo.roboAtualizadoEm ?? null) !== (roboAtualizadoEm ?? null)) {
    return false;
  }
  if (preQualResumo.veredito === 'APTO_PARA_REVISAO') {
    return Boolean(dossie.minutaTexto && dossie.minutaTexto.trim().length > 0);
  }
  return Boolean(dossie.notaDevolutivaTexto && dossie.notaDevolutivaTexto.trim().length > 0);
}

/**
 * Calcula quantas chamadas econômicas de LLM ainda restam no ciclo noturno atual.
 */
export function calcularLimiteDiarioRestante(
  usadosNoCiclo: number,
  tetoDiario: number = AGENTE_NOTURNO_TETO_DIARIO_PADRAO,
): number {
  const usados = Number.isFinite(usadosNoCiclo) ? Math.max(0, Math.trunc(usadosNoCiclo)) : 0;
  const teto = Number.isFinite(tetoDiario) ? Math.max(0, Math.trunc(tetoDiario)) : 0;
  return Math.max(0, teto - usados);
}

/**
 * Converte o checklist sugerido pelo Motor v9 para o formato persistido em `FiorixQualificacaoDossie.checklistJson`.
 */
export function converterChecklistSugeridoParaDossie(
  sugestoes: readonly PreAnaliseChecklistSugestaoDTO[] | null | undefined,
): ChecklistItemQualificacao[] {
  const base = criarChecklistPadrao();
  if (!sugestoes || sugestoes.length === 0) return base;

  const porCodigo = new Map<string, PreAnaliseChecklistSugestaoDTO>();
  for (const s of sugestoes) {
    if (s?.codigo) porCodigo.set(s.codigo, s);
  }

  return base.map((item) => {
    const sug = porCodigo.get(item.codigo);
    if (!sug) return item;
    const obsPartes = [sug.observacao?.trim() || ''];
    if (sug.evidencia && sug.evidencia.trim()) {
      obsPartes.push(`Evidência: ${sug.evidencia.trim()}`);
    }
    return {
      ...item,
      status: sug.statusSugerido,
      observacao: obsPartes.filter(Boolean).join(' · ').slice(0, 600),
    };
  });
}

/**
 * Consolida uma ou mais minutas geradas pelo Redator Multi-Ato 7º RI em um único texto
 * limpo pronto para conferência do escrevente no dossiê.
 */
export function montarTextoMinutaConsolidadaAgente(
  atosGerados: readonly AtoGerado7RiDTO[] | null | undefined,
): string {
  if (!atosGerados || atosGerados.length === 0) return '';
  return atosGerados
    .map((a) => {
      const matSuffix = a.matricula ? ` — Matrícula ${a.matricula}` : '';
      const header = `ATO ${a.ordem}: ${a.codigoPrevisto}${matSuffix}`;
      const corpo = String(a.textoMinuta || '').trim();
      return `${header}\n${corpo}`;
    })
    .filter((b) => b.trim().length > 0)
    .join('\n\n---\n\n');
}
