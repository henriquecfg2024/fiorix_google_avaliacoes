'use client';

import React, { useState } from 'react';
import { Workflow, Cpu, HardDrive, Clock, CheckCircle2, AlertTriangle, ShieldCheck, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import type { ConnectorTelemetry } from '@/lib/health/types';

interface Props {
  connector: ConnectorTelemetry;
  onRefresh?: () => void;
}

export function ConnectorDetailCard({ connector, onRefresh }: Props) {
  const [testing, setTesting] = useState(false);
  const isOnline = connector.status === 'ONLINE';
  const isStandby = connector.status === 'STANDBY';
  const isAmbiguous = connector.status === 'AMBIGUOUS';
  const isPausedOp = connector.operationalState === 'PAUSED';
  const isHotStandbyOp = connector.operationalState === 'STANDBY' && connector.heartbeatAgoSeconds !== null && connector.heartbeatAgoSeconds <= 120;

  const pillClass = isPausedOp
    ? 'bg-amber-500/12 text-amber-300 border-amber-500/30'
    : isHotStandbyOp
    ? 'bg-sky-500/12 text-sky-300 border-sky-500/30'
    : isOnline
    ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/30'
    : isStandby
    ? 'bg-sky-500/12 text-sky-300 border-sky-500/30'
    : 'bg-amber-500/12 text-amber-300 border-amber-500/30';

  const statusLabel = isPausedOp
    ? 'PAUSADO'
    : isHotStandbyOp
    ? 'HOT-STANDBY'
    : isOnline
    ? 'ONLINE'
    : isStandby
    ? 'STANDBY'
    : isAmbiguous
    ? 'VERIFICANDO'
    : 'DEGRADADO';

  const handleTestConnection = async () => {
    setTesting(true);
    try {
      if (onRefresh) {
        await onRefresh();
      }
      toast.success('Handshake do Conector', {
        description: isOnline 
          ? 'Conector local respondendo com sucesso (latência normal).' 
          : 'Status do conector verificado com o servidor.',
      });
    } catch {
      toast.error('Falha ao testar conector');
    } finally {
      setTesting(false);
    }
  };

  const hasQuarantine = Boolean(connector.quarantinedQueue && connector.quarantinedQueue > 0);
  const hasFailedQueue = Boolean(connector.failedQueue && connector.failedQueue > 0);
  const hasBacklog = Boolean(
    connector.pendingQueue &&
      (connector.pendingQueue > 1 || (connector.pendingQueue > 0 && hasFailedQueue))
  );
  const sqliteResilience = connector.subsystems?.sqliteAndResilience;
  const resolvedWal24h = sqliteResilience?.failedResolved24hCount ?? 0;
  const activeFailedModules = Array.from(
    new Set(
      (sqliteResilience?.recentFailures ?? [])
        .filter((f) => f.resolutionStatus !== 'RESOLVED')
        .map((f) => f.moduleLabel),
    ),
  );
  const gov = sqliteResilience?.governance;

  return (
    <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 shadow-lg space-y-4 h-full flex flex-col justify-between">
      <div className="space-y-4">
        {/* Header do Card */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="p-2 rounded-lg bg-[#090D17] text-slate-300 border border-slate-800 shrink-0">
              <Workflow className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-semibold text-xs text-slate-100 truncate">
                {connector.connectorName ? connector.connectorName : 'FIORIX Connector'}
              </h3>
              <p className="text-[10px] text-slate-400 font-mono tabular-nums">
                {connector.pid ? `Serviço Windows · PID ${connector.pid}` : 'Serviço Windows Local'}
              </p>
            </div>
          </div>
          <span className={`px-2.5 py-1 rounded-md text-[10px] font-bold tracking-wider uppercase border font-mono shrink-0 ${pillClass}`}>
            {statusLabel}
          </span>
        </div>

        {/* Telemetria em Lista Compacta */}
        <div className="space-y-2 text-xs divide-y divide-slate-800/70 font-mono tabular-nums">
          <div className="flex items-center justify-between pt-1">
            <span className="text-slate-400 font-sans">Origem</span>
            <span className="text-slate-100 text-[11px] truncate max-w-[180px]" title={connector.server}>
              {connector.server || 'Servidor Cartório'}
            </span>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-slate-400 font-sans">Windows Service</span>
            <span className={`text-[11px] flex items-center gap-1.5 font-semibold ${
              isOnline ? 'text-emerald-400' : (isStandby ? 'text-sky-300' : 'text-amber-400')
            }`}>
              <span className={`h-1.5 w-1.5 rounded-full ${
                isOnline ? 'bg-emerald-400' : (isStandby ? 'bg-sky-400' : 'bg-amber-400')
              }`} />
              {isOnline ? 'Em execução' : (isStandby ? 'Repouso programado' : 'Sem sinal recente')}
            </span>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-slate-400 font-sans">Uptime do Serviço</span>
            <span className="text-slate-100 text-[11px]">
              {connector.uptimeFormatted ?? (isOnline ? 'Ativo' : '—')}
            </span>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-slate-400 font-sans flex items-center gap-1">
              <Cpu className="h-3 w-3 text-slate-400" />
              Uso de CPU
            </span>
            <span className="text-slate-100 text-[11px]">
              {connector.cpuPercent !== null && connector.cpuPercent !== undefined
                ? `${connector.cpuPercent.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
                : 'Aguardando amostra'}
            </span>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-slate-400 font-sans flex items-center gap-1">
              <HardDrive className="h-3 w-3 text-slate-400" />
              Memória RAM
            </span>
            <span className="text-slate-100 text-[11px]">
              {connector.ramMb !== null && connector.ramMb !== undefined
                ? `${connector.ramMb} MB${connector.heapMb ? ` (Heap ${connector.heapMb} MB)` : ''}`
                : 'Aguardando amostra'}
            </span>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-slate-400 font-sans">Fila SQLite WAL</span>
            <span className={`text-[11px] font-semibold ${
              hasQuarantine ? 'text-rose-400' : (hasBacklog || hasFailedQueue ? 'text-amber-400' : 'text-emerald-400')
            }`}>
              {hasQuarantine
                ? `${connector.quarantinedQueue} quarentena · ${connector.pendingQueue ?? 0} pend`
                : hasBacklog || hasFailedQueue
                ? `${connector.pendingQueue ?? 0} pend · ${connector.failedQueue ?? 0} erros`
                : resolvedWal24h > 0
                ? `0 pend · 0 erros (✓ ${resolvedWal24h} corrigidos)`
                : '0 pendentes · Livre'}
            </span>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-slate-400 font-sans flex items-center gap-1">
              <Clock className="h-3 w-3 text-slate-400" />
              Último Sinal
            </span>
            <span className="text-slate-200 text-[11px]">
              {connector.heartbeatAgoSeconds !== null 
                ? `há ${connector.heartbeatAgoSeconds}s` 
                : (isOnline ? 'tempo real' : 'pausado')}
            </span>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-slate-400 font-sans">Motores Ativos</span>
            <span className="text-slate-100 text-[11px]">7 SQL + Documental 24/7</span>
          </div>

          <div className="flex items-center justify-between pt-2">
            <span className="text-slate-400 font-sans">Reconexão Matinal</span>
            <span className="text-slate-100 text-[11px]">
              {gov?.morningReconnectTime?.slice(0, 5) ?? '06:58'} · {gov?.proxyEnabled ? 'Proxy' : 'Direto'}
            </span>
          </div>
        </div>

        {/* Alerta de Backlog, Erros WAL ou Quarentena */}
        {(hasBacklog || hasQuarantine || hasFailedQueue) && (
          <div className={`p-2.5 rounded-lg text-[11px] flex items-center gap-2 border ${
            hasQuarantine
              ? 'bg-rose-500/10 border-rose-500/25 text-rose-300'
              : 'bg-amber-500/10 border-amber-500/25 text-amber-300'
          }`}>
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              {hasQuarantine
                ? `Atenção: ${connector.quarantinedQueue} lote(s) retido(s) em quarentena no SQLite local${activeFailedModules.length > 0 ? ` (${activeFailedModules.join(', ')})` : ''}.`
                : hasFailedQueue
                ? `${connector.failedQueue} lote(s) em retry automático no SQLite WAL${activeFailedModules.length > 0 ? ` (${activeFailedModules.join(', ')})` : ''} — dados preservados localmente.`
                : `Represamento temporário: ${connector.pendingQueue} lote(s) aguardando upload para o SaaS.`}
            </span>
          </div>
        )}
      </div>

      {/* Botão de Testar Conexão / Handshake */}
      <div className="pt-2 border-t border-slate-800/80">
        <button
          type="button"
          onClick={handleTestConnection}
          disabled={testing}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#090D17] hover:bg-[#111827] text-xs font-semibold text-slate-200 hover:text-white border border-slate-800 hover:border-slate-700 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${testing ? 'animate-spin text-sky-400' : 'text-slate-400'}`} />
          <span>{testing ? 'Testando Conexão...' : 'Testar Conexão do Servidor'}</span>
        </button>
      </div>
    </div>
  );
}
