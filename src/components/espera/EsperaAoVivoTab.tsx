'use client';

import React from 'react';
import { Activity, CheckCircle2, Clock, Clock3, RefreshCw } from 'lucide-react';
import type { RealtimeData } from '@/lib/espera/espera-client-helpers';

export interface EsperaAoVivoTabProps {
  realtime: RealtimeData;
  isRefreshing: boolean;
  onRefresh: () => void;
}

export function EsperaAoVivoTab({ realtime, isRefreshing, onRefresh }: EsperaAoVivoTabProps) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl border border-indigo-500/20 bg-indigo-500/5">
        <div className="flex items-center gap-3">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
          </span>
          <div>
            <h3 className="text-sm font-bold text-white">Transmissão em Tempo Real da Recepção</h3>
            <p className="text-xs text-slate-400">
              Monitorando chamadas ativas de guichês e filas de espera agora.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>Recarregar ao vivo</span>
        </button>
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-bold text-white">
              Guichês / Mesas Atendendo Agora ({realtime.emAtendimento.length})
            </h3>
          </div>
        </div>

        {realtime.emAtendimento.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {realtime.emAtendimento.map((mesa) => (
              <div
                key={mesa.id}
                className="rounded-[20px] border border-emerald-500/30 bg-[#0B1020]/90 backdrop-blur-xl p-5 space-y-3 shadow-xl relative overflow-hidden"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    {mesa.guiche !== '—' ? mesa.guiche : 'Guichê Ativo'}
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono">
                    Início: {mesa.chamada !== '—' ? mesa.chamada : mesa.emissao}
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="text-2xl font-black font-mono text-white tracking-wider">{mesa.senha}</div>
                  <div className="text-xs text-slate-300 font-medium truncate">{mesa.servico}</div>
                </div>

                <div className="pt-3 border-t border-white/8 space-y-1 text-xs">
                  <div className="flex items-center justify-between text-slate-400">
                    <span>Atendente:</span>
                    <span className="font-semibold text-white uppercase">{mesa.atendente}</span>
                  </div>
                  {mesa.cliente && mesa.cliente !== '—' && (
                    <div className="flex items-center justify-between text-slate-400">
                      <span>Cliente:</span>
                      <span className="text-slate-300 truncate max-w-[150px]">{mesa.cliente}</span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-[20px] border border-white/10 bg-[#0B1020]/60 p-8 text-center space-y-2">
            <div className="mx-auto w-10 h-10 rounded-xl bg-slate-500/10 flex items-center justify-center text-slate-400">
              <Clock className="w-5 h-5" />
            </div>
            <h4 className="text-sm font-semibold text-white">Nenhum guichê em atendimento neste momento</h4>
            <p className="text-xs text-slate-400">
              Assim que um atendente chamar uma nova senha, ela aparecerá aqui em tempo real.
            </p>
          </div>
        )}
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock3 className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-bold text-white">
              Pessoas Aguardando na Fila ({realtime.fila.length})
            </h3>
          </div>
        </div>

        {realtime.fila.length > 0 ? (
          <div className="overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.02]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#080811] text-[11px] font-mono uppercase text-slate-400 border-b border-white/8">
                <tr>
                  <th className="py-3 px-4">Senha</th>
                  <th className="py-3 px-3">Serviço</th>
                  <th className="py-3 px-3">Fila</th>
                  <th className="py-3 px-3">Horário Emissão</th>
                  <th className="py-3 px-3 text-right">Tempo em Espera</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6 text-slate-300">
                {realtime.fila.map((f) => (
                  <tr key={f.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-4 font-bold text-white font-mono text-sm">{f.senha}</td>
                    <td className="py-3 px-3">{f.servico}</td>
                    <td className="py-3 px-3">
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/5 border border-white/10">
                        {f.fila}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-400">{f.emissao}</td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-amber-400">
                      {f.tempoEsperaMin !== null ? `${f.tempoEsperaMin} min` : 'Aguardando'}
                    </td>
                    <td className="py-3 px-4">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/20">
                        Aguardando Chamada
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-[20px] border border-white/10 bg-[#0B1020]/60 p-8 text-center space-y-2">
            <div className="mx-auto w-10 h-10 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-400">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <h4 className="text-sm font-semibold text-white">Fila vazia</h4>
            <p className="text-xs text-slate-400">
              Não há clientes aguardando na fila de espera no momento.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
