'use client';

import React from 'react';
import { AlertTriangle, Plus, X, Clock, CheckCircle2, FileEdit, AlertCircle } from 'lucide-react';

export type EstadoAlertaIt = 'preventivo' | 'proximo_vencimento' | 'vencido' | 'em_analise' | 'atualizada';

export interface AlertaResponsavelTecnicoProps {
  codigo?: string;
  titulo?: string;
  descricao?: string;
  dataUltimaRevisao?: string | null;
  estado?: EstadoAlertaIt;
  podeCriarNovaVersao?: boolean;
  onCriarNovaVersao?: () => void;
  onDismiss?: () => void;
}

interface EstiloConfig {
  container: string;
  iconBox: string;
  badge: string;
  button: string;
  iconLabel: string;
}

const ESTILOS_POR_ESTADO: Record<EstadoAlertaIt, EstiloConfig> = {
  preventivo: {
    container:
      'bg-amber-50/80 dark:bg-amber-500/10 border border-amber-200/80 dark:border-amber-500/25 border-l-4 border-l-amber-500',
    iconBox:
      'bg-amber-100/90 dark:bg-amber-500/20 border border-amber-200/70 dark:border-amber-500/30 text-amber-700 dark:text-amber-300',
    badge:
      'bg-white/90 dark:bg-slate-900/60 border border-amber-200/80 dark:border-amber-500/25 text-slate-700 dark:text-amber-200',
    button:
      'bg-slate-900 hover:bg-slate-800 text-white dark:bg-amber-500 dark:hover:bg-amber-400 dark:text-slate-950 focus-visible:ring-slate-900 dark:focus-visible:ring-amber-400',
    iconLabel: 'Aviso preventivo de atualização de instrução de trabalho',
  },
  proximo_vencimento: {
    container:
      'bg-amber-50/95 dark:bg-amber-500/15 border border-amber-300/80 dark:border-amber-500/35 border-l-4 border-l-amber-600',
    iconBox:
      'bg-amber-100 dark:bg-amber-500/25 border border-amber-300/80 dark:border-amber-500/40 text-amber-800 dark:text-amber-200',
    badge:
      'bg-white/90 dark:bg-slate-900/60 border border-amber-300/80 dark:border-amber-500/35 text-amber-900 dark:text-amber-200',
    button:
      'bg-amber-700 hover:bg-amber-800 text-white dark:bg-amber-500 dark:hover:bg-amber-400 dark:text-slate-950 focus-visible:ring-amber-700',
    iconLabel: 'Aviso de revisão próxima do vencimento',
  },
  vencido: {
    container:
      'bg-rose-50/85 dark:bg-rose-500/10 border border-rose-200/85 dark:border-rose-500/25 border-l-4 border-l-rose-600',
    iconBox:
      'bg-rose-100/90 dark:bg-rose-500/20 border border-rose-200/80 dark:border-rose-500/30 text-rose-700 dark:text-rose-300',
    badge:
      'bg-white/90 dark:bg-slate-900/60 border border-rose-200/80 dark:border-rose-500/25 text-rose-800 dark:text-rose-200',
    button:
      'bg-rose-700 hover:bg-rose-800 text-white dark:bg-rose-600 dark:hover:bg-rose-500 focus-visible:ring-rose-600',
    iconLabel: 'Aviso de revisão vencida',
  },
  em_analise: {
    container:
      'bg-sky-50/85 dark:bg-sky-500/10 border border-sky-200/85 dark:border-sky-500/25 border-l-4 border-l-sky-600',
    iconBox:
      'bg-sky-100/90 dark:bg-sky-500/20 border border-sky-200/80 dark:border-sky-500/30 text-sky-700 dark:text-sky-300',
    badge:
      'bg-white/90 dark:bg-slate-900/60 border border-sky-200/80 dark:border-sky-500/25 text-sky-800 dark:text-sky-200',
    button:
      'bg-sky-700 hover:bg-sky-800 text-white dark:bg-sky-600 dark:hover:bg-sky-500 focus-visible:ring-sky-600',
    iconLabel: 'Atualização de instrução em análise ou elaboração',
  },
  atualizada: {
    container:
      'bg-emerald-50/85 dark:bg-emerald-500/10 border border-emerald-200/85 dark:border-emerald-500/25 border-l-4 border-l-emerald-600',
    iconBox:
      'bg-emerald-100/90 dark:bg-emerald-500/20 border border-emerald-200/80 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300',
    badge:
      'bg-white/90 dark:bg-slate-900/60 border border-emerald-200/80 dark:border-emerald-500/25 text-emerald-800 dark:text-emerald-200',
    button:
      'bg-emerald-700 hover:bg-emerald-800 text-white dark:bg-emerald-600 dark:hover:bg-emerald-500 focus-visible:ring-emerald-600',
    iconLabel: 'Instrução de trabalho atualizada e em conformidade',
  },
};

export function AlertaResponsavelTecnico({
  codigo,
  titulo = 'Mantenha sua Instrução de Trabalho atualizada',
  descricao = 'Revise esta IT sempre que houver mudança nas atividades, procedimentos, sistemas ou na forma de execução do trabalho.',
  dataUltimaRevisao,
  estado = 'preventivo',
  podeCriarNovaVersao = false,
  onCriarNovaVersao,
  onDismiss,
}: AlertaResponsavelTecnicoProps) {
  const estilo = ESTILOS_POR_ESTADO[estado] || ESTILOS_POR_ESTADO.preventivo;

  return (
    <aside
      role="alert"
      aria-live="polite"
      className={`relative w-full rounded-2xl p-4 sm:p-5 shadow-2xs transition-all duration-200 motion-reduce:transition-none ${estilo.container}`}
    >
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="absolute top-3 right-3 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-900/5 dark:text-slate-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
          title="Fechar lembrete"
          aria-label="Fechar lembrete"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      )}

      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pr-7">
        <div className="flex items-start gap-3.5 flex-1 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${estilo.iconBox}`}
            role="img"
            aria-label={estilo.iconLabel}
          >
            {estado === 'em_analise' ? (
              <FileEdit className="w-5 h-5" aria-hidden="true" />
            ) : estado === 'atualizada' ? (
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
            ) : estado === 'vencido' ? (
              <AlertCircle className="w-5 h-5" aria-hidden="true" />
            ) : (
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            )}
            <span className="sr-only">{estilo.iconLabel}</span>
          </div>

          <div className="space-y-0.5 flex-1 min-w-0">
            <h2 className="text-sm sm:text-[15px] font-semibold tracking-tight leading-snug text-slate-900 dark:text-white">
              {titulo}
            </h2>
            <p className="text-xs sm:text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
              {descricao}
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
          {dataUltimaRevisao && (
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium shrink-0 select-none self-start sm:self-auto ${estilo.badge}`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0 opacity-75" aria-hidden="true" />
              <span>Última revisão: {dataUltimaRevisao}</span>
            </div>
          )}

          {podeCriarNovaVersao && onCriarNovaVersao && (
            <button
              type="button"
              onClick={onCriarNovaVersao}
              className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold shadow-xs transition-colors cursor-pointer select-none active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 motion-reduce:transition-none ${estilo.button}`}
              title={codigo ? `Criar nova versão para ${codigo}` : 'Criar nova versão desta IT'}
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
              <span>Criar nova versão</span>
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
