import React from 'react';
import type { OperationsHealthSnapshot } from '@/lib/health/types';

interface Props {
  deploys: OperationsHealthSnapshot['deploys'];
}

export function DeploysVersionsFooter({ deploys }: Props) {
  return (
    <footer className="rounded-xl border border-slate-800/90 bg-[#0C111D] px-4 py-3.5 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div>
        <h3 className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2 font-mono">
          Versões dos Componentes Auditados
        </h3>

        <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
          <div className="flex items-center gap-1.5 text-slate-400">
            <span className="font-sans font-semibold text-slate-200">FIORIX Web</span>
            <span className="text-slate-100 font-semibold">{deploys.fiorixWeb.version}</span>
          </div>

          <div className="flex items-center gap-1.5 text-slate-400">
            <span className="font-sans font-semibold text-slate-200">API</span>
            <span className="text-slate-100 font-semibold">{deploys.api.version}</span>
          </div>

          <div className="flex items-center gap-1.5 text-slate-400">
            <span className="font-sans font-semibold text-slate-200">Connector</span>
            <span className="text-sky-300 font-semibold">{deploys.connector.version ?? 'v2.5.0'}</span>
            <span className="text-slate-400">({deploys.connector.status || 'Ativo'})</span>
          </div>

          <div className="flex items-center gap-1.5 text-slate-400">
            <span className="font-sans font-semibold text-slate-200">Postgres</span>
            <span className="text-emerald-400 font-semibold">{deploys.databaseStatus || 'Conectado'}</span>
          </div>

          <div className="flex items-center gap-1.5 text-slate-400">
            <span className="font-sans font-semibold text-slate-200">Ambiente</span>
            <span className="text-white font-bold">{deploys.environment}</span>
          </div>
        </div>
      </div>
      <div className="text-[11px] text-slate-400 font-mono">
        FIORIX Gestão de Qualidade · 7º Registro de Imóveis de SP
      </div>
    </footer>
  );
}
