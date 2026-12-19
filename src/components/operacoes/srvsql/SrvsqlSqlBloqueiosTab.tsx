'use client';

import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Database, HardDrive, Lock } from 'lucide-react';
import { formatMetricOrMissing } from '@/lib/srvsql-performance/engine';
import type {
  CostlyQuerySortDirection,
  CostlyQuerySortKey,
  DatabaseSpaceSortKey,
  FileIoSortKey,
  SrvsqlPerformanceDashboardSnapshot,
} from '@/lib/srvsql-performance/types';
import { COSTLY_QUERY_COLUMNS, FILE_IO_COLUMNS } from './shared';

export interface SrvsqlSqlBloqueiosTabProps {
  snapshot: SrvsqlPerformanceDashboardSnapshot;
  fileIoSort: { key: FileIoSortKey; direction: CostlyQuerySortDirection };
  sortedFileIoDeltas: SrvsqlPerformanceDashboardSnapshot['fileIoDeltas'];
  onFileIoSort: (key: FileIoSortKey) => void;
  onResetFileIoSort: () => void;
  dbSpaceSort: { key: DatabaseSpaceSortKey; direction: CostlyQuerySortDirection };
  sortedDatabaseSpaces: SrvsqlPerformanceDashboardSnapshot['databaseSpaces'];
  onDbSpaceSort: (key: DatabaseSpaceSortKey) => void;
  costlyQuerySort: { key: CostlyQuerySortKey | null; direction: CostlyQuerySortDirection };
  sortedCostlyQueries: SrvsqlPerformanceDashboardSnapshot['costlyQueries'];
  onCostlyQuerySort: (key: CostlyQuerySortKey) => void;
  onResetCostlyQuerySort: () => void;
}

