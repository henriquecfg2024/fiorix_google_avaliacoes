'use client';

import React, { useState, useEffect, useTransition, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import { syncUrlParams } from '@/lib/navigation/url-sync';
import { 
  BarChart3, 
  Database, 
  Bell, 
  ShieldCheck, 
  Clock, 
  RefreshCw,
  Check,
  AlertTriangle,
  AlertOctagon,
  Info,
  Sparkles
} from 'lucide-react';
import { toast } from 'sonner';
import type { OperationsHealthSnapshot } from '@/lib/health/types';
import { ServiceHealthGrid } from './ServiceHealthGrid';
import { IncrementalSyncTable } from './IncrementalSyncTable';
import { ConnectorDetailCard } from './ConnectorDetailCard';
import { IntegracoesSaudeSection } from './IntegracoesSaudeSection';
import { IncidentesAlertasSection } from './IncidentesAlertasSection';
import { OperationsChartsSection } from './OperationsChartsSection';
import { DeploysVersionsFooter } from './DeploysVersionsFooter';
import { BatchAuditSection } from './BatchAuditSection';
import { AlertSettingsSection } from './AlertSettingsSection';
import { ConnectorSubsystemsSection } from './ConnectorSubsystemsSection';
import { ProceduresOverviewSection } from './ProceduresOverviewSection';
import { ConnectorClusterSection } from './ConnectorClusterSection';
import { MorningBriefingSummaryCard } from './MorningBriefingSummaryCard';

const AdocaoConectaSection = dynamic(
  () => import('./AdocaoConectaSection').then((m) => m.AdocaoConectaSection),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-2xl border border-slate-800 bg-[#0C111D] p-8 text-center text-xs text-slate-400">
        Carregando métricas anônimas de adoção...
      </div>
    ),
  }
);

interface Props {
  initialHealth: OperationsHealthSnapshot;
  initialTab?: 'overview' | 'audit' | 'alerts' | 'adocao';
  userName: string;
}

// Tooltip acessível por mouse, teclado e toque
function InfoTooltip({ id, text }: { id: string; text: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative inline-flex items-center">
      <button
        type="button"
        id={id}
        aria-label="Mais informações"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        onMouseEnter={() => setIsOpen(true)}
        onMouseLeave={() => setIsOpen(false)}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        className="p-0.5 text-slate-400 hover:text-white focus:text-white rounded-full transition-colors focus:outline-none focus:ring-1 focus:ring-cyan-400/50 cursor-pointer"
      >
        <Info className="h-3.5 w-3.5" />
      </button>

      {isOpen && (
        <div
          role="tooltip"
          className="absolute z-50 bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 p-3 rounded-xl bg-[#0C111D] border border-slate-700/80 text-xs text-slate-200 shadow-2xl backdrop-blur-md pointer-events-none animate-in fade-in zoom-in-95 duration-150 leading-relaxed font-normal"
        >
          {text}
          <div className="absolute top-full left-1/2 -translate-x-1/2 -mt-1 border-4 border-transparent border-t-[#0C111D]" />
        </div>
      )}
    </div>
  );
}

