'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  Database,
  HardDrive,
  Info,
  Network,
  RefreshCw,
  Server,
  ShieldCheck,
  Sunrise,
} from 'lucide-react';
import { toast } from 'sonner';
import { DataFreshness, StatusBadge } from '@/components/ui/fiorix-kit';
import {
  formatBriefingPlainTextSummary,
  formatDurationCompact,
  formatRamGb,
} from '@/lib/infra-briefing/engine';
import type {
  InfraBriefingDashboardSnapshot,
  InfraBriefingServiceRaw,
  InfraBriefingVolumeEvaluated,
  InfraOverallStatus,
  InfraServerStatus,
} from '@/lib/infra-briefing/types';

interface BriefingMatinalClientProps {
  initialData: InfraBriefingDashboardSnapshot;
  userName: string;
  userRole: string;
}

const OVERALL_META: Record<
  InfraOverallStatus,
  { label: string; border: string; badge: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  HEALTHY: {
    label: 'Pronto para o Expediente',
    border: 'border-slate-800/90 border-l-2 border-l-emerald-500 bg-[#0C111D]',
    badge: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300',
    Icon: CheckCircle2,
  },
  ATTENTION: {
    label: 'Atenção Preventiva',
    border: 'border-slate-800/90 border-l-2 border-l-amber-400 bg-amber-500/[0.05]',
    badge: 'border-amber-500/35 bg-amber-500/12 text-amber-300',
    Icon: AlertTriangle,
  },
  CRITICAL: {
    label: 'Ação Imediata Necessária',
    border: 'border-slate-800/90 border-l-2 border-l-rose-500 bg-rose-500/[0.07]',
    badge: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
    Icon: AlertOctagon,
  },
  AWAITING_TELEMETRY: {
    label: 'Aguardando 1ª Coleta',
    border: 'border-slate-800/90 border-l-2 border-l-slate-600 bg-[#0C111D]',
    badge: 'border-slate-700 bg-slate-800/80 text-slate-300',
    Icon: Clock,
  },
};

const SERVER_BADGE: Record<InfraServerStatus, { label: string; className: string }> = {
  HEALTHY: { label: 'Saudável', className: 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300' },
  WARNING: { label: 'Atenção', className: 'border-amber-500/35 bg-amber-500/12 text-amber-300' },
  CRITICAL: { label: 'Crítico', className: 'border-rose-500/40 bg-rose-500/15 text-rose-300' },
  OFFLINE: { label: 'Offline', className: 'border-rose-500/45 bg-rose-500/20 text-rose-200' },
  NO_DATA: { label: 'Sem dados', className: 'border-slate-700 bg-slate-800/80 text-slate-400' },
};

const SERVER_CHIP_TONE: Record<InfraServerStatus, { label: string; dot: string; text: string }> = {
  HEALTHY: { label: 'Saudável', dot: 'bg-emerald-400', text: 'text-emerald-300' },
  WARNING: { label: 'Atenção', dot: 'bg-amber-400', text: 'text-amber-300' },
  CRITICAL: { label: 'Crítico', dot: 'bg-rose-400', text: 'text-rose-300' },
  OFFLINE: { label: 'Offline', dot: 'bg-rose-500', text: 'text-rose-300' },
  NO_DATA: { label: 'Sem dados', dot: 'bg-slate-500', text: 'text-slate-400' },
};

const SERVER_CARD_ACCENT: Record<InfraServerStatus, string> = {
  HEALTHY: 'border-t-2 border-t-emerald-500/80',
  WARNING: 'border-t-2 border-t-amber-400',
  CRITICAL: 'border-t-2 border-t-rose-500',
  OFFLINE: 'border-t-2 border-t-rose-500',
  NO_DATA: 'border-t-2 border-t-slate-600',
};

function formatBrtDateTime(iso: string | null | undefined): string {
  if (!iso) return 'Sem amostras';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return `${new Date(ms).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'America/Sao_Paulo',
  })} BRT`;
}

function formatBrtTime(iso: string | null | undefined): string {
  if (!iso) return 'Sem amostras';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return `${new Date(ms).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  })} BRT`;
}

function formatDateBr(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function formatDateShortBr(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}`;
}

function ServerStatusBadge({ status }: { status: InfraServerStatus }) {
  const cfg = SERVER_BADGE[status] ?? SERVER_BADGE.NO_DATA;
  return <StatusBadge status={status} label={cfg.label} className="shrink-0" />;
}

function MetricTile({
  label,
  value,
  subValue,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  subValue?: string | null;
  tone?: 'neutral' | 'ok' | 'warn' | 'crit';
}) {
  const boxClass =
    tone === 'crit'
      ? 'border-rose-500/40 bg-rose-500/[0.08]'
      : tone === 'warn'
      ? 'border-amber-500/35 bg-amber-500/[0.06]'
      : 'border-slate-800/80 bg-[#090D17]';

  const valueClass =
    tone === 'crit'
      ? 'text-rose-300'
      : tone === 'warn'
      ? 'text-amber-300'
      : tone === 'ok'
      ? 'text-slate-100'
      : 'text-slate-200';

  const dotClass =
    tone === 'crit'
      ? 'bg-rose-500'
      : tone === 'warn'
      ? 'bg-amber-400'
      : tone === 'ok'
      ? 'bg-emerald-400'
      : null;

  return (
    <div className={`rounded-lg border p-3 space-y-1 min-w-0 ${boxClass}`}>
      <div className="flex items-center justify-between gap-1.5">
        <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold truncate" title={label}>
          {label}
        </span>
        {dotClass && <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${dotClass}`} />}
      </div>
      <div className={`text-sm font-bold font-mono tabular-nums truncate ${valueClass}`} title={value}>
        {value}
      </div>
      {subValue && (
        <div className="text-[11px] text-slate-400 font-mono tabular-nums truncate" title={subValue}>
          {subValue}
        </div>
      )}
    </div>
  );
}

function sanitizeClientWmiErrorText(raw: string): string {
  const cleaned = raw
    .replace(/Command failed:\s*powershell\.exe[\s\S]*$/gi, '')
    .replace(/-EncodedCommand\s+[A-Za-z0-9+/=]+/gi, '')
    .trim();
  return cleaned || 'WinRM/WMI bloqueado pelo firewall em 10.0.0.6';
}