export function SrvsqlSqlBloqueiosTab({
  snapshot,
  fileIoSort,
  sortedFileIoDeltas,
  onFileIoSort,
  onResetFileIoSort,
  dbSpaceSort,
  sortedDatabaseSpaces,
  onDbSpaceSort,
  costlyQuerySort,
  sortedCostlyQueries,
  onCostlyQuerySort,
  onResetCostlyQuerySort,
}: SrvsqlSqlBloqueiosTabProps) {
  return (
    <div className="space-y-6">
      {/* Cadeia de bloqueios e bloqueador raiz */}
      <div
        className={`rounded-xl border border-slate-800/90 p-5 space-y-4 ${
          snapshot.blockingChains.length > 0
            ? 'border-l-2 border-l-amber-400 bg-amber-500/[0.03]'
            : 'bg-[#0C111D]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Lock
                className={`h-4 w-4 ${
                  snapshot.blockingChains.length > 0 ? 'text-amber-400' : 'text-slate-400'
                }`}
              />
              Cadeia de Bloqueios e Bloqueador Principal (Root Blocker)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Inclui sessões ociosas (sleeping) com transação aberta (open_transaction_count &gt; 0) que bloqueiam outras estações.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400">
            Limitação explícita: amostragem periódica captura transações ativas no instante da coleta
          </span>
        </div>

        {snapshot.blockingChains.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-800/80 bg-[#090D17] p-6 text-center text-sm text-slate-400">
            {snapshot.kpis.blockedSessionsCount === null
              ? 'Sem dados de cadeias de bloqueio (permissão VIEW SERVER STATE pendente ou coletor indisponível).'
              : 'Nenhuma cadeia de bloqueio ativa neste instante.'}
          </div>
        ) : (
          snapshot.blockingChains.map((chain) => (
            <div
              key={chain.rootBlockerSessionId}
              className="rounded-lg border border-amber-500/35 bg-amber-500/[0.05] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-amber-500/20 border border-amber-500/40 px-2.5 py-0.5 text-xs font-mono font-bold text-amber-200">
                    BLOQUEADOR RAIZ · Sessão {chain.rootBlockerSessionId}
                  </span>
                  <span className="text-xs text-slate-300 font-medium font-mono tabular-nums">
                    Estado: <strong className="text-white">{chain.rootBlockerStatus}</strong> ·
                    Transações abertas: <strong className="text-amber-300">{chain.rootBlockerOpenTransactionCount}</strong> ·
                    Duração: <strong className="text-amber-300">{chain.rootBlockerTransactionDurationSeconds ?? '—'}s</strong>
                  </span>
                </div>
                <span className="text-xs text-slate-400">
                  Host: <strong className="text-slate-200">{chain.rootBlockerHostName}</strong> · App:{' '}
                  <strong className="text-slate-200">{chain.rootBlockerProgramName}</strong>
                </span>
              </div>

              <div className="space-y-2 pt-2">
                {chain.nodes.map((node) => (
                  <div
                    key={node.sessionId}
                    style={{ marginLeft: `${Math.min(node.depth * 20, 60)}px` }}
                    className={`rounded-lg border p-3 text-xs flex flex-wrap items-center justify-between gap-2 ${
                      node.depth === 0
                        ? 'border-amber-500/40 bg-amber-500/[0.08] text-amber-100'
                        : 'border-slate-800/80 bg-[#090D17] text-slate-200'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="font-bold flex flex-wrap items-center gap-2">
                        <span className="font-mono tabular-nums">
                          {node.depth === 0 ? '🔒 Raiz' : '↳ Bloqueada'} · Sessão {node.sessionId}
                        </span>
                        {node.blockingSessionId && (
                          <span className="text-amber-300 font-mono tabular-nums">
                            (aguardando sessão {node.blockingSessionId})
                          </span>
                        )}
                        <span className="rounded bg-[#111827] border border-slate-800 px-2 py-0.5 text-[10px] font-mono text-sky-300">
                          {node.programName} @ {node.hostName}
                        </span>
                      </div>
                      <p className="text-slate-400">{node.operationSummary}</p>
                    </div>

                    <div className="text-right space-y-0.5 font-mono tabular-nums">
                      <div>
                        Espera:{' '}
                        <strong className="text-amber-300">
                          {node.waitType ||
                            (node.sessionStatus === 'sleeping'
                              ? 'Nenhuma (sleeping com lock)'
                              : 'Nenhuma (em execução / CPU)')}
                        </strong>{' '}
                        {node.waitTimeMs ? `(${(node.waitTimeMs / 1000).toFixed(1)}s)` : ''}
                      </div>
                      <div className="text-slate-400 text-[11px]">
                        query_hash: {node.queryHash || 'n/d'} · tx={node.openTransactionCount}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Latência por arquivo de dados e log (calculada por diferenças) e Memória SQL */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-sky-400" />
              Latência por Arquivo SQL (Delta sys.dm_io_virtual_file_stats)
            </h3>
            {(fileIoSort.key !== 'readLatencyDeltaMs' || fileIoSort.direction !== 'desc') && (
              <button
                type="button"
                onClick={onResetFileIoSort}
                className="text-[11px] text-sky-400 hover:text-sky-300 underline underline-offset-2 cursor-pointer"
              >
                Restaurar padrão
              </button>
            )}
          </div>
          {snapshot.fileIoDeltas.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">
              Sem dados de delta por arquivo neste intervalo.
            </p>
          ) : (
            <div className="overflow-x-auto max-h-[420px] overflow-y-auto pr-1">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-[#0C111D] z-10">
                  <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                    {FILE_IO_COLUMNS.map((col) => {
                      const isActive = fileIoSort.key === col.key;
                      const ariaSort = isActive
                        ? fileIoSort.direction === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none';
                      return (
                        <th key={col.key} aria-sort={ariaSort} className={col.thClassName}>
                          <button
                            type="button"
                            onClick={() => onFileIoSort(col.key)}
                            className={`group inline-flex items-center gap-1 font-semibold uppercase tracking-wider transition-colors hover:text-white select-none cursor-pointer ${
                              isActive ? 'text-sky-300' : ''
                            }`}
                          >
                            <span>{col.label}</span>
                            {isActive ? (
                              fileIoSort.direction === 'asc' ? (
                                <ArrowUp className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                              ) : (
                                <ArrowDown className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                              )
                            ) : (
                              <ArrowUpDown className="h-3 w-3 text-slate-500 group-hover:text-slate-300 shrink-0" />
                            )}
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {sortedFileIoDeltas.map((f) => {
                    const readMs = f.readLatencyDeltaMs ?? 0;
                    const writeMs = f.writeLatencyDeltaMs ?? 0;
                    const readClass =
                      f.readLatencyDeltaMs === null
                        ? 'text-slate-400'
                        : readMs >= 50
                          ? 'text-rose-300'
                          : readMs >= 25
                            ? 'text-amber-300'
                            : 'text-slate-100';
                    const writeClass =
                      f.writeLatencyDeltaMs === null
                        ? 'text-slate-400'
                        : writeMs >= 40
                          ? 'text-rose-300'
                          : writeMs >= 20
                            ? 'text-amber-300'
                            : 'text-slate-100';
                    return (
                      <tr
                        key={`${f.databaseName}-${f.fileId}`}
                        className="hover:bg-[#111827]/45 transition-colors"
                      >
                        <td className="py-2.5 pr-2 font-medium text-slate-200">
                          {f.databaseName} · <span className="text-slate-400">{f.logicalName}</span>{' '}
                          <span className="text-[10px] font-mono text-sky-400">({f.volumeMountPoint})</span>
                        </td>
                        <td className="py-2.5 px-2 font-mono text-[11px] text-slate-300">{f.fileType}</td>
                        <td className={`py-2.5 px-2 font-mono tabular-nums font-semibold ${readClass}`}>
                          {formatMetricOrMissing(f.readLatencyDeltaMs, ' ms', 1)}
                        </td>
                        <td className={`py-2.5 px-2 font-mono tabular-nums font-semibold ${writeClass}`}>
                          {formatMetricOrMissing(f.writeLatencyDeltaMs, ' ms', 1)}
                        </td>
                        <td className="py-2.5 pl-2 font-mono tabular-nums text-slate-400">
                          {f.readsDelta} / {f.writesDelta}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Database className="h-4 w-4 text-sky-400" />
              Memória SQL Server, Memory Grants, TempDB e Logs
            </h3>
            {snapshot.databaseSpaces.length > 1 && (
              <div className="flex items-center gap-1.5 text-[11px]">
                <span className="text-slate-400">Ordenar:</span>
                {(
                  [
                    { key: 'logUsedPercent' as const, label: 'Log em uso' },
                    { key: 'databaseName' as const, label: 'Banco' },
                  ] as const
                ).map((opt) => {
                  const active = dbSpaceSort.key === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => onDbSpaceSort(opt.key)}
                      className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-sky-500/35 bg-sky-500/15 text-sky-200'
                          : 'border-slate-800 bg-[#090D17] text-slate-300 hover:text-white'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {active ? (
                        dbSpaceSort.direction === 'asc' ? (
                          <ArrowUp className="h-3 w-3 text-sky-300" />
                        ) : (
                          <ArrowDown className="h-3 w-3 text-sky-300" />
                        )
                      ) : (
                        <ArrowUpDown className="h-2.5 w-2.5 text-slate-500" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-lg border border-slate-800/80 bg-[#090D17] p-3">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Total / Max Server Memory
              </span>
              <div className="mt-1 text-sm font-mono tabular-nums font-bold text-slate-100">
                {formatMetricOrMissing(snapshot.sqlMemory.totalServerMemoryMb, ' MB')} /{' '}
                {formatMetricOrMissing(snapshot.sqlMemory.maxServerMemoryConfigMb, ' MB')}
              </div>
              {snapshot.sqlMemory.lockedPagesMemoryMb !== null &&
                snapshot.sqlMemory.lockedPagesMemoryMb !== undefined &&
                snapshot.sqlMemory.lockedPagesMemoryMb > 0 && (
                  <div className="mt-1 text-[11px] font-mono tabular-nums text-sky-300/90">
                    LPIM ativo: {(snapshot.sqlMemory.lockedPagesMemoryMb / 1024).toFixed(1).replace('.', ',')} GB em páginas bloqueadas
                  </div>
                )}
            </div>
            <div className="rounded-lg border border-slate-800/80 bg-[#090D17] p-3">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Memory Grants Pendentes
              </span>
              <div
                className={`mt-1 text-sm font-mono tabular-nums font-bold ${
                  (snapshot.sqlMemory.memoryGrantsPending ?? 0) >= 4
                    ? 'text-rose-300'
                    : (snapshot.sqlMemory.memoryGrantsPending ?? 0) >= 1
                      ? 'text-amber-300'
                      : 'text-slate-100'
                }`}
              >
                {formatMetricOrMissing(snapshot.sqlMemory.memoryGrantsPending)} pendentes (
                {formatMetricOrMissing(snapshot.sqlMemory.memoryGrantsActive)} ativos)
              </div>
            </div>
            <div className="rounded-lg border border-slate-800/80 bg-[#090D17] p-3">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Buffer Cache Hit Ratio
              </span>
              <div className="mt-1 text-sm font-mono tabular-nums font-bold text-slate-100">
                {snapshot.sqlMemory.bufferCacheHitRatioPercent !== null &&
                snapshot.sqlMemory.bufferCacheHitRatioPercent !== undefined
                  ? `${snapshot.sqlMemory.bufferCacheHitRatioPercent.toFixed(2)}%`
                  : snapshot.dataSourceMode === 'LIVE_COLLECTOR'
                    ? 'Aguardando coletor v2.6.13'
                    : 'Sem dados'}
              </div>
            </div>
          </div>

          {sortedDatabaseSpaces.length > 0 && (
            <div className="space-y-2 pt-1 max-h-[420px] overflow-y-auto pr-1">
              {sortedDatabaseSpaces.map((db) => {
                const pct = db.logUsedPercent;
                const pctColorClass =
                  pct === null || pct === undefined
                    ? 'text-slate-400'
                    : pct >= 85
                      ? 'text-rose-300'
                      : pct >= 70
                        ? 'text-amber-300'
                        : 'text-slate-100';

                return (
                  <div
                    key={db.databaseName}
                    className="rounded-lg border border-slate-800/80 bg-[#090D17] p-3 text-xs flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <strong className="text-slate-100">{db.databaseName}</strong>{' '}
                      <span className="text-slate-400 font-mono">({db.recoveryModel})</span>
                      {db.isTempdb && (
                        <span className="ml-1 font-mono tabular-nums text-sky-300">
                          Version Store: {db.tempdbVersionStoreMb ?? 0} MB · Internal:{' '}
                          {db.tempdbInternalObjectsMb ?? 0} MB
                          {db.tempdbUserObjectsMb !== null && db.tempdbUserObjectsMb !== undefined
                            ? ` · User: ${db.tempdbUserObjectsMb} MB`
                            : ''}
                        </span>
                      )}
                      {!db.isTempdb && db.isAutoShrinkOn === true && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-mono text-amber-300">
                          AUTO_SHRINK ON
                        </span>
                      )}
                      {!db.isTempdb && db.pageVerifyOption && (
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-mono ${
                            db.pageVerifyOption.toUpperCase() === 'CHECKSUM'
                              ? 'bg-[#111827] border-slate-700 text-slate-300'
                              : 'bg-amber-500/12 border-amber-500/30 text-amber-300'
                          }`}
                        >
                          PAGE_VERIFY: {db.pageVerifyOption}
                        </span>
                      )}
                    </div>
                    <div className="text-slate-300 font-mono tabular-nums">
                      Log em uso:{' '}
                      {pct === null || pct === undefined ? (
                        snapshot.dataSourceMode === 'LIVE_COLLECTOR' ? (
                          <span className="text-slate-400">Aguardando coletor v2.6.13</span>
                        ) : (
                          <strong className="text-amber-300">Sem dados</strong>
                        )
                      ) : (
                        <strong className={pctColorClass}>
                          {pct.toFixed(1)}%
                          {db.logUsedMb !== null && db.logTotalMb !== null
                            ? ` (${Math.round(db.logUsedMb).toLocaleString('pt-BR')} / ${Math.round(db.logTotalMb).toLocaleString('pt-BR')} MB)`
                            : ''}
                        </strong>
                      )}{' '}
                      · log_reuse_wait:{' '}
                      <code className="text-sky-300">{db.logReuseWaitDesc || 'NOTHING'}</code>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Consultas mais custosas e regressões por query_hash */}
      <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">
            Consultas Mais Custosas e Regressões no Intervalo (Agrupadas por query_hash)
          </h3>
          <div className="flex flex-wrap items-center gap-3">
            {costlyQuerySort.key !== null && (
              <button
                type="button"
                onClick={onResetCostlyQuerySort}
                className="text-[11px] text-sky-400 hover:text-sky-300 underline underline-offset-2 cursor-pointer"
              >
                Restaurar padrão
              </button>
            )}
            <span className="text-xs text-slate-400">
              Privacidade: textos SQL com parâmetros e CPF/CNPJ não são armazenados por padrão
            </span>
          </div>
        </div>

        {snapshot.costlyQueries.length === 0 ? (
          <p className="text-xs text-slate-400 py-3">
            Sem dados de consultas agrupadas por query_hash neste período.
          </p>
        ) : (
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto pr-1">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-[#0C111D] z-10">
                <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                  {COSTLY_QUERY_COLUMNS.map((col) => {
                    const isActive = costlyQuerySort.key === col.key;
                    const ariaSort = isActive
                      ? costlyQuerySort.direction === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : 'none';
                    return (
                      <th key={col.key} aria-sort={ariaSort} className={col.thClassName}>
                        <button
                          type="button"
                          onClick={() => onCostlyQuerySort(col.key)}
                          className={`group inline-flex items-center gap-1 font-semibold uppercase tracking-wider transition-colors hover:text-white select-none cursor-pointer ${
                            isActive ? 'text-sky-300' : ''
                          }`}
                        >
                          <span>{col.label}</span>
                          {isActive ? (
                            costlyQuerySort.direction === 'asc' ? (
                              <ArrowUp className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                            ) : (
                              <ArrowDown className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                            )
                          ) : (
                            <ArrowUpDown className="h-3 w-3 text-slate-500 group-hover:text-slate-300 shrink-0" />
                          )}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {sortedCostlyQueries.map((q) => (
                  <tr key={q.queryHash} className="hover:bg-[#111827]/45 transition-colors">
                    <td className="py-2.5 pr-3 font-mono font-semibold text-sky-300">
                      {q.queryHash}
                    </td>
                    <td className="py-2.5 px-3 text-slate-200">
                      {q.operationKind} ({q.databaseName})
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-300">
                      {q.executionCountDelta}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-mono tabular-nums font-bold ${
                        q.avgElapsedTimeMs >= 1000 ||
                        (q.regressionRatio !== null && q.regressionRatio >= 2.5)
                          ? 'text-rose-300'
                          : q.avgElapsedTimeMs >= 250 ||
                              (q.regressionRatio !== null && q.regressionRatio >= 1.5)
                            ? 'text-amber-300'
                            : 'text-slate-100'
                      }`}
                    >
                      {q.avgElapsedTimeMs.toLocaleString('pt-BR')} ms
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-400">
                      {q.baselineAvgElapsedTimeMs !== null
                        ? `${q.baselineAvgElapsedTimeMs} ms (${q.regressionRatio}x)`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-300">
                      {q.totalLogicalReadsDelta.toLocaleString('pt-BR')}
                    </td>
                    <td className="py-2.5 pl-3 font-mono text-slate-300">
                      {q.lastWaitTypeHint || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
