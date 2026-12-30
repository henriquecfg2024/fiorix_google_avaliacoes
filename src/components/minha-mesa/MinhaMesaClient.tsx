'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  Clock3,
  Database,
  Eye,
  FileCheck2,
  FileText,
  FolderArchive,
  History,
  Mail,
  MapPin,
  MessageSquare,
  Moon,
  Plug,
  Scale,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  UserCheck,
  Users,
} from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { ProtocoloLink } from '@/components/ui/EntityLinks';
import { MasterOnlineUsersIndicator } from '@/components/layout/MasterOnlineUsersIndicator';
import { FIORIX_THEME_STORAGE_KEY, LEGACY_MINHA_MESA_THEME_KEY } from '@/lib/ui/theme';
import { formatMapaRegistralStatus } from '@/lib/minha-mesa/formatters';
import type { MinhaMesaPersona, MinhaMesaSnapshot } from '@/lib/minha-mesa/service';
import { trackAdoptionEvent } from '@/lib/telemetry/client-beacon';

const THEME_STORAGE_KEY = LEGACY_MINHA_MESA_THEME_KEY;

const PERSONA_LABEL: Record<MinhaMesaPersona, string> = {
  ADMIN_MASTER: 'Visão Executiva & Infraestrutura',
  GESTOR: 'Gestão Operacional & Prazos',
  RH_FINANCEIRO: 'RH & Desenvolvimento',
  COLABORADOR: 'Minha Mesa do Colaborador',
};

function statusDotClass(status: string): string {
  if (status === 'HEALTHY' || status === 'OK') return 'bg-emerald-500';
  if (status === 'WARNING' || status === 'ATTENTION') return 'bg-amber-500';
  if (status === 'CRITICAL' || status === 'OFFLINE') return 'bg-rose-500';
  return 'bg-slate-400';
}

function formatOverallInfraStatus(status: string): string {
  if (status === 'HEALTHY') return 'SAUDÁVEL';
  if (status === 'ATTENTION') return 'ATENÇÃO';
  if (status === 'CRITICAL') return 'CRÍTICO';
  if (status === 'AWAITING_TELEMETRY') return 'AGUARDANDO';
  return status;
}

function formatServerStatusShort(status: string): string {
  if (status === 'HEALTHY' || status === 'OK') return 'OK';
  if (status === 'WARNING') return 'Atenção';
  if (status === 'CRITICAL') return 'Crítico';
  if (status === 'OFFLINE') return 'Offline';
  return 'Sem dados';
}

function getIntegrationBadgeMeta(
  status: string,
  isDark: boolean,
): { label: string; className: string } {
  if (status === 'CONNECTED') {
    return {
      label: 'Conectada',
      className: isDark
        ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
        : 'border-emerald-200 bg-emerald-50 text-emerald-700',
    };
  }
  if (status === 'ATTENTION') {
    return {
      label: 'Atenção',
      className: isDark
        ? 'border-amber-500/30 bg-amber-500/15 text-amber-300'
        : 'border-amber-200 bg-amber-50 text-amber-700',
    };
  }
  if (status === 'DISCONNECTED') {
    return {
      label: 'Inativa',
      className: isDark
        ? 'border-rose-500/30 bg-rose-500/15 text-rose-300'
        : 'border-rose-200 bg-rose-50 text-rose-700',
    };
  }
  return {
    label: 'Não config.',
    className: isDark
      ? 'border-white/15 bg-white/5 text-slate-300'
      : 'border-slate-200 bg-slate-100 text-slate-600',
  };
}