function RamProgressBar({
  usedPercent,
  freeMb,
  totalMb,
  variant = 'default',
  footerRight,
}: {
  usedPercent: number | null;
  freeMb: number | null;
  totalMb: number | null;
  variant?: 'default' | 'sql_server';
  footerRight?: string;
}) {
  const pct = usedPercent !== null ? Math.max(0, Math.min(100, usedPercent)) : null;
  const ramSeverity =
    variant === 'sql_server'
      ? freeMb === null
        ? 'neutral'
        : freeMb < 2560
        ? 'crit'
        : freeMb < 4608
        ? 'warn'
        : 'ok'
      : pct === null
      ? 'neutral'
      : pct >= 90
      ? 'crit'
      : pct >= 82
      ? 'warn'
      : 'ok';

  const barColor =
    ramSeverity === 'crit'
      ? 'bg-rose-500'
      : ramSeverity === 'warn'
      ? 'bg-amber-400'
      : ramSeverity === 'ok'
      ? 'bg-sky-400/85'
      : 'bg-slate-600';

  const boxClass =
    ramSeverity === 'crit'
      ? 'border-rose-500/40 bg-rose-500/[0.08]'
      : ramSeverity === 'warn'
      ? 'border-amber-500/35 bg-amber-500/[0.06]'
      : 'border-slate-800/80 bg-[#090D17]';

  return (
    <div className={`rounded-lg border p-3 space-y-1.5 ${boxClass}`}>
      <div className="flex items-center justify-between text-xs gap-2">
        <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Memória RAM</span>
        <span className="font-mono tabular-nums text-slate-100 font-semibold">
          {freeMb !== null && totalMb !== null
            ? `${formatRamGb(freeMb)} livres / ${formatRamGb(totalMb)}`
            : 'Sem dados'}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
        <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct ?? 0}%` }} />
      </div>
      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 font-mono tabular-nums">
        <span className="whitespace-nowrap">Uso atual: {pct !== null ? `${pct.toLocaleString('pt-BR')}%` : '--'}</span>
        <span className="truncate text-right" title={footerRight}>
          {footerRight ?? (variant === 'sql_server' ? 'Meta SO >= 4,5 GB' : 'Meta: < 85%')}
        </span>
      </div>
    </div>
  );
}

function VolumeBarsBlock({ volumes }: { volumes: InfraBriefingVolumeEvaluated[] }) {
  if (volumes.length === 0) {
    return (
      <div className="rounded-lg border border-slate-800/70 bg-[#090D17] p-3 text-xs text-slate-400">
        Nenhum volume reportado nesta amostra.
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
        Discos &amp; Volumes
      </div>
      {volumes.map((v) => {
        const freePct = v.freePercent !== null ? Math.max(0, Math.min(100, v.freePercent)) : null;
        const usedPct = freePct !== null ? Math.max(0, Math.min(100, 100 - freePct)) : 0;
        const barColor =
          v.status === 'CRITICAL'
            ? 'bg-rose-500'
            : v.status === 'WARNING'
            ? 'bg-amber-400'
            : v.status === 'HEALTHY'
            ? 'bg-sky-400/85'
            : 'bg-slate-600';

        const boxClass =
          v.status === 'CRITICAL'
            ? 'border-rose-500/40 bg-rose-500/[0.08]'
            : v.status === 'WARNING'
            ? 'border-amber-500/35 bg-amber-500/[0.06]'
            : 'border-slate-800/80 bg-[#090D17]';

        return (
          <div key={v.mountPoint} className={`rounded-lg border p-2.5 space-y-1 ${boxClass}`}>
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="font-mono font-semibold text-slate-100 truncate">
                {v.mountPoint}
                {v.label ? <span className="text-slate-400 font-sans font-normal"> · {v.label}</span> : ''}
              </span>
              <span className="font-mono tabular-nums text-slate-200 shrink-0">
                {v.freeGb !== null ? `${v.freeGb.toLocaleString('pt-BR')} GB livres` : '--'}
                {freePct !== null ? ` (${freePct.toLocaleString('pt-BR')}%)` : ''}
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div className={`h-full rounded-full ${barColor}`} style={{ width: `${usedPct}%` }} />
            </div>
            <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono tabular-nums">
              <span>Capacidade: {v.totalGb !== null ? `${v.totalGb.toLocaleString('pt-BR')} GB` : '--'}</span>
              {v.deltaFreeGbVsPrev !== null && (
                <span className={v.deltaFreeGbVsPrev < -5 ? 'text-amber-300' : 'text-slate-400'}>
                  {v.deltaFreeGbVsPrev >= 0 ? '+' : ''}
                  {v.deltaFreeGbVsPrev.toLocaleString('pt-BR')} GB vs. ontem
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ServicesPills({ services }: { services: InfraBriefingServiceRaw[] }) {
  const [expanded, setExpanded] = useState(false);
  if (services.length === 0) return null;

  const stopped = services.filter((s) => s.state !== 'RUNNING');
  const runningCount = services.length - stopped.length;
  const isCollapsible = services.length > 6;
  const ordered = [...stopped, ...services.filter((s) => s.state === 'RUNNING')];

  return (
    <div className="rounded-lg border border-slate-800/80 bg-[#090D17] p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold truncate">
            Serviços Windows
          </span>
          <span
            className={`px-1.5 py-0.5 rounded border text-[10px] font-mono tabular-nums font-semibold ${
              stopped.length === 0
                ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300'
                : 'border-amber-500/35 bg-amber-500/12 text-amber-300'
            }`}
          >
            {runningCount}/{services.length} ON
          </span>
        </div>

        {isCollapsible && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="text-[11px] font-medium text-sky-400 hover:text-sky-300 cursor-pointer shrink-0"
          >
            {expanded ? 'Recolher' : `Ver todos (${services.length})`}
          </button>
        )}
      </div>

      {!isCollapsible || expanded ? (
        <div className="flex flex-wrap gap-1.5">
          {ordered.map((s) => (
            <span
              key={s.serviceName}
              title={`${s.displayName} (${s.startMode})`}
              className={`px-2 py-0.5 rounded-md border text-[10px] font-mono ${
                s.state === 'RUNNING'
                  ? 'border-slate-800 bg-[#111827]/70 text-slate-300'
                  : 'border-amber-500/35 bg-amber-500/12 text-amber-300'
              }`}
            >
              <span
                className={`inline-block h-1.5 w-1.5 rounded-full mr-1.5 ${
                  s.state === 'RUNNING' ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              {s.serviceName}: {s.state === 'RUNNING' ? 'ON' : 'OFF'}
            </span>
          ))}
        </div>
      ) : stopped.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-amber-300 mr-1">Parado(s):</span>
          {stopped.map((s) => (
            <span
              key={s.serviceName}
              title={`${s.displayName} (${s.startMode})`}
              className="px-2 py-0.5 rounded-md border border-amber-500/35 bg-amber-500/12 text-amber-300 text-[10px] font-mono"
            >
              <span className="inline-block h-1.5 w-1.5 rounded-full mr-1.5 bg-amber-400" />
              {s.serviceName}: OFF
            </span>
          ))}
        </div>
      ) : (
        <div className="text-[11px] text-slate-400 font-mono">
          Todos os {services.length} serviços em execução normal.
        </div>
      )}
    </div>
  );
}

