'use client';

import React from 'react';
import { Award } from 'lucide-react';
import { EsperaCalendarCard } from './EsperaCalendarCard';
import { isWeekend } from '@/lib/espera/historical-generator';
import type { PerformanceAgente, SenhaRecord } from '@/lib/espera/espera-client-helpers';

export interface EsperaAgentesTabProps {
  calendarBaseRecords: SenhaRecord[];
  selectedDate: string | null;
  onSelectDate: (date: string | null) => void;
  onMonthChange: (yearMonth: string) => void | Promise<void>;
  slaMinutes: number;
  displayPerformanceAgentes: PerformanceAgente[];
  agenteDestaque: PerformanceAgente | null;
}

export function EsperaAgentesTab({
  calendarBaseRecords,
  selectedDate,
  onSelectDate,
  onMonthChange,
  slaMinutes,
  displayPerformanceAgentes,
  agenteDestaque,
}: EsperaAgentesTabProps) {
  const qtdAgentes = displayPerformanceAgentes.length;
  const tmaEquipeBruto =
    qtdAgentes > 0
      ? Math.round(
          displayPerformanceAgentes.reduce((a, b) => a + b.mediaAtendimentoMin, 0) / qtdAgentes
        )
      : 0;
  const agentesSemOutlier = displayPerformanceAgentes.filter(
    (a) => a.mediaAtendimentoMin > 0 && a.mediaAtendimentoMin <= 180
  );
  const temOutlierMesa = displayPerformanceAgentes.some((a) => a.mediaAtendimentoMin > 180);
  const tmaSemOutlier =
    agentesSemOutlier.length > 0
      ? Math.round(
          agentesSemOutlier.reduce((a, b) => a + b.mediaAtendimentoMin, 0) / agentesSemOutlier.length
        )
      : tmaEquipeBruto;
  const slaEquipe =
    qtdAgentes > 0
      ? Math.round(displayPerformanceAgentes.reduce((a, b) => a + b.dentroSlaPerc, 0) / qtdAgentes)
      : 0;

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
                  Equipe em:{' '}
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
                  <Award className="w-4 h-4 text-indigo-400" />
                  <span>Resumo de Produtividade da Equipe</span>
                </h4>
                <p className="text-xs text-slate-400">
                  {selectedDate
                    ? 'Métricas consolidadas da equipe registradas na data selecionada.'
                    : 'Produtividade consolidada dos atendentes ao longo de todo o mês.'}
                </p>
              </div>
              {qtdAgentes > 0 && (
                <span className="self-start sm:self-auto text-[10px] font-mono font-semibold px-2.5 py-1 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/25">
                  {qtdAgentes} {qtdAgentes === 1 ? 'atendente ativo' : 'atendentes ativos'}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="p-3.5 rounded-xl bg-[#0B1020]/90 border border-indigo-500/20 space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[10px] uppercase font-bold text-indigo-400">
                    TMA Médio da Equipe (Mesa)
                  </span>
                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
                    Geral ({qtdAgentes})
                  </span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-black text-indigo-300 font-mono">
                    {qtdAgentes > 0 ? `${tmaEquipeBruto} min` : '—'}
                  </span>
                  {temOutlierMesa && qtdAgentes > 0 && (
                    <span
                      className="text-[10px] font-mono text-amber-300/90"
                      title="Existe atendimento mantido aberto por mais de 3h no guichê elevando a média bruta"
                    >
                      (s/ senha aberta: {tmaSemOutlier} min)
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-slate-400 leading-snug">
                  {qtdAgentes > 0
                    ? `Média geral de todos os ${qtdAgentes} atendentes (não individual)`
                    : 'Sem atendimentos no período'}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0B1020]/90 border border-emerald-500/20 space-y-1">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[10px] uppercase font-bold text-emerald-400">
                    SLA Médio da Equipe
                  </span>
                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                    Geral ({qtdAgentes})
                  </span>
                </div>
                <div className="text-2xl font-black text-emerald-400 font-mono">
                  {qtdAgentes > 0 ? `${slaEquipe}%` : '—'}
                </div>
                <div className="text-[10px] text-slate-400 leading-snug">
                  {qtdAgentes > 0
                    ? `Conformidade geral de todos os ${qtdAgentes} atendentes`
                    : 'conformidade de espera'}
                </div>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-white/8">
            <div className="p-4 rounded-2xl bg-amber-500/[0.04] border border-amber-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] uppercase font-bold text-amber-400 flex items-center gap-1">
                    🥇 Atendente Destaque #1
                  </span>
                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                    Métrica Individual
                  </span>
                </div>
                <div
                  className="text-base sm:text-lg font-black text-white truncate uppercase"
                  title={agenteDestaque ? agenteDestaque.atendente : ''}
                >
                  {agenteDestaque ? agenteDestaque.atendente : '—'}
                </div>
              </div>

              {agenteDestaque ? (
                <div className="flex flex-wrap items-center gap-2 sm:gap-3 shrink-0">
                  <div className="px-3 py-1.5 rounded-xl bg-[#0B1020]/90 border border-white/10 text-center">
                    <div className="text-[9px] uppercase font-mono text-slate-400">Atendimentos</div>
                    <div className="text-sm font-black font-mono text-indigo-300">
                      {agenteDestaque.totalAtendimentos}
                    </div>
                  </div>
                  <div className="px-3 py-1.5 rounded-xl bg-[#0B1020]/90 border border-white/10 text-center">
                    <div className="text-[9px] uppercase font-mono text-slate-400">TMA Individual</div>
                    <div className="text-sm font-black font-mono text-white">
                      {agenteDestaque.mediaAtendimentoMin} min
                    </div>
                  </div>
                  <div className="px-3 py-1.5 rounded-xl bg-[#0B1020]/90 border border-white/10 text-center">
                    <div className="text-[9px] uppercase font-mono text-slate-400">SLA Individual</div>
                    <div className="text-sm font-black font-mono text-emerald-400">
                      {agenteDestaque.dentroSlaPerc}%
                    </div>
                  </div>
                </div>
              ) : (
                <span className="text-xs text-slate-500">Sem registros</span>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-[24px] border border-white/10 bg-[#0B1020]/90 backdrop-blur-xl p-6 shadow-xl space-y-6">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Award className="w-5 h-5 text-indigo-400" />
            <span>Ranking de Performance dos Agentes</span>
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            Ranking individual de atendimento, tempo médio de guichê (TMA), tempo de espera gerado e taxa de conformidade SLA.
          </p>
        </div>

        {displayPerformanceAgentes.length > 0 ? (
          <div className="overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.02]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#080811] text-[11px] font-mono uppercase text-slate-400 border-b border-white/8">
                <tr>
                  <th className="py-3.5 px-4">Posição</th>
                  <th className="py-3.5 px-3">Colaborador / Agente</th>
                  <th className="py-3.5 px-3 text-right">Atendimentos</th>
                  <th className="py-3.5 px-3 text-right">TMA (Mesa)</th>
                  <th className="py-3.5 px-3 text-right">TME (Espera)</th>
                  <th className="py-3.5 px-4 text-right">SLA Conformidade</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6 text-slate-300">
                {displayPerformanceAgentes.map((agente, index) => (
                  <tr key={agente.atendente} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3 px-4 font-mono font-bold">
                      {index === 0 ? (
                        <span className="text-amber-400 flex items-center gap-1 font-bold">🥇 #1</span>
                      ) : index === 1 ? (
                        <span className="text-slate-300 flex items-center gap-1 font-bold">🥈 #2</span>
                      ) : index === 2 ? (
                        <span className="text-amber-600 flex items-center gap-1 font-bold">🥉 #3</span>
                      ) : (
                        <span className="text-slate-500">#{index + 1}</span>
                      )}
                    </td>
                    <td className="py-3 px-3 font-bold text-white text-sm flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-xs text-indigo-300 font-mono">
                        {agente.atendente.slice(0, 2).toUpperCase()}
                      </div>
                      <span className="uppercase">{agente.atendente}</span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold text-indigo-300">
                      {agente.totalAtendimentos}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-white">
                      {agente.mediaAtendimentoMin} min
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-slate-400">
                      {agente.mediaEsperaMin} min
                    </td>
                    <td className="py-3 px-4 text-right">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          agente.dentroSlaPerc >= 80
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                            : agente.dentroSlaPerc >= 65
                              ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                              : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                        }`}
                      >
                        {agente.dentroSlaPerc}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-16 text-center text-slate-500 text-xs">
            {isWeekend(selectedDate || '')
              ? 'Final de semana — Não houve atendimentos ou expediente nesta data.'
              : 'Nenhum atendente com registros no período.'}
          </div>
        )}
      </div>
    </div>
  );
}
