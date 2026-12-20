'use client';

import React from 'react';
import { BarChart3 } from 'lucide-react';
import { EsperaCalendarCard } from './EsperaCalendarCard';
import { isWeekend } from '@/lib/espera/historical-generator';
import type { HorarioPico, SenhaRecord } from '@/lib/espera/espera-client-helpers';

export interface EsperaPicoTabProps {
  calendarBaseRecords: SenhaRecord[];
  selectedDate: string | null;
  onSelectDate: (date: string | null) => void;
  onMonthChange: (yearMonth: string) => void | Promise<void>;
  slaMinutes: number;
  displayHorariosPico: HorarioPico[];
  picoDestaque: HorarioPico | null;
}

export function EsperaPicoTab({
  calendarBaseRecords,
  selectedDate,
  onSelectDate,
  onMonthChange,
  slaMinutes,
  displayHorariosPico,
  picoDestaque,
}: EsperaPicoTabProps) {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 flex flex-col">
          <EsperaCalendarCard
            allRecords={calendarBaseRecords}
            selectedDate={selectedDate}
            onSelectDate={onSelectDate}
            onMonthChange={onMonthChange}
            slaMinutes={slaMinutes}
          />
        </div>
        <div className="lg:col-span-8 rounded-[24px] border border-white/10 bg-[#0B1020]/90 backdrop-blur-xl p-5 sm:p-6 shadow-xl space-y-4 flex flex-col justify-between">
          {selectedDate && (
            <div className="flex items-center justify-between px-4 py-2.5 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 text-indigo-200 text-xs shadow-lg backdrop-blur-xl">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-block w-2.5 h-2.5 rounded-full ${isWeekend(selectedDate) ? 'bg-rose-400' : 'bg-indigo-400'} animate-pulse`}
                />
                <span>
                  Horários para:{' '}
                  <strong className="text-white capitalize">
                    {new Date(selectedDate + 'T12:00:00').toLocaleDateString('pt-BR', {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    })}
                  </strong>
                  {isWeekend(selectedDate) && (
                    <span className="text-rose-400 ml-1 font-bold">— Sem expediente</span>
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onSelectDate(null)}
                className="text-[11px] font-bold text-indigo-300 hover:text-white px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 cursor-pointer"
              >
                Ver mês
              </button>
            </div>
          )}

          <div className="rounded-2xl border border-indigo-500/20 bg-white/[0.02] p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-indigo-400" />
                  <span>Visão Executiva de Fluxo Horário</span>
                </h4>
                <p className="text-xs text-slate-400">
                  {selectedDate
                    ? 'Análise de afluência e tempo de espera hora a hora do dia selecionado.'
                    : 'Média consolidada de senhas e tempos de espera por faixa horária no mês.'}
                </p>
              </div>
              {displayHorariosPico.length > 0 && (
                <span className="self-start sm:self-auto text-[10px] font-mono font-semibold px-2.5 py-1 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/25">
                  {displayHorariosPico.length}{' '}
                  {displayHorariosPico.length === 1 ? 'faixa horária' : 'faixas horárias'}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="p-3.5 rounded-xl bg-[#0B1020]/90 border border-emerald-500/20 space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[10px] uppercase font-bold text-emerald-400">
                    SLA no Horário de Pico
                  </span>
                  {picoDestaque && (
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                      Pico {picoDestaque.hora}
                    </span>
                  )}
                </div>
                <div className="text-2xl font-black text-emerald-400 font-mono">
                  {picoDestaque && picoDestaque.total > 0
                    ? `${Math.round((picoDestaque.dentroSla / picoDestaque.total) * 100)}%`
                    : '—'}
                </div>
                <div className="text-[10px] text-slate-400 leading-snug">
                  {picoDestaque
                    ? `Conformidade de atendimento na faixa das ${picoDestaque.hora}`
                    : 'conformidade no pico'}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0B1020]/90 border border-cyan-500/20 space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[10px] uppercase font-bold text-cyan-400">
                    Espera Média no Pico
                  </span>
                  {picoDestaque && (
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/20">
                      Pico {picoDestaque.hora}
                    </span>
                  )}
                </div>
                <div className="text-2xl font-black text-cyan-300 font-mono">
                  {picoDestaque ? `${picoDestaque.mediaEsperaMin} min` : '—'}
                </div>
                <div className="text-[10px] text-slate-400 leading-snug">
                  {picoDestaque
                    ? `Tempo médio de espera na fila às ${picoDestaque.hora}`
                    : 'tempo na fila'}
                </div>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-white/8">
            <div className="p-4 rounded-2xl bg-indigo-500/[0.05] border border-indigo-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] uppercase font-bold text-indigo-300">
                    Horário de Maior Fluxo
                  </span>
                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
                    Faixa Líder
                  </span>
                </div>
                <div className="text-xl sm:text-2xl font-black text-white font-mono">
                  {picoDestaque ? picoDestaque.hora : '—'}
                </div>
              </div>

              {picoDestaque ? (
                <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
                  <div className="px-3 py-1.5 rounded-xl bg-[#0B1020]/90 border border-white/10 text-center">
                    <div className="text-[9px] uppercase font-mono text-slate-400">Senhas Emitidas</div>
                    <div className="text-sm font-black font-mono text-indigo-300">{picoDestaque.total}</div>
                  </div>
                  <div className="px-3 py-1.5 rounded-xl bg-[#0B1020]/90 border border-white/10 text-center">
                    <div className="text-[9px] uppercase font-mono text-slate-400">Dentro do SLA</div>
                    <div className="text-sm font-black font-mono text-emerald-400">
                      {picoDestaque.dentroSla}
                    </div>
                  </div>
                  <div className="px-3 py-1.5 rounded-xl bg-[#0B1020]/90 border border-white/10 text-center">
                    <div className="text-[9px] uppercase font-mono text-slate-400">Fora do SLA</div>
                    <div className="text-sm font-black font-mono text-rose-400">{picoDestaque.foraSla}</div>
                  </div>
                </div>
              ) : (
                <span className="text-xs text-slate-500">Sem emissões</span>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-[24px] border border-white/10 bg-[#0B1020]/90 backdrop-blur-xl p-6 shadow-xl space-y-6">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-indigo-400" />
            <span>Relatório Detalhado de Horários de Pico</span>
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            Identifique as faixas horárias com maior afluência e tempo de espera na recepção.
          </p>
        </div>

        <div className="p-6 rounded-2xl bg-white/[0.02] border border-white/8 space-y-4">
          <div className="h-56 flex items-end gap-3 pt-6 pb-2 px-2 border-b border-white/10">
            {displayHorariosPico.map((h) => {
              const maxVal = Math.max(...displayHorariosPico.map((p) => p.total), 1);
              const heightPerc = Math.max(10, Math.round((h.total / maxVal) * 100));
              return (
                <div key={h.hora} className="flex-1 flex flex-col items-center gap-1 group relative">
                  <div className="absolute -top-16 opacity-0 group-hover:opacity-100 transition-opacity bg-slate-900 border border-white/20 text-[10px] text-white py-1.5 px-2.5 rounded-lg pointer-events-none whitespace-nowrap z-20 shadow-xl space-y-0.5">
                    <div className="font-bold text-indigo-300">{h.hora}</div>
                    <div>Total de senhas: {h.total}</div>
                    <div className="text-emerald-400">Dentro do SLA: {h.dentroSla}</div>
                    <div className="text-rose-400">Fora do SLA: {h.foraSla}</div>
                    <div className="text-slate-300">Tempo médio: {h.mediaEsperaMin} min</div>
                  </div>
                  <div className="w-full flex flex-col justify-end h-40 rounded-xl bg-white/[0.02] overflow-hidden p-0.5">
                    <div
                      className="w-full rounded-lg bg-gradient-to-t from-indigo-600 via-indigo-500 to-cyan-400 transition-all group-hover:scale-105"
                      style={{ height: `${heightPerc}%` }}
                    />
                  </div>
                  <span className="text-[11px] font-mono text-slate-300 font-semibold">{h.hora}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.02]">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#080811] text-[11px] font-mono uppercase text-slate-400 border-b border-white/8">
              <tr>
                <th className="py-3.5 px-4">Faixa Horária</th>
                <th className="py-3.5 px-3">Total Emitido</th>
                <th className="py-3.5 px-3">Dentro do SLA</th>
                <th className="py-3.5 px-3">Fora do SLA</th>
                <th className="py-3.5 px-3">% Conformidade</th>
                <th className="py-3.5 px-4 text-right">Tempo Médio Espera</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6 text-slate-300">
              {displayHorariosPico.map((h) => {
                const perc = h.total > 0 ? Math.round((h.dentroSla / h.total) * 100) : 100;
                return (
                  <tr key={h.hora} className="hover:bg-white/[0.02]">
                    <td className="py-3 px-4 font-mono font-bold text-white text-sm">{h.hora}</td>
                    <td className="py-3 px-3 font-mono font-bold text-indigo-300">{h.total}</td>
                    <td className="py-3 px-3 font-mono text-emerald-400">{h.dentroSla}</td>
                    <td className="py-3 px-3 font-mono text-rose-400">{h.foraSla}</td>
                    <td className="py-3 px-3">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          perc >= 80
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                            : perc >= 65
                              ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                              : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                        }`}
                      >
                        {perc}%
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-white">
                      {h.mediaEsperaMin} min
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
