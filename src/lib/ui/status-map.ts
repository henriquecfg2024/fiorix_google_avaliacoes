/**
 * Mapa único de status do FIORIX (Kit UI — Fase 4B).
 * Mesma cor para o mesmo significado em todas as telas.
 */

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export interface StatusVisual {
  tone: StatusTone;
  label: string;
}

const NORMALIZE = (raw: string) =>
  raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_');

const STATUS_TABLE: Record<string, StatusVisual> = {
  // Saúde / infraestrutura
  HEALTHY: { tone: 'success', label: 'Saudável' },
  OK: { tone: 'success', label: 'OK' },
  ATTENTION: { tone: 'warning', label: 'Atenção' },
  WARNING: { tone: 'warning', label: 'Atenção' },
  CRITICAL: { tone: 'danger', label: 'Crítico' },
  OFFLINE: { tone: 'danger', label: 'Offline' },
  NO_DATA: { tone: 'neutral', label: 'Sem dados' },
  AWAITING_TELEMETRY: { tone: 'neutral', label: 'Aguardando' },
  UNKNOWN: { tone: 'neutral', label: 'Desconhecido' },

  // Prazos / protocolos
  EM_DIA: { tone: 'success', label: 'Em dia' },
  NO_PRAZO: { tone: 'success', label: 'No prazo' },
  META_BATIDA: { tone: 'success', label: 'Meta batida' },
  CONCLUIDO: { tone: 'success', label: 'Concluído' },
  FINALIZADO: { tone: 'success', label: 'Finalizado' },
  REGISTRADO: { tone: 'success', label: 'Registrado' },
  ENTREGUE: { tone: 'success', label: 'Entregue' },
  EM_ANDAMENTO: { tone: 'info', label: 'Em andamento' },
  PENDENTE: { tone: 'warning', label: 'Pendente' },
  DEVOLVIDO: { tone: 'warning', label: 'Devolvido' },
  ENTREGUE_COM_ATRASO: { tone: 'warning', label: 'Entregue com atraso' },
  META_ESTOURADA: { tone: 'warning', label: 'Meta estourada' },
  ATRASADO: { tone: 'danger', label: 'Atrasado' },
  CANCELADO: { tone: 'neutral', label: 'Cancelado' },

  // Comunicados / documentos
  PUBLICADO: { tone: 'success', label: 'Publicado' },
  RASCUNHO: { tone: 'neutral', label: 'Rascunho' },
  ARQUIVADO: { tone: 'neutral', label: 'Arquivado' },
  ENVIADO: { tone: 'info', label: 'Enviado' },
  FALHA: { tone: 'danger', label: 'Falha' },
  ERRO: { tone: 'danger', label: 'Erro' },
};

export function resolveStatusVisual(raw: string | null | undefined, fallbackLabel?: string): StatusVisual {
  const original = String(raw ?? '').trim();
  if (!original) return { tone: 'neutral', label: fallbackLabel || '—' };
  const hit = STATUS_TABLE[NORMALIZE(original)];
  if (hit) return hit;
  return { tone: 'neutral', label: fallbackLabel || original };
}

/** Classes Tailwind por tom (tema escuro "Ops" com variante clara). */
export const STATUS_TONE_CLASSES: Record<StatusTone, { badge: string; dot: string }> = {
  success: {
    badge:
      'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/12 dark:text-emerald-300',
    dot: 'bg-emerald-500',
  },
  warning: {
    badge:
      'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/35 dark:bg-amber-500/12 dark:text-amber-300',
    dot: 'bg-amber-500',
  },
  danger: {
    badge:
      'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/35 dark:bg-rose-500/12 dark:text-rose-300',
    dot: 'bg-rose-500',
  },
  info: {
    badge:
      'border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-500/35 dark:bg-sky-500/12 dark:text-sky-300',
    dot: 'bg-sky-500',
  },
  neutral: {
    badge:
      'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300',
    dot: 'bg-slate-400',
  },
};
