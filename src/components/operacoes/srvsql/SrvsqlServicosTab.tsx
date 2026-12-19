'use client';

import React from 'react';
import { Server, ShieldCheck } from 'lucide-react';
import { formatMetricOrMissing } from '@/lib/srvsql-performance/engine';
import type { SrvsqlPerformanceDashboardSnapshot } from '@/lib/srvsql-performance/types';

export interface SrvsqlServicosTabProps {
  snapshot: SrvsqlPerformanceDashboardSnapshot;
  canManageConfig: boolean;
  onToggleMysqlWebri: (nextVal: boolean) => void;
}

export function SrvsqlServicosTab({
  snapshot,
  canManageConfig,
  onToggleMysqlWebri,
}: SrvsqlServicosTabProps) {
  return (
    <div className="space-y-6">
      {/* SERVIÇOS DO WINDOWS MONITORADOS NO SRVSQL */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-sky-400" />
              Serviços do Windows no SRVSQL ({snapshot.windowsServices.length})
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Estado ao vivo dos serviços críticos (SQL Server, SQL Agent, Power BI Gateway, Zabbix Agent 2, Backup e Segurança).
            </p>
          </div>
          {snapshot.coverageSources.some(
            (c) => c.id === 'cov-windows-perf' && c.status === 'OPCIONAL_DESATIVADO',
          ) && (
            <span className="rounded-md border border-sky-500/30 bg-sky-500/12 px-2.5 py-1 text-[11px] font-medium text-sky-200">
              Modo DMV + Zabbix TCP (contadores WMI/CIM do Windows opcionais)
            </span>
          )}
        </div>

        {snapshot.windowsServices.length === 0 ? (
          <p className="text-xs text-slate-400 py-3">
            Nenhum serviço do Windows reportado na amostra atual.
          </p>
        ) : (
          <div className="max-h-[360px] overflow-y-auto pr-1 grid grid-cols-1 md:grid-cols-2 gap-3">
            {snapshot.windowsServices.map((svc) => (
              <div
                key={svc.serviceName}
                className="rounded-lg border border-slate-800/80 bg-[#090D17] p-3.5 text-xs space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-slate-100 truncate">{svc.displayName}</div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-400 truncate">
                      {svc.serviceName}
                      {svc.processName ? ` · ${svc.processName}` : ''}
                      {svc.pid ? ` · PID ${svc.pid}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`rounded border px-2 py-0.5 text-[10px] font-mono font-bold ${
                        svc.state === 'RUNNING'
                          ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/30'
                          : svc.state === 'STOPPED'
                            ? 'bg-amber-500/12 text-amber-300 border-amber-500/35'
                            : 'bg-[#111827] text-slate-300 border-slate-700'
                      }`}
                    >
                      {svc.state}
                    </span>
                    <span className="rounded border border-slate-800 bg-[#111827] px-2 py-0.5 text-[10px] font-mono text-slate-300">
                      {svc.startMode}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <span
                    className={`inline-flex rounded px-2 py-0.5 text-[10px] font-semibold ${
                      svc.belongsToWebri
                        ? 'bg-sky-500/12 text-sky-200 border border-sky-500/30'
                        : 'bg-[#111827] text-slate-400 border border-slate-800'
                    }`}
                  >
                    {svc.belongsToWebri ? `WEBRI (${svc.webriConfidence})` : 'Externo ao WEBRI'}
                  </span>
                  <span className="text-[11px] text-slate-400 truncate">{svc.notes}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Server className="h-4 w-4 text-sky-400" />
              Processos no SRVSQL (Identificados por PID + Horário de Início)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Distingue Memória Privada (Private Working Set) de Conjunto de Trabalho (Working Set) e não classifica todo processo Java ou MySQL como SIPLAN.
            </p>
          </div>

          {canManageConfig && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={snapshot.webriConfig.mysqlUsedByWebri}
                onChange={(e) => onToggleMysqlWebri(e.target.checked)}
                className="rounded border-slate-700 bg-[#090D17] accent-sky-500"
              />
              <span>Marcar MySQL (mysqld.exe) como utilizado pelo WEBRI</span>
            </label>
          )}
        </div>

        {snapshot.windowsProcesses.length === 0 ? (
          <p className="text-xs text-slate-400 py-4">
            Sem dados de processos do Windows coletados no intervalo.
          </p>
        ) : (
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto pr-1">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#0C111D] z-10">
                <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-3 font-semibold">Processo (PID · Início)</th>
                  <th className="py-2 px-3 font-semibold">Serviço Relacionado</th>
                  <th className="py-2 px-3 font-semibold">CPU</th>
                  <th className="py-2 px-3 font-semibold">Memória Privada</th>
                  <th className="py-2 px-3 font-semibold">Working Set</th>
                  <th className="py-2 px-3 font-semibold">Vínculo WEBRI / Confiança</th>
                  <th className="py-2 pl-3 font-semibold">Fonte de I/O de Disco</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {snapshot.windowsProcesses.map((proc) => (
                  <tr
                    key={proc.processInstanceKey}
                    className="hover:bg-[#111827]/45 transition-colors"
                  >
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-slate-100">{proc.processName}</div>
                      <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                        PID {proc.pid} · início {proc.startTimeIso.slice(0, 19).replace('T', ' ')}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-300">
                      <div>{proc.associatedServiceDisplayName || 'Processo autônomo'}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {proc.associatedServiceName}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-slate-100">
                      {formatMetricOrMissing(proc.cpuPercent, '%', 1)}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-slate-100">
                      {formatMetricOrMissing(proc.privateWorkingSetMb, ' MB')}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-300">
                      {formatMetricOrMissing(proc.workingSetMb, ' MB')}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex rounded px-2 py-0.5 text-[11px] font-semibold ${
                          proc.belongsToWebri
                            ? 'bg-sky-500/12 text-sky-200 border border-sky-500/30'
                            : 'bg-[#111827] text-slate-400 border border-slate-800'
                        }`}
                      >
                        {proc.belongsToWebri ? `Sim (${proc.webriConfidence})` : 'Não associado'}
                      </span>
                      <div className="text-[11px] text-slate-400 mt-0.5 max-w-xs">
                        {proc.associationReason}
                      </div>
                    </td>
                    <td className="py-2.5 pl-3 text-slate-400">
                      {proc.diskAttributionSource === 'NAO_SUSTENTADO_POR_FONTE' ? (
                        <span className="text-slate-500">
                          Não atribuído (sem fonte ETW por processo)
                        </span>
                      ) : (
                        <span className="text-emerald-300 font-mono font-medium">
                          {proc.diskAttributionSource}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Volumes de Armazenamento e Eventos Simultâneos (Backups / Power BI / Antivírus) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">
            Volumes do Windows (Latência, IOPS, Fila e Espaço Livre)
          </h3>
          {snapshot.windowsVolumes.length === 0 ? (
            <p className="text-xs text-slate-400">Sem dados de volumes no período.</p>
          ) : (
            <div className="space-y-2.5">
              {snapshot.windowsVolumes.map((vol) => {
                const writeMs = vol.writeLatencyMs ?? 0;
                const freePct = vol.freePercent;
                const writeClass =
                  vol.writeLatencyMs === null
                    ? 'text-slate-400'
                    : writeMs >= 40
                      ? 'text-rose-300'
                      : writeMs >= 20
                        ? 'text-amber-300'
                        : 'text-slate-100';
                const freeClass =
                  freePct === null || freePct === undefined
                    ? 'text-slate-400'
                    : freePct <= 8
                      ? 'text-rose-300 font-semibold'
                      : freePct <= 15
                        ? 'text-amber-300 font-semibold'
                        : 'text-slate-400';

                return (
                  <div
                    key={vol.volume}
                    className="rounded-lg border border-slate-800/80 bg-[#090D17] p-3 text-xs flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-mono font-bold text-sky-300">{vol.volume}</span> ·{' '}
                      <strong className="text-slate-100">{vol.label}</strong>
                      <div className={`font-mono tabular-nums mt-0.5 ${freeClass}`}>
                        Livre: {formatMetricOrMissing(vol.freeSpaceGb, ' GB', 1)} de{' '}
                        {formatMetricOrMissing(vol.totalSpaceGb, ' GB')} (
                        {formatMetricOrMissing(vol.freePercent, '%', 1)})
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-slate-200">
                        Leitura: <strong>{formatMetricOrMissing(vol.readLatencyMs, ' ms')}</strong> ·
                        Escrita:{' '}
                        <strong className={writeClass}>
                          {formatMetricOrMissing(vol.writeLatencyMs, ' ms')}
                        </strong>
                      </div>
                      <div className="text-slate-400">
                        Throughput: {formatMetricOrMissing(vol.throughputMbPerSec, ' MB/s', 1)} · Fila:{' '}
                        {formatMetricOrMissing(vol.queueLength, '', 1)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">
            Backups, Tarefas Agendadas e Eventos Simultâneos
          </h3>
          {snapshot.concurrentEvents.length === 0 ? (
            <p className="text-xs text-slate-400">Nenhum evento simultâneo registrado na janela.</p>
          ) : (
            <div className="space-y-2.5">
              {snapshot.concurrentEvents.map((ev) => (
                <div
                  key={ev.id}
                  className="rounded-lg border border-slate-800/80 bg-[#090D17] p-3.5 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-100">{ev.title}</span>
                    <span
                      className={`rounded border px-2 py-0.5 text-[10px] font-mono font-bold ${
                        ev.status === 'EM_ANDAMENTO'
                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                          : 'bg-[#111827] text-slate-300 border-slate-800'
                      }`}
                    >
                      {ev.status}
                    </span>
                  </div>
                  <p className="text-slate-400">{ev.detail}</p>
                  <div className="text-[11px] font-mono tabular-nums text-slate-500">
                    Fonte: {ev.source} · Início: {ev.startedAt.slice(11, 19)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
