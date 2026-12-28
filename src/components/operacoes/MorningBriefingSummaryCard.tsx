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
  iconBoxClass: string;
  Icon: React.ComponentType<{ className?: string }>;
} {
  switch (status) {
    case 'HEALTHY':
      return {
        label: 'Pronto para o Expediente',
        containerClass: 'border-slate-800/90 border-l-2 border-l-emerald-500 bg-[#0C111D]',
        badgeClass: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300',
        iconBoxClass: 'border-slate-800 bg-[#090D17] text-slate-300',
        Icon: CheckCircle2,
      };
    case 'ATTENTION':
      return {
        label: 'Atenção Preventiva',
        containerClass: 'border-slate-800/90 border-l-2 border-l-amber-400 bg-amber-500/[0.05]',
        badgeClass: 'border-amber-500/35 bg-amber-500/12 text-amber-300',
        iconBoxClass: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
        Icon: AlertTriangle,
      };
    case 'CRITICAL':
      return {
        label: 'Ação Imediata',
        containerClass: 'border-slate-800/90 border-l-2 border-l-rose-500 bg-rose-500/[0.07]',
        badgeClass: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
        iconBoxClass: 'border-rose-500/35 bg-rose-500/12 text-rose-300',
        Icon: AlertOctagon,
      };
    default:
      return {
        label: 'Aguardando 1ª Coleta',
        containerClass: 'border-slate-800/90 border-l-2 border-l-slate-600 bg-[#0C111D]',
        badgeClass: 'border-slate-700 bg-slate-800/70 text-slate-300',
        iconBoxClass: 'border-slate-800 bg-[#090D17] text-slate-400',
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
        const elapsed = Date.now() - started;
        if (elapsed >= 45_000) {
          stopPolling();
          setRefreshing(false);
          return;
        }
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        const updated = await fetchLatest();
        if (updated && !updated.pendingConnectorRefresh) {
          stopPolling();
          setRefreshing(false);
          toast.success('Briefing Matinal atualizado com dados ao vivo');
        }
      }, 5000);
    } catch {
      setRefreshing(false);
      toast.error('Erro de conexão ao atualizar Briefing Matinal');
    }
  };

  if (loading && !data) {
    return (
      <section className="rounded-xl border border-slate-800/90 bg-[#0C111D] px-4 py-3.5 animate-pulse flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-slate-800/80" />
          <div className="space-y-1.5">
            <div className="h-4 w-48 bg-slate-800/80 rounded" />
            <div className="h-3 w-64 bg-slate-800/50 rounded" />
          </div>
        </div>
        <div className="h-8 w-36 bg-slate-800/80 rounded-lg hidden sm:block" />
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
      className={`rounded-xl border px-4 py-3.5 shadow-lg transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${style.containerClass}`}
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0">
        <div className={`h-9 w-9 rounded-lg border flex items-center justify-center shrink-0 ${style.iconBoxClass}`}>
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
              <span className="px-2 py-0.5 rounded-md border border-slate-700 bg-[#090D17] text-sky-300 text-[10px] font-mono font-semibold tabular-nums">
                07:15
              </span>
            )}
            <span className="text-[11px] font-mono tabular-nums text-slate-400">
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
              <span className="text-[11px] text-amber-300 font-medium font-mono">
                OTA {data.connectorInstalledVersion} → {data.latestReleaseVersion}
              </span>
            )}

            {data.siplaniaContingencyMode === 'WEBRI_ONLY' && (
              <Link
                href="/sistema/operacoes"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-amber-500/35 bg-amber-500/12 text-amber-300 text-[10px] font-semibold hover:bg-amber-500/20 transition-colors"
              >
                Contingência WebRI ativa
              </Link>
            )}

            {data.lv2OcrBackup?.situacao === 'ATRASADO' && (
              <Link
                href="/sistema/briefing-matinal#backup-lv2-dr"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-rose-500/40 bg-rose-500/15 text-rose-300 text-[10px] font-semibold hover:bg-rose-500/25 transition-colors"
              >
                Backup OCR LV2 atrasado (&gt;36h)
              </Link>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0 self-end lg:self-auto">
        <button
          type="button"
          onClick={handleRefreshNow}
          disabled={isWaitingConnector}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#090D17] hover:bg-[#111827] text-slate-200 hover:text-white border border-slate-800 hover:border-slate-700 text-xs font-semibold transition-all disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isWaitingConnector ? 'animate-spin text-sky-400' : 'text-slate-400'}`} />
          <span>{isWaitingConnector ? 'Coletando...' : 'Atualizar'}</span>
        </button>

        <Link
          href="/sistema/briefing-matinal"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border border-sky-500/30 text-xs font-semibold transition-all"
        >
          <span>Abrir Briefing</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </section>
  );
}