function fmtDateBr(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function MinhaMesaClient({
  snapshot,
  syncError,
  syncedCount,
}: {
  snapshot: MinhaMesaSnapshot;
  syncError?: string;
  syncedCount?: string;
}) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const [protInput, setProtInput] = useState('');
  const [matInput, setMatInput] = useState('');
  const [themeMounted, setThemeMounted] = useState(false);
  const trackedViewRef = useRef(false);

  useEffect(() => {
    setThemeMounted(true);
    if (!trackedViewRef.current) {
      trackedViewRef.current = true;
      trackAdoptionEvent('minha_mesa_view');
    }
  }, []);

  const isDark = !themeMounted ? true : resolvedTheme !== 'light';

  const toggleTheme = () => {
    const next = isDark ? 'light' : 'dark';
    setTheme(next);
    trackAdoptionEvent(next === 'light' ? 'theme_switch_light' : 'theme_switch_dark');
    try {
      window.localStorage.setItem(FIORIX_THEME_STORAGE_KEY, next);
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignora bloqueio de localStorage
    }
  };

  const primeiroNome = snapshot.userName.trim().split(/\s+/)[0] || 'Colaborador';

  const pageBg = isDark
    ? 'bg-[#070A12] text-white selection:bg-cyan-500/30 [color-scheme:dark]'
    : 'bg-[#F4F6FB] text-slate-900 selection:bg-cyan-200 [color-scheme:light]';
  const cardCls = isDark
    ? 'border-white/12 bg-[#0B1020]/90 text-white backdrop-blur-xl'
    : 'border-slate-200/90 bg-white text-slate-900 shadow-sm';
  const tileCls = isDark
    ? 'border-white/8 bg-white/[0.025]'
    : 'border-slate-200/90 bg-slate-50/90';
  const rowCls = isDark
    ? 'bg-white/[0.02] border-white/8 hover:border-cyan-400/35'
    : 'bg-slate-50/90 border-slate-200/80 hover:border-cyan-500/50 hover:bg-white';
  const dividerCls = isDark ? 'border-white/8' : 'border-slate-200/90';
  const titleCls = isDark ? 'text-white' : 'text-slate-900';
  const bodyCls = isDark ? 'text-slate-200' : 'text-slate-700';
  const mutedCls = isDark ? 'text-slate-400' : 'text-slate-500';
  const badgeNeutralCls = isDark
    ? 'border-white/10 bg-white/[0.04] text-slate-200'
    : 'border-slate-200 bg-slate-100 text-slate-700';
  const cyanLinkCls = isDark
    ? 'text-cyan-300 hover:underline font-semibold'
    : 'text-cyan-700 hover:text-cyan-900 hover:underline font-semibold';
  const indigoLinkCls = isDark
    ? 'text-indigo-300 hover:underline font-semibold'
    : 'text-indigo-700 hover:text-indigo-900 hover:underline font-semibold';
  const violetLinkCls = isDark
    ? 'text-violet-300 hover:underline font-semibold'
    : 'text-violet-700 hover:text-violet-900 hover:underline font-semibold';
  const amberLinkCls = isDark
    ? 'text-amber-300 hover:underline font-semibold'
    : 'text-amber-700 hover:text-amber-900 hover:underline font-semibold';

  const handleOpenProtocolo = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = protInput.replace(/\D+/g, '');
    if (!digits) return;
    router.push(`/protocolo/${encodeURIComponent(digits)}`);
  };

  const handleOpenMatricula = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = matInput.replace(/\D+/g, '');
    if (!digits) return;
    router.push(`/matricula/${encodeURIComponent(digits)}`);
  };

  const openCommandPalette = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('fiorix:open-command-palette'));
    }
  };

  const InfraWidget = snapshot.infra ? (
    <div className={`rounded-2xl border p-5 flex flex-col gap-4 h-full ${cardCls}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
              isDark
                ? 'border-cyan-500/25 bg-cyan-500/10 text-cyan-300'
                : 'border-cyan-200 bg-cyan-50 text-cyan-700'
            }`}
          >
            <Server className="h-4 w-4" />
          </div>
          <div>
            <h2 className={`text-sm font-bold ${titleCls}`}>Infraestrutura dos Servidores</h2>
            <p className={`text-[11px] ${mutedCls}`}>
              SRVSQL · SRVFILES · SRVSIPLANIA
              {snapshot.infra.observedAt
                ? ` · ${new Date(snapshot.infra.observedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} BRT`
                : ''}
            </p>
          </div>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-mono font-bold ${
            snapshot.infra.overallStatus === 'CRITICAL'
              ? isDark
                ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                : 'border-rose-300 bg-rose-50 text-rose-700'
              : snapshot.infra.overallStatus === 'ATTENTION'
                ? isDark
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                  : 'border-amber-300 bg-amber-50 text-amber-800'
                : snapshot.infra.overallStatus === 'HEALTHY'
                  ? isDark
                    ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : badgeNeutralCls
          }`}
        >
          <span className={`h-2 w-2 rounded-full ${statusDotClass(snapshot.infra.overallStatus)}`} />
          {formatOverallInfraStatus(snapshot.infra.overallStatus)}
        </span>
      </div>

      <p className={`text-xs ${bodyCls}`}>{snapshot.infra.headline}</p>

      {/* Grid de telemetria dos 3 servidores */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {snapshot.infra.servers.map((srv) => {
          const isWarn = srv.status === 'WARNING';
          const isCrit = srv.status === 'CRITICAL' || srv.status === 'OFFLINE';
          const serverBorderCls = isCrit
            ? isDark
              ? 'border-rose-500/45 bg-rose-500/[0.06] hover:border-rose-400/70'
              : 'border-rose-300 bg-rose-50/70 hover:border-rose-400'
            : isWarn
              ? isDark
                ? 'border-amber-500/40 bg-amber-500/[0.05] hover:border-amber-400/65'
                : 'border-amber-300 bg-amber-50/70 hover:border-amber-400'
              : `${tileCls} ${
                  isDark ? 'hover:border-cyan-400/40 hover:bg-white/[0.05]' : 'hover:border-cyan-500/60 hover:bg-white'
                }`;

          return (
            <Link
              key={srv.id}
              href={
                snapshot.infra!.canBriefingMatinal
                  ? '/sistema/briefing-matinal'
                  : '/sistema/operacoes'
              }
              className={`rounded-xl border p-3 transition block min-w-0 space-y-1 ${serverBorderCls}`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className={`font-mono text-[11px] font-bold truncate ${titleCls}`}>
                  {srv.id}
                </span>
                <span className={`inline-flex items-center gap-1 text-[10px] font-semibold shrink-0 ${mutedCls}`}>
                  <span className={`h-2 w-2 rounded-full ${statusDotClass(srv.status)}`} />
                  {formatServerStatusShort(srv.status)}
                </span>
              </div>
              <div className={`text-[10px] truncate ${mutedCls}`}>{srv.roleLabel}</div>
              <div className={`text-[11px] font-mono font-semibold truncate pt-0.5 ${bodyCls}`}>
                {srv.metricPrimary}
              </div>
              <div
                className={`text-[11px] truncate ${
                  srv.diskAlertSeverity === 'CRITICAL'
                    ? isDark ? 'text-rose-300 font-semibold' : 'text-rose-700 font-semibold'
                    : srv.diskAlertSeverity === 'WARNING'
                      ? isDark ? 'text-amber-300 font-semibold' : 'text-amber-800 font-semibold'
                      : mutedCls
                }`}
                title={srv.metricSecondary}
              >
                {srv.metricSecondary}
              </div>
            </Link>
          );
        })}
      </div>

      {/* Alertas ativos ou conformidade */}
      {snapshot.infra.activeAlerts.length > 0 ? (
        <div className={`space-y-2 border-t pt-3 ${dividerCls}`}>
          <div className={`text-[10px] font-mono uppercase ${mutedCls}`}>
            Alertas ativos ({snapshot.infra.alertsCount})
          </div>
          <div className="space-y-1.5">
            {snapshot.infra.activeAlerts.map((alert) => {
              const isCrit = alert.status === 'CRITICAL';
              return (
                <div
                  key={alert.id}
                  className={`rounded-xl border px-3 py-2 text-xs space-y-0.5 ${
                    isCrit
                      ? isDark
                        ? 'border-rose-500/35 bg-rose-500/[0.08]'
                        : 'border-rose-200 bg-rose-50/80'
                      : isDark
                        ? 'border-amber-500/30 bg-amber-500/[0.07]'
                        : 'border-amber-200 bg-amber-50/80'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <AlertTriangle
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isCrit
                            ? isDark ? 'text-rose-300' : 'text-rose-600'
                            : isDark ? 'text-amber-300' : 'text-amber-600'
                        }`}
                      />
                      <span className={`font-mono text-[10px] font-bold shrink-0 ${titleCls}`}>
                        {alert.server}
                      </span>
                      <span className={`truncate font-semibold ${bodyCls}`}>{alert.label}</span>
                    </div>
                    <span
                      className={`font-mono text-[11px] font-bold shrink-0 ${
                        isCrit
                          ? isDark ? 'text-rose-300' : 'text-rose-700'
                          : isDark ? 'text-amber-300' : 'text-amber-800'
                      }`}
                    >
                      {alert.currentValue}
                    </span>
                  </div>
                  {alert.recommendation && (
                    <p className={`text-[11px] leading-snug pl-5 ${mutedCls}`}>
                      {alert.recommendation}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          {snapshot.infra.activeAlerts.length <= 2 &&
            snapshot.infra.preventiveActions.find(
              (act) => !snapshot.infra!.activeAlerts.some((a) => a.recommendation === act)
            ) && (
              <div className={`rounded-xl border px-3 py-2 text-[11px] ${tileCls}`}>
                <span className={`font-semibold ${isDark ? 'text-cyan-300' : 'text-cyan-700'}`}>
                  Ação preventiva:{' '}
                </span>
                <span className={mutedCls}>
                  {snapshot.infra.preventiveActions.find(
                    (act) => !snapshot.infra!.activeAlerts.some((a) => a.recommendation === act)
                  )}
                </span>
              </div>
            )}
        </div>
      ) : (
        <div className={`space-y-2 border-t pt-3 ${dividerCls}`}>
          <div className={`text-[10px] font-mono uppercase ${mutedCls}`}>
            Monitoramento em conformidade
          </div>
          <div
            className={`rounded-xl border p-3 text-xs space-y-1.5 ${
              isDark
                ? 'border-emerald-500/25 bg-emerald-500/[0.06]'
                : 'border-emerald-200 bg-emerald-50/70'
            }`}
          >
            {snapshot.infra.highlights.length > 0 ? (
              snapshot.infra.highlights.map((item, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <CheckCircle2
                    className={`h-3.5 w-3.5 shrink-0 mt-0.5 ${
                      isDark ? 'text-emerald-300' : 'text-emerald-600'
                    }`}
                  />
                  <span className={`leading-snug ${bodyCls}`}>{item}</span>
                </div>
              ))
            ) : (
              <div className="flex items-center gap-2">
                <CheckCircle2
                  className={`h-3.5 w-3.5 shrink-0 ${
                    isDark ? 'text-emerald-300' : 'text-emerald-600'
                  }`}
                />
                <span className={bodyCls}>
                  Todos os servidores operando normalmente sem alertas ativos.
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Backup OCR LV2 (contingência em nuvem — custo zero) */}
      {snapshot.infra.lv2Backup && (
        <div
          className={`rounded-xl border px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
            isDark
              ? 'border-emerald-500/25 bg-emerald-500/[0.06]'
              : 'border-emerald-200 bg-emerald-50/75'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Database
              className={`h-4 w-4 shrink-0 ${
                isDark ? 'text-emerald-300' : 'text-emerald-700'
              }`}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`font-bold text-[11px] ${titleCls}`}>
                  Backup OCR LV2 · Contingência
                </span>
                <span
                  className={`rounded-full border px-1.5 py-0.5 text-[9.5px] font-semibold leading-none ${
                    isDark
                      ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
                      : 'border-emerald-300 bg-white text-emerald-800'
                  }`}
                >
                  Ativo · Custo Zero
                </span>
              </div>
              <p className={`text-[11px] truncate ${mutedCls}`}>
                {snapshot.infra.lv2Backup.totalMatriculas.toLocaleString('pt-BR')} matrículas ·{' '}
                {snapshot.infra.lv2Backup.blocosCount} blocos ·{' '}
                {snapshot.infra.lv2Backup.totalMbGzip.toLocaleString('pt-BR', {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 1,
                })}{' '}
                MB
              </p>
            </div>
          </div>
          {(snapshot.infra.lv2Backup.lastIncrementalAt || snapshot.infra.lv2Backup.updatedAt) && (
            <span className={`font-mono text-[10px] shrink-0 ${mutedCls}`}>
              Atualizado{' '}
              {new Date(
                snapshot.infra.lv2Backup.lastIncrementalAt ||
                  snapshot.infra.lv2Backup.updatedAt!,
              ).toLocaleString('pt-BR', {
                day: '2-digit',
                month: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                timeZone: 'America/Sao_Paulo',
              })}{' '}
              BRT
            </span>
          )}
        </div>
      )}

      {/* Rodapé ancorado */}
      <div className={`mt-auto flex flex-wrap items-center justify-between gap-2 pt-3 border-t text-xs ${dividerCls}`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className={mutedCls}>
            {snapshot.infra.checksTotalCount > 0
              ? `${snapshot.infra.checksOkCount}/${snapshot.infra.checksTotalCount} verificações OK`
              : snapshot.infra.alertsCount > 0
                ? `${snapshot.infra.alertsCount} alerta(s) ativo(s)`
                : 'Todos os indicadores em conformidade'}
          </span>
          {snapshot.infra.connectorVersion && (
            <span className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] ${badgeNeutralCls}`}>
              Connector{' '}
              {snapshot.infra.connectorVersion.startsWith('v')
                ? snapshot.infra.connectorVersion
                : `v${snapshot.infra.connectorVersion}`}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {snapshot.infra.canBriefingMatinal && (
            <Link href="/sistema/briefing-matinal" className={cyanLinkCls}>
              Briefing Matinal →
            </Link>
          )}
          {snapshot.infra.canCentralOperacoes && (
            <Link href="/sistema/operacoes" className={cyanLinkCls}>
              Operações →
            </Link>
          )}
          {snapshot.infra.canPerformanceSrvsql && (
            <Link href="/sistema/performance-srvsql" className={cyanLinkCls}>
              Performance SQL →
            </Link>
          )}
          {snapshot.infra.isMaster && (
            <Link href="/master/memorial-infraestrutura" className={indigoLinkCls}>
              Memorial →
            </Link>
          )}
        </div>
      </div>
    </div>
  ) : null;

  const operacaoTilesCount = snapshot.operacao
    ? Number(snapshot.operacao.canPrazos || snapshot.operacao.canMetas) +
      Number(snapshot.operacao.canRetornos) +
      Number(snapshot.operacao.canCv)
    : 0;
  const operacaoGridCls =
    operacaoTilesCount <= 1
      ? 'grid-cols-1'
      : operacaoTilesCount === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : 'grid-cols-1 sm:grid-cols-3';

  const OperacaoWidget = snapshot.operacao ? (
    <div className={`rounded-2xl border p-5 space-y-4 ${cardCls}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
              isDark
                ? 'border-amber-500/25 bg-amber-500/10 text-amber-300'
                : 'border-amber-200 bg-amber-50 text-amber-700'
            }`}
          >
            <Activity className="h-4 w-4" />
          </div>
          <div>
            <h2 className={`text-sm font-bold ${titleCls}`}>Prazos, Retornos & Cartório Virtual</h2>
            <p className={`text-[11px] ${mutedCls}`}>Resumo operacional em tempo real</p>
          </div>
        </div>
        {(snapshot.operacao.canPrazos || snapshot.operacao.canMetas) && (
          <Link
            href={snapshot.operacao.canPrazos ? '/bi' : '/bi/metas'}
            className={`text-xs whitespace-nowrap ${cyanLinkCls}`}
          >
            Ver Prazos →
          </Link>
        )}
      </div>

      <div className={`grid ${operacaoGridCls} gap-2.5`}>
        {(snapshot.operacao.canPrazos || snapshot.operacao.canMetas) && (
          <Link
            href={snapshot.operacao.canMetas ? '/bi/metas' : '/bi'}
            title="Protocolos atualmente em andamento (não registrados e fora do Setor 11) com prazo excedido"
            className={`group rounded-xl border p-3.5 transition block min-w-0 ${tileCls} ${
              isDark ? 'hover:border-rose-400/40 hover:bg-white/[0.05]' : 'hover:border-rose-400/60 hover:bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className={`text-[10px] font-mono uppercase tracking-wide ${mutedCls}`}>
                Títulos em Atraso
              </span>
              <ArrowRight
                className={`h-3 w-3 shrink-0 opacity-40 transition-transform group-hover:translate-x-0.5 group-hover:opacity-90 ${mutedCls}`}
              />
            </div>
            <div
              className={`text-2xl font-black font-mono mt-1 leading-none ${
                snapshot.operacao.atrasadosCount > 0
                  ? isDark ? 'text-rose-300' : 'text-rose-600'
                  : isDark ? 'text-emerald-300' : 'text-emerald-600'
              }`}
            >
              {snapshot.operacao.atrasadosCount}
            </div>
            <div className={`text-[11px] mt-1.5 leading-tight ${mutedCls}`}>
              Em andamento fora do prazo
            </div>
          </Link>
        )}

        {snapshot.operacao.canRetornos && (
          <Link
            href="/bi/retornos"
            title="Andamentos de erros e devoluções internas registrados no mês atual"
            className={`group rounded-xl border p-3.5 transition block min-w-0 ${tileCls} ${
              isDark ? 'hover:border-amber-400/40 hover:bg-white/[0.05]' : 'hover:border-amber-400/60 hover:bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className={`text-[10px] font-mono uppercase tracking-wide ${mutedCls}`}>
                Andamentos de Erros
              </span>
              <ArrowRight
                className={`h-3 w-3 shrink-0 opacity-40 transition-transform group-hover:translate-x-0.5 group-hover:opacity-90 ${mutedCls}`}
              />
            </div>
            <div
              className={`text-2xl font-black font-mono mt-1 leading-none ${
                snapshot.operacao.retornosMesCount > 0
                  ? isDark ? 'text-amber-200' : 'text-amber-700'
                  : isDark ? 'text-emerald-300' : 'text-emerald-600'
              }`}
            >
              {snapshot.operacao.retornosMesCount}
            </div>
            <div className={`text-[11px] mt-1.5 leading-tight ${mutedCls}`}>
              Devoluções internas no mês
            </div>
          </Link>
        )}

        {snapshot.operacao.canCv && (
          <Link
            href={snapshot.operacao.canCvImpressao ? '/cartorio-virtual/impressao' : '/cartorio-virtual'}
            title="Pedidos de certidões do Cartório Virtual que ainda aguardam verificação do escrevente"
            className={`group rounded-xl border p-3.5 transition block min-w-0 ${tileCls} ${
              isDark ? 'hover:border-cyan-400/40 hover:bg-white/[0.05]' : 'hover:border-cyan-500/60 hover:bg-white'
            }`}
          >
            <div className="flex items-center justify-between gap-1.5">
              <span className={`text-[10px] font-mono uppercase tracking-wide ${mutedCls}`}>
                Cartório Virtual
              </span>
              <ArrowRight
                className={`h-3 w-3 shrink-0 opacity-40 transition-transform group-hover:translate-x-0.5 group-hover:opacity-90 ${mutedCls}`}
              />
            </div>
            <div className={`text-2xl font-black font-mono mt-1 leading-none ${isDark ? 'text-cyan-200' : 'text-cyan-700'}`}>
              {snapshot.operacao.cvPendentesCount}
            </div>
            <div className={`text-[11px] mt-1.5 leading-tight ${mutedCls}`}>
              Sem verificação do escrevente
            </div>
          </Link>
        )}
      </div>

      {snapshot.operacao.topAtrasados.length > 0 ? (
        <div className={`space-y-1.5 border-t pt-3 ${dividerCls}`}>
          <div className="flex items-center justify-between gap-2">
            <div className={`text-[10px] font-mono uppercase ${mutedCls}`}>
              Maiores atrasos em andamento · clique para abrir ficha
            </div>
            {snapshot.operacao.atrasadosCount > snapshot.operacao.topAtrasados.length &&
              (snapshot.operacao.canMetas || snapshot.operacao.canPrazos) && (
                <Link
                  href={snapshot.operacao.canMetas ? '/bi/metas' : '/bi'}
                  className={`text-[11px] whitespace-nowrap shrink-0 ${cyanLinkCls}`}
                >
                  Ver todos ({snapshot.operacao.atrasadosCount}) →
                </Link>
              )}
          </div>
          {snapshot.operacao.topAtrasados.map((item) => (
            <div
              key={item.protocolo}
              className={`flex items-center justify-between gap-2 text-xs rounded-lg border px-2.5 py-1.5 transition ${rowCls}`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <ProtocoloLink
                  protocolo={item.protocolo}
                  variante="amber"
                  showIcon
                  className={isDark ? '' : '!text-amber-700 hover:!text-amber-900'}
                />
                <span className={`truncate ${mutedCls}`}>{item.natureza || '—'}</span>
              </div>
              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold shrink-0 ${
                  isDark
                    ? 'border-rose-500/30 bg-rose-500/15 text-rose-300'
                    : 'border-rose-200 bg-rose-50 text-rose-700'
                }`}
              >
                {item.diasAtraso}d
              </span>
            </div>
          ))}
        </div>
      ) : snapshot.operacao.canPrazos || snapshot.operacao.canMetas ? (
        <div className={`border-t pt-3 text-xs ${dividerCls} ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
          Nenhum protocolo em andamento com atraso ativo.
        </div>
      ) : null}
    </div>
  ) : null;

  const qualificacaoCardsCount = snapshot.qualificacao
    ? Number(snapshot.qualificacao.canMesa) +
      Number(snapshot.qualificacao.canPainelOficial) +
      Number(snapshot.qualificacao.canModelos) +
      Number(snapshot.qualificacao.canBaseIa)
    : 0;
  const qualificacaoGridCls =
    qualificacaoCardsCount <= 1
      ? 'grid-cols-1'
      : qualificacaoCardsCount === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : qualificacaoCardsCount === 3
          ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';

  const QualificacaoWidget =
    snapshot.qualificacao && qualificacaoCardsCount > 0 ? (
      <div className={`rounded-2xl border p-5 space-y-4 ${cardCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
                isDark
                  ? 'border-indigo-500/30 bg-indigo-500/15 text-indigo-300'
                  : 'border-indigo-200 bg-indigo-50 text-indigo-700'
              }`}
            >
              <Scale className="h-4 w-4" />
            </div>
            <div>
              <h2 className={`text-sm font-bold ${titleCls}`}>Qualificação Registral</h2>
              <p className={`text-[11px] ${mutedCls}`}>
                Assistente Registral · Conferência de Títulos · Produtividade & Acervo
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            {snapshot.qualificacao.canMesa && (
              <Link href="/qualificacao-registral" className={indigoLinkCls}>
                Abrir Assistente →
              </Link>
            )}
            {snapshot.qualificacao.canPainelOficial && (
              <Link href="/qualificacao-registral/painel-oficial" className={violetLinkCls}>
                Painel do Oficial →
              </Link>
            )}
          </div>
        </div>

        <div className={`grid ${qualificacaoGridCls} gap-3`}>
          {snapshot.qualificacao.canMesa && (
            <Link
              href="/qualificacao-registral"
              className={`group rounded-xl border p-3.5 transition flex flex-col gap-2 min-w-0 ${tileCls} ${
                isDark ? 'hover:border-indigo-400/45 hover:bg-white/[0.05]' : 'hover:border-indigo-400/70 hover:bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className={`inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wide ${mutedCls}`}>
                  <FileCheck2 className="h-3.5 w-3.5 text-indigo-500" />
                  Assistente Registral
                </span>
                <ArrowRight
                  className={`h-3 w-3 shrink-0 opacity-40 transition-transform group-hover:translate-x-0.5 group-hover:opacity-90 ${mutedCls}`}
                />
              </div>
              <div>
                <div className={`text-2xl font-black font-mono leading-none ${titleCls}`}>
                  {snapshot.qualificacao.disponiveisConferenciaCount}
                </div>
                <div className={`text-[11px] mt-1 ${mutedCls}`}>
                  {snapshot.qualificacao.disponiveisConferenciaCount === 1
                    ? 'protocolo disponível para conferência'
                    : 'protocolos disponíveis para conferência'}
                </div>
              </div>
              <div className={`text-[10.5px] leading-snug ${mutedCls}`}>
                Seu apoio na conferência · Produtividade diária (PDF)
              </div>
              <div className={`mt-auto text-[11px] ${indigoLinkCls}`}>Abrir Assistente →</div>
            </Link>
          )}

          {snapshot.qualificacao.canPainelOficial && (
            <Link
              href="/qualificacao-registral/painel-oficial"
              className={`group rounded-xl border p-3.5 transition flex flex-col gap-2 min-w-0 ${tileCls} ${
                isDark ? 'hover:border-amber-400/45 hover:bg-white/[0.05]' : 'hover:border-amber-400/70 hover:bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className={`inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wide ${mutedCls}`}>
                  <ShieldCheck className="h-3.5 w-3.5 text-amber-500" />
                  Painel do Oficial
                </span>
                <ArrowRight
                  className={`h-3 w-3 shrink-0 opacity-40 transition-transform group-hover:translate-x-0.5 group-hover:opacity-90 ${mutedCls}`}
                />
              </div>
              <div>
                <div
                  className={`text-2xl font-black font-mono leading-none ${
                    snapshot.qualificacao.dossiesTotalAtivosCount > 0
                      ? isDark ? 'text-amber-300' : 'text-amber-700'
                      : isDark ? 'text-emerald-300' : 'text-emerald-600'
                  }`}
                >
                  {snapshot.qualificacao.dossiesTotalAtivosCount}
                </div>
                <div className={`text-[11px] mt-1 ${mutedCls}`}>dossiês na qualificação FIORIX</div>
              </div>
              <div className="flex flex-wrap gap-1 pt-0.5">
                <span
                  className={`rounded-full border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
                    isDark
                      ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  }`}
                >
                  Conferidos: {snapshot.qualificacao.dossiesAprovadosCount}
                </span>
                <span
                  className={`rounded-full border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
                    isDark
                      ? 'border-sky-500/35 bg-sky-500/15 text-sky-200'
                      : 'border-sky-300 bg-sky-50 text-sky-800'
                  }`}
                >
                  Em conf.: {snapshot.qualificacao.dossiesEmAnaliseCount}
                </span>
                <span
                  className={`rounded-full border px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
                    isDark
                      ? 'border-rose-500/35 bg-rose-500/15 text-rose-200'
                      : 'border-rose-300 bg-rose-50 text-rose-800'
                  }`}
                >
                  Devolvidos: {snapshot.qualificacao.dossiesDevolvidosCount}
                </span>
              </div>
              <div className={`text-[10.5px] leading-snug ${mutedCls}`}>
                WebRI aguard. pagamento (45d): {snapshot.qualificacao.webriAguardandoPagamentoCount}
              </div>
              <div className={`mt-auto text-[11px] ${amberLinkCls}`}>
                Abrir Painel do Oficial →
              </div>
            </Link>
          )}

          {snapshot.qualificacao.canModelos && (
            <Link
              href="/qualificacao-registral/modelos-nota"
              className={`group rounded-xl border p-3.5 transition flex flex-col gap-2 min-w-0 ${tileCls} ${
                isDark ? 'hover:border-cyan-400/45 hover:bg-white/[0.05]' : 'hover:border-cyan-500/70 hover:bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className={`inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wide ${mutedCls}`}>
                  <BookOpen className="h-3.5 w-3.5 text-cyan-500" />
                  Modelos de Nota & Acervo
                </span>
                <ArrowRight
                  className={`h-3 w-3 shrink-0 opacity-40 transition-transform group-hover:translate-x-0.5 group-hover:opacity-90 ${mutedCls}`}
                />
              </div>
              <div>
                <div className={`text-2xl font-black font-mono leading-none ${isDark ? 'text-cyan-200' : 'text-cyan-700'}`}>
                  {snapshot.qualificacao.modelosNotaAtivosCount}
                </div>
                <div className={`text-[11px] mt-1 ${mutedCls}`}>modelos curados ativos 7º RI</div>
              </div>
              <div className={`text-[11px] leading-snug ${mutedCls}`}>
                {snapshot.qualificacao.acervoNotas7RiCount.toLocaleString('pt-BR')} notas históricas do acervo indexadas
              </div>
              {snapshot.qualificacao.aprendizadosWebriCount > 0 ? (
                <span
                  className={`inline-flex w-fit rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-none ${
                    isDark
                      ? 'border-cyan-500/35 bg-cyan-500/15 text-cyan-200'
                      : 'border-cyan-300 bg-cyan-50 text-cyan-800'
                  }`}
                >
                  +{snapshot.qualificacao.aprendizadosWebriCount} aprendizado(s) WebRI (
                  {snapshot.qualificacao.tesesAprendidasWebriCount} teses)
                </span>
              ) : (
                <div className={`text-[10.5px] leading-snug ${mutedCls}`}>
                  Aprendizado direto do WebRI ativo
                </div>
              )}
              <div className={`mt-auto text-[11px] ${cyanLinkCls}`}>Abrir Biblioteca →</div>
            </Link>
          )}

          {snapshot.qualificacao.canBaseIa && (
            <Link
              href="/qualificacao-registral/base-ia"
              className={`group rounded-xl border p-3.5 transition flex flex-col gap-2 min-w-0 ${tileCls} ${
                isDark ? 'hover:border-violet-400/45 hover:bg-white/[0.05]' : 'hover:border-violet-400/70 hover:bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className={`inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wide ${mutedCls}`}>
                  <Sparkles className="h-3.5 w-3.5 text-violet-500" />
                  Base Jurídica IA & Prompts
                </span>
                <ArrowRight
                  className={`h-3 w-3 shrink-0 opacity-40 transition-transform group-hover:translate-x-0.5 group-hover:opacity-90 ${mutedCls}`}
                />
              </div>
              <div>
                <div className={`text-2xl font-black font-mono leading-none ${isDark ? 'text-violet-300' : 'text-violet-700'}`}>
                  {snapshot.qualificacao.promptsAtos7RiCount}
                </div>
                <div className={`text-[11px] mt-1 ${mutedCls}`}>prompts mestres de atos 7º RI</div>
              </div>
              <div className={`text-[11px] leading-snug ${mutedCls}`}>
                {snapshot.qualificacao.normasAtivasCount} normas ·{' '}
                {snapshot.qualificacao.chunksJuridicosTotal} trechos (
                {snapshot.qualificacao.chunksVetorizadosCount} vetores)
              </div>
              <div className={`mt-auto text-[11px] ${violetLinkCls}`}>Consultar Base IA →</div>
            </Link>
          )}
        </div>
      </div>
    ) : null;

  type DocumentalCardItem = {
    id: string;
    label: string;
    href: string;
    desc: string;
    icon: React.ReactNode;
    hoverCls: string;
    value: number | null;
  };
  const documentalItems: DocumentalCardItem[] = [];
  if (snapshot.documental) {
    if (snapshot.documental.canManifestacoes) {
      documentalItems.push({
        id: 'doc-manifestacoes',
        label: 'Manifestações',
        href: '/gestao-documental',
        desc: 'Pesquisa de arquivos e formulários',
        icon: <FileText className="h-3.5 w-3.5 text-cyan-500" />,
        hoverCls: isDark ? 'hover:border-cyan-400/45 hover:bg-white/[0.05]' : 'hover:border-cyan-500/70 hover:bg-white',
        value: null,
      });
    }
    if (snapshot.documental.canPesquisa) {
      documentalItems.push({
        id: 'doc-pesquisa',
        label: 'Pesquisa Registral',
        href: '/gestao-documental/pesquisa',
        desc: 'Indicador Real, Pessoal e OCR IA',
        icon: <Search className="h-3.5 w-3.5 text-indigo-500" />,
        hoverCls: isDark ? 'hover:border-indigo-400/45 hover:bg-white/[0.05]' : 'hover:border-indigo-400/70 hover:bg-white',
        value: null,
      });
    }
    if (snapshot.documental.canVisualizador) {
      documentalItems.push({
        id: 'doc-visualizador',
        label: 'Visualizador',
        href: '/gestao-documental/visualizador',
        desc: 'Matrículas (.KEN) e PDFs',
        icon: <Eye className="h-3.5 w-3.5 text-violet-500" />,
        hoverCls: isDark ? 'hover:border-violet-400/45 hover:bg-white/[0.05]' : 'hover:border-violet-400/70 hover:bg-white',
        value: null,
      });
    }
    if (snapshot.documental.canConferencia) {
      documentalItems.push({
        id: 'doc-conferencia',
        label: 'Em Conferência',
        href: '/gestao-documental/conferencia',
        desc: 'formulário(s) aguardando Oficial',
        icon: <Clock3 className="h-3.5 w-3.5 text-amber-500" />,
        hoverCls: isDark ? 'hover:border-amber-400/45 hover:bg-white/[0.05]' : 'hover:border-amber-400/70 hover:bg-white',
        value: snapshot.documental.emConferenciaCount,
      });
    }
    if (snapshot.documental.canArquivo) {
      documentalItems.push({
        id: 'doc-arquivo',
        label: 'Arquivo',
        href: '/gestao-documental/arquivo',
        desc: 'manifestação(ões) finalizada(s)',
        icon: <FolderArchive className="h-3.5 w-3.5 text-emerald-500" />,
        hoverCls: isDark ? 'hover:border-emerald-400/45 hover:bg-white/[0.05]' : 'hover:border-emerald-500/70 hover:bg-white',
        value: snapshot.documental.arquivadasCount,
      });
    }
    if (snapshot.documental.canAndamentos) {
      documentalItems.push({
        id: 'doc-andamentos',
        label: 'Andamentos',
        href: '/gestao-documental/historico',
        desc: 'Histórico e rascunhos',
        icon: <History className="h-3.5 w-3.5 text-slate-500" />,
        hoverCls: isDark ? 'hover:border-cyan-400/45 hover:bg-white/[0.05]' : 'hover:border-cyan-500/70 hover:bg-white',
        value: null,
      });
    }
  }

  const documentalGridCls =
    documentalItems.length <= 1
      ? 'grid-cols-1'
      : documentalItems.length === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : documentalItems.length === 3
          ? 'grid-cols-1 sm:grid-cols-3'
          : documentalItems.length === 4
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
            : documentalItems.length === 5
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-5'
              : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6';

  const DocumentalWidget =
    snapshot.documental && documentalItems.length > 0 ? (
      <div className={`rounded-2xl border p-5 space-y-4 ${cardCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
                isDark
                  ? 'border-cyan-500/30 bg-cyan-500/15 text-cyan-300'
                  : 'border-cyan-200 bg-cyan-50 text-cyan-700'
              }`}
            >
              <FileText className="h-4 w-4" />
            </div>
            <div>
              <h2 className={`text-sm font-bold ${titleCls}`}>Gestão Documental</h2>
              <p className={`text-[11px] ${mutedCls}`}>
                Manifestações em Processo · Pesquisa, Visualizador & Conferência
              </p>
            </div>
          </div>
          <Link href={documentalItems[0].href} className={`text-xs whitespace-nowrap ${cyanLinkCls}`}>
            {snapshot.documental.canManifestacoes
              ? 'Abrir Manifestações →'
              : `Abrir ${documentalItems[0].label} →`}
          </Link>
        </div>

        <div className={`grid ${documentalGridCls} gap-2.5`}>
          {documentalItems.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              className={`group rounded-xl border p-3.5 transition flex flex-col gap-1.5 min-w-0 ${tileCls} ${item.hoverCls}`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className={`inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wide min-w-0 ${mutedCls}`}>
                  <span className="shrink-0">{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </span>
                <ArrowRight
                  className={`h-3 w-3 shrink-0 opacity-40 transition-transform group-hover:translate-x-0.5 group-hover:opacity-90 ${mutedCls}`}
                />
              </div>
              {item.value !== null && (
                <div
                  className={`text-2xl font-black font-mono leading-none mt-0.5 ${
                    item.id === 'doc-conferencia' && item.value > 0
                      ? isDark ? 'text-amber-300' : 'text-amber-700'
                      : titleCls
                  }`}
                >
                  {item.value}
                </div>
              )}
              <div className={`text-[11px] leading-snug ${mutedCls}`}>{item.desc}</div>
            </Link>
          ))}
        </div>
      </div>
    ) : null;

  const RegistralWidget = snapshot.registral ? (
    <div className={`rounded-2xl border p-5 space-y-3.5 ${cardCls}`}>
      <div className="flex items-center gap-2.5">
        <div
          className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
            isDark
              ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700'
          }`}
        >
          <MapPin className="h-4 w-4" />
        </div>
        <div>
          <h2 className={`text-sm font-bold ${titleCls}`}>Obrigações Registrais (ONR)</h2>
          <p className={`text-[11px] ${mutedCls}`}>Mapa Registral (ITN 003) & Central REURB</p>
        </div>
      </div>

      <div
        className={`grid grid-cols-1 ${
          snapshot.registral.canMapa && snapshot.registral.canReurb ? 'sm:grid-cols-2' : ''
        } gap-3`}
      >
        {snapshot.registral.canMapa && (
          <Link
            href={
              snapshot.registral.mapa
                ? `/mapa-registral?ano=${snapshot.registral.mapa.ano}&mes=${snapshot.registral.mapa.mes}`
                : '/mapa-registral'
            }
            className={`rounded-xl border p-3.5 transition flex flex-col gap-1 min-w-0 ${tileCls} ${
              isDark ? 'hover:border-cyan-400/35' : 'hover:border-cyan-500/60 hover:bg-white'
            }`}
          >
            <div className={`text-[10px] font-mono uppercase ${mutedCls}`}>Mapa Registral</div>
            {snapshot.registral.mapa ? (
              <>
                <div className={`text-sm font-bold ${titleCls}`}>
                  Comp. {String(snapshot.registral.mapa.mes).padStart(2, '0')}/{snapshot.registral.mapa.ano}
                </div>
                <div className={`text-[11px] ${mutedCls}`}>
                  {formatMapaRegistralStatus(snapshot.registral.mapa.status)} · {snapshot.registral.mapa.qtdAptos} aptos ·{' '}
                  {snapshot.registral.mapa.qtdComPendencia} pend.
                </div>
              </>
            ) : (
              <div className={`text-xs ${mutedCls}`}>Nenhuma competência aberta.</div>
            )}
            <div className={`mt-auto pt-0.5 text-[11px] ${cyanLinkCls}`}>Abrir Mapa Registral →</div>
          </Link>
        )}

        {snapshot.registral.canReurb && (
          <Link
            href="/reurb"
            className={`rounded-xl border p-3.5 transition flex flex-col gap-1 min-w-0 ${tileCls} ${
              isDark ? 'hover:border-indigo-400/35' : 'hover:border-indigo-500/60 hover:bg-white'
            }`}
          >
            <div className={`text-[10px] font-mono uppercase ${mutedCls}`}>Central REURB</div>
            <div className={`text-sm font-bold leading-snug ${titleCls}`}>
              {snapshot.registral.reurbPendentesCount} com pendência
            </div>
            <div className={`text-[11px] ${mutedCls}`}>Regularizações fundiárias</div>
            <div className={`mt-auto pt-0.5 text-[11px] ${indigoLinkCls}`}>Abrir Central REURB →</div>
          </Link>
        )}
      </div>
    </div>
  ) : null;

  const rhTilesCount = snapshot.rh
    ? (snapshot.rh.canGestaoComunicados ? 2 : 0) +
      Number(snapshot.rh.canRhAtivacaoAcesso) +
      Number(snapshot.rh.canRhHolerites) +
      Number(snapshot.rh.canAprendaMais)
    : 0;
  const rhGridCls =
    rhTilesCount <= 1
      ? 'grid-cols-1'
      : rhTilesCount === 2
        ? 'grid-cols-2'
        : rhTilesCount === 3
          ? 'grid-cols-1 sm:grid-cols-3'
          : rhTilesCount === 4
            ? 'grid-cols-2 sm:grid-cols-4'
            : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5';

  const RhWidget = snapshot.rh ? (
    <div className={`rounded-2xl border p-5 space-y-4 ${cardCls}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
              isDark
                ? 'border-indigo-500/25 bg-indigo-500/10 text-indigo-300'
                : 'border-indigo-200 bg-indigo-50 text-indigo-700'
            }`}
          >
            <Users className="h-4 w-4" />
          </div>
          <div>
            <h2 className={`text-sm font-bold ${titleCls}`}>Pessoas, RH & Aprenda Mais</h2>
            <p className={`text-[11px] ${mutedCls}`}>Ciências da equipe, acessos, férias e competência atual</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {snapshot.rh.canGestaoComunicados && (
            <Link href="/sistema/pessoas/comunicados" className={`text-xs whitespace-nowrap ${indigoLinkCls}`}>
              Comunicados →
            </Link>
          )}
          {snapshot.rh.canRhAtivacaoAcesso && (
            <Link
              href="/sistema/pessoas/ativacao-acesso"
              className={`text-xs whitespace-nowrap ${
                isDark
                  ? 'font-semibold text-violet-300 hover:text-violet-200'
                  : 'font-semibold text-violet-700 hover:text-violet-800'
              }`}
            >
              Ativação →
            </Link>
          )}
        </div>
      </div>

      {rhTilesCount > 0 && (
        <div className={`grid ${rhGridCls} gap-2.5`}>
          {snapshot.rh.canGestaoComunicados && (
            <Link
              href="/sistema/pessoas/comunicados"
              className={`rounded-xl border p-3 transition block ${tileCls} ${
                isDark ? 'hover:border-indigo-400/40 hover:bg-white/[0.05]' : 'hover:border-indigo-400/60 hover:bg-white'
              }`}
            >
              <div className={`text-[10px] font-mono uppercase ${mutedCls}`}>Vigentes</div>
              <div className={`text-lg font-black font-mono mt-0.5 ${titleCls}`}>
                {snapshot.rh.comunicadosVigentes}
              </div>
            </Link>
          )}
          {snapshot.rh.canGestaoComunicados && (
            <Link
              href="/sistema/pessoas/comunicados"
              className={`rounded-xl border p-3 transition block ${tileCls} ${
                isDark ? 'hover:border-amber-400/40 hover:bg-white/[0.05]' : 'hover:border-amber-400/60 hover:bg-white'
              }`}
            >
              <div className={`text-[10px] font-mono uppercase ${mutedCls}`}>Ciências Equipe</div>
              <div className={`text-lg font-black font-mono mt-0.5 ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                {snapshot.rh.cienciasPendentesEquipe}
              </div>
            </Link>
          )}
          {snapshot.rh.canRhAtivacaoAcesso && (
            <Link
              href="/sistema/pessoas/ativacao-acesso"
              className={`rounded-xl border p-3 transition block ${tileCls} ${
                isDark ? 'hover:border-violet-400/40 hover:bg-white/[0.05]' : 'hover:border-violet-400/60 hover:bg-white'
              }`}
            >
              <div className={`flex items-center gap-1 text-[10px] font-mono uppercase ${mutedCls}`}>
                <UserCheck className="h-3 w-3 shrink-0" />
                <span className="truncate">Ativação</span>
              </div>
              <div className="flex items-baseline gap-1.5 mt-0.5 flex-wrap">
                <span className={`text-lg font-black font-mono ${isDark ? 'text-violet-300' : 'text-violet-700'}`}>
                  {snapshot.rh.ativacaoPendentesCount}
                </span>
                {snapshot.rh.trocasEmailPendentesCount > 0 ? (
                  <span
                    className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold whitespace-nowrap ${
                      isDark
                        ? 'border-amber-500/30 bg-amber-500/15 text-amber-300'
                        : 'border-amber-200 bg-amber-50 text-amber-700'
                    }`}
                  >
                    +{snapshot.rh.trocasEmailPendentesCount} aprov.
                  </span>
                ) : (
                  <span className={`text-[10px] ${mutedCls}`}>pend.</span>
                )}
              </div>
            </Link>
          )}
          {snapshot.rh.canRhHolerites && (
            <Link
              href="/sistema/pessoas/holerites"
              className={`rounded-xl border p-3 transition block ${tileCls} ${
                isDark ? 'hover:border-cyan-400/40 hover:bg-white/[0.05]' : 'hover:border-cyan-500/60 hover:bg-white'
              }`}
            >
              <div className={`text-[10px] font-mono uppercase ${mutedCls}`}>Holerites (Mês)</div>
              <div className={`text-lg font-black font-mono mt-0.5 ${isDark ? 'text-cyan-200' : 'text-cyan-700'}`}>
                {snapshot.rh.holeritesMesCount}
              </div>
            </Link>
          )}
          {snapshot.rh.canAprendaMais && (
            <Link
              href="/aprenda-mais"
              className={`rounded-xl border p-3 transition block ${tileCls} ${
                isDark ? 'hover:border-emerald-400/40 hover:bg-white/[0.05]' : 'hover:border-emerald-500/60 hover:bg-white'
              }`}
            >
              <div className={`text-[10px] font-mono uppercase ${mutedCls}`}>Aprenda Mais</div>
              <div className={`text-lg font-black font-mono mt-0.5 ${isDark ? 'text-emerald-300' : 'text-emerald-600'}`}>
                {snapshot.rh.temasAprendaMaisCount}
              </div>
            </Link>
          )}
        </div>
      )}

      {snapshot.rh.canRhFerias && snapshot.rh.feriasProximas.length > 0 && (
        <div className={`space-y-1.5 border-t pt-3 ${dividerCls}`}>
          <div className={`text-[10px] font-mono uppercase ${mutedCls}`}>
            Próximas férias previstas (45 dias)
          </div>
          {snapshot.rh.feriasProximas.map((f) => (
            <div
              key={f.id}
              className={`flex items-center justify-between gap-2 text-xs rounded-lg border px-2.5 py-1.5 ${tileCls}`}
            >
              <span className={`truncate ${bodyCls}`}>{f.nome}</span>
              <span className={`font-mono font-semibold shrink-0 ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                {fmtDateBr(f.dataInicio)} · {f.dias}d
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  ) : null;

  const IntegracoesWidget = snapshot.integracoes ? (() => {
    const intg = snapshot.integracoes;
    const opsOrParamsHref = intg.canCentralOperacoes
      ? '/sistema/operacoes'
      : '/configuracoes/parametros';
    const items = [
      {
        key: 'nextqs',
        label: 'NextQS',
        href: '/configuracoes/parametros',
        status: intg.nextqs.status,
        detail: intg.nextqs.lastSyncAt
          ? `Sinc. ${fmtDateBr(intg.nextqs.lastSyncAt)}`
          : 'Filas & senhas',
        icon: Sparkles,
        iconCls: isDark ? 'text-violet-300' : 'text-violet-700',
        hoverCls: isDark ? 'hover:border-violet-400/40' : 'hover:border-violet-400/60',
      },
      {
        key: 'google',
        label: 'Google Avaliações',
        href: '/configuracoes',
        status: intg.google.status,
        detail: 'OAuth & reputação',
        icon: Star,
        iconCls: isDark ? 'text-amber-300' : 'text-amber-600',
        hoverCls: isDark ? 'hover:border-amber-400/40' : 'hover:border-amber-400/60',
      },
      {
        key: 'connector',
        label: 'Connector',
        href: opsOrParamsHref,
        status: intg.connector.status,
        detail:
          intg.connector.totalNodes > 0
            ? `${intg.connector.activeVersion ? `${intg.connector.activeVersion} · ` : ''}${intg.connector.onlineCount}/${intg.connector.totalNodes} online`
            : 'WebRI & SiplanIA',
        icon: Server,
        iconCls: isDark ? 'text-cyan-300' : 'text-cyan-700',
        hoverCls: isDark ? 'hover:border-cyan-400/40' : 'hover:border-cyan-500/60',
      },
      {
        key: 'email',
        label: 'E-mail',
        href: opsOrParamsHref,
        status: intg.email.status,
        detail: intg.email.provider ?? 'Não definido',
        icon: Mail,
        iconCls: isDark ? 'text-indigo-300' : 'text-indigo-700',
        hoverCls: isDark ? 'hover:border-indigo-400/40' : 'hover:border-indigo-400/60',
      },
      {
        key: 'whatsapp',
        label: 'WhatsApp',
        href: opsOrParamsHref,
        status: intg.whatsapp.status,
        detail:
          intg.whatsapp.provider || intg.whatsapp.recipientsCount > 0
            ? `${intg.whatsapp.provider ?? 'Alertas'} · ${intg.whatsapp.recipientsCount} dest.`
            : 'Não configurado',
        icon: MessageSquare,
        iconCls: isDark ? 'text-emerald-300' : 'text-emerald-700',
        hoverCls: isDark ? 'hover:border-emerald-400/40' : 'hover:border-emerald-500/60',
      },
    ];

    return (
      <div className={`rounded-2xl border p-5 space-y-4 ${cardCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div
              className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
                isDark
                  ? 'border-cyan-500/25 bg-cyan-500/10 text-cyan-300'
                  : 'border-cyan-200 bg-cyan-50 text-cyan-700'
              }`}
            >
              <Plug className="h-4 w-4" />
            </div>
            <div>
              <h2 className={`text-sm font-bold ${titleCls}`}>Integrações da Serventia</h2>
              <p className={`text-[11px] ${mutedCls}`}>
                NextQS · Google · WebRI/SiplanIA · E-mail · WhatsApp
              </p>
            </div>
          </div>
          <Link href="/configuracoes/parametros" className={`text-xs whitespace-nowrap ${cyanLinkCls}`}>
            Parâmetros →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {items.map((item) => {
            const Icon = item.icon;
            const badge = getIntegrationBadgeMeta(item.status, isDark);
            return (
              <Link
                key={item.key}
                href={item.href}
                className={`group rounded-xl border p-3.5 transition flex flex-col justify-between gap-2.5 ${tileCls} ${
                  isDark ? 'hover:bg-white/[0.05]' : 'hover:bg-white'
                } ${item.hoverCls}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Icon className={`h-3.5 w-3.5 shrink-0 ${item.iconCls}`} />
                    <span className={`text-[11px] font-bold truncate ${titleCls}`}>
                      {item.label}
                    </span>
                  </div>
                  <ArrowRight className={`h-3 w-3 shrink-0 transition group-hover:translate-x-0.5 ${mutedCls}`} />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                  <span className={`text-[10px] font-mono truncate ${mutedCls}`}>
                    {item.detail}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    );
  })() : null;

  const PendenciasWidget = (
    <div className={`rounded-2xl border p-5 space-y-3.5 ${cardCls}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
              snapshot.pendencias.counts.total > 0
                ? isDark
                  ? 'border-amber-500/30 bg-amber-500/15 text-amber-300'
                  : 'border-amber-300 bg-amber-50 text-amber-700'
                : isDark
                  ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-700'
            }`}
          >
            <Bell className="h-4 w-4" />
          </div>
          <div>
            <h2 className={`text-sm font-bold ${titleCls}`}>Minhas Pendências</h2>
            <p className={`text-[11px] ${mutedCls}`}>
              {snapshot.pendencias.counts.total > 0
                ? `${snapshot.pendencias.counts.total} item(ns) aguardando sua ação`
                : 'Tudo em dia'}
            </p>
          </div>
        </div>
        <Link href="/pendencias" className={`text-xs whitespace-nowrap ${cyanLinkCls}`}>
          Central →
        </Link>
      </div>

      {snapshot.pendencias.items.length === 0 ? (
        <div
          className={`rounded-xl border p-4 flex items-center gap-2.5 text-xs ${
            isDark
              ? 'border-emerald-500/20 bg-emerald-500/[0.04] text-emerald-200'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>Nenhuma ciência, mensagem ou lembrete pendente no momento.</span>
        </div>
      ) : (
        <div className="space-y-2">
          {snapshot.pendencias.items.slice(0, 6).map((item) => (
            <Link
              key={item.id}
              href={item.href}
              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 transition ${rowCls}`}
            >
              <div className="min-w-0">
                <div className={`text-xs font-bold truncate ${titleCls}`}>{item.titulo}</div>
                <div className={`text-[10.5px] truncate ${mutedCls}`}>{item.subtitulo}</div>
              </div>
              <ArrowRight className={`h-3.5 w-3.5 shrink-0 ${isDark ? 'text-cyan-300' : 'text-cyan-700'}`} />
            </Link>
          ))}
        </div>
      )}
    </div>
  );

  const AgendaWidget = snapshot.canAgenda ? (
    <div className={`rounded-2xl border p-5 space-y-3.5 ${cardCls}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
              isDark
                ? 'border-violet-500/25 bg-violet-500/10 text-violet-300'
                : 'border-violet-200 bg-violet-50 text-violet-700'
            }`}
          >
            <Calendar className="h-4 w-4" />
          </div>
          <div>
            <h2 className={`text-sm font-bold ${titleCls}`}>Próximos Compromissos & Prazos</h2>
            <p className={`text-[11px] ${mutedCls}`}>Próximos compromissos e prazos automáticos</p>
          </div>
        </div>
        <Link href="/agenda" className={`text-xs whitespace-nowrap ${violetLinkCls}`}>
          Abrir Agenda →
        </Link>
      </div>

      {snapshot.agenda.length === 0 ? (
        <p className={`text-xs py-2 ${mutedCls}`}>Nenhum compromisso ou prazo nos próximos dias.</p>
      ) : (
        <div className="space-y-2">
          {snapshot.agenda.map((ev) => (
            <Link
              key={ev.id}
              href={
                ev.isAutoGenerated && ev.targetHref
                  ? ev.targetHref
                  : `/agenda?event=${encodeURIComponent(ev.eventId)}`
              }
              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition ${rowCls} ${
                isDark ? 'hover:border-violet-400/35' : 'hover:border-violet-400/60'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="h-2.5 w-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: ev.color || '#6366F1' }}
                />
                <div className="min-w-0">
                  <div className={`text-xs font-semibold truncate ${titleCls}`}>{ev.title}</div>
                  <div className={`text-[10px] truncate ${mutedCls}`}>
                    {ev.localStartDate.split('-').reverse().join('/')}
                    {ev.allDay ? ' · Dia todo' : ` · ${ev.localStartTime}`}
                    {ev.isAutoGenerated ? ' · Automático' : ''}
                  </div>
                </div>
              </div>
              {ev.isOverdue && (
                <span
                  className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold shrink-0 ${
                    isDark ? 'bg-rose-500/20 text-rose-200' : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  Atrasado
                </span>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  ) : null;

  const GoogleWidget = snapshot.google ? (
    <div className={`rounded-2xl border p-5 space-y-3.5 ${cardCls}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex h-9 w-9 items-center justify-center rounded-xl border ${
              isDark
                ? 'border-amber-500/25 bg-amber-500/10 text-amber-300'
                : 'border-amber-200 bg-amber-50 text-amber-700'
            }`}
          >
            <Star className="h-4 w-4" />
          </div>
          <div>
            <h2 className={`text-sm font-bold ${titleCls}`}>Reputação no Google</h2>
            <p className={`text-[11px] ${mutedCls}`}>Widget resumido · dados reais</p>
          </div>
        </div>
        {(snapshot.google.canEstatisticas || snapshot.google.canAvaliacoes) && (
          <Link
            href={snapshot.google.canEstatisticas ? '/estatisticas' : '/avaliacoes'}
            className={`text-xs whitespace-nowrap ${amberLinkCls}`}
          >
            Ver painel completo →
          </Link>
        )}
      </div>

      {!snapshot.google.isConnected && snapshot.google.totalReviews === 0 ? (
        <div
          className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
            isDark
              ? 'border-amber-500/25 bg-amber-500/[0.04] text-amber-200'
              : 'border-amber-200 bg-amber-50 text-amber-800'
          }`}
        >
          <span>Google ainda não conectado ou sem avaliações sincronizadas.</span>
          {snapshot.google.canConfiguracoes && (
            <Link href="/configuracoes" className="font-bold underline">
              Conectar Google →
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {(() => {
            const statsHref = snapshot.google!.canEstatisticas
              ? '/estatisticas'
              : snapshot.google!.canAvaliacoes
                ? '/avaliacoes'
                : null;
            const pendingHref = snapshot.google!.canAvaliacoes
              ? '/avaliacoes?status=PENDING'
              : snapshot.google!.canEstatisticas
                ? '/estatisticas'
                : null;
            const metricTileCls = `group rounded-xl border p-3 transition block min-w-0 ${tileCls} ${
              isDark ? 'hover:border-amber-400/45 hover:bg-white/[0.05]' : 'hover:border-amber-400/70 hover:bg-white'
            }`;
            const cards = [
              {
                key: 'media',
                label: 'Nota Média',
                value: snapshot.google!.notaMedia.toFixed(1),
                href: statsHref,
                valueCls: isDark ? 'text-amber-300' : 'text-amber-700',
              },
              {
                key: 'total',
                label: 'Total',
                value: String(snapshot.google!.totalReviews),
                href: statsHref,
                valueCls: titleCls,
              },
              {
                key: 'pendentes',
                label: 'Pendentes',
                value: String(snapshot.google!.pendentes),
                href: pendingHref,
                valueCls:
                  snapshot.google!.pendentes > 0
                    ? isDark ? 'text-rose-300' : 'text-rose-600'
                    : isDark ? 'text-emerald-300' : 'text-emerald-600',
              },
              {
                key: 'resp',
                label: 'Resp. (Mês)',
                value: String(snapshot.google!.respondidasMes),
                href: statsHref,
                valueCls: isDark ? 'text-emerald-300' : 'text-emerald-600',
              },
            ];
            return cards.map((card) => {
              const inner = (
                <>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className={`text-[10px] font-mono uppercase ${mutedCls}`}>
                      {card.label}
                    </span>
                    {card.href && (
                      <ArrowRight
                        className={`h-3 w-3 shrink-0 opacity-40 transition-transform group-hover:translate-x-0.5 group-hover:opacity-90 ${mutedCls}`}
                      />
                    )}
                  </div>
                  <div className={`text-lg font-black font-mono mt-0.5 ${card.valueCls}`}>
                    {card.value}
                  </div>
                </>
              );
              return card.href ? (
                <Link key={card.key} href={card.href} className={metricTileCls}>
                  {inner}
                </Link>
              ) : (
                <div key={card.key} className={`rounded-xl border p-3 ${tileCls}`}>
                  {inner}
                </div>
              );
            });
          })()}
        </div>
      )}
    </div>
  ) : null;

  const ShortcutsWidget = snapshot.shortcuts.length > 0 ? (
    <div className={`rounded-2xl border p-5 space-y-3.5 ${cardCls}`}>
      <div className="flex items-center gap-2">
        <Sparkles className={`h-4 w-4 ${isDark ? 'text-cyan-400' : 'text-cyan-700'}`} />
        <h2 className={`text-sm font-bold ${titleCls}`}>Atalhos Rápidos</h2>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {snapshot.shortcuts.map((s) => (
          <Link
            key={s.id}
            href={s.href}
            className={`group rounded-xl border px-3.5 py-3 transition flex items-center justify-between gap-2 ${rowCls}`}
          >
            <div className="min-w-0">
              <div className={`text-[9.5px] font-mono uppercase truncate ${mutedCls}`}>{s.groupLabel}</div>
              <div className={`text-xs font-bold truncate mt-0.5 ${titleCls}`}>{s.label}</div>
            </div>
            <ArrowRight
              className={`h-3.5 w-3.5 group-hover:translate-x-0.5 transition shrink-0 ${
                isDark
                  ? 'text-slate-500 group-hover:text-cyan-300'
                  : 'text-slate-400 group-hover:text-cyan-700'
              }`}
            />
          </Link>
        ))}
      </div>
    </div>
  ) : null;

  const renderPairRow = (left: React.ReactNode, right: React.ReactNode) => {
    if (!left && !right) return null;
    if (left && right) {
      return (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {left}
          {right}
        </div>
      );
    }
    return <div className="grid grid-cols-1 gap-6">{left || right}</div>;
  };

  return (
    <div className={`min-h-screen relative overflow-hidden pb-12 transition-colors ${pageBg}`}>
      {isDark && (
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute -top-32 left-1/2 h-72 w-[44rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-indigo-500/12 via-cyan-500/8 to-amber-500/8 blur-3xl" />
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/10 to-transparent" />
        </div>
      )}

      <main className="relative mx-auto max-w-[1600px] px-4 py-6 lg:px-8 lg:py-8 space-y-6">
        <PageHeader
          sectionLabel="INÍCIO"
          currentLabel="MINHA MESA"
          accentClassName={isDark ? 'text-cyan-400' : 'text-cyan-700'}
          className={isDark ? '' : 'border-slate-200/90'}
          showBackButton={false}
          srTitle="Minha Mesa"
          actions={
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Alternar tema claro/escuro da Minha Mesa"
              title={isDark ? 'Mudar para Tema Claro' : 'Mudar para Tema Escuro'}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                isDark
                  ? 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 shadow-2xs'
              }`}
            >
              {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-slate-700" />}
              <span>{isDark ? 'Tema Claro' : 'Tema Escuro'}</span>
            </button>
          }
        />

        {syncError && (
          <div
            className={`flex items-center gap-3 rounded-2xl border px-5 py-3.5 text-xs ${
              isDark
                ? 'border-rose-500/30 bg-[#0B1020]/90 text-rose-200'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            <AlertTriangle className={`h-4 w-4 shrink-0 ${isDark ? 'text-rose-400' : 'text-rose-600'}`} />
            <span>
              <strong>Erro ao sincronizar com o Google:</strong> {syncError}
            </span>
          </div>
        )}

        {syncedCount && (
          <div
            className={`flex items-center gap-3 rounded-2xl border px-5 py-3.5 text-xs ${
              isDark
                ? 'border-emerald-500/30 bg-[#0B1020]/90 text-emerald-200'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800'
            }`}
          >
            <CheckCircle2 className={`h-4 w-4 shrink-0 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`} />
            <span>
              <strong>Sincronização concluída:</strong> {syncedCount} novas avaliações importadas.
            </span>
          </div>
        )}

        {/* Saudação + Barra rápida de salto direto (Protocolo / Matrícula / Ctrl+K) */}
        <div className={`rounded-2xl border p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 ${cardCls}`}>
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className={`text-xl sm:text-2xl font-black tracking-tight ${titleCls}`}>
                {snapshot.saudacao}, {primeiroNome}!
              </h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-mono font-bold ${
                  isDark
                    ? 'border-cyan-500/25 bg-cyan-500/10 text-cyan-200'
                    : 'border-cyan-200 bg-cyan-50 text-cyan-800'
                }`}
              >
                <ShieldCheck className="h-3 w-3" />
                {PERSONA_LABEL[snapshot.persona]}
              </span>
              {snapshot.userRole === 'MASTER' && (
                <MasterOnlineUsersIndicator isMaster variant="pill" />
              )}
            </div>
            <p className={`text-xs mt-1 ${mutedCls}`}>
              Tudo o que exige sua atenção hoje, conectado em 1 clique.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {snapshot.canRastreio && (
              <form onSubmit={handleOpenProtocolo} className="flex items-center gap-1.5">
                <div className="relative">
                  <FileText
                    className={`h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${
                      isDark ? 'text-amber-300' : 'text-amber-600'
                    }`}
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    value={protInput}
                    onChange={(e) => setProtInput(e.target.value)}
                    placeholder="Nº Protocolo..."
                    className={`h-9 w-36 sm:w-40 rounded-xl border pl-9 pr-3 text-xs font-mono focus:outline-none focus:ring-2 transition ${
                      isDark
                        ? 'border-amber-400/40 bg-[#070B16] text-white placeholder:text-slate-400 focus:border-amber-300 focus:ring-amber-400/25'
                        : 'border-amber-300 bg-white text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:ring-amber-400/25'
                    }`}
                  />
                </div>
                <button
                  type="submit"
                  className="h-9 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-3 text-xs font-bold text-slate-950 hover:from-amber-400 hover:to-orange-400 transition cursor-pointer shadow-sm"
                >
                  Buscar
                </button>
              </form>
            )}

            {snapshot.canMatricula && (
              <form onSubmit={handleOpenMatricula} className="flex items-center gap-1.5">
                <div className="relative">
                  <Building2
                    className={`h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${
                      isDark ? 'text-cyan-300' : 'text-cyan-600'
                    }`}
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    value={matInput}
                    onChange={(e) => setMatInput(e.target.value)}
                    placeholder="Nº Matrícula..."
                    className={`h-9 w-36 sm:w-40 rounded-xl border pl-9 pr-3 text-xs font-mono focus:outline-none focus:ring-2 transition ${
                      isDark
                        ? 'border-cyan-400/40 bg-[#070B16] text-white placeholder:text-slate-400 focus:border-cyan-300 focus:ring-cyan-400/25'
                        : 'border-cyan-300 bg-white text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:ring-cyan-400/25'
                    }`}
                  />
                </div>
                <button
                  type="submit"
                  className="h-9 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-3 text-xs font-bold text-white hover:from-cyan-400 hover:to-blue-500 transition cursor-pointer shadow-sm"
                >
                  Buscar
                </button>
              </form>
            )}

            <button
              type="button"
              onClick={openCommandPalette}
              className={`inline-flex h-9 items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition cursor-pointer shadow-sm ${
                isDark
                  ? 'border-cyan-400/40 bg-gradient-to-r from-cyan-500/15 via-blue-500/12 to-indigo-500/15 text-slate-100 hover:border-cyan-300/70 hover:text-white'
                  : 'border-cyan-300 bg-cyan-50 text-cyan-900 hover:bg-cyan-100'
              }`}
            >
              <Search className={`h-3.5 w-3.5 ${isDark ? 'text-cyan-300' : 'text-cyan-700'}`} />
              <span>Busca Global</span>
              <kbd
                className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-bold ${
                  isDark
                    ? 'border-cyan-400/40 bg-cyan-500/20 text-cyan-100'
                    : 'border-cyan-300 bg-white text-cyan-800'
                }`}
              >
                Ctrl K
              </kbd>
            </button>
          </div>
        </div>

        {/* Layout priorizado por persona */}
        {snapshot.persona === 'COLABORADOR' && (
          <div className="space-y-6">
            {QualificacaoWidget}
            {DocumentalWidget}
            {renderPairRow(PendenciasWidget, AgendaWidget)}
            {ShortcutsWidget}
          </div>
        )}

        {snapshot.persona === 'RH_FINANCEIRO' && (
          <div className="space-y-6">
            {RhWidget}
            {QualificacaoWidget}
            {DocumentalWidget}
            {renderPairRow(PendenciasWidget, AgendaWidget)}
            {ShortcutsWidget}
          </div>
        )}

        {snapshot.persona === 'GESTOR' && (
          <div className="space-y-6">
            {renderPairRow(OperacaoWidget, PendenciasWidget)}
            {QualificacaoWidget}
            {DocumentalWidget}
            {renderPairRow(RegistralWidget, AgendaWidget)}
            {GoogleWidget}
            {ShortcutsWidget}
          </div>
        )}

        {snapshot.persona === 'ADMIN_MASTER' && (
          <div className="space-y-6">
            {renderPairRow(InfraWidget, OperacaoWidget)}
            {QualificacaoWidget}
            {DocumentalWidget}
            {renderPairRow(RegistralWidget, RhWidget)}
            {renderPairRow(PendenciasWidget, AgendaWidget)}
            {IntegracoesWidget}
            {GoogleWidget}
            {ShortcutsWidget}
          </div>
        )}
      </main>
    </div>
  );
}
