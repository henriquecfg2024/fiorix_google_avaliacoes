'use client';

import React from 'react';
import { ShieldCheck, Bell, AlertTriangle, AlertOctagon } from 'lucide-react';
import type { OperationsHealthSnapshot } from '@/lib/health/types';

interface Props {
  incidents: OperationsHealthSnapshot['incidents'];
  alerts: OperationsHealthSnapshot['alerts'];
}

export function IncidentesAlertasSection({ incidents = [], alerts = [] }: Props) {
  const hasIncidents = incidents.length > 0;
  const hasAlerts = alerts.length > 0;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {/* 1. Incidentes Card */}
      <div className={`rounded-xl border border-slate-800/90 border-l-2 bg-[#0C111D] p-5 shadow-lg flex items-center justify-between transition-all ${
        hasIncidents ? 'border-l-rose-500 bg-rose-500/[0.06]' : 'border-l-emerald-500'
      }`}>
        <div className="flex items-center gap-3.5 min-w-0 pr-3">
          <div className={`p-2.5 rounded-lg border shrink-0 ${
            hasIncidents 
              ? 'bg-rose-500/12 text-rose-400 border-rose-500/30' 
              : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
          }`}>
            {hasIncidents ? <AlertOctagon className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}
          </div>
          <div className="min-w-0">
            <h4 className={`text-xs font-semibold truncate ${hasIncidents ? 'text-rose-200' : 'text-slate-100'}`}>
              {hasIncidents 
                ? `${incidents.length} incidente(s) registrado(s)` 
                : 'Nenhum incidente nas últimas 24 horas'}
            </h4>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
              {hasIncidents 
                ? `${incidents[0].service}: ${incidents[0].description}` 
                : 'Ingestões e infraestrutura operando com 100% de estabilidade.'}
            </p>
          </div>
        </div>
        <span className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded-md border font-semibold shrink-0 ${
          hasIncidents 
            ? 'bg-rose-500/12 text-rose-300 border-rose-500/30' 
            : 'bg-[#090D17] text-emerald-400 border-slate-800'
        }`}>
          {hasIncidents ? incidents[0].severity : 'Auditado'}
        </span>
      </div>

      {/* 2. Alertas Card */}
      <div className={`rounded-xl border border-slate-800/90 border-l-2 bg-[#0C111D] p-5 shadow-lg flex items-center justify-between transition-all ${
        hasAlerts ? 'border-l-amber-400 bg-amber-500/[0.06]' : 'border-l-sky-400'
      }`}>
        <div className="flex items-center gap-3.5 min-w-0 pr-3">
          <div className={`p-2.5 rounded-lg border shrink-0 ${
            hasAlerts 
              ? 'bg-amber-500/12 text-amber-400 border-amber-500/30' 
              : 'bg-sky-500/10 text-sky-400 border-sky-500/25'
          }`}>
            {hasAlerts ? <AlertTriangle className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
          </div>
          <div className="min-w-0">
            <h4 className={`text-xs font-semibold truncate ${hasAlerts ? 'text-amber-200' : 'text-slate-100'}`}>
              {hasAlerts 
                ? `${alerts.length} alerta(s) de atenção ativo(s)` 
                : 'Monitoramento de Alertas Ativo'}
            </h4>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
              {hasAlerts 
                ? `${alerts[0].title} • ${alerts[0].detail}` 
                : 'Canais WhatsApp & E-mail de prontidão para desvios e latência.'}
            </p>
          </div>
        </div>
        <span className={`text-[10px] font-mono uppercase px-2 py-0.5 rounded-md border font-semibold shrink-0 ${
          hasAlerts 
            ? 'bg-amber-500/12 text-amber-300 border-amber-500/30' 
            : 'bg-[#090D17] text-sky-300 border-slate-800'
        }`}>
          {hasAlerts ? alerts[0].severity : 'Monitorando'}
        </span>
      </div>
    </div>
  );
}
