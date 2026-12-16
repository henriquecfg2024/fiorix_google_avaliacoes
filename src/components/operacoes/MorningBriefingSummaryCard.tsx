'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  RefreshCw,
  Sunrise,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatRamGb } from '@/lib/infra-briefing/engine';
import type {
  InfraBriefingDashboardSnapshot,
  InfraBriefingVolumeEvaluated,
  InfraOverallStatus,
  InfraServerStatus,
} from '@/lib/infra-briefing/types';

function pickLowestVolume(
  volumes: InfraBriefingVolumeEvaluated[],
): InfraBriefingVolumeEvaluated | null {
  const candidates = volumes.filter((v) => v.freePercent !== null || v.freeGb !== null);
  if (candidates.length === 0) return null;
  return [...candidates].sort((a, b) => (a.freePercent ?? 100) - (b.freePercent ?? 100))[0] ?? null;
}

function formatVolumeTooltip(vol: InfraBriefingVolumeEvaluated | null): string {
  if (!vol) return 'Disco: pendente';
  const drive = vol.mountPoint.replace(/\\+$/, '');
  const pct = vol.freePercent !== null ? `${Math.round(vol.freePercent)}%` : '--';
  return `Disco ${drive} ${pct} livre`;
}

function formatShortTimeBrt(iso: string | null | undefined): string {
  if (!iso) return 'Aguardando';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Aguardando';
  return `${new Date(ms).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  })} BRT`;
}

function getOverallStyle(status: InfraOverallStatus): {
  label: string;
  containerClass: string;
  badgeClass: string;
  Icon: React.ComponentType<{ className?: string }>;
} {
  switch (status) {
    case 'HEALTHY':
      return {
        label: 'Pronto para o Expediente',
        containerClass: 'border-emerald-500/25 bg-[#0B1020]/95',
        badgeClass: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
        Icon: CheckCircle2,
      };
    case 'ATTENTION':
      return {
        label: 'Atenção Preventiva',
        containerClass: 'border-amber-500/30 bg-amber-950/15',
        badgeClass: 'border-amber-500/35 bg-amber-500/15 text-amber-300',
        Icon: AlertTriangle,
      };
    case 'CRITICAL':
      return {
        label: 'Ação Imediata',
        containerClass: 'border-rose-500/35 bg-rose-950/20',
        badgeClass: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
        Icon: AlertOctagon,
      };
    default:
      return {
        label: 'Aguardando 1ª Coleta',
        containerClass: 'border-slate-700/70 bg-[#0B1020]/90',
        badgeClass: 'border-slate-600/50 bg-slate-800/70 text-slate-300',
        Icon: Clock,
      };
  }
}

function getServerDotStyle(status: InfraServerStatus): {
  label: string;
  dotClass: string;
  textClass: string;
} {
  switch (status) {
    case 'HEALTHY':
      return { label: 'Saudável', dotClass: 'bg-emerald-400', textClass: 'text-emerald-300' };
    case 'WARNING':
      return { label: 'Atenção', dotClass: 'bg-amber-400', textClass: 'text-amber-300' };
    case 'CRITICAL':
      return { label: 'Crítico', dotClass: 'bg-rose-400', textClass: 'text-rose-300' };
    case 'OFFLINE':
      return { label: 'Offline', dotClass: 'bg-rose-500', textClass: 'text-rose-300' };
    default:
      return { label: 'Sem dados', dotClass: 'bg-slate-500', textClass: 'text-slate-400' };
  }
}