export function CentralOperacoesClient({ initialHealth, initialTab = 'overview' }: Props) {
  const [health, setHealth] = useState<OperationsHealthSnapshot>(initialHealth);
  const [activeTab, setActiveTab] = useState<'overview' | 'audit' | 'alerts' | 'adocao'>(initialTab);

  useEffect(() => {
    syncUrlParams({ tab: activeTab });
  }, [activeTab]);
  const [isPending, startTransition] = useTransition();
  const [secondsAgo, setSecondsAgo] = useState<number>(0);
  const lastRefreshAtRef = useRef<number>(Date.now());
  const [showFailures, setShowFailures] = useState(false);
  const [selectedConnectorId, setSelectedConnectorId] = useState<string | null>(() => {
    const nodes = initialHealth.connectorCluster?.nodes ?? [];
    const active = nodes.find((n) => n.operationalState === 'ACTIVE') ?? nodes[0];
    return active?.connectorId ?? null;
  });

  useEffect(() => {
    const nodes = health.connectorCluster?.nodes ?? [];
    if (nodes.length === 0) return;
    if (!selectedConnectorId || !nodes.some((n) => n.connectorId === selectedConnectorId)) {
      const active = nodes.find((n) => n.operationalState === 'ACTIVE') ?? nodes[0];
      if (active) setSelectedConnectorId(active.connectorId);
    }
  }, [health.connectorCluster?.nodes, selectedConnectorId]);

  const clusterNodes = health.connectorCluster?.nodes ?? [];
  const inspectedNode =
    clusterNodes.find((n) => n.connectorId === selectedConnectorId) ??
    clusterNodes.find((n) => n.operationalState === 'ACTIVE') ??
    clusterNodes[0] ??
    null;
  const effectiveConnectorTelemetry = inspectedNode?.telemetry ?? health.connector;

  // Ticker de segundos desde a última checagem real (pausado quando aba oculta)
  useEffect(() => {
    const ticker = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setSecondsAgo((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(ticker);
  }, []);

  // Função para buscar dados atualizados via backend API
  const refreshHealth = useCallback(async (force = false, showToast = false) => {
    try {
      const url = force ? '/api/v1/operacoes/health?refresh=true' : '/api/v1/operacoes/health';
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) {
        const data: OperationsHealthSnapshot = await res.json();
        setHealth(data);
        lastRefreshAtRef.current = Date.now();
        setSecondsAgo(0);
        if (showToast) {
          toast.success('Central de Operações atualizada', {
            description: `Dados sincronizados às ${data.timestamp}`,
          });
        }
      }
    } catch (err) {
      console.error('Falha ao atualizar métricas da Central de Operações:', err);
    }
  }, []);

  // Polling seguro de 60 segundos com pausa se a aba estiver oculta (document.hidden)
  useEffect(() => {
    const interval = setInterval(() => {
      if (!document.hidden) {
        refreshHealth(false, false);
      }
    }, 60000);

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        setSecondsAgo(Math.max(0, Math.floor((Date.now() - lastRefreshAtRef.current) / 1000)));
        if (Date.now() - lastRefreshAtRef.current >= 30_000) {
          refreshHealth(false, false);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [refreshHealth]);

  // Atualização manual com transição
  const handleManualRefresh = useCallback(() => {
    startTransition(async () => {
      await refreshHealth(true, true);
    });
  }, [refreshHealth]);

  // Atalho de teclado [R]
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        (e.key === 'r' || e.key === 'R') &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        handleManualRefresh();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleManualRefresh]);

  // Identifica status atual para estilo do Hero Status Card
  const isOperacional = health.globalStatus === 'OPERACIONAL';
  const isStandby = health.connector?.status === 'STANDBY';
  const isDegradado = health.globalStatus === 'DEGRADADO';

  // Identificação dinâmica e real do ambiente da aplicação
  const ambienteReal =
    (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_VERCEL_ENV === 'preview')
      ? 'Homologação'
      : (typeof process !== 'undefined' && process.env.NODE_ENV === 'development')
      ? 'Desenvolvimento'
      : (health.deploys?.environment || 'Produção');

  // Valores reais e formatação brasileira para as métricas com fallback seguro
  const p95Value = health.metrics?.p95LatencyMs;
  const p95Display = typeof p95Value === 'number' && !isNaN(p95Value)
    ? `${p95Value} ms`
    : 'Sem dados';

  const availValue = health.metrics?.availabilityPercent;
  const availabilityDisplay = typeof availValue === 'number' && !isNaN(availValue)
    ? `${availValue.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`
    : 'Sem dados';

  // Legendas dos cards: base real da medição (verificações, falhas e período)
  const medicao = health.metrics?.measurement ?? null;
  const totalVerificacoes = medicao?.totalChecks ?? 0;
  const janelaHoras = medicao?.windowHours ?? 24;
  const inicioMedicaoMs = medicao?.since ? new Date(medicao.since).getTime() : null;
  const observadoMs = new Date(health.observedAt || Date.now()).getTime();
  // Enquanto a coleta não completa a janela, mostra desde quando está medindo
  const periodoMedicao =
    inicioMedicaoMs !== null && observadoMs - inicioMedicaoMs < (janelaHoras - 0.25) * 60 * 60 * 1000
      ? `desde ${new Date(inicioMedicaoMs).toLocaleString('pt-BR', {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          timeZone: 'America/Sao_Paulo',
        })}`
      : `nas últimas ${janelaHoras} h`;
  const verificacoesTexto = `${totalVerificacoes.toLocaleString('pt-BR')} ${totalVerificacoes === 1 ? 'verificação' : 'verificações'}`;
  const falhas = medicao ? Math.max(0, medicao.totalChecks - medicao.successfulChecks) : 0;
  const listaFalhas = health.metrics?.failures ?? [];
  const falhasAbertas = listaFalhas.filter((f) => !f.resolved).length;
  const formatarHora = (iso: string) =>
    new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZone: 'America/Sao_Paulo',
    });
  const duracaoEntre = (a: string, b: string) => {
    const s = Math.max(0, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 1000));
    if (s < 60) return `${s} s`;
    if (s < 3600) return `${Math.round(s / 60)} min`;
    return `${(s / 3600).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`;
  };

  const p95Legenda = p95Display === 'Sem dados' || totalVerificacoes === 0
    ? 'Aguardando as primeiras verificações'
    : `Banco de dados · ${verificacoesTexto} ${periodoMedicao}`;
  const availabilityLegenda = availabilityDisplay === 'Sem dados' || totalVerificacoes === 0
    ? 'Aguardando as primeiras verificações'
    : falhas === 0
    ? `Sem falhas · ${verificacoesTexto} ${periodoMedicao}`
    : `${falhas.toLocaleString('pt-BR')} ${falhas === 1 ? 'falha' : 'falhas'} em ${verificacoesTexto} ${periodoMedicao}`;

  return (
    <div className="min-h-screen bg-[#060911] text-[#F1F5F9] selection:bg-sky-500/20 relative overflow-hidden pb-16 font-sans">
      {/* Subtle Top Precision Hairline */}
      <div className="pointer-events-none fixed inset-x-0 top-0 h-px bg-slate-800/80" />

      <main className="relative max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-5">
        {/* TRILHA DE NAVEGAÇÃO COMPACTA */}
        <div className="flex items-center gap-2 text-xs font-mono">
          <span className="text-slate-400 tracking-wider">SISTEMA & TECNOLOGIA</span>
          <span className="text-slate-600">/</span>
          <span className="text-sky-400 font-bold tracking-wider">OPERAÇÕES</span>
        </div>

        {/* 1. TÍTULO E AMBIENTE */}
        <div className="flex items-center gap-3">
          <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            Central de Operações
          </h1>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-800 bg-[#0C111D] text-xs text-slate-300 font-medium">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span>{ambienteReal}</span>
          </div>
        </div>

        {/* 2. FAIXA DE STATUS GERAL ("STATUS EM DESTAQUE") */}
        <section
          className={`rounded-xl border border-slate-800/90 border-l-2 bg-[#0C111D] p-4 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 transition-all ${
            isStandby
              ? 'border-l-sky-400'
              : isOperacional
              ? 'border-l-emerald-500'
              : isDegradado
              ? 'border-l-amber-400 bg-amber-500/[0.05]'
              : 'border-l-rose-500 bg-rose-500/[0.06]'
          }`}
        >
          <div className="flex items-center gap-3.5">
            <div
              className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 border ${
                isStandby
                  ? 'border-sky-500/35 bg-sky-500/12 text-sky-400'
                  : isOperacional
                  ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-400'
                  : isDegradado
                  ? 'border-amber-500/40 bg-amber-500/12 text-amber-400'
                  : 'border-rose-500/40 bg-rose-500/12 text-rose-400'
              }`}
            >
              {isStandby ? (
                <Clock className="h-4.5 w-4.5" />
              ) : isOperacional ? (
                <Check className="h-5 w-5 stroke-[2.5]" />
              ) : isDegradado ? (
                <AlertTriangle className="h-4.5 w-4.5" />
              ) : (
                <AlertOctagon className="h-4.5 w-4.5" />
              )}
            </div>

            <div className="flex flex-col text-left">
              <span className="font-semibold text-sm text-white tracking-tight">
                {isStandby
                  ? 'Operacional · Repouso noturno programado'
                  : isOperacional
                  ? 'Todos os sistemas operacionais'
                  : isDegradado
                  ? 'Atenção: Degradação de sincronização'
                  : 'Instabilidade detectada nos serviços'}
              </span>
              <span className="text-xs text-slate-400 font-normal tabular-nums">
                {isStandby
                  ? 'Rotinas pausadas até 07:00 · Próximo ciclo agendado'
                  : `Última verificação há ${secondsAgo} s`}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={isPending}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#090D17] hover:bg-[#111827] text-slate-200 hover:text-white border border-slate-800 hover:border-slate-700 text-xs font-semibold transition-all active:scale-95 disabled:opacity-50 cursor-pointer focus:outline-none focus:ring-2 focus:ring-sky-500/40"
              title="Atualizar agora (Atalho: R)"
              aria-label="Atualizar dados de operações"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 text-slate-400 transition-transform ${
                  isPending ? 'animate-spin text-sky-400' : ''
                }`}
              />
              <span>Atualizar</span>
            </button>
          </div>
        </section>

        {/* 2.2 BRIEFING MATINAL DA INFRAESTRUTURA (07:15 BRT) */}
        <MorningBriefingSummaryCard />

        {/* 3. INDICADORES ABAIXO DO STATUS (TEMPO DE RESPOSTA E DISPONIBILIDADE) */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Card: Tempo de resposta (95%) */}
          <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-4 sm:p-5 shadow-lg space-y-2 relative">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                  Tempo de resposta (95%)
                </span>
                <InfoTooltip
                  id="tooltip-p95"
                  text="95% das verificações do banco de dados no período responderam em até este tempo (os 5% restantes demoraram mais; não é uma média). As verificações acontecem a cada atualização desta tela e a cada sinal do conector do cartório."
                />
              </div>
            </div>

            <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-white tracking-tight">
              {p95Display}
            </div>

            <div className="text-xs text-slate-400 font-sans">
              {p95Legenda}
            </div>
          </div>

          {/* Card: Disponibilidade */}
          <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-4 sm:p-5 shadow-lg space-y-2 relative">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                  Disponibilidade
                </span>
                <InfoTooltip
                  id="tooltip-uptime"
                  text="Percentual das verificações do período em que o banco de dados respondeu. Arredondado para baixo: qualquer falha impede exibir 100%."
                />
              </div>
              {totalVerificacoes > 0 && (
                <span
                  className={`h-2 w-2 rounded-full ${falhas === 0 ? 'bg-emerald-400' : 'bg-amber-400'}`}
                  title={falhas === 0 ? 'Sem falhas no período' : `${falhas} falha(s) no período`}
                />
              )}
            </div>

            <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums text-white tracking-tight">
              {availabilityDisplay}
            </div>

            <div className="text-xs text-slate-400 font-sans">
              {availabilityLegenda}
            </div>

            {falhas > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  id="btn-detalhes-falhas"
                  aria-expanded={showFailures}
                  onClick={() => setShowFailures((v) => !v)}
                  className="inline-flex items-center gap-2 text-xs font-semibold text-sky-400 hover:text-sky-300 cursor-pointer focus:outline-none"
                >
                  <span>{showFailures ? 'Ocultar detalhes' : 'Ver detalhes das falhas'}</span>
                  <span className={falhasAbertas === 0 ? 'text-emerald-400' : 'text-amber-400'}>
                    {falhasAbertas === 0
                      ? '· todas solucionadas'
                      : `· ${falhasAbertas} sem solução`}
                  </span>
                </button>

                {showFailures && (
                  <ul id="lista-falhas" className="mt-3 space-y-2">
                    {listaFalhas.length === 0 && (
                      <li className="text-xs text-slate-400">
                        Detalhes indisponíveis para as falhas registradas antes desta atualização.
                      </li>
                    )}
                    {listaFalhas.map((f) => (
                      <li
                        key={f.id}
                        className="rounded-lg border border-slate-800 bg-[#090D17] p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-white">
                            {f.source === 'heartbeat' ? 'Sinal do conector' : 'Verificação da Central'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold font-mono ${
                              f.resolved
                                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                                : 'border-amber-500/30 bg-amber-500/10 text-amber-400'
                            }`}
                          >
                            {f.resolved ? 'Solucionada' : 'Sem solução'}
                          </span>
                        </div>
                        <div className="text-slate-300">{f.detail}</div>
                        <div className="text-slate-500 font-mono text-[11px] tabular-nums">
                          Ocorreu em {formatarHora(f.checkedAt)}
                          {f.resolved && f.resolvedAt
                            ? ` · normalizada em ${formatarHora(f.resolvedAt)} (${duracaoEntre(f.checkedAt, f.resolvedAt)})`
                            : ''}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </section>

        {/* ══════════════════════════════════════════════════════════════════
             NAVEGAÇÃO SECUNDÁRIA (VISÃO GERAL, AUDITORIA & ALERTAS)
             ══════════════════════════════════════════════════════════════════ */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3 text-xs font-medium">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'overview'
                ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30 font-semibold'
                : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900 border border-transparent'
            }`}
          >
            <BarChart3 className="h-4 w-4" />
            <span>Visão Geral & Gráficos</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'audit'
                ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30 font-semibold'
                : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900 border border-transparent'
            }`}
          >
            <Database className="h-4 w-4" />
            <span>Histórico de Lotes & Auditoria</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('alerts')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'alerts'
                ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30 font-semibold'
                : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900 border border-transparent'
            }`}
          >
            <Bell className="h-4 w-4" />
            <span>Configuração de Alertas</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('adocao')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'adocao'
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 font-semibold'
                : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900 border border-transparent'
            }`}
          >
            <Sparkles className="h-4 w-4" />
            <span>Adoção FIORIX Conecta</span>
          </button>
        </div>

        {/* ══════════════════════════════════════════════════════════════════
             CONTEÚDO DA ABA ATIVA
             ══════════════════════════════════════════════════════════════════ */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* 1. Top Services (Plataforma SaaS Cloud & Servidor do Cartório) */}
            <ServiceHealthGrid services={health.services} />

            {/* 1.5 Redundância Multi-Servidor, Seletor Manual, Provisionamento Portátil & Auto-Update SaaS */}
            <ConnectorClusterSection
              cluster={health.connectorCluster}
              selectedConnectorId={inspectedNode?.connectorId ?? selectedConnectorId}
              onSelectConnector={(id) => setSelectedConnectorId(id)}
              onClusterMutated={() => refreshHealth(true, false)}
            />

            {/* 2. Middle: 70% Sincronização Incremental (com Procedures) | 30% Connector Inspecionado */}
            <div className="grid grid-cols-1 lg:grid-cols-10 gap-6 items-stretch">
              <div className="lg:col-span-7">
                <IncrementalSyncTable 
                  modules={health.incrementalModules} 
                  recentBatches={health.recentBatches}
                />
              </div>
              <div className="lg:col-span-3">
                <ConnectorDetailCard 
                  connector={effectiveConnectorTelemetry} 
                  onRefresh={() => refreshHealth(true, true)}
                />
              </div>
            </div>

            {/* Seletor rápido de telemetria profunda quando houver múltiplos Connectors */}
            {clusterNodes.length > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800/90 bg-[#0C111D] px-4 py-2.5 text-xs">
                <span className="text-slate-400">
                  Inspecionando subsistemas locais do servidor:
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {clusterNodes.map((n) => {
                    const active = (inspectedNode?.connectorId ?? selectedConnectorId) === n.connectorId;
                    return (
                      <button
                        key={n.connectorId}
                        type="button"
                        onClick={() => setSelectedConnectorId(n.connectorId)}
                        className={`px-3 py-1 rounded-lg font-semibold transition-all cursor-pointer border ${
                          active
                            ? 'bg-sky-500/15 text-sky-200 border-sky-500/35'
                            : 'bg-[#090D17] text-slate-400 hover:text-white border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        {n.name} ·{' '}
                        <span className="font-mono text-[10px]">
                          {n.operationalState === 'ACTIVE'
                            ? 'ATIVO'
                            : n.operationalState === 'PAUSED'
                            ? 'PAUSADO'
                            : 'STANDBY'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 2.5 Subsistemas Internos do FIORIX Connector (Acervo SMB, Worker 24/7, File Server :8765, Rust CLI, SQLite WAL, Planos SHA-256) */}
            <ConnectorSubsystemsSection
              subsystems={effectiveConnectorTelemetry.subsystems}
              connectorOnline={
                effectiveConnectorTelemetry.status === 'ONLINE' ||
                effectiveConnectorTelemetry.status === 'STANDBY' ||
                effectiveConnectorTelemetry.status === 'DEGRADED'
              }
            />

            {/* 3. Saúde das Integrações de Negócio (Google Avaliações & NextQS) */}
            <IntegracoesSaudeSection 
              integrations={health.externalIntegrations}
              isAdmin={true}
              onRefresh={() => refreshHealth(true, false)}
            />

            {/* 4. Incidentes / Alertas Operacionais */}
            <IncidentesAlertasSection 
              incidents={health.incidents} 
              alerts={health.alerts} 
            />

            {/* 5. Análise Temporal de Ingestão & Performance (KPIs + Gráficos) */}
            <OperationsChartsSection />
          </div>
        )}

        {activeTab === 'audit' && (
          <div className="pt-2 space-y-6">
            <ProceduresOverviewSection
              modules={health.incrementalModules}
              recentBatches={health.recentBatches}
            />
            <BatchAuditSection />
          </div>
        )}

        {activeTab === 'alerts' && (
          <div className="pt-2">
            <AlertSettingsSection />
          </div>
        )}

        {activeTab === 'adocao' && (
          <div className="pt-2">
            <AdocaoConectaSection />
          </div>
        )}

        {/* Rodapé de Versões e Deploys */}
        <DeploysVersionsFooter deploys={health.deploys} />
      </main>
    </div>
  );
}
