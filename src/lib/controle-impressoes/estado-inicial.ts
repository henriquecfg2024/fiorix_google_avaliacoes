import { ControleImpressoesData } from '@/types/controle-impressoes';

const STATS_VAZIOS = {
  demanda: 0,
  produzidas: 0,
  pendencias: 0,
  saldoOperacional: 0,
  taxaAtendimento: 0,
  tempoMedio: 0,
  backlogInicio: 0,
  backlogFinal: 0,
};

/** Estado inicial honesto (sem números fictícios) enquanto os dados reais carregam. */
export const CONTROLE_IMPRESSOES_VAZIO: ControleImpressoesData = {
  ultimaSincronizacao: '',
  totalRegistros: 0,
  certidaoStats: { ...STATS_VAZIOS },
  livroStats: { ...STATS_VAZIOS },
  evolucaoDiaria: [],
  distribuicaoNatureza: [],
  distribuicaoBacklog: [],
  itens: [],
  operadores: [],
};

/** Data local (YYYY-MM-DD) sem conversão para UTC — evita "pular" para o dia seguinte após as 21h (BRT). */
export function toYmdLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