export function MorningBriefingSummaryCard() {
  const [data, setData] = useState<InfraBriefingDashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const fetchLatest = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/operacoes/briefing-matinal', { cache: 'no-store' });
      if (!res.ok) return null;
      const json: InfraBriefingDashboardSnapshot = await res.json();
      setData(json);
      return json;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchLatest();
    return () => stopPolling();
  }, [fetchLatest, stopPolling]);

  const handleRefreshNow = async () => {
    if (refreshing) return;
    setRefreshing(true);
    stopPolling();
    try {
      const res = await fetch('/api/v1/operacoes/briefing-matinal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'refresh_now' }),
      });
      if (!res.ok) {
        toast.error('Falha ao solicitar atualização do Briefing Matinal');
        setRefreshing(false);
        return;
      }
      const next: InfraBriefingDashboardSnapshot = await res.json();
      setData(next);
      toast.info('Coleta solicitada aos 3 servidores', {
        description: 'Aguardando resposta do FIORIX Connector (SrvFiles)...',
      });

      const started = Date.now();
      pollTimerRef.current = setInterval(async () => {
        const updated = await fetchLatest();
        const elapsed = Date.now() - started;
        if (!updated?.pendingConnectorRefresh || elapsed >= 45_000) {
          stopPolling();
          setRefreshing(false);
          if (updated && !updated.pendingConnectorRefresh) {
            toast.success('Briefing Matinal atualizado com dados ao vivo');
          }
        }
      }, 5000);
    } catch {
      setRefreshing(false);
      toast.error('Erro de conexão ao atualizar Briefing Matinal');
    }
  };

  if (loading && !data) {
    return (
      <section className="rounded-2xl border border-white/10 bg-[#0B1020]/90 px-4 py-3.5 animate-pulse flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-white/10" />
          <div className="space-y-1.5">
            <div className="h-4 w-48 bg-white/10 rounded" />
            <div className="h-3 w-64 bg-white/5 rounded" />
          </div>
        </div>
        <div className="h-8 w-36 bg-white/10 rounded-xl hidden sm:block" />
      </section>
    );
  }

  if (!data) return null;

  const b = data.liveBriefing ?? data.selectedBriefing;
  const style = getOverallStyle(b.overallStatus);
  const HeroIcon = style.Icon;
  const isWaitingConnector = refreshing || data.pendingConnectorRefresh;

  const sqlLowestVol = pickLowestVolume(b.srvsql.volumes);
  const filesLowestVol = pickLowestVolume(b.srvfiles.volumes);
  const siplaniaLowestVol = pickLowestVolume(b.srvsiplania.volumes);

  const serverItems: Array<{
    key: string;
    name: string;
    status: InfraServerStatus;
    tooltip: string;
  }> = [
    {
      key: 'srvsql',
      name: 'SRVSQL',
      status: b.srvsql.status,
      tooltip: `${b.srvsql.host || '10.0.0.25'} · ${getServerDotStyle(b.srvsql.status).label} · CPU ${
        b.srvsql.cpuTotalPercent !== null ? `${Math.round(b.srvsql.cpuTotalPercent)}%` : '--'
      } · RAM livre ${b.srvsql.freeRamMb !== null ? formatRamGb(b.srvsql.freeRamMb) : '--'} · ${formatVolumeTooltip(
        sqlLowestVol,
      )}`,
    },
    {
      key: 'srvfiles',
      name: 'SRVFILES',
      status: b.srvfiles.status,
      tooltip: `${b.srvfiles.lanIp || '10.0.0.40'} · ${getServerDotStyle(b.srvfiles.status).label} · CPU ${
        b.srvfiles.cpuPercent !== null ? `${Math.round(b.srvfiles.cpuPercent)}%` : '--'
      } · RAM livre ${b.srvfiles.freeRamMb !== null ? formatRamGb(b.srvfiles.freeRamMb) : '--'} · ${formatVolumeTooltip(
        filesLowestVol,
      )}`,
    },
    {
      key: 'srvsiplania',
      name: b.srvsiplania.name || 'SRVSIPLANIA',
      status: b.srvsiplania.status,
      tooltip: `${b.srvsiplania.host || '10.0.0.6'} · ${getServerDotStyle(b.srvsiplania.status).label} · CPU ${
        b.srvsiplania.cpuPercent !== null ? `${Math.round(b.srvsiplania.cpuPercent)}%` : '--'
      } · RAM livre ${b.srvsiplania.freeRamMb !== null ? formatRamGb(b.srvsiplania.freeRamMb) : '--'} · ${formatVolumeTooltip(
        siplaniaLowestVol,
      )}`,
    },
  ];

  const showOtaPending = Boolean(
    data.connectorInstalledVersion &&
      data.latestReleaseVersion &&
      data.connectorInstalledVersion !== data.latestReleaseVersion,
  );

  return (
    <section
      className={`rounded-2xl border px-4 py-3 shadow-xl transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${style.containerClass}`}
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div className="h-9 w-9 rounded-xl border border-amber-400/25 bg-amber-500/10 text-amber-300 flex items-center justify-center shrink-0">
          <Sunrise className="h-4.5 w-4.5" />
        </div>
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-white tracking-tight">Briefing Matinal</h2>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${style.badgeClass}`}
            >
              <HeroIcon className="h-3 w-3" />
              {style.label}
            </span>
            {b.isOfficial0715 && (
              <span className="px-2 py-0.5 rounded-md border border-cyan-500/30 bg-cyan-500/10 text-cyan-300 text-[10px] font-mono font-semibold">
                07:15
              </span>
            )}
            <span className="text-[11px] font-mono text-slate-400">
              {formatShortTimeBrt(data.liveObservedAt)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {serverItems.map((srv) => {
              const dot = getServerDotStyle(srv.status);
              return (
                <Link
                  key={srv.key}
                  href={`/sistema/briefing-matinal#${srv.key}`}
                  title={srv.tooltip}
                  className="inline-flex items-center gap-1.5 text-slate-300 hover:text-white transition-colors"
                >
                  <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${dot.dotClass}`} />
                  <span className="font-mono text-[11px] font-semibold">{srv.name}</span>
                  {srv.status !== 'HEALTHY' && (
                    <span className={`text-[11px] font-medium ${dot.textClass}`}>({dot.label})</span>
                  )}
                </Link>
              );
            })}

            {b.preventiveActions.length > 0 && (
              <Link
                href="/sistema/briefing-matinal"
                className={`text-[11px] font-medium hover:underline ${
                  b.overallStatus === 'CRITICAL' ? 'text-rose-300' : 'text-amber-300'
                }`}
              >
                {b.preventiveActions.length}{' '}
                {b.preventiveActions.length === 1 ? 'alerta ativo' : 'alertas ativos'}
              </Link>
            )}

            {showOtaPending && (
              <span className="text-[11px] text-amber-300 font-medium">
                OTA {data.connectorInstalledVersion} → {data.latestReleaseVersion}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0 self-end lg:self-auto">
        <button
          type="button"
          onClick={handleRefreshNow}
          disabled={isWaitingConnector}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 hover:text-white border border-white/10 text-xs font-semibold transition-all disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isWaitingConnector ? 'animate-spin text-cyan-400' : 'text-slate-400'}`} />
          <span>{isWaitingConnector ? 'Coletando...' : 'Atualizar'}</span>
        </button>

        <Link
          href="/sistema/briefing-matinal"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/30 text-xs font-semibold transition-all"
        >
          <span>Abrir Briefing</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </section>
  );
}
