'use client';

import React, { useState } from 'react';
import { Clock, CheckCircle2, AlertTriangle, AlertCircle, ArrowRight } from 'lucide-react';
import type { IncrementalModuleStatus, BatchHistoryItem } from '@/lib/health/types';
import { BatchHistoryModal } from './BatchHistoryModal';

interface Props {
  modules: IncrementalModuleStatus[];
  recentBatches?: Record<string, BatchHistoryItem[]>;
}

const MODULE_PROCEDURES: Record<string, { proc: string; desc: string; modeLabel: string }> = {
  bi: { proc: 'dbo.pr_Fiorix_BI_Incremental_v2', desc: 'Protocolos e títulos', modeLabel: 'INCR' },
  produtividade: { proc: 'dbo.pr_Fiorix_BI_Produtividade_Incremental', desc: 'Produtividade escreventes', modeLabel: 'INCR' },
  metas: { proc: 'dbo.pr_Fiorix_BI_METAS', desc: 'Metas e reanotação', modeLabel: 'INCR' },
  tarefas: { proc: 'dbo.pr_Fiorix_BI_TAREFAS_Incremental_v2', desc: 'Tarefas e prazos', modeLabel: 'INCR' },
  retornos: { proc: 'dbo.pr_Fiorix_BI_Retornos', desc: 'Retornos (@CursorIdAndamento)', modeLabel: 'CURSOR' },
  impressoes: { proc: 'dbo.pr_Fiorix_BI_Impressoes', desc: 'Impressões (@CursorIdAndamento)', modeLabel: 'CURSOR' },
  safras: { proc: 'dbo.pr_Fiorix_BI_Safras_Prenotacoes', desc: 'Safras e prenotações (ciclo 60 min)', modeLabel: 'FULL' },
};

