import { getAnoMesAtualSp } from '@/lib/bi/competencia';

/**
 * Ano padrão da Escala Anual de Férias (fuso America/Sao_Paulo).
 * De outubro a dezembro o planejamento já aponta para o ano seguinte
 * (ex.: dez/2026 -> 2027; jan/2027 -> 2027; out/2027 -> 2028).
 */
export function getAnoPadraoEscalaFerias(now: Date = new Date()): number {
  const { ano, mes } = getAnoMesAtualSp(now);
  return mes >= 10 ? ano + 1 : ano;
}

/**
 * Lista de 3 anos para o seletor de Escala de Férias: anterior, padrão e próximo.
 */
export function getAnosSelectEscalaFerias(now: Date = new Date()): number[] {
  const anoPadrao = getAnoPadraoEscalaFerias(now);
  return [anoPadrao - 1, anoPadrao, anoPadrao + 1];
}