export function BriefingMatinalClient({
  initialData,
  userRole,
}: BriefingMatinalClientProps) {
  const [data, setData] = useState<InfraBriefingDashboardSnapshot>(initialData);
  const [loadingDate, setLoadingDate] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [checkFilter, setCheckFilter] = useState<'ALL' | 'ALERTS' | 'SRVSQL' | 'SRVFILES' | 'SRVSIPLANIA'>('ALL');
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const roleUpper = String(userRole).toUpperCase();
  const isMaster = roleUpper === 'MASTER';
  const canRefresh = ['MASTER', 'ADMIN', 'SUBSTITUTO'].includes(roleUpper);
  const canAccessOperacoes = ['MASTER', 'ADMIN'].includes(roleUpper);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => stopPolling(), [stopPolling]);

  const loadDateBriefing = useCallback(async (dateStr: string) => {
    setLoadingDate(true);
    try {
      const res = await fetch(`/api/v1/operacoes/briefing-matinal?date=${encodeURIComponent(dateStr)}`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        toast.error('Não foi possível carregar o briefing da data selecionada.');
        return;
      }
      const next: InfraBriefingDashboardSnapshot = await res.json();
      setData(next);
    } catch {
      toast.error('Erro de conexão ao consultar histórico do Briefing Matinal.');
    } finally {
      setLoadingDate(false);
    }
  }, []);

  const handleRefreshNow = async () => {
    if (!canRefresh || refreshing) return;
    setRefreshing(true);
    stopPolling();
    try {
      const res = await fetch('/api/v1/operacoes/briefing-matinal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'refresh_now' }),
      });
      if (!res.ok) {
        toast.error('Falha ao solicitar nova coleta aos servidores.');
        setRefreshing(false);
        return;
      }
      const next: InfraBriefingDashboardSnapshot = await res.json();
      setData(next);
      toast.info('Coleta imediata enviada ao FIORIX Connector', {
        description: 'Sondando SRVSQL, SRVFILES e SRVSIPLANIA (até 45s)...',
      });

      const started = Date.now();
      pollTimerRef.current = setInterval(async () => {
        if (Date.now() - started >= 45_000) {
          stopPolling();
          setRefreshing(false);
          return;
        }
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        try {
          const pollRes = await fetch('/api/v1/operacoes/briefing-matinal', { cache: 'no-store' });
          if (pollRes.ok) {
            const polled: InfraBriefingDashboardSnapshot = await pollRes.json();
            setData(polled);
            if (!polled.pendingConnectorRefresh) {
              stopPolling();
              setRefreshing(false);
              toast.success('Briefing Matinal atualizado com telemetria ao vivo.');
            }
          }
        } catch {
          if (Date.now() - started >= 45_000) {
            stopPolling();
            setRefreshing(false);
          }
        }
      }, 5000);
    } catch {
      setRefreshing(false);
      toast.error('Erro ao disparar atualização do Briefing Matinal.');
    }
  };

  const handleCopySummary = async () => {
    try {
      const text = formatBriefingPlainTextSummary(data.selectedBriefing);
      await navigator.clipboard.writeText(text);
      toast.success('Resumo copiado para a área de transferência', {
        description: 'Pronto para colar no WhatsApp ou e-mail interno.',
      });
    } catch {
      toast.error('Não foi possível copiar o resumo automaticamente.');
    }
  };

  const b = data.selectedBriefing;
  const hero = OVERALL_META[b.overallStatus] ?? OVERALL_META.AWAITING_TELEMETRY;
  const HeroIcon = hero.Icon;
  const isWaitingConnector = refreshing || data.pendingConnectorRefresh;

  const evaluatedChecks = b.checks.filter((c) => c.status !== 'NO_DATA');
  const okChecksCount = evaluatedChecks.filter((c) => c.status === 'OK').length;
  const alertChecksCount = evaluatedChecks.filter((c) => c.status === 'WARNING' || c.status === 'CRITICAL').length;
  const healthyServersCount = [b.srvsql.status, b.srvfiles.status, b.srvsiplania.status].filter(
    (s) => s === 'HEALTHY',
  ).length;

  const heroSubtitle =
    b.overallStatus === 'HEALTHY'
      ? `${healthyServersCount}/3 servidores estáveis`
      : b.overallStatus === 'ATTENTION'
      ? `${b.preventiveActions.length} ${
          b.preventiveActions.length === 1 ? 'ponto preventivo de atenção' : 'pontos preventivos de atenção'
        }`
      : b.overallStatus === 'CRITICAL'
      ? b.executiveHeadline.replace(/^Ação Imediata:\s*/i, '')
      : 'Aguardando 1ª coleta do Connector';

  const heroServers = [
    { anchor: 'srvsql', name: 'SRVSQL', status: b.srvsql.status },
    { anchor: 'srvfiles', name: 'SRVFILES', status: b.srvfiles.status },
    { anchor: 'srvsiplania', name: 'SRVSIPLANIA', status: b.srvsiplania.status },
  ];

  const filteredChecks = b.checks.filter((chk) => {
    if (checkFilter === 'ALL') return true;
    if (checkFilter === 'ALERTS') return chk.status === 'WARNING' || chk.status === 'CRITICAL';
    return chk.server === checkFilter;
  });

  return (
    <div className="min-h-screen bg-[#060911] text-[#F1F5F9] pb-16 font-sans">
      <main className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {/* TRILHA & CABEÇALHO */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-mono">
              {canAccessOperacoes ? (
                <Link href="/sistema/operacoes" className="text-slate-400 hover:text-white transition-colors">
                  SISTEMA &amp; TECNOLOGIA
                </Link>
              ) : (
                <span className="text-slate-400">SISTEMA &amp; TECNOLOGIA</span>
              )}
              <span className="text-slate-600">/</span>
              <span className="text-sky-400 font-bold tracking-wider">BRIEFING MATINAL</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Sunrise className="h-6 w-6 text-slate-300" />
              <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                Briefing Matinal da Infraestrutura
              </h1>
            </div>
            <p className="text-xs text-slate-400">
              Consolidado às 07:15 BRT · SRVSQL · SRVFILES · SRVSIPLANIA
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <DataFreshness
              value={b.observedAt || b.generatedAt}
              onRefresh={canRefresh ? () => void handleRefreshNow() : undefined}
              refreshing={isWaitingConnector}
            />
            {data.history.length > 0 && (
              <div className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#0C111D] px-3 py-1.5 text-xs">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                <label htmlFor="briefing-history-select" className="text-slate-400">
                  Histórico:
                </label>
                <select
                  id="briefing-history-select"
                  value={b.briefingDate}
                  disabled={loadingDate}
                  onChange={(e) => void loadDateBriefing(e.target.value)}
                  className="bg-transparent text-white font-mono tabular-nums focus:outline-none cursor-pointer"
                >
                  {!data.history.some((h) => h.briefingDate === b.briefingDate) && (
                    <option value={b.briefingDate} className="bg-[#0C111D]">
                      {formatDateBr(b.briefingDate)} (Atual)
                    </option>
                  )}
                  {data.history.map((h) => (
                    <option key={h.briefingDate} value={h.briefingDate} className="bg-[#0C111D]">
                      {formatDateBr(h.briefingDate)} {h.isOfficial0715 ? '· 07:15' : '· Manual'}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-800 bg-[#0C111D] hover:bg-[#111827] hover:border-slate-700 text-xs font-semibold text-slate-200 hover:text-white transition-all cursor-pointer"
            >
              <Copy className="h-3.5 w-3.5 text-slate-400" />
              <span>Copiar Resumo</span>
            </button>

            {canRefresh && (
              <button
                type="button"
                onClick={handleRefreshNow}
                disabled={isWaitingConnector}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-sky-500/35 bg-sky-500/15 hover:bg-sky-500/25 text-xs font-semibold text-sky-200 transition-all disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isWaitingConnector ? 'animate-spin' : ''}`} />
                <span>{isWaitingConnector ? 'Coletando...' : 'Atualizar Agora'}</span>
              </button>
            )}
          </div>
        </div>

        {/* HERO SEMÁFORO EXECUTIVO */}
        <section className={`rounded-xl border p-4 sm:px-5 sm:py-4 shadow-lg space-y-3 ${hero.border}`}>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className={`h-10 w-10 rounded-lg border flex items-center justify-center shrink-0 ${hero.badge}`}>
                <HeroIcon className="h-5 w-5" />
              </div>
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base sm:text-lg font-bold text-white leading-tight">{hero.label}</h2>
                  {b.isOfficial0715 && (
                    <span className="px-2 py-0.5 rounded-md border border-slate-700 bg-[#090D17] text-sky-300 text-[11px] font-mono tabular-nums font-semibold">
                      07:15
                    </span>
                  )}
                  {evaluatedChecks.length > 0 && (
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-mono tabular-nums font-semibold ${
                        alertChecksCount === 0
                          ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300'
                          : b.overallStatus === 'CRITICAL'
                          ? 'border-rose-500/35 bg-rose-500/15 text-rose-300'
                          : 'border-amber-500/30 bg-amber-500/12 text-amber-300'
                      }`}
                    >
                      {alertChecksCount === 0
                        ? `${okChecksCount}/${evaluatedChecks.length} OK`
                        : `${okChecksCount}/${evaluatedChecks.length} OK · ${alertChecksCount} ${
                            alertChecksCount === 1 ? 'alerta' : 'alertas'
                          }`}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400">{heroSubtitle}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div className="flex flex-wrap items-center gap-1.5">
                {heroServers.map((srv) => {
                  const tone = SERVER_CHIP_TONE[srv.status] ?? SERVER_CHIP_TONE.NO_DATA;
                  return (
                    <a
                      key={srv.anchor}
                      href={`#${srv.anchor}`}
                      title={`${srv.name}: ${tone.label}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-slate-700 px-2.5 py-1 text-[11px] font-mono text-slate-200 transition-colors"
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
                      <span>{srv.name}</span>
                    </a>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-400">
                <span title={formatBrtDateTime(b.observedAt)}>{formatBrtTime(b.observedAt)}</span>
                {b.comparedWithDate && (
                  <>
                    <span className="text-slate-600">·</span>
                    <span title={`Comparado com ${formatDateBr(b.comparedWithDate)}`}>
                      vs. {formatDateShortBr(b.comparedWithDate)}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {b.preventiveActions.length > 0 && (
            <div
              className={`w-full rounded-lg border p-3.5 space-y-1.5 ${
                b.overallStatus === 'CRITICAL'
                  ? 'border-rose-500/30 bg-rose-950/20'
                  : 'border-amber-500/25 bg-amber-950/15'
              }`}
            >
              <div
                className={`text-xs font-bold flex items-center gap-1.5 ${
                  b.overallStatus === 'CRITICAL' ? 'text-rose-300' : 'text-amber-300'
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>{b.overallStatus === 'CRITICAL' ? 'Ação Imediata' : 'Pontos de Atenção'}</span>
              </div>
              <ul className="space-y-1.5 text-xs text-slate-200 leading-relaxed">
                {b.preventiveActions.map((act, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span
                      className={`mt-1.5 h-1.5 w-1.5 rounded-full shrink-0 ${
                        b.overallStatus === 'CRITICAL' ? 'bg-rose-400' : 'bg-amber-400'
                      }`}
                    />
                    <span>{act}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* GRID DOS 3 SERVIDORES */}
        <section className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          {/* CARD 1: SRVSQL */}
          <article id="srvsql" className={`scroll-mt-6 rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 shadow-lg flex flex-col justify-between space-y-4 ${SERVER_CARD_ACCENT[b.srvsql.status]}`}>
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <Database className="h-4.5 w-4.5 text-slate-300 shrink-0" />
                    <h2 className="text-base font-bold text-white">SRVSQL</h2>
                    <span className="text-xs font-mono text-slate-400">({b.srvsql.host})</span>
                  </div>
                  <p className="text-xs text-slate-400 truncate" title="SQL Server 2012 SP4 (WEBRI) · IIS WebRI">
                    SQL Server 2012 SP4 (WEBRI) · IIS WebRI
                  </p>
                </div>
                <ServerStatusBadge status={b.srvsql.status} />
              </div>

              <div className="text-[11px] text-slate-300 rounded-lg border border-slate-800/70 bg-[#090D17] px-3 py-2 font-mono tabular-nums truncate" title={b.srvsql.headline}>
                {b.srvsql.headline}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <MetricTile
                  label="SQL / Latência"
                  value={b.srvsql.sqlReachable ? `${b.srvsql.sqlLatencyMs ?? 0} ms` : b.srvsql.sqlReachable === false ? 'Offline' : 'Sem dados'}
                  tone={b.srvsql.sqlReachable ? 'ok' : b.srvsql.sqlReachable === false ? 'crit' : 'neutral'}
                  subValue={`Online · Sessões: ${b.srvsql.userSessionsCount ?? '--'}`}
                />
                <MetricTile
                  label="CPU Total / SQL"
                  value={b.srvsql.cpuTotalPercent !== null ? `${b.srvsql.cpuTotalPercent}%` : 'Sem dados'}
                  tone={
                    b.srvsql.cpuTotalPercent === null
                      ? 'neutral'
                      : b.srvsql.cpuTotalPercent >= 85
                      ? 'crit'
                      : b.srvsql.cpuTotalPercent >= 65
                      ? 'warn'
                      : 'ok'
                  }
                  subValue={`SQL: ${b.srvsql.sqlCpuPercent ?? '--'}% · ${b.srvsql.vcpuCount ?? '--'} vCPUs`}
                />
                <MetricTile
                  label="PLE (Cache RAM)"
                  value={b.srvsql.pleSeconds !== null ? `${b.srvsql.pleSeconds.toLocaleString('pt-BR')} s` : 'Sem dados'}
                  tone={
                    b.srvsql.pleSeconds === null
                      ? 'neutral'
                      : b.srvsql.pleSeconds < 300
                      ? 'crit'
                      : b.srvsql.pleSeconds < 600
                      ? 'warn'
                      : 'ok'
                  }
                  subValue={
                    b.srvsql.pleDeltaVsPrev !== null
                      ? `${b.srvsql.pleDeltaVsPrev >= 0 ? '+' : ''}${b.srvsql.pleDeltaVsPrev} s vs. ontem`
                      : `Hit Ratio: ${b.srvsql.bufferCacheHitRatioPercent ?? '--'}%`
                  }
                />
                {(() => {
                  const longList = b.srvsql.longRunningQueries ?? [];
                  const topLong = longList[0] ?? null;
                  const hasLongCritical = longList.some((q) => q.severity === 'CRITICAL');
                  const hasLongWarning =
                    longList.length > 0
                      ? longList.some((q) => q.severity === 'WARNING')
                      : (b.srvsql.zombieQueriesCount ?? 0) > 0;
                  const tileTone =
                    (b.srvsql.blockedRequestsCount ?? 0) > 0 || hasLongCritical
                      ? 'crit'
                      : hasLongWarning
                      ? 'warn'
                      : b.srvsql.sqlReachable
                      ? 'ok'
                      : 'neutral';
                  const tileSub = topLong
                    ? `Estação: ${topLong.hostName || 'SRVSQL'} · ${topLong.elapsedLabel}`
                    : `Memory Grants pend.: ${b.srvsql.memoryGrantsPending ?? '--'}`;

                  return (
                    <MetricTile
                      label="Bloqueios / Zumbis"
                      value={`${b.srvsql.blockedRequestsCount ?? '--'} bloq · ${b.srvsql.zombieQueriesCount ?? '--'} >2m`}
                      tone={tileTone}
                      subValue={tileSub}
                    />
                  );
                })()}
              </div>

              {(() => {
                const longList = b.srvsql.longRunningQueries ?? [];
                if (longList.length === 0) return null;
                const hasCritical = longList.some((q) => q.severity === 'CRITICAL');
                const hasWarning = longList.some((q) => q.severity === 'WARNING');
                const allClientBenign = longList.every((q) => q.classification === 'CLIENT_WAIT_BENIGN');

                const boxClass = hasCritical
                  ? 'border-rose-500/40 bg-rose-500/[0.08]'
                  : hasWarning
                  ? 'border-amber-500/35 bg-amber-500/[0.06]'
                  : 'border-sky-500/30 bg-sky-500/[0.05]';
                const dotClass = hasCritical
                  ? 'bg-rose-500'
                  : hasWarning
                  ? 'bg-amber-400'
                  : 'bg-sky-400';
                const badgeClass = hasCritical
                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                  : hasWarning
                  ? 'border-amber-500/35 bg-amber-500/12 text-amber-200'
                  : 'border-sky-500/35 bg-sky-500/12 text-sky-200';
                const badgeLabel = hasCritical
                  ? 'CRÍTICO · CONTENÇÃO'
                  : allClientBenign
                  ? 'BAIXO RISCO · ESPERA DE CLIENTE'
                  : 'ATENÇÃO · PROCESSAMENTO ATIVO';

                const visibleItems = longList.slice(0, 3);
                const hiddenCount = longList.length - visibleItems.length;

                return (
                  <div className={`rounded-lg border p-3 space-y-2.5 text-xs ${boxClass}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-slate-300 font-semibold">
                        <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${dotClass}`} />
                        Telemetria de Sessões &gt; 2 min
                      </span>
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-mono font-semibold ${badgeClass}`}>
                          {badgeLabel}
                        </span>
                        <span className="text-[10px] font-mono tabular-nums text-slate-400">
                          {b.srvsql.blockedRequestsCount ?? 0} bloq ·{' '}
                          {longList.reduce((acc, item) => acc + (item.openTransactionCount ?? 0), 0)} trx
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {visibleItems.map((q) => (
                        <div
                          key={`${q.sessionId}-${q.hostName ?? 'unknown'}`}
                          className="rounded-md border border-slate-800/80 bg-[#090D17]/90 px-2.5 py-2 space-y-1"
                        >
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono tabular-nums text-slate-200">
                            <span className="font-bold text-white">{q.hostName || 'SRVSQL'}</span>
                            <span className="text-slate-600">·</span>
                            <span className="text-sky-300">SPID {q.sessionId}</span>
                            <span className="text-slate-600">·</span>
                            <span className="font-semibold text-amber-300">{q.elapsedLabel}</span>
                            {q.waitType && (
                              <>
                                <span className="text-slate-600">·</span>
                                <span className="text-slate-300">{q.waitType}</span>
                              </>
                            )}
                            {q.memoryGrantMb != null && q.memoryGrantMb > 0 && (
                              <>
                                <span className="text-slate-600">·</span>
                                <span className="text-slate-300">{Math.round(q.memoryGrantMb)} MB</span>
                              </>
                            )}
                            {q.workloadHint && (
                              <>
                                <span className="text-slate-600">·</span>
                                <span className="text-slate-400">{q.workloadHint}</span>
                              </>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-300 leading-relaxed">
                            {q.diagnosis} <span className="text-slate-200 font-medium">{q.recommendedAction}</span>
                          </p>
                        </div>
                      ))}
                      {hiddenCount > 0 && (
                        <div className="text-[10px] font-mono text-slate-400">
                          +{hiddenCount} sessão(ões) adicional(is) acima de 2 minutos em Performance do SRVSQL.
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              <RamProgressBar
                usedPercent={b.srvsql.usedRamPercent}
                freeMb={b.srvsql.freeRamMb}
                totalMb={b.srvsql.totalRamMb}
                variant="sql_server"
                footerRight={(() => {
                  const usedGb =
                    b.srvsql.sqlMemoryInUseMb != null
                      ? (b.srvsql.sqlMemoryInUseMb / 1024).toFixed(1).replace('.', ',')
                      : null;
                  const maxGb =
                    b.srvsql.sqlMaxServerMemoryMb != null
                      ? Math.round(b.srvsql.sqlMaxServerMemoryMb / 1024)
                      : null;
                  const lpim = (b.srvsql.sqlLockedPagesMb ?? 0) > 0 ? ' · LPIM' : '';
                  if (usedGb && maxGb) {
                    return `SQL ${usedGb}/${maxGb} GB${lpim}`;
                  }
                  if (maxGb) {
                    return `Max SQL ${maxGb} GB${lpim}`;
                  }
                  return 'Meta SO >= 4,5 GB';
                })()}
              />

              {(() => {
                const iisCrit =
                  b.srvsql.iisReachable === false ||
                  (b.srvsql.w3wpWorkingSetMb !== null && b.srvsql.w3wpWorkingSetMb >= 1200);
                const iisWarn =
                  !iisCrit &&
                  ((b.srvsql.w3wpWorkingSetMb !== null && b.srvsql.w3wpWorkingSetMb >= 950) ||
                    (b.srvsql.w3wpUptimeHours !== null && b.srvsql.w3wpUptimeHours >= 22));
                const iisBoxClass = iisCrit
                  ? 'border-rose-500/40 bg-rose-500/[0.08]'
                  : iisWarn
                  ? 'border-amber-500/35 bg-amber-500/[0.06]'
                  : 'border-slate-800/80 bg-[#090D17]';
                const iisDot = iisCrit ? 'bg-rose-500' : iisWarn ? 'bg-amber-400' : b.srvsql.iisReachable ? 'bg-emerald-400' : 'bg-slate-500';
                return (
                  <div className={`rounded-lg border p-3 space-y-1.5 text-xs ${iisBoxClass}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                        <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${iisDot}`} />
                        WebRI IIS (:80) &amp; w3wp.exe
                      </span>
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          iisCrit ? 'text-rose-300' : iisWarn ? 'text-amber-300' : 'text-slate-100'
                        }`}
                      >
                        {b.srvsql.iisReachable
                          ? `Online (${b.srvsql.iisLatencyMs ?? 0}ms)`
                          : b.srvsql.iisReachable === false
                          ? 'Inacessível'
                          : '--'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300 font-mono tabular-nums">
                      PID: {b.srvsql.w3wpPid ?? '--'} · RAM w3wp:{' '}
                      {b.srvsql.w3wpWorkingSetMb !== null ? `${b.srvsql.w3wpWorkingSetMb} MB` : '--'} · Idade:{' '}
                      {b.srvsql.w3wpUptimeHours !== null ? `${b.srvsql.w3wpUptimeHours}h` : '--'}
                    </div>
                    {b.srvsql.perfIndexesCount !== null && (
                      <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                        Índices IX_Perf_*: {b.srvsql.perfIndexesCount} ativos (
                        {(b.srvsql.perfIndexesSeeks ?? 0).toLocaleString('pt-BR')} seeks)
                        {b.srvsql.openCdsTasksCount !== null
                          ? ` · Tarefas: ${b.srvsql.openCdsTasksCount.toLocaleString('pt-BR')}`
                          : ''}
                      </div>
                    )}
                  </div>
                );
              })()}

              <VolumeBarsBlock volumes={b.srvsql.volumes} />
              <ServicesPills services={b.srvsql.services} />
            </div>

            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-400 font-mono tabular-nums">
                Uptime SO: {formatDurationCompact(b.srvsql.osUptimeSeconds)}
              </span>
              <div className="flex items-center gap-3">
                {isMaster && (
                  <Link
                    href="/master/memorial-infraestrutura?servidor=SRVSQL"
                    className="inline-flex items-center gap-1 text-slate-400 hover:text-sky-300 font-semibold transition-colors"
                  >
                    <span>Memorial</span>
                  </Link>
                )}
                <Link
                  href={(() => {
                    const hasBlocks =
                      (b.srvsql.blockedRequestsCount ?? 0) > 0 ||
                      (b.srvsql.longRunningQueries?.length ?? 0) > 0;
                    const hasStoppedService = (b.srvsql.services ?? []).some(
                      (s) => s.state === 'STOPPED' && s.startMode === 'AUTO'
                    );
                    if (hasBlocks) return '/sistema/performance-srvsql?tab=sql_bloqueios';
                    if (hasStoppedService) return '/sistema/performance-srvsql?tab=servicos';
                    return '/sistema/performance-srvsql?tab=visao_geral';
                  })()}
                  className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 font-semibold"
                >
                  <span>Abrir Performance do SRVSQL</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </article>

          {/* CARD 2: SRVFILES */}
          <article id="srvfiles" className={`scroll-mt-6 rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 shadow-lg flex flex-col justify-between space-y-4 ${SERVER_CARD_ACCENT[b.srvfiles.status]}`}>
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <HardDrive className="h-4.5 w-4.5 text-slate-300 shrink-0" />
                    <h2 className="text-base font-bold text-white">{(b.srvfiles.host || 'SRVFILES').toUpperCase()}</h2>
                    <span className="text-xs font-mono text-slate-400">({b.srvfiles.lanIp ?? '10.0.0.40'})</span>
                  </div>
                  <p className="text-xs text-slate-400 truncate" title="Servidor de Arquivos · Acervo · FIORIX Connector">
                    Servidor de Arquivos · Acervo · FIORIX Connector
                  </p>
                </div>
                <ServerStatusBadge status={b.srvfiles.status} />
              </div>

              <div className="text-[11px] text-slate-300 rounded-lg border border-slate-800/70 bg-[#090D17] px-3 py-2 font-mono tabular-nums truncate" title={b.srvfiles.headline}>
                {b.srvfiles.headline}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <MetricTile
                  label="CPU Local"
                  value={b.srvfiles.cpuPercent !== null ? `${b.srvfiles.cpuPercent}%` : 'Sem dados'}
                  tone={
                    b.srvfiles.cpuPercent === null
                      ? 'neutral'
                      : b.srvfiles.cpuPercent >= 92
                      ? 'crit'
                      : b.srvfiles.cpuPercent >= 80
                      ? 'warn'
                      : 'ok'
                  }
                  subValue={`${b.srvfiles.vcpuCount ?? '--'} vCPUs`}
                />
                <MetricTile
                  label="FIORIX Connector"
                  value={b.srvfiles.connectorVersion ?? 'Aguardando'}
                  tone={b.srvfiles.available ? 'ok' : 'neutral'}
                  subValue={`${b.srvfiles.connectorOperationalState ?? '--'} · ${formatDurationCompact(b.srvfiles.connectorUptimeSeconds)}`}
                />
                <MetricTile
                  label="File Server LAN"
                  value={
                    b.srvfiles.fileServerReachable === null
                      ? 'Sem dados'
                      : b.srvfiles.fileServerReachable
                      ? `:${b.srvfiles.fileServerPort} · ${b.srvfiles.fileServerLatencyMs ?? 0}ms`
                      : `Offline :${b.srvfiles.fileServerPort}`
                  }
                  tone={
                    b.srvfiles.fileServerReachable === null
                      ? 'neutral'
                      : b.srvfiles.fileServerReachable
                      ? 'ok'
                      : 'warn'
                  }
                  subValue={`MySQL :3306 ${b.srvfiles.mysqlPortReachable ? `OK (${b.srvfiles.mysqlLatencyMs ?? 0}ms)` : 'OFF/N/A'}`}
                />
                <MetricTile
                  label="Filas SQLite Local"
                  value={
                    b.srvfiles.available
                      ? `${b.srvfiles.queuePending ?? 0} pend · ${b.srvfiles.queueFailed ?? 0} err`
                      : 'Sem dados'
                  }
                  tone={
                    (b.srvfiles.queueQuarantined ?? 0) > 0
                      ? 'crit'
                      : (b.srvfiles.queueFailed ?? 0) > 5
                      ? 'warn'
                      : b.srvfiles.available
                      ? 'ok'
                      : 'neutral'
                  }
                  subValue={`Quarentena: ${b.srvfiles.queueQuarantined ?? '--'}`}
                />
              </div>

              <RamProgressBar
                usedPercent={b.srvfiles.usedRamPercent}
                freeMb={b.srvfiles.freeRamMb}
                totalMb={b.srvfiles.totalRamMb}
              />

              <VolumeBarsBlock volumes={b.srvfiles.volumes} />
              <ServicesPills services={b.srvfiles.services} />
            </div>

            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-400 font-mono tabular-nums">
                Uptime Windows: {formatDurationCompact(b.srvfiles.osUptimeSeconds)}
              </span>
              <div className="flex items-center gap-3">
                {isMaster && (
                  <Link
                    href="/master/memorial-infraestrutura?servidor=SRVFILES"
                    className="inline-flex items-center gap-1 text-slate-400 hover:text-sky-300 font-semibold transition-colors"
                  >
                    <span>Memorial</span>
                  </Link>
                )}
                {canAccessOperacoes && (
                  <Link
                    href="/sistema/operacoes?tab=overview"
                    className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 font-semibold"
                  >
                    <span>Ver Central de Operações</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            </div>
          </article>

          {/* CARD 3: SRVSIPLANIA */}
          <article id="srvsiplania" className={`scroll-mt-6 rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 shadow-lg flex flex-col justify-between space-y-4 ${SERVER_CARD_ACCENT[b.srvsiplania.status]}`}>
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <Cpu className="h-4.5 w-4.5 text-slate-300 shrink-0" />
                    <h2 className="text-base font-bold text-white">{b.srvsiplania.name || 'SRVSIPLANIA'}</h2>
                    <span className="text-xs font-mono text-slate-400">({b.srvsiplania.host})</span>
                  </div>
                  <p className="text-xs text-slate-400 truncate" title="Portal SiplanIA · PostgreSQL · 4 vCPUs / 22 GB / 300 GB SSD">
                    Portal SiplanIA · PostgreSQL · 4 vCPUs / 22 GB / 300 GB
                  </p>
                </div>
                <ServerStatusBadge status={b.srvsiplania.status} />
              </div>

              <div className="text-[11px] text-slate-300 rounded-lg border border-slate-800/70 bg-[#090D17] px-3 py-2 font-mono tabular-nums truncate" title={b.srvsiplania.headline}>
                {b.srvsiplania.headline}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <MetricTile
                  label="Portal SiplanIA (HTTP)"
                  value={
                    b.srvsiplania.webReachable === null
                      ? 'Sem dados'
                      : b.srvsiplania.webReachable
                      ? `:${b.srvsiplania.webPort} · ${b.srvsiplania.webLatencyMs ?? 0}ms`
                      : b.srvsiplania.postgresReachable
                      ? 'Porta interna / N/A'
                      : 'Inacessível'
                  }
                  tone={
                    b.srvsiplania.webReachable === null
                      ? 'neutral'
                      : !b.srvsiplania.webReachable
                      ? b.srvsiplania.postgresReachable
                        ? 'neutral'
                        : 'crit'
                      : (b.srvsiplania.webLatencyMs ?? 0) > 1500
                      ? 'warn'
                      : 'ok'
                  }
                  subValue={
                    b.srvsiplania.httpStatusCode
                      ? `Online · HTTP ${b.srvsiplania.httpStatusCode}`
                      : !b.srvsiplania.webReachable && b.srvsiplania.postgresReachable
                      ? 'Sem HTTP exposto na LAN'
                      : 'Portas HTTP/HTTPS'
                  }
                />
                <MetricTile
                  label={
                    b.srvsiplania.postgresVersion
                      ? `${b.srvsiplania.postgresVersion} (:${b.srvsiplania.postgresPort})`
                      : `PostgreSQL (:${b.srvsiplania.postgresPort})`
                  }
                  value={
                    b.srvsiplania.postgresReachable === null
                      ? 'Sem dados'
                      : b.srvsiplania.postgresReachable
                      ? b.srvsiplania.postgresSqlAuthenticated && b.srvsiplania.postgresDbSizeMb != null
                        ? `${(b.srvsiplania.postgresDbSizeMb / 1024).toFixed(1)} GB (${b.srvsiplania.postgresSqlLatencyMs ?? b.srvsiplania.postgresLatencyMs ?? 0}ms)`
                        : `Online (${b.srvsiplania.postgresLatencyMs ?? 0}ms)`
                      : 'Porta fechada'
                  }
                  tone={
                    b.srvsiplania.postgresReachable === null
                      ? 'neutral'
                      : !b.srvsiplania.postgresReachable || (b.srvsiplania.postgresWaitingLocks ?? 0) >= 3
                      ? 'crit'
                      : (b.srvsiplania.postgresLatencyMs ?? 0) > 1500 || (b.srvsiplania.postgresWaitingLocks ?? 0) > 0
                      ? 'warn'
                      : 'ok'
                  }
                  subValue={
                    b.srvsiplania.postgresSqlAuthenticated
                      ? `Cache ${b.srvsiplania.postgresCacheHitPercent ?? '--'}% · ${b.srvsiplania.postgresTotalConnections ?? 0} conns`
                      : 'Banco da aplicação IA'
                  }
                />
              </div>

              {b.srvsiplania.postgresSqlAuthenticated && (
                <div className="grid grid-cols-2 gap-2.5">
                  <MetricTile
                    label="Cache & Conexões"
                    value={
                      b.srvsiplania.postgresCacheHitPercent != null
                        ? `${b.srvsiplania.postgresCacheHitPercent}% hit`
                        : 'Conectado RO'
                    }
                    tone={
                      (b.srvsiplania.postgresWaitingLocks ?? 0) > 0 || (b.srvsiplania.postgresIdleInTxCount ?? 0) >= 5
                        ? 'warn'
                        : 'ok'
                    }
                    subValue={`${b.srvsiplania.postgresTotalConnections ?? 0} sessões · ${b.srvsiplania.postgresDistinctClients ?? 0} est. · ${b.srvsiplania.postgresWaitingLocks ?? 0} locks`}
                  />
                  <MetricTile
                    label="Acervo OCR LV2"
                    value={
                      b.srvsiplania.postgresMatriculasCount != null
                        ? `${b.srvsiplania.postgresMatriculasCount.toLocaleString('pt-BR')} mat.`
                        : '--'
                    }
                    tone="ok"
                    subValue={
                      b.srvsiplania.postgresPaginasOcrCount != null
                        ? `${b.srvsiplania.postgresPaginasOcrCount.toLocaleString('pt-BR')} págs${b.srvsiplania.postgresSharedBuffersMb ? ` · buf ${b.srvsiplania.postgresSharedBuffersMb}MB` : ''}`
                        : 'Coordenadas OCR'
                    }
                  />
                </div>
              )}

              {b.srvsiplania.cimAvailable ? (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    <MetricTile
                      label="CPU (VM 4 vCPUs)"
                      value={b.srvsiplania.cpuPercent !== null ? `${b.srvsiplania.cpuPercent}%` : '--'}
                      tone={
                        b.srvsiplania.cpuPercent === null
                          ? 'neutral'
                          : b.srvsiplania.cpuPercent >= 92
                          ? 'crit'
                          : b.srvsiplania.cpuPercent >= 80
                          ? 'warn'
                          : 'ok'
                      }
                      subValue={`${b.srvsiplania.vcpuCount ?? 4} vCPUs lógicas`}
                    />
                    <MetricTile
                      label="Sistema Operacional"
                      value={formatDurationCompact(b.srvsiplania.osUptimeSeconds)}
                      subValue={b.srvsiplania.osCaption || 'Windows Server 2016'}
                    />
                  </div>
                  <RamProgressBar
                    usedPercent={b.srvsiplania.usedRamPercent}
                    freeMb={b.srvsiplania.freeRamMb}
                    totalMb={b.srvsiplania.totalRamMb}
                  />
                  <VolumeBarsBlock volumes={b.srvsiplania.volumes} />
                  <ServicesPills services={b.srvsiplania.services} />
                </>
              ) : (
                <div className="rounded-xl border border-indigo-500/20 bg-indigo-950/15 p-3.5 space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-indigo-200">
                    <Network className="h-4 w-4 text-indigo-400 shrink-0" />
                    <span>Rede monitorada · WMI/CIM de SO pendente</span>
                  </div>
                  <p className="text-slate-300 leading-relaxed">
                    A conectividade de Portal Web e PostgreSQL em <code className="font-mono text-indigo-200">{b.srvsiplania.host}</code> já é testada ao vivo a partir do SrvFiles.
                    {b.srvsiplania.cimError ? ` Motivo WMI: ${sanitizeClientWmiErrorText(b.srvsiplania.cimError)}` : ''}
                  </p>
                  <details className="rounded-lg border border-white/10 bg-[#070B16]/80 p-2.5 text-[11px] text-slate-300">
                    <summary className="cursor-pointer font-semibold text-cyan-300 inline-flex items-center gap-1">
                      <Info className="h-3.5 w-3.5" />
                      Como liberar CPU, RAM (22 GB) e SSD (300 GB) de 10.0.0.6
                    </summary>
                    <p className="mt-2 text-slate-400">
                      No PowerShell como Administrador dentro da VM <strong>SRVSIPLANIA (10.0.0.6)</strong>, execute uma única vez:
                    </p>
                    <pre className="mt-1.5 rounded bg-black/50 p-2 font-mono text-[11px] text-emerald-300 overflow-x-auto">
                      Enable-PSRemoting -Force
                    </pre>
                  </details>
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 font-mono tabular-nums">
              <span>Uptime SO: {formatDurationCompact(b.srvsiplania.osUptimeSeconds)}</span>
              <div className="flex items-center gap-3">
                {isMaster && (
                  <Link
                    href="/master/memorial-infraestrutura?servidor=SRVSIPLANIA"
                    className="inline-flex items-center gap-1 font-sans text-slate-400 hover:text-sky-300 font-semibold transition-colors"
                  >
                    <span>Memorial</span>
                  </Link>
                )}
                <span>Coleta: WinRM / TCP / HTTP</span>
              </div>
            </div>
          </article>
        </section>

        {/* CONTINUIDADE & BACKUP OCR LV2 (DR · SRVSIPLANIA) */}
        {(() => {
          const bk = data.lv2OcrBackup ?? null;
          const situacao = bk?.situacao ?? 'AGUARDANDO_CARGA';
          const siplaniaMode = data.siplaniaContingencyMode ?? 'AUTO';
          const totalMats = bk?.totalMatriculas ?? 0;
          const totalPags = bk?.totalPaginas ?? 0;
          const totalBlocos = bk?.totalBlocos ?? 0;
          const blocosEst = bk?.blocosEstimadosTotal ?? 271;
          const coberturaPct = bk?.coberturaPercent ?? 0;
          const totalMb = bk?.totalMbGzip ?? 0;
          const limiteGb = bk?.limiteStorageGb ?? 100;
          const isPostgresV2 = bk?.modo === 'postgres_v2';
          const statusMeta =
            situacao === 'PROTEGIDO'
              ? {
                  label: 'Protegido · Em dia',
                  cls: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300',
                  accent: 'border-t-2 border-t-emerald-500/80',
                }
              : situacao === 'CARGA_PARCIAL'
              ? {
                  label: `Carga parcial · ${totalBlocos}/${blocosEst} blocos · 21:30 / 02:30 BRT`,
                  cls: 'border-sky-500/35 bg-sky-500/12 text-sky-300',
                  accent: 'border-t-2 border-t-sky-400',
                }
              : situacao === 'ATRASADO'
              ? {
                  label: 'Atrasado (> 36 h)',
                  cls: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
                  accent: 'border-t-2 border-t-rose-500',
                }
              : {
                  label: 'Aguardando 1ª carga · 21:30 / 02:30 BRT',
                  cls: 'border-amber-500/35 bg-amber-500/12 text-amber-300',
                  accent: 'border-t-2 border-t-amber-400',
                };
          return (
            <section
              id="backup-lv2-dr"
              className={`scroll-mt-6 rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 shadow-lg space-y-4 ${statusMeta.accent}`}
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <ShieldCheck className="h-4.5 w-4.5 text-slate-300 shrink-0" />
                  <h2 className="text-sm sm:text-base font-bold text-white">
                    Continuidade &amp; Backup OCR LV2 (DR · SRVSIPLANIA)
                  </h2>
                  <span className={`px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${statusMeta.cls}`}>
                    {statusMeta.label}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${
                      siplaniaMode === 'WEBRI_ONLY'
                        ? 'border-amber-500/35 bg-amber-500/12 text-amber-300'
                        : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    }`}
                  >
                    {siplaniaMode === 'WEBRI_ONLY'
                      ? 'Mesa: Contingência WebRI + SRVFILES'
                      : 'Mesa: SiplanIA Auto · Failover 60 s'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs shrink-0">
                  {canAccessOperacoes && (
                    <Link
                      href="/sistema/operacoes"
                      className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 font-semibold"
                    >
                      <span>Gerenciar em Operações</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                  {isMaster && (
                    <Link
                      href="/master/memorial-infraestrutura?servidor=SRVSIPLANIA"
                      className="inline-flex items-center gap-1 text-slate-400 hover:text-sky-300 font-semibold transition-colors"
                    >
                      <span>Memorial DR</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <MetricTile
                  label="Matrículas Protegidas"
                  value={totalMats.toLocaleString('pt-BR')}
                  subValue={`${totalPags.toLocaleString('pt-BR')} páginas OCR`}
                  tone={situacao === 'ATRASADO' ? 'crit' : totalMats > 0 ? 'ok' : 'neutral'}
                />
                <MetricTile
                  label="Blocos Sincronizados"
                  value={`${totalBlocos} / ${blocosEst}`}
                  subValue={`${coberturaPct}% · janelas 21:30 e 02:30 BRT`}
                  tone={situacao === 'PROTEGIDO' ? 'ok' : situacao === 'CARGA_PARCIAL' ? 'neutral' : situacao === 'ATRASADO' ? 'crit' : 'warn'}
                />
                <MetricTile
                  label="Storage Privado"
                  value={`${totalMb.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MB / ${limiteGb} GB`}
                  subValue={isPostgresV2 ? 'Opção 2 · Postgres FTS' : 'Opção 1 · US$ 0,00/mês'}
                  tone={totalMb > 0 ? 'ok' : 'neutral'}
                />
                <MetricTile
                  label="Última Sincronização"
                  value={bk?.atualizadoEm ? formatBrtDateTime(bk.atualizadoEm) : 'Agendada 21:30 / 02:30 BRT'}
                  subValue={
                    bk?.atrasadoHoras !== null && bk?.atrasadoHoras !== undefined
                      ? `há ${bk.atrasadoHoras.toLocaleString('pt-BR')} h · alerta > 36 h`
                      : `Bucket privado ${bk?.bucket ?? 'fiorix-lv2-ocr-backup'}`
                  }
                  tone={situacao === 'ATRASADO' ? 'crit' : situacao === 'PROTEGIDO' ? 'ok' : 'neutral'}
                />
              </div>
            </section>
          );
        })()}

        {/* SAÚDE DA BASE VETORIAL FIORIX_IA (PGVECTOR · GEMINI) */}
        {(() => {
          const ia = data.fiorixIaSaude ?? null;
          if (!ia) return null;
          const statusMeta =
            ia.situacao === 'OTIMO'
              ? {
                  label: 'Híbrido pgvector · Saudável',
                  cls: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300',
                  accent: 'border-t-2 border-t-emerald-500/80',
                }
              : ia.situacao === 'PARCIAL'
              ? {
                  label: 'Cobertura Parcial · pgvector',
                  cls: 'border-sky-500/35 bg-sky-500/12 text-sky-300',
                  accent: 'border-t-2 border-t-sky-400',
                }
              : {
                  label: 'Fallback FTS Determinístico',
                  cls: 'border-amber-500/35 bg-amber-500/12 text-amber-300',
                  accent: 'border-t-2 border-t-amber-400',
                };
          return (
            <section
              id="fiorix-ia-saude"
              className={`scroll-mt-6 rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 shadow-lg space-y-4 ${statusMeta.accent}`}
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Database className="h-4.5 w-4.5 text-slate-300 shrink-0" />
                  <h2 className="text-sm sm:text-base font-bold text-white">
                    Base Jurídica Vetorial fiorix_ia (pgvector · Qualificação)
                  </h2>
                  <span className={`px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${statusMeta.cls}`}>
                    {statusMeta.label}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-md border border-slate-700 bg-slate-800/80 text-[11px] font-semibold text-slate-200">
                    Provedor: {ia.embeddingProviderConfigurado} · LLM: {ia.llmConfigurado ? 'Ativo' : 'Fallback'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs shrink-0">
                  <Link
                    href="/qualificacao-registral/base-ia"
                    className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 font-semibold"
                  >
                    <span>Base Jurídica IA</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    href="/qualificacao-registral/painel-oficial"
                    className="inline-flex items-center gap-1 text-slate-400 hover:text-sky-300 font-semibold transition-colors"
                  >
                    <span>Painel do Oficial</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <MetricTile
                  label="Dispositivos Normativos"
                  value={`${ia.chunksComEmbedding.toLocaleString('pt-BR')} / ${ia.totalChunks.toLocaleString('pt-BR')}`}
                  subValue={`${ia.coberturaNormasPct}% pgvector · ${ia.normasVigentes} normas vigentes`}
                  tone={ia.coberturaNormasPct >= 95 ? 'ok' : ia.chunksComEmbedding > 0 ? 'neutral' : 'warn'}
                />
                <MetricTile
                  label="Prompts Mestres 7º RI"
                  value={`${ia.promptsComEmbedding.toLocaleString('pt-BR')} / ${ia.totalPrompts7Ri.toLocaleString('pt-BR')}`}
                  subValue={`${ia.coberturaPromptsPct}% vetorizados · Editor WebRI`}
                  tone={ia.coberturaPromptsPct >= 95 ? 'ok' : ia.promptsComEmbedding > 0 ? 'neutral' : 'warn'}
                />
                <MetricTile
                  label="Teses Devolutivas 2025–2026"
                  value={`${ia.teses20252026ComEmbedding.toLocaleString('pt-BR')} vetores`}
                  subValue={`Top freq ≥ 3: ${ia.teses20252026TopFreq3ComEmbedding}/${ia.teses20252026TopFreq3} (${ia.coberturaTopFreq3Pct}%)`}
                  tone={ia.coberturaTopFreq3Pct >= 75 ? 'ok' : ia.teses20252026ComEmbedding > 0 ? 'neutral' : 'warn'}
                />
                <MetricTile
                  label="Padrão Ouro WebRI"
                  value={`${ia.totalAtosPadraoOuroWebri.toLocaleString('pt-BR')} atos`}
                  subValue={`${ia.negociosPadraoOuroCobertos} negócios · 0 PII · US$ 0,00/mês`}
                  tone={ia.totalAtosPadraoOuroWebri > 0 ? 'ok' : 'neutral'}
                />
              </div>
            </section>
          );
        })()}

        {/* CHECKLIST COMPARATIVO AUDITADO */}
        <section className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 shadow-lg space-y-3.5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <Activity className="h-4 w-4 text-sky-400" />
              <h2 className="text-sm font-bold text-white">Checklist Auditado dos 3 Servidores</h2>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                · Coletor {b.collectorVersion ?? '--'} ({b.connectorHost ?? '--'})
              </span>
            </div>

            {b.checks.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono tabular-nums">
                {(
                  [
                    { id: 'ALL', label: `Todos (${b.checks.length})` },
                    { id: 'ALERTS', label: `Alertas (${alertChecksCount})` },
                    { id: 'SRVSQL', label: 'SRVSQL' },
                    { id: 'SRVFILES', label: 'SRVFILES' },
                    { id: 'SRVSIPLANIA', label: 'SRVSIPLANIA' },
                  ] as const
                ).map((tab) => {
                  const isActive = checkFilter === tab.id;
                  const isAlertBtn = tab.id === 'ALERTS' && alertChecksCount > 0;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCheckFilter(tab.id)}
                      className={`px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
                        isActive
                          ? isAlertBtn
                            ? 'border-amber-500/40 bg-amber-500/15 text-amber-200 font-semibold'
                            : 'border-sky-500/35 bg-sky-500/15 text-sky-200 font-semibold'
                          : isAlertBtn
                          ? 'border-amber-500/25 bg-amber-500/[0.06] text-amber-300 hover:bg-amber-500/15'
                          : 'border-slate-800 bg-[#090D17] text-slate-400 hover:text-slate-100 hover:border-slate-700'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {b.checks.length === 0 ? (
            <div className="rounded-lg border border-slate-800/80 bg-[#090D17] p-6 text-center text-xs text-slate-400">
              Aguardando a primeira amostra consolidada para exibir o comparativo item a item.
            </div>
          ) : filteredChecks.length === 0 ? (
            <div className="rounded-lg border border-slate-800/80 bg-[#090D17] p-5 text-center text-xs text-slate-300">
              Nenhum alerta ativo — todas as verificações deste filtro estão nominais.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-slate-800/80 text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                    <th className="py-2 pr-3">Servidor</th>
                    <th className="py-2 px-3">Categoria</th>
                    <th className="py-2 px-3">Item Verificado</th>
                    <th className="py-2 px-3">Hoje</th>
                    <th className="py-2 px-3">Ontem</th>
                    <th className="py-2 px-3">Variação</th>
                    <th className="py-2 pl-3">Status &amp; Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredChecks.map((chk) => {
                    const isWarn = chk.status === 'WARNING';
                    const isCrit = chk.status === 'CRITICAL';
                    const rowClass = isCrit
                      ? 'bg-rose-500/[0.07] hover:bg-rose-500/[0.11]'
                      : isWarn
                      ? 'bg-amber-500/[0.05] hover:bg-amber-500/[0.09]'
                      : 'hover:bg-[#111827]/65';

                    const badgeClass =
                      chk.status === 'OK'
                        ? 'border-slate-800 bg-[#090D17] text-emerald-400'
                        : isWarn
                        ? 'border-amber-500/35 bg-amber-500/15 text-amber-300'
                        : isCrit
                        ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                        : 'border-slate-700 bg-slate-800/70 text-slate-400';

                    const deltaClass = isCrit
                      ? 'text-rose-300 font-semibold'
                      : isWarn
                      ? 'text-amber-300 font-semibold'
                      : 'text-slate-300';

                    return (
                      <tr key={chk.id} className={`${rowClass} transition-colors`}>
                        <td className="py-2.5 pr-3 font-mono font-bold text-slate-200 whitespace-nowrap">
                          {chk.server}
                        </td>
                        <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap">{chk.category}</td>
                        <td className="py-2.5 px-3 text-white font-medium">{chk.label}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-200">{chk.currentValue}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-400">{chk.previousValue ?? '—'}</td>
                        <td className={`py-2.5 px-3 font-mono ${deltaClass}`}>{chk.deltaLabel ?? '—'}</td>
                        <td className="py-2.5 pl-3 space-y-1">
                          <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10px] font-mono font-bold ${badgeClass}`}>
                            {chk.status === 'OK' && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
                            {chk.status}
                          </span>
                          {chk.recommendation && (
                            <div className="text-[11px] text-slate-200">{chk.recommendation}</div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 px-1">
          <span className="inline-flex items-center gap-1.5">
            <Server className="h-3.5 w-3.5" />
            Briefing automático diário às 07:15 BRT (segunda a sábado) · Retenção de 90 dias no PostgreSQL FIORIX
          </span>
          <span className="font-mono tabular-nums">
            Versão Connector instalada: {data.connectorInstalledVersion ?? '--'} · Pacote disponível: {data.latestReleaseVersion ?? '--'}
          </span>
        </footer>
      </main>
    </div>
  );
}