export function IncrementalSyncTable({ modules, recentBatches }: Props) {
  const [selectedModule, setSelectedModule] = useState<{ name: string; key: string } | null>(null);

  const totalModules = modules.length;
  const onTimeModules = modules.filter(
    (m) => m.status === 'OK' && (m.delaySeconds === null || m.delaySeconds === 0)
  ).length;
  const onTimePercent = totalModules > 0 ? Math.round((onTimeModules / totalModules) * 100) : 100;
  const hasErrors = modules.some((m) => m.status === 'ERROR');
  const hasDelayedOrWarn = onTimeModules < totalModules;

  return (
    <>
      <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 shadow-lg flex flex-col justify-between h-full">
        <div>
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-white tracking-wide">
                Sincronização incremental
              </h3>
              <p className="text-xs text-slate-400 mt-0.5 font-sans">
                SQL Server WEBRI · 7 procedures ativas · ciclos de 60 min escalonados a cada 15 min
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#090D17] border border-slate-800 text-xs text-slate-300 font-mono shrink-0 tabular-nums">
              <Clock className="h-3.5 w-3.5 text-slate-400" />
              <span>Seg–Sáb · 07h–19h</span>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono tabular-nums">
              <thead>
                <tr className="border-b border-slate-800/80 text-[11px] uppercase tracking-wider text-slate-400 font-semibold font-sans">
                  <th className="pb-3 pr-4">Módulo / Procedure SQL</th>
                  <th className="pb-3 px-3">Janela</th>
                  <th className="pb-3 px-3">Última Execução</th>
                  <th className="pb-3 px-3">Duração</th>
                  <th className="pb-3 px-3">Próxima Esperada</th>
                  <th className="pb-3 px-3">Atraso</th>
                  <th className="pb-3 px-3">Registros</th>
                  <th className="pb-3 pl-3 text-right">Lotes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 text-slate-300">
                {modules.map((item) => {
                  const isOk = item.status === 'OK';
                  const isWarning = item.status === 'WARNING';
                  const dotColor = isOk ? 'bg-emerald-400' : (isWarning ? 'bg-amber-400' : 'bg-rose-500');
                  const delayText = item.delaySeconds !== null 
                    ? (item.delaySeconds === 0 ? '0s' : `${Math.round(item.delaySeconds / 60)}m`) 
                    : '-';
                  const delayColor = item.delaySeconds === 0 ? 'text-slate-300' : 'text-amber-400 font-semibold';
                  
                  const procInfo = MODULE_PROCEDURES[item.key];
                  const procedureName = item.procedureSql || procInfo?.proc;
                  const lastBatch = recentBatches?.[item.key]?.[0];
                  const durationMs = item.lastDurationMs ?? lastBatch?.durationMs;
                  const durationDisplay = durationMs ? `${durationMs} ms` : '—';

                  return (
                    <tr 
                      key={item.key} 
                      className="hover:bg-[#111827]/70 transition-colors group"
                      title={item.statusNote || undefined}
                    >
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-2">
                          <span className={`h-2 w-2 rounded-full ${dotColor} shrink-0`} />
                          <span className="font-sans font-semibold text-slate-100">{item.module}</span>
                          {procInfo?.modeLabel && (
                            <span className="px-1.5 py-0.5 rounded bg-[#090D17] border border-slate-800 text-[9px] font-mono text-slate-400">
                              {procInfo.modeLabel}
                            </span>
                          )}
                        </div>
                        {procedureName && (
                          <span className="font-mono text-[10px] text-slate-500 block pl-4 group-hover:text-sky-300 transition-colors">
                            {procedureName}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-slate-400">
                        {item.expectedIntervalSeconds ? `${Math.round(item.expectedIntervalSeconds / 60)} min` : '60 min'}
                      </td>
                      <td className="py-3 px-3 text-slate-300">
                        {item.lastSyncAt ?? 'Não disponível'}
                      </td>
                      <td className="py-3 px-3 text-slate-300 font-mono">
                        {durationDisplay}
                      </td>
                      <td className="py-3 px-3 text-slate-100">
                        {item.nextExpectedAt ?? '-'}
                      </td>
                      <td className={`py-3 px-3 ${delayColor}`}>
                        {delayText}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex flex-col gap-0.5">
                          {(item.activeFailedBatchesCount ?? 0) > 0 ? (
                            <span
                              className="inline-flex items-center gap-1 font-semibold text-amber-400"
                              title={item.lastFailedError || undefined}
                            >
                              {item.activeFailedBatchesCount} erro{item.activeFailedBatchesCount! > 1 ? 's' : ''} WAL
                            </span>
                          ) : item.recordsCount !== null ? (
                            item.recordsCount === 0 ? (
                              <span className="text-slate-400">0 (sem alterações)</span>
                            ) : (
                              <span className="text-slate-100 font-semibold">
                                {item.recordsCount.toLocaleString('pt-BR')} reg{item.recordsCount > 1 ? 's' : ''}
                              </span>
                            )
                          ) : (
                            <span className="text-amber-400">Pendente</span>
                          )}
                          {(item.activeFailedBatchesCount ?? 0) > 0 && item.recordsCount !== null && (
                            <span className="text-[10px] text-slate-400">
                              último ok: {item.recordsCount.toLocaleString('pt-BR')} reg{item.recordsCount === 1 ? '' : 's'}
                            </span>
                          )}
                          {(item.activeFailedBatchesCount ?? 0) === 0 && (item.resolvedFailedBatches24hCount ?? 0) > 0 && (
                            <span className="text-[10px] text-emerald-400 font-sans">
                              ✓ {item.resolvedFailedBatches24hCount} lote{item.resolvedFailedBatches24hCount! > 1 ? 's' : ''} corrigido{item.resolvedFailedBatches24hCount! > 1 ? 's' : ''}
                            </span>
                          )}
                          {(item.activeFailedBatchesCount ?? 0) === 0 && item.lastSqlError && (
                            <span
                              className={`text-[10px] font-sans ${isWarning ? 'text-amber-400' : 'text-rose-400'}`}
                              title={item.statusNote || item.lastSqlError}
                            >
                              {/timeout|timed out/i.test(item.lastSqlError)
                                ? '⚠ Timeout SQL (retry automático)'
                                : `⚠ Falha SQL`}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedModule({ name: item.module, key: item.key })}
                          className="p-1.5 rounded-lg bg-[#090D17] hover:bg-[#111827] border border-slate-800 hover:border-slate-700 text-slate-400 hover:text-sky-300 transition-all cursor-pointer"
                          title="Ver Histórico de Lotes"
                        >
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-4 pt-3 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-400 font-sans">
          <div className="flex items-center gap-2">
            {hasErrors ? (
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
            ) : hasDelayedOrWarn ? (
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            )}
            <span>Rotinas pausadas à noite e aos domingos. A plataforma SaaS permanece operacional 24/7.</span>
          </div>
          <span
            className={`font-mono tabular-nums text-[11px] shrink-0 ${
              hasErrors ? 'text-rose-400 font-semibold' : hasDelayedOrWarn ? 'text-amber-400 font-semibold' : 'text-emerald-400'
            }`}
          >
            {hasDelayedOrWarn ? `${onTimePercent}% no prazo (${onTimeModules}/${totalModules})` : '100% no prazo'}
          </span>
        </div>
      </div>

      {selectedModule && (
        <BatchHistoryModal
          isOpen={!!selectedModule}
          onClose={() => setSelectedModule(null)}
          moduleName={selectedModule.name}
          moduleKey={selectedModule.key}
          batches={recentBatches ? recentBatches[selectedModule.key] || [] : []}
        />
      )}
    </>
  );
}
