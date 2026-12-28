'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { syncUrlParams } from '@/lib/navigation/url-sync';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Database,
  Download,
  Plus,
  RefreshCw,
} from 'lucide-react';
import {
  bucketTimelinePoints,
  buildSiplanIncidentReport,
  formatMetricOrMissing,
  isSignificantBlockingContention,
  sortCostlyQueries,
  sortDatabaseSpaces,
  sortFileIoDeltas,
} from '@/lib/srvsql-performance/engine';
import type {
  AlertRuleLiveEvaluation,
  AlertThresholdRule,
  CostlyQuerySortDirection,
  CostlyQuerySortKey,
  DatabaseSpaceSortKey,
  FileIoSortKey,
  SrvsqlPerformanceDashboardSnapshot,
  TimeWindowPreset,
  UserSlownessIncidentRecord,
} from '@/lib/srvsql-performance/types';
import type { AlertRuleDraft } from './srvsql/shared';

const TabLoadingFallback = () => (
  <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-8 text-center text-xs text-slate-400">
    Carregando aba...
  </div>
);

const SrvsqlSqlBloqueiosTab = dynamic(
  () => import('./srvsql/SrvsqlSqlBloqueiosTab').then((m) => m.SrvsqlSqlBloqueiosTab),
  { loading: TabLoadingFallback },
);

const SrvsqlServicosTab = dynamic(
  () => import('./srvsql/SrvsqlServicosTab').then((m) => m.SrvsqlServicosTab),
  { loading: TabLoadingFallback },
);

const SrvsqlIncidentesTab = dynamic(
  () => import('./srvsql/SrvsqlIncidentesTab').then((m) => m.SrvsqlIncidentesTab),
  { loading: TabLoadingFallback },
);

const SrvsqlColetaAcessoTab = dynamic(
  () => import('./srvsql/SrvsqlColetaAcessoTab').then((m) => m.SrvsqlColetaAcessoTab),
  { loading: TabLoadingFallback },
);

interface PerformanceSrvsqlClientProps {
  initialSnapshot: SrvsqlPerformanceDashboardSnapshot;
  initialTab?: ActiveTabId;
  userName: string;
  userRole: string;
}

type ActiveTabId = 'visao_geral' | 'sql_bloqueios' | 'servicos' | 'incidentes' | 'coleta_acesso';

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

type RealDiagnosticFocusId =
  | 'LIVE_GERAL'
  | 'LIVE_BLOQUEIOS'
  | 'LIVE_DISCO_LOG'
  | 'LIVE_MEMORIA_SERVICOS'
  | 'LIVE_INCIDENTES'
  | 'LIVE_PERMISSOES';

const WINDOW_LABEL_MAP: Record<TimeWindowPreset, string> = {
  '15m': 'Últimos 15 minutos',
  '30m': 'Últimos 30 minutos',
  '1h': 'Última 1 hora',
  '6h': 'Últimas 6 horas',
  '24h': 'Últimas 24 horas',
};

const REAL_FOCUS_TO_TAB: Record<RealDiagnosticFocusId, ActiveTabId> = {
  LIVE_GERAL: 'visao_geral',
  LIVE_BLOQUEIOS: 'sql_bloqueios',
  LIVE_DISCO_LOG: 'sql_bloqueios',
  LIVE_MEMORIA_SERVICOS: 'servicos',
  LIVE_INCIDENTES: 'incidentes',
  LIVE_PERMISSOES: 'coleta_acesso',
};

export function PerformanceSrvsqlClient({
  initialSnapshot,
  initialTab = 'visao_geral',
  userRole,
}: PerformanceSrvsqlClientProps) {
  const [snapshot, setSnapshot] = useState<SrvsqlPerformanceDashboardSnapshot>(initialSnapshot);
  const [activeTab, setActiveTab] = useState<ActiveTabId>(initialTab);

  useEffect(() => {
    syncUrlParams({ tab: activeTab });
  }, [activeTab]);
  const [diagnosticFocus, setDiagnosticFocus] = useState<RealDiagnosticFocusId>('LIVE_GERAL');
  const [windowPreset, setWindowPreset] = useState<TimeWindowPreset>(initialSnapshot.activeWindow);
  const [loadingScenario, setLoadingScenario] = useState(false);
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());
  const windowPresetRef = useRef<TimeWindowPreset>(windowPreset);
  const [costlyQuerySort, setCostlyQuerySort] = useState<{
    key: CostlyQuerySortKey | null;
    direction: CostlyQuerySortDirection;
  }>({ key: null, direction: 'desc' });
  const [fileIoSort, setFileIoSort] = useState<{
    key: FileIoSortKey;
    direction: CostlyQuerySortDirection;
  }>({ key: 'readLatencyDeltaMs', direction: 'desc' });
  const [dbSpaceSort, setDbSpaceSort] = useState<{
    key: DatabaseSpaceSortKey;
    direction: CostlyQuerySortDirection;
  }>({ key: 'logUsedPercent', direction: 'desc' });

  const handleCostlyQuerySort = useCallback((nextKey: CostlyQuerySortKey) => {
    setCostlyQuerySort((prev) => {
      if (prev.key === nextKey) {
        return { key: nextKey, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      const defaultDir: CostlyQuerySortDirection =
        nextKey === 'queryHash' || nextKey === 'operationAndDb' || nextKey === 'lastWaitTypeHint'
          ? 'asc'
          : 'desc';
      return { key: nextKey, direction: defaultDir };
    });
  }, []);

  const handleFileIoSort = useCallback((nextKey: FileIoSortKey) => {
    setFileIoSort((prev) => {
      if (prev.key === nextKey) {
        return { key: nextKey, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      const defaultDir: CostlyQuerySortDirection =
        nextKey === 'databaseAndFile' || nextKey === 'fileType' ? 'asc' : 'desc';
      return { key: nextKey, direction: defaultDir };
    });
  }, []);

  const handleDbSpaceSort = useCallback((nextKey: DatabaseSpaceSortKey) => {
    setDbSpaceSort((prev) => {
      if (prev.key === nextKey) {
        return { key: nextKey, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
      }
      const defaultDir: CostlyQuerySortDirection = nextKey === 'databaseName' ? 'asc' : 'desc';
      return { key: nextKey, direction: defaultDir };
    });
  }, []);

  const sortedCostlyQueries = useMemo(
    () => sortCostlyQueries(snapshot.costlyQueries, costlyQuerySort.key, costlyQuerySort.direction),
    [snapshot.costlyQueries, costlyQuerySort.key, costlyQuerySort.direction],
  );

  const sortedFileIoDeltas = useMemo(
    () => sortFileIoDeltas(snapshot.fileIoDeltas, fileIoSort.key, fileIoSort.direction),
    [snapshot.fileIoDeltas, fileIoSort.key, fileIoSort.direction],
  );

  const sortedDatabaseSpaces = useMemo(
    () => sortDatabaseSpaces(snapshot.databaseSpaces, dbSpaceSort.key, dbSpaceSort.direction),
    [snapshot.databaseSpaces, dbSpaceSort.key, dbSpaceSort.direction],
  );

  useEffect(() => {
    windowPresetRef.current = windowPreset;
  }, [windowPreset]);

  // Modal "+ Registrar lentidão"
  const [isSlownessModalOpen, setIsSlownessModalOpen] = useState(false);
  const [slownessOperation, setSlownessOperation] = useState('Gravação de andamento / protocolo no WEBRI');
  const [slownessDurationSec, setSlownessDurationSec] = useState('45');
  const [slownessObservation, setSlownessObservation] = useState('');
  const [submittingSlowness, setSubmittingSlowness] = useState(false);
  const [slownessFeedback, setSlownessFeedback] = useState<string | null>(null);
  const [copiedSqlNotice, setCopiedSqlNotice] = useState<string | null>(null);
  const [editingAlertRules, setEditingAlertRules] = useState(false);
  const [alertRuleDrafts, setAlertRuleDrafts] = useState<Record<string, AlertRuleDraft>>({});
  const [savingAlertRules, setSavingAlertRules] = useState(false);
  const [alertRulesFeedback, setAlertRulesFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const canManageConfig = userRole === 'MASTER' || userRole === 'ADMIN';

  const refreshRealSnapshot = useCallback(
    async (nextWindow: TimeWindowPreset, options?: { silent?: boolean }) => {
      windowPresetRef.current = nextWindow;
      setWindowPreset(nextWindow);
      if (!options?.silent) {
        setLoadingScenario(true);
      }
      try {
        const res = await fetch(
          `/api/v1/operacoes/srvsql-performance?scenario=LIVE_OR_REAL&window=${encodeURIComponent(nextWindow)}`,
          { cache: 'no-store' },
        );
        if (res.ok) {
          const data = (await res.json()) as SrvsqlPerformanceDashboardSnapshot;
          setSnapshot(data);
          setNowTickMs(Date.now());
        }
      } catch {
        // Mantém último estado visível em caso de oscilação de rede
      } finally {
        if (!options?.silent) {
          setLoadingScenario(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    const tickTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setNowTickMs(Date.now());
    }, 5_000);

    const pollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void refreshRealSnapshot(windowPresetRef.current, { silent: true });
    }, 60_000);

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        setNowTickMs(Date.now());
        void refreshRealSnapshot(windowPresetRef.current, { silent: true });
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    return () => {
      clearInterval(tickTimer);
      clearInterval(pollTimer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, [refreshRealSnapshot]);

  async function handleDiagnosticFocusChange(nextFocus: RealDiagnosticFocusId) {
    setDiagnosticFocus(nextFocus);
    setActiveTab(REAL_FOCUS_TO_TAB[nextFocus]);
    await refreshRealSnapshot(windowPreset);
  }

  async function handleRecordSlownessSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!slownessOperation.trim()) return;
    setSubmittingSlowness(true);
    setSlownessFeedback(null);
    try {
      const res = await fetch('/api/v1/operacoes/srvsql-performance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'record_slowness',
          affectedOperation: slownessOperation.trim(),
          perceivedDurationSeconds: Number(slownessDurationSec) || 30,
          observation: slownessObservation.trim() || 'Relato manual registrado pelo painel do FIORIX.',
          activeScenario: 'LIVE_OR_REAL',
        }),
      });
      const data = await res.json();
      if (res.ok && data.incident) {
        const created = data.incident as UserSlownessIncidentRecord;
        setSnapshot((prev) => ({
          ...prev,
          userIncidents: [created, ...prev.userIncidents],
        }));
        setSlownessFeedback('Lentidão registrada e vinculada às amostras reais anteriores/posteriores com sucesso.');
        setSlownessObservation('');
        setTimeout(() => {
          setIsSlownessModalOpen(false);
          setSlownessFeedback(null);
          setActiveTab('incidentes');
        }, 900);
      } else {
        setSlownessFeedback(data?.error || 'Não foi possível registrar o relato.');
      }
    } catch {
      setSlownessFeedback('Erro de comunicação ao registrar o incidente.');
    } finally {
      setSubmittingSlowness(false);
    }
  }

  async function handleToggleMysqlWebri(nextVal: boolean) {
    if (!canManageConfig) return;
    try {
      const res = await fetch('/api/v1/operacoes/srvsql-performance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_webri_config',
          mysqlUsedByWebri: nextVal,
        }),
      });
      if (res.ok) {
        await refreshRealSnapshot(windowPreset);
      }
    } catch {
      // ignora erro transitório
    }
  }

  function startEditingAlertRules() {
    const nextDrafts: Record<string, AlertRuleDraft> = {};
    for (const rule of snapshot.alertRules) {
      nextDrafts[rule.id] = {
        warningThreshold: String(rule.warningThreshold),
        criticalThreshold: String(rule.criticalThreshold),
        recoveryHysteresisThreshold: String(rule.recoveryHysteresisThreshold),
        minDurationSeconds: String(rule.minDurationSeconds),
        enabled: rule.enabled,
      };
    }
    setAlertRuleDrafts(nextDrafts);
    setAlertRulesFeedback(null);
    setEditingAlertRules(true);
  }

  function cancelEditingAlertRules() {
    setEditingAlertRules(false);
    setAlertRulesFeedback(null);
  }

  function updateAlertRuleDraft(ruleId: string, patch: Partial<AlertRuleDraft>) {
    setAlertRuleDrafts((prev) => {
      const current = prev[ruleId];
      if (!current) return prev;
      return { ...prev, [ruleId]: { ...current, ...patch } };
    });
  }

  async function handleSaveAlertRules() {
    if (!canManageConfig) return;
    const payloadRules: Array<Pick<AlertThresholdRule, 'id'> & Partial<AlertThresholdRule>> = [];
    for (const rule of snapshot.alertRules) {
      const draft = alertRuleDrafts[rule.id];
      if (!draft) continue;
      const warn = Number(draft.warningThreshold);
      const crit = Number(draft.criticalThreshold);
      const rec = Number(draft.recoveryHysteresisThreshold);
      const dur = Number(draft.minDurationSeconds);
      if (
        !Number.isFinite(warn) ||
        !Number.isFinite(crit) ||
        !Number.isFinite(rec) ||
        !Number.isFinite(dur) ||
        dur < 0
      ) {
        setAlertRulesFeedback({
          kind: 'err',
          text: `Valores numéricos inválidos na regra "${rule.label}".`,
        });
        return;
      }
      payloadRules.push({
        id: rule.id,
        warningThreshold: warn,
        criticalThreshold: crit,
        recoveryHysteresisThreshold: rec,
        minDurationSeconds: Math.round(dur),
        enabled: draft.enabled,
      });
    }

    setSavingAlertRules(true);
    setAlertRulesFeedback(null);
    try {
      const res = await fetch('/api/v1/operacoes/srvsql-performance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_alert_rules',
          rules: payloadRules,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAlertRulesFeedback({
          kind: 'err',
          text: data?.error || 'Não foi possível salvar os limites de alerta.',
        });
        return;
      }
      setEditingAlertRules(false);
      setAlertRulesFeedback({
        kind: 'ok',
        text: 'Limites atualizados e persistidos no banco com sucesso.',
      });
      await refreshRealSnapshot(windowPreset, { silent: true });
    } catch {
      setAlertRulesFeedback({
        kind: 'err',
        text: 'Falha de comunicação ao salvar os limites de alerta.',
      });
    } finally {
      setSavingAlertRules(false);
    }
  }

  async function handleResetAlertRules() {
    if (!canManageConfig) return;
    setSavingAlertRules(true);
    setAlertRulesFeedback(null);
    try {
      const res = await fetch('/api/v1/operacoes/srvsql-performance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reset_alert_rules' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAlertRulesFeedback({
          kind: 'err',
          text: data?.error || 'Não foi possível restaurar os limites padrão.',
        });
        return;
      }
      setEditingAlertRules(false);
      setAlertRulesFeedback({
        kind: 'ok',
        text: 'Limites padrão restaurados e gravados no banco.',
      });
      await refreshRealSnapshot(windowPreset, { silent: true });
    } catch {
      setAlertRulesFeedback({
        kind: 'err',
        text: 'Falha de comunicação ao restaurar os limites padrão.',
      });
    } finally {
      setSavingAlertRules(false);
    }
  }

  function handleExportSiplanJson() {
    const dossier = buildSiplanIncidentReport(snapshot);
    const blob = new Blob([JSON.stringify(dossier, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dossie-siplan-srvsql-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function handleExportSiplanMarkdown() {
    const dossier = buildSiplanIncidentReport(snapshot);
    const lines: string[] = [
      `# Dossiê Técnico de Incidente — Performance do SRVSQL (WEBRI / SIPLAN)`,
      `- **Gerado em:** ${dossier.exportedAt} (${dossier.timezone})`,
      `- **Serventia:** ${dossier.cartorio}`,
      `- **Servidor / Instância:** ${dossier.serverTarget} (${dossier.serverAndSqlEnvironment.edition || 'SQL Server'} · v${dossier.serverAndSqlEnvironment.productVersion || 'n/d'} ${dossier.serverAndSqlEnvironment.productLevel || ''})`,
      `- **Modo da fonte de dados:** ${dossier.dataSourceMode}`,
      `- **Sintoma principal:** ${dossier.reportedSymptom.title}`,
      `- **Período analisado:** ${dossier.reportedSymptom.periodStart} até ${dossier.reportedSymptom.periodEnd}`,
      ``,
      `## 1. Resumo de Recursos no Período`,
      `- **CPU do servidor:** ${formatMetricOrMissing(dossier.resourceMetricsSummary.cpuPercent, '%')}`,
      `- **Memória física em uso:** ${formatMetricOrMissing(dossier.resourceMetricsSummary.memoryUsedPercent, '%')} (Livre no Windows: ${formatMetricOrMissing(dossier.resourceMetricsSummary.windowsAvailableMemoryMb, ' MB')})`,
      `- **Memória alocada pelo SQL Server:** ${formatMetricOrMissing(dossier.resourceMetricsSummary.sqlServerMemoryMb, ' MB')} (max server memory = ${formatMetricOrMissing(dossier.resourceMetricsSummary.maxServerMemoryConfigMb, ' MB')})`,
      `- **Paginação do Windows:** ${formatMetricOrMissing(dossier.resourceMetricsSummary.pagesPerSec, ' pág/s')}`,
      ``,
      `## 2. Cadeias de Bloqueio e Esperas SQL (Delta no Intervalo)`,
      ...(dossier.blockingAndWaitsEvidence.blockingChains.length === 0
        ? [`- Nenhuma cadeia de bloqueio registrada na amostra.`]
        : dossier.blockingAndWaitsEvidence.blockingChains.map(
            (b) =>
              `- **Bloqueador Raiz:** Sessão ${b.rootBlockerSessionId} (${b.rootBlockerStatus}, login \`${b.rootBlockerLoginName}\`, host \`${b.rootBlockerHostName}\`, programa \`${b.rootBlockerProgramName}\`, transações abertas: ${b.rootBlockerOpenTransactionCount}, duração: ${b.rootBlockerTransactionDurationSeconds ?? 'n/d'}s) bloqueando **${b.totalBlockedSessions}** sessões (espera máx: ${b.maxBlockedWaitTimeMs} ms).`,
          )),
      ``,
      `### Esperas SQL não ociosas (Delta):`,
      ...dossier.blockingAndWaitsEvidence.waitStatsDelta.map(
        (w) =>
          `- **${w.label}**: ${w.sharePercent}% (${w.waitTimeDeltaMs} ms no intervalo, ${w.waitingTasksDelta} tarefas, média ${w.avgWaitMsPerTask ?? 0} ms/tarefa)`,
      ),
      ``,
      `## 3. Hipóteses Sustentadas por Evidências e Limitações`,
      ...dossier.hypothesesAndEvidence.flatMap((d) => [
        `### ${d.title} [${d.severity} · Confiança ${d.confidenceLevel}]`,
        `- **Observado:** ${d.observedSummary}`,
        `- **Métricas de suporte:** ${d.supportingMetrics.join(' | ')}`,
        `- **Limitações:** ${d.limitations.join(' ')}`,
        `- **Próxima verificação recomendada:** ${d.recommendedNextVerification}`,
        ``,
      ]),
      `## 4. Metodologia e Privacidade`,
      ...dossier.methodologyAndLimitations.map((m) => `- ${m}`),
      `- **Atestado:** ${dossier.privacyAndSecurityAttestation}`,
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `relatorio-siplan-srvsql-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function handleCopyText(text: string, label: string) {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => {
        setCopiedSqlNotice(label);
        setTimeout(() => setCopiedSqlNotice(null), 2500);
      });
    }
  }

  const topRightModeLabel = useMemo(() => {
    if (snapshot.dataSourceMode === 'PARTIAL_LIVE_NO_VIEW_SERVER_STATE') {
      return 'SONDAGEM REAL SRVSQL (10.0.0.25) · falta permissão VIEW SERVER STATE';
    }
    if (snapshot.dataSourceMode === 'COLLECTOR_UNAVAILABLE') {
      return 'AGUARDANDO TELEMETRIA REAL · nenhuma simulação ativa';
    }
    return null;
  }, [snapshot.dataSourceMode]);

  const alertRuleEvalById = useMemo(() => {
    const map = new Map<string, AlertRuleLiveEvaluation>();
    for (const item of snapshot.alertRuleEvaluations || []) {
      map.set(item.ruleId, item);
    }
    return map;
  }, [snapshot.alertRuleEvaluations]);

  const liveDelaySeconds = useMemo(() => {
    if (!snapshot.observedAt) return snapshot.collectorHealth.delaySeconds;
    const obsMs = Date.parse(snapshot.observedAt);
    if (!Number.isFinite(obsMs)) return snapshot.collectorHealth.delaySeconds;
    return Math.max(0, Math.round((nowTickMs - obsMs) / 1000));
  }, [snapshot.observedAt, snapshot.collectorHealth.delaySeconds, nowTickMs]);

  const isTelemetryStale = liveDelaySeconds !== null && liveDelaySeconds >= 180;

  const displayedBannerMessage = useMemo(() => {
    if (!snapshot.bannerMessage || liveDelaySeconds === null) return snapshot.bannerMessage;
    return snapshot.bannerMessage.replace(/\(há \d+s\)/, `(há ${liveDelaySeconds}s)`);
  }, [snapshot.bannerMessage, liveDelaySeconds]);

  const timelineSummary = useMemo(() => {
    const validCpus = snapshot.timeline
      .map((pt) => pt.cpuPercent)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const validWrites = snapshot.timeline
      .map((pt) => pt.diskWriteLatencyMs)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const validBlocked = snapshot.timeline
      .map((pt) => pt.blockedSessionsCount)
      .filter((v): v is number => v !== null && Number.isFinite(v));

    return {
      sampleCount: snapshot.timeline.length,
      avgCpu:
        validCpus.length > 0
          ? Math.round(validCpus.reduce((a, b) => a + b, 0) / validCpus.length)
          : null,
      maxCpu: validCpus.length > 0 ? Math.max(...validCpus) : null,
      maxWriteMs:
        validWrites.length > 0 ? Math.round(Math.max(...validWrites) * 10) / 10 : null,
      maxBlocked: validBlocked.length > 0 ? Math.max(...validBlocked) : null,
    };
  }, [snapshot.timeline]);

  const hasSignificantBlocking = isSignificantBlockingContention({
    blockedSessionsCount: snapshot.kpis.blockedSessionsCount,
    maxBlockedDurationSeconds: snapshot.kpis.maxBlockedDurationSeconds,
  });

  const statusPill = useMemo(() => {
    if (snapshot.overallHealth === 'COLETOR_INDISPONIVEL') {
      return {
        text: 'Coletor indisponível',
        className: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
        dotClass: 'bg-rose-400',
      };
    }
    if (snapshot.overallHealth === 'SEM_DADOS') {
      return {
        text: 'Aguardando dados reais do SRVSQL',
        className: 'border-amber-500/35 bg-amber-500/12 text-amber-300',
        dotClass: 'bg-amber-400',
      };
    }
    if (snapshot.overallHealth === 'CRITICO') {
      return {
        text: 'Crítico · intervenção recomendada',
        className: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
        dotClass: 'bg-rose-400',
      };
    }
    const hasRealContention =
      hasSignificantBlocking ||
      (snapshot.kpis.diskWriteLatencyMs !== null && snapshot.kpis.diskWriteLatencyMs >= 20) ||
      (snapshot.kpis.serverCpuPercent !== null && snapshot.kpis.serverCpuPercent >= 85);

    if (snapshot.overallHealth === 'ATENCAO') {
      const text = isTelemetryStale
        ? 'Atenção · coleta defasada'
        : hasRealContention
          ? 'Atenção · contenção detectada'
          : 'Atenção · verificação preventiva';
      return {
        text,
        className: 'border-amber-500/35 bg-amber-500/12 text-amber-300',
        dotClass: 'bg-amber-400',
      };
    }
    if (isTelemetryStale && snapshot.dataSourceMode === 'LIVE_COLLECTOR') {
      return {
        text: 'Atenção · coleta defasada',
        className: 'border-amber-500/35 bg-amber-500/12 text-amber-300',
        dotClass: 'bg-amber-400',
      };
    }
    return {
      text: 'Normal · operação saudável',
      className: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300',
      dotClass: 'bg-emerald-400',
    };
  }, [
    snapshot.overallHealth,
    hasSignificantBlocking,
    snapshot.kpis.diskWriteLatencyMs,
    snapshot.kpis.serverCpuPercent,
    snapshot.dataSourceMode,
    isTelemetryStale,
  ]);

  const KPI_TONE_STYLES = {
    ok: {
      cardAccent: 'border-t-2 border-t-emerald-500/80 bg-[#0C111D]',
      dotClass: 'bg-emerald-400',
      valueClass: 'text-white',
    },
    warn: {
      cardAccent: 'border-t-2 border-t-amber-400 bg-amber-500/[0.04]',
      dotClass: 'bg-amber-400',
      valueClass: 'text-amber-300',
    },
    crit: {
      cardAccent: 'border-t-2 border-t-rose-500 bg-rose-500/[0.07]',
      dotClass: 'bg-rose-400',
      valueClass: 'text-rose-300',
    },
    nodata: {
      cardAccent: 'border-t-2 border-t-slate-600 bg-[#0C111D]',
      dotClass: 'bg-slate-500',
      valueClass: 'text-slate-400',
    },
  } as const;

  const cpuTone =
    snapshot.kpis.serverCpuPercent === null
      ? KPI_TONE_STYLES.nodata
      : snapshot.kpis.serverCpuPercent >= 92
        ? KPI_TONE_STYLES.crit
        : snapshot.kpis.serverCpuPercent >= 80
          ? KPI_TONE_STYLES.warn
          : KPI_TONE_STYLES.ok;

  const memTone =
    snapshot.kpis.memoryUsedPercent === null
      ? KPI_TONE_STYLES.nodata
      : snapshot.kpis.memoryUsedPercent >= 95 || (snapshot.sqlMemory.memoryGrantsPending ?? 0) >= 4
        ? KPI_TONE_STYLES.crit
        : snapshot.kpis.memoryUsedPercent >= 92 || (snapshot.sqlMemory.memoryGrantsPending ?? 0) >= 1
          ? KPI_TONE_STYLES.warn
          : KPI_TONE_STYLES.ok;

  const diskTone =
    snapshot.kpis.diskWriteLatencyMs === null
      ? KPI_TONE_STYLES.nodata
      : snapshot.kpis.diskWriteLatencyMs >= 40
        ? KPI_TONE_STYLES.crit
        : snapshot.kpis.diskWriteLatencyMs >= 20
          ? KPI_TONE_STYLES.warn
          : KPI_TONE_STYLES.ok;

  const blockTone =
    snapshot.kpis.blockedSessionsCount === null
      ? KPI_TONE_STYLES.nodata
      : snapshot.kpis.blockedSessionsCount >= 10 || (snapshot.kpis.maxBlockedDurationSeconds ?? 0) >= 45
        ? KPI_TONE_STYLES.crit
        : hasSignificantBlocking
          ? KPI_TONE_STYLES.warn
          : KPI_TONE_STYLES.ok;

  const activeDiagnostics = useMemo(
    () => snapshot.diagnostics.filter((d) => d.severity === 'CRITICO' || d.severity === 'ATENCAO'),
    [snapshot.diagnostics],
  );
  const preventiveNotes = useMemo(
    () => snapshot.diagnostics.filter((d) => d.severity === 'INFORMATIVO'),
    [snapshot.diagnostics],
  );
  const primaryActiveDiagnostic = useMemo(
    () => activeDiagnostics[0] || snapshot.diagnostics.find((d) => d.severity === 'NORMAL') || null,
    [activeDiagnostics, snapshot.diagnostics],
  );

  const chartBuckets = useMemo(
    () => bucketTimelinePoints(snapshot.timeline, 20),
    [snapshot.timeline],
  );
  const windowStats = snapshot.windowSummary;
  const activeWindowLabel =
    windowStats?.windowLabel || WINDOW_LABEL_MAP[snapshot.activeWindow] || snapshot.activeWindow;

  return (
    <div className="min-h-screen bg-[#060911] text-[#F1F5F9] font-sans pb-16">
      <main className="mx-auto max-w-[1600px] px-4 sm:px-6 lg:px-8 pt-6 space-y-5">
        {/* TRILHA & CABEÇALHO */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              {['MASTER', 'ADMIN'].includes(userRole.toUpperCase()) ? (
                <Link href="/sistema/operacoes" className="text-slate-400 hover:text-white transition-colors">
                  SISTEMA &amp; TECNOLOGIA
                </Link>
              ) : (
                <span className="text-slate-400">SISTEMA &amp; TECNOLOGIA</span>
              )}
              <span className="text-slate-600">/</span>
              <span className="text-sky-400 font-bold tracking-wider">PERFORMANCE SRVSQL</span>
              {topRightModeLabel && (
                <span className="ml-1 rounded-md border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                  {topRightModeLabel}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <Database className="h-6 w-6 text-slate-300" />
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                Performance do SRVSQL
              </h1>
            </div>
            <p className="text-xs text-slate-400">
              WEBRI · SQL Server · serviços do Windows
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {liveDelaySeconds !== null && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-mono tabular-nums ${
                  isTelemetryStale
                    ? 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                    : 'border-slate-800 bg-[#0C111D] text-slate-300'
                }`}
              >
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                Última amostra há {liveDelaySeconds}s
              </span>
            )}
            <span
              className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold ${statusPill.className}`}
            >
              <span className={`h-2 w-2 rounded-full ${statusPill.dotClass}`} />
              {statusPill.text}
            </span>
          </div>
        </div>

        {/* BARRA DE COMANDO: CENÁRIO, JANELA E AÇÕES */}
        <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] px-3 h-9 text-xs">
              <label
                htmlFor="srvsql-scenario-select"
                className="text-slate-400 font-medium shrink-0"
              >
                Cenário:
              </label>
              <select
                id="srvsql-scenario-select"
                value={diagnosticFocus}
                disabled={loadingScenario}
                onChange={(e) =>
                  handleDiagnosticFocusChange(e.target.value as RealDiagnosticFocusId)
                }
                className="bg-transparent text-xs font-medium text-slate-100 focus:outline-none cursor-pointer pr-1"
              >
                <option value="LIVE_GERAL" className="bg-[#0C111D]">
                  Monitoramento Oficial SRVSQL (10.0.0.25 · SQL 2012 SP4)
                </option>
                <option value="LIVE_BLOQUEIOS" className="bg-[#0C111D]">
                  Cadeias de bloqueio e sessões SQL (Dados Reais)
                </option>
                <option value="LIVE_DISCO_LOG" className="bg-[#0C111D]">
                  Latência de disco, arquivos e WRITELOG (Dados Reais)
                </option>
                <option value="LIVE_MEMORIA_SERVICOS" className="bg-[#0C111D]">
                  Memória, volumes e serviços Windows (Dados Reais)
                </option>
                <option value="LIVE_INCIDENTES" className="bg-[#0C111D]">
                  Incidentes, alertas e dossiê SIPLAN (Dados Reais)
                </option>
                <option value="LIVE_PERMISSOES" className="bg-[#0C111D]">
                  Permissões VIEW SERVER STATE e cobertura (Dados Reais)
                </option>
              </select>
            </div>

            <div className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-[#090D17] px-3 h-9 text-xs">
              <label
                htmlFor="srvsql-window-select"
                className="text-slate-400 font-medium shrink-0"
              >
                Janela:
              </label>
              <select
                id="srvsql-window-select"
                value={windowPreset}
                disabled={loadingScenario}
                onChange={(e) =>
                  refreshRealSnapshot(e.target.value as TimeWindowPreset)
                }
                className="bg-transparent text-xs font-mono font-medium text-slate-100 focus:outline-none cursor-pointer pr-1"
              >
                <option value="15m" className="bg-[#0C111D]">Últimos 15 minutos</option>
                <option value="30m" className="bg-[#0C111D]">Últimos 30 minutos</option>
                <option value="1h" className="bg-[#0C111D]">Última 1 hora</option>
                <option value="6h" className="bg-[#0C111D]">Últimas 6 horas</option>
                <option value="24h" className="bg-[#0C111D]">Últimas 24 horas</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => refreshRealSnapshot(windowPreset)}
              disabled={loadingScenario}
              title="Atualizar painel com a amostra mais recente (sem reconsultar diretamente o SRVSQL)"
              className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-slate-700 disabled:opacity-60 px-3 text-xs font-semibold text-slate-200 hover:text-white transition cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-slate-400 ${loadingScenario ? 'animate-spin' : ''}`} />
              <span>{loadingScenario ? 'Atualizando...' : 'Atualizar'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportSiplanMarkdown}
              title="Exportar relatório técnico de incidente para a SIPLAN (Markdown)"
              className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] hover:border-slate-700 px-3 text-xs font-semibold text-slate-200 hover:text-white transition cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-slate-400" />
              <span>Relatório SIPLAN</span>
            </button>

            <button
              type="button"
              onClick={() => setIsSlownessModalOpen(true)}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/15 hover:bg-sky-500/25 px-3.5 text-xs font-semibold text-sky-200 hover:text-white transition cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Registrar lentidão</span>
            </button>
          </div>
        </div>

        {/* 4 CARDS PRINCIPAIS DE TELEMETRIA (ISA-101 ALARM-BY-EXCEPTION) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Card 1: CPU do servidor */}
          <div
            className={`rounded-xl border border-slate-800/90 ${cpuTone.cardAccent} p-4 flex flex-col justify-between min-h-[132px]`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                CPU do servidor
              </span>
              <span className={`h-2 w-2 rounded-full ${cpuTone.dotClass}`} />
            </div>
            <div className="my-2">
              {snapshot.kpis.serverCpuPercent === null ? (
                <span className="text-xl font-bold font-mono text-slate-400">Sem dados</span>
              ) : (
                <span className={`text-3xl font-extrabold font-mono tabular-nums tracking-tight ${cpuTone.valueClass}`}>
                  {formatMetricOrMissing(snapshot.kpis.serverCpuPercent, '%')}
                </span>
              )}
            </div>
            <div className="space-y-1.5">
              <span className="block text-xs text-slate-400 font-mono tabular-nums">
                {snapshot.kpis.serverCpuSubtitle}
              </span>
              {windowStats && (
                <span className="block border-t border-slate-800/80 pt-1.5 text-[11px] font-mono tabular-nums text-slate-400">
                  Janela ({snapshot.activeWindow}): média{' '}
                  <span className="text-slate-300">{formatMetricOrMissing(windowStats.avgCpuPercent, '%')}</span> · pico{' '}
                  <span className={(windowStats.maxCpuPercent ?? 0) >= 80 ? 'text-amber-300 font-semibold' : 'text-slate-300'}>
                    {formatMetricOrMissing(windowStats.maxCpuPercent, '%')}
                  </span>
                </span>
              )}
            </div>
          </div>

          {/* Card 2: Memória em uso */}
          <div
            className={`rounded-xl border border-slate-800/90 ${memTone.cardAccent} p-4 flex flex-col justify-between min-h-[132px]`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Memória em uso
              </span>
              <span className={`h-2 w-2 rounded-full ${memTone.dotClass}`} />
            </div>
            <div className="my-2">
              {snapshot.kpis.memoryUsedPercent === null ? (
                <span className="text-xl font-bold font-mono text-slate-400">Sem dados</span>
              ) : (
                <span className={`text-3xl font-extrabold font-mono tabular-nums tracking-tight ${memTone.valueClass}`}>
                  {formatMetricOrMissing(snapshot.kpis.memoryUsedPercent, '%')}
                </span>
              )}
            </div>
            <div className="space-y-1.5">
              <span className="block text-xs text-slate-400 font-mono tabular-nums">
                {snapshot.kpis.memorySubtitle}
              </span>
              {windowStats && windowStats.minMemoryUsedPercent !== null && (
                <span className="block border-t border-slate-800/80 pt-1.5 text-[11px] font-mono tabular-nums text-slate-400">
                  Janela ({snapshot.activeWindow}): mín{' '}
                  <span className="text-slate-300">{formatMetricOrMissing(windowStats.minMemoryUsedPercent, '%')}</span> · máx{' '}
                  <span className="text-slate-300">{formatMetricOrMissing(windowStats.maxMemoryUsedPercent, '%')}</span>
                </span>
              )}
            </div>
          </div>

          {/* Card 3: Disco · latência de escrita */}
          <div
            className={`rounded-xl border border-slate-800/90 ${diskTone.cardAccent} p-4 flex flex-col justify-between min-h-[132px]`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Disco · latência de escrita
              </span>
              <span className={`h-2 w-2 rounded-full ${diskTone.dotClass}`} />
            </div>
            <div className="my-2">
              {snapshot.kpis.diskWriteLatencyMs === null ? (
                <span className="text-xl font-bold font-mono text-slate-400">Sem dados</span>
              ) : (
                <span className={`text-3xl font-extrabold font-mono tabular-nums tracking-tight ${diskTone.valueClass}`}>
                  {formatMetricOrMissing(snapshot.kpis.diskWriteLatencyMs, ' ms')}
                </span>
              )}
            </div>
            <div className="space-y-1.5">
              <span className="block text-xs text-slate-400 font-mono tabular-nums">
                {snapshot.kpis.diskSubtitle}
              </span>
              {windowStats && (
                <span className="block border-t border-slate-800/80 pt-1.5 text-[11px] font-mono tabular-nums text-slate-400">
                  Janela ({snapshot.activeWindow}): média{' '}
                  <span className="text-slate-300">{formatMetricOrMissing(windowStats.avgDiskWriteLatencyMs, ' ms', 1)}</span> · pico{' '}
                  <span className={(windowStats.maxDiskWriteLatencyMs ?? 0) >= 20 ? 'text-amber-300 font-semibold' : 'text-slate-300'}>
                    {formatMetricOrMissing(windowStats.maxDiskWriteLatencyMs, ' ms', 1)}
                  </span>
                </span>
              )}
            </div>
          </div>

          {/* Card 4: Sessões bloqueadas */}
          <div
            className={`rounded-xl border border-slate-800/90 ${blockTone.cardAccent} p-4 flex flex-col justify-between min-h-[132px]`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Sessões bloqueadas
              </span>
              <span className={`h-2 w-2 rounded-full ${blockTone.dotClass}`} />
            </div>
            <div className="my-2">
              {snapshot.kpis.blockedSessionsCount === null ? (
                <span className="text-xl font-bold font-mono text-slate-400">Sem dados</span>
              ) : (
                <span className={`text-3xl font-extrabold font-mono tabular-nums tracking-tight ${blockTone.valueClass}`}>
                  {formatMetricOrMissing(snapshot.kpis.blockedSessionsCount)}
                </span>
              )}
            </div>
            <div className="space-y-1.5">
              <span className="block text-xs text-slate-400 font-mono tabular-nums">
                {snapshot.kpis.blockedSubtitle}
              </span>
              {windowStats && (
                <span className="block border-t border-slate-800/80 pt-1.5 text-[11px] font-mono tabular-nums text-slate-400">
                  {(windowStats.maxBlockedSessionsCount ?? 0) > 0 ? (
                    <>
                      Janela ({snapshot.activeWindow}):{' '}
                      <span className="text-amber-300 font-semibold">
                        pico {windowStats.maxBlockedSessionsCount} · maior espera {windowStats.maxBlockedWaitSeconds ?? 0}s
                      </span>
                    </>
                  ) : (
                    `Janela (${snapshot.activeWindow}): 0 bloqueios registrados`
                  )}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* FAIXA DE AVISO / LEITURA RÁPIDA DO EPISÓDIO */}
        <div
          className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs sm:text-[13px] font-mono tabular-nums ${
            snapshot.overallHealth === 'COLETOR_INDISPONIVEL' || snapshot.overallHealth === 'CRITICO'
              ? 'border-slate-800/90 border-l-2 border-l-rose-500 bg-rose-500/[0.08] text-rose-100'
              : snapshot.overallHealth === 'NORMAL' && !isTelemetryStale
                ? 'border-slate-800/90 border-l-2 border-l-emerald-500 bg-[#0C111D] text-slate-200'
                : 'border-slate-800/90 border-l-2 border-l-amber-400 bg-amber-500/[0.06] text-amber-100'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              snapshot.overallHealth === 'COLETOR_INDISPONIVEL' || snapshot.overallHealth === 'CRITICO'
                ? 'bg-rose-400'
                : snapshot.overallHealth === 'NORMAL' && !isTelemetryStale
                  ? 'bg-emerald-400'
                  : 'bg-amber-400'
            }`}
          />
          <span>{displayedBannerMessage}</span>
        </div>

        {/* BARRA DE ABAS SEGMENTADA */}
        <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-800/90 bg-[#0C111D] p-1">
          {[
            { id: 'visao_geral', label: 'Visão geral' },
            { id: 'sql_bloqueios', label: 'SQL e bloqueios' },
            { id: 'servicos', label: 'Serviços' },
            { id: 'incidentes', label: 'Incidentes' },
            { id: 'coleta_acesso', label: 'Coleta e acesso' },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as ActiveTabId)}
                className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-1.5 text-xs sm:text-[13px] font-semibold transition cursor-pointer ${
                  isActive
                    ? 'border-sky-500/35 bg-sky-500/15 text-sky-200'
                    : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-[#111827]/70'
                }`}
              >
                <span>{tab.label}</span>
                {tab.id === 'sql_bloqueios' && snapshot.blockingChains.length > 0 && (
                  <span className="rounded border border-amber-500/35 bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                    {snapshot.blockingChains.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* =====================================================================
            ABA 1: VISÃO GERAL (MISSION CONTROL / ISA-101 ALARM-BY-EXCEPTION)
           ===================================================================== */}
        {activeTab === 'visao_geral' && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Gráfico sincronizado: Atividade no período (7 colunas) */}
              <div className="lg:col-span-7 min-w-0 overflow-hidden rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 flex flex-col justify-between">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-white">Atividade no período</h2>
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span className="rounded-md border border-slate-800 bg-[#090D17] px-2 py-0.5 text-[11px] font-mono font-medium text-slate-300">
                        {activeWindowLabel}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">Escala 0–100%</span>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-4 text-xs text-slate-300">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-sky-400" />
                      CPU
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-indigo-400/75" />
                      Memória
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-[11px] text-slate-400">
                      · Janela anterior ({snapshot.previousPeriodComparison.previousWindowLabel}): CPU{' '}
                      {formatMetricOrMissing(snapshot.previousPeriodComparison.avgCpuPrevious, '%')} / Escrita{' '}
                      {formatMetricOrMissing(
                        snapshot.previousPeriodComparison.avgWriteLatencyPreviousMs,
                        ' ms',
                        1,
                      )}
                    </span>
                  </div>

                  {/* Barras verticais duplas sincronizadas (20 blocos distribuídos na janela completa) */}
                  {chartBuckets.every((pt) => pt.cpuPercent === null && pt.memoryUsedPercent === null) ? (
                    <div className="my-8 flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 bg-[#090D17] py-12 text-center">
                      <AlertTriangle className="h-6 w-6 text-amber-400 mb-2" />
                      <p className="text-sm font-semibold text-slate-200">
                        Sem dados de série temporal neste período
                      </p>
                      <p className="mt-1 text-xs text-slate-400 max-w-md">
                        O FIORIX não preenche gráficos com zeros quando o coletor está indisponível ou sem permissão VIEW SERVER STATE.
                      </p>
                    </div>
                  ) : (
                    <div className="mt-5 pt-2">
                      <div className="relative h-48 w-full overflow-hidden border-b border-slate-800/80 px-1">
                        <div className="pointer-events-none absolute inset-0">
                          {[25, 50, 75].map((pct) => (
                            <div
                              key={pct}
                              style={{ bottom: `${pct}%` }}
                              className="absolute inset-x-0 border-t border-dashed border-slate-800/65"
                            >
                              <span className="absolute right-0 -top-2.5 text-[9px] font-mono tabular-nums text-slate-600">
                                {pct}%
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="relative z-10 h-full w-full flex items-end justify-between gap-0.5 sm:gap-1 pr-8">
                          {chartBuckets.map((bucket) => {
                            const cpuVal = bucket.cpuPercent ?? 0;
                            const memVal = bucket.memoryUsedPercent ?? 0;
                            const cpuH = Math.max(4, Math.min(100, cpuVal));
                            const memH = Math.max(4, Math.min(100, memVal));
                            const cpuBarClass =
                              cpuVal >= 92
                                ? 'bg-rose-500'
                                : cpuVal >= 80
                                  ? 'bg-amber-400'
                                  : 'bg-sky-400';
                            const memBarClass =
                              memVal >= 95
                                ? 'bg-rose-500'
                                : memVal >= 92
                                  ? 'bg-amber-400'
                                  : 'bg-indigo-400/70';
                            return (
                              <div
                                key={bucket.key}
                                title={`${bucket.rangeLabel}${bucket.sampleCount > 1 ? ` (${bucket.sampleCount} amostras)` : ''} · CPU média: ${formatMetricOrMissing(bucket.cpuPercent, '%')} (pico: ${formatMetricOrMissing(bucket.maxCpuPercent, '%')}) · Memória: ${formatMetricOrMissing(bucket.memoryUsedPercent, '%')} · Escrita pico: ${formatMetricOrMissing(bucket.maxDiskWriteLatencyMs, ' ms', 1)} · Bloqueios pico: ${formatMetricOrMissing(bucket.blockedSessionsCount)}`}
                                className="flex-1 min-w-0 flex items-end justify-center gap-[2px] h-full group"
                              >
                                <div
                                  style={{ height: `${cpuH}%` }}
                                  className={`flex-1 min-w-[2px] max-w-[8px] rounded-t-sm ${cpuBarClass} transition-all group-hover:brightness-125`}
                                />
                                <div
                                  style={{ height: `${memH}%` }}
                                  className={`flex-1 min-w-[2px] max-w-[8px] rounded-t-sm ${memBarClass} transition-all group-hover:brightness-125`}
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      <div className="mt-2 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400 pr-8">
                        <span>{snapshot.timeline[0]?.timeLabel || chartBuckets[0]?.timeLabel || '—'}</span>
                        <span>
                          {chartBuckets[Math.floor(chartBuckets.length / 2)]?.timeLabel || '—'}
                        </span>
                        <span>
                          {snapshot.timeline[snapshot.timeline.length - 1]?.timeLabel ||
                            chartBuckets[chartBuckets.length - 1]?.timeLabel ||
                            '—'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-slate-800/80 space-y-2.5">
                  <div className="grid grid-cols-2 2xl:grid-cols-4 gap-2.5 text-xs">
                    <div className="min-w-0 rounded-lg border border-slate-800/80 bg-[#090D17] px-3 py-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Amostras / PLE
                      </span>
                      <div className="mt-0.5 font-mono tabular-nums font-semibold text-slate-100">
                        {timelineSummary.sampleCount} pts · PLE{' '}
                        {formatMetricOrMissing(snapshot.sqlMemory.pageLifeExpectancySec, 's')}
                      </div>
                    </div>
                    <div className="min-w-0 rounded-lg border border-slate-800/80 bg-[#090D17] px-3 py-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        CPU Média / Pico
                      </span>
                      <div
                        className={`mt-0.5 font-mono tabular-nums font-semibold ${
                          (timelineSummary.maxCpu ?? 0) >= 92
                            ? 'text-rose-300'
                            : (timelineSummary.maxCpu ?? 0) >= 80
                              ? 'text-amber-300'
                              : 'text-slate-100'
                        }`}
                      >
                        {formatMetricOrMissing(timelineSummary.avgCpu, '%')} /{' '}
                        {formatMetricOrMissing(timelineSummary.maxCpu, '%')}
                      </div>
                    </div>
                    <div className="min-w-0 rounded-lg border border-slate-800/80 bg-[#090D17] px-3 py-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Escrita Disco (Pico)
                      </span>
                      <div
                        className={`mt-0.5 font-mono tabular-nums font-semibold ${
                          (timelineSummary.maxWriteMs ?? 0) >= 40
                            ? 'text-rose-300'
                            : (timelineSummary.maxWriteMs ?? 0) >= 20
                              ? 'text-amber-300'
                              : 'text-slate-100'
                        }`}
                      >
                        {formatMetricOrMissing(timelineSummary.maxWriteMs, ' ms', 1)}
                      </div>
                    </div>
                    <div className="min-w-0 rounded-lg border border-slate-800/80 bg-[#090D17] px-3 py-2">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Pico de Bloqueios
                      </span>
                      <div
                        className={`mt-0.5 font-mono tabular-nums font-semibold ${
                          (timelineSummary.maxBlocked ?? 0) > 0
                            ? 'text-amber-300'
                            : 'text-slate-100'
                        }`}
                      >
                        {formatMetricOrMissing(timelineSummary.maxBlocked)}
                      </div>
                    </div>
                  </div>
                  <p className="text-[11px] font-mono text-slate-400">
                    Amostras reais coletadas em segundo plano · atualização do painel não reconsulta o SRVSQL
                  </p>
                </div>
              </div>

              {/* Card Direito: Esperas SQL no intervalo (5 colunas) */}
              <div className="lg:col-span-5 min-w-0 rounded-xl border border-slate-800/90 bg-[#0C111D] p-5 flex flex-col justify-between">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-white">Esperas SQL no intervalo</h2>
                    <span className="text-[11px] font-mono tabular-nums text-slate-400">
                      {windowStats?.deltaSpanLabel || activeWindowLabel}
                    </span>
                  </div>

                  {snapshot.waitStatsDelta.length === 0 ? (
                    <div className="my-8 rounded-lg border border-dashed border-slate-800 bg-[#090D17] p-6 text-center">
                      <p className="text-sm font-semibold text-amber-300">Sem dados de Wait Stats</p>
                      <p className="mt-1 text-xs text-slate-400">
                        {snapshot.counterResetNotice ||
                          'Requer permissão VIEW SERVER STATE em sys.dm_os_wait_stats e duas amostras consecutivas para cálculo por diferença (delta).'}
                      </p>
                    </div>
                  ) : (
                    <div className="mt-4 space-y-3.5">
                      {snapshot.waitStatsDelta.slice(0, 6).map((w) => {
                        const isContentionWait =
                          (w.category === 'BLOQUEIO' && w.sharePercent >= 10) ||
                          ((w.category === 'LOG_TRANSACAO' || w.category === 'MEMORIA_GRANT') &&
                            w.sharePercent >= 15) ||
                          (w.category === 'DISCO_PAGINA' && w.sharePercent >= 20);
                        return (
                          <div key={w.waitType} className="space-y-1.5">
                            <div className="flex items-center justify-between text-xs sm:text-[13px]">
                              <span className="font-medium text-slate-200 truncate pr-2">{w.label}</span>
                              <span
                                className={`font-mono tabular-nums font-bold shrink-0 ${
                                  isContentionWait ? 'text-amber-300' : 'text-slate-100'
                                }`}
                              >
                                {Math.round(w.sharePercent)}%
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden">
                              <div
                                style={{ width: `${Math.min(100, Math.max(4, w.sharePercent))}%` }}
                                className={`h-full rounded-full ${
                                  isContentionWait ? 'bg-amber-400/90' : 'bg-sky-400/80'
                                }`}
                              />
                            </div>
                          </div>
                        );
                      })}

                      {snapshot.waitStatsDelta.length > 6 && (
                        <details className="mt-2 rounded-lg border border-slate-800/80 bg-[#090D17] px-3 py-2 text-xs">
                          <summary className="cursor-pointer select-none font-medium text-sky-300 hover:text-sky-200">
                            Ver mais {snapshot.waitStatsDelta.length - 6} esperas residuais
                          </summary>
                          <div className="mt-2.5 space-y-2 max-h-48 overflow-y-auto pr-1">
                            {snapshot.waitStatsDelta.slice(6).map((w) => (
                              <div key={w.waitType} className="space-y-1">
                                <div className="flex items-center justify-between text-xs">
                                  <span className="text-slate-300 truncate pr-2">{w.label}</span>
                                  <span className="font-mono tabular-nums font-semibold text-slate-200 shrink-0">
                                    {Math.round(w.sharePercent)}%
                                  </span>
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden">
                                  <div
                                    style={{ width: `${Math.min(100, Math.max(2, w.sharePercent))}%` }}
                                    className="h-full rounded-full bg-slate-500/75"
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </details>
                      )}
                    </div>
                  )}
                </div>

                <p className="mt-4 pt-3 border-t border-slate-800/80 text-xs text-slate-400 leading-relaxed">
                  Distribuição do tempo de espera não ocioso calculada por diferença (delta) entre amostras, descartando contadores acumulados desde a inicialização.
                </p>
              </div>
            </div>

            {/* CARD: LEITURA DO INCIDENTE E PRÓXIMA VERIFICAÇÃO */}
            <div
              className={`rounded-xl border border-slate-800/90 p-5 space-y-4 ${
                activeDiagnostics.length === 0
                  ? 'border-l-2 border-l-emerald-500 bg-[#0C111D]'
                  : primaryActiveDiagnostic?.severity === 'CRITICO'
                    ? 'border-l-2 border-l-rose-500 bg-rose-500/[0.06]'
                    : 'border-l-2 border-l-amber-400 bg-amber-500/[0.04]'
              }`}
            >
              {activeDiagnostics.length === 0 ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-white flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      Leitura do ambiente no intervalo
                    </h2>
                    <span className="rounded-md border border-emerald-500/30 bg-emerald-500/12 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                      Operação saudável no intervalo · Sem lentidão ou contenção ativa no WEBRI
                    </span>
                  </div>
                  <p className="text-sm text-slate-200 leading-relaxed">
                    {primaryActiveDiagnostic?.observedSummary ||
                      `Nenhuma cadeia de bloqueio ativa e baixa latência de escrita (${formatMetricOrMissing(snapshot.kpis.diskWriteLatencyMs, ' ms')}) nas bases do WEBRI nesta janela.`}
                  </p>
                  {primaryActiveDiagnostic?.recommendedNextVerification && (
                    <div className="border-t border-slate-800/80 pt-3">
                      <h3 className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Próxima verificação
                      </h3>
                      <p className="mt-1 text-sm text-slate-300 leading-relaxed">
                        {primaryActiveDiagnostic.recommendedNextVerification}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                primaryActiveDiagnostic && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-base font-bold text-white flex items-center gap-2">
                        <AlertTriangle
                          className={`h-4 w-4 ${
                            primaryActiveDiagnostic.severity === 'CRITICO'
                              ? 'text-rose-400'
                              : 'text-amber-300'
                          }`}
                        />
                        Leitura do incidente
                      </h2>
                      <div className="flex flex-wrap items-center gap-2">
                        {activeDiagnostics.length > 1 && (
                          <span className="rounded-md border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                            +{activeDiagnostics.length - 1} achado(s) ativo(s)
                          </span>
                        )}
                        <span className="rounded-md border border-slate-700/80 bg-[#090D17] px-2.5 py-1 text-[11px] font-mono font-semibold text-slate-300">
                          Confiança: {primaryActiveDiagnostic.confidenceLevel} ·{' '}
                          {primaryActiveDiagnostic.causalClassification.replace(/_/g, ' ')}
                        </span>
                      </div>
                    </div>

                    <p className="text-sm text-slate-200 leading-relaxed">
                      {primaryActiveDiagnostic.observedSummary}
                    </p>

                    <div className="border-t border-slate-800/80 pt-3">
                      <h3 className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Próxima verificação
                      </h3>
                      <p className="mt-1 text-sm text-slate-200 leading-relaxed">
                        {primaryActiveDiagnostic.recommendedNextVerification}
                      </p>
                    </div>
                  </div>
                )
              )}

              {preventiveNotes.length > 0 && (
                <details className="rounded-lg border border-slate-800/80 bg-[#090D17] p-3 text-xs">
                  <summary className="cursor-pointer select-none font-semibold text-sky-300 hover:text-sky-200">
                    Observações preventivas de DBA — sem impacto atual de performance no WEBRI (
                    {preventiveNotes.length})
                  </summary>
                  <div className="mt-3 space-y-2.5 border-t border-slate-800/80 pt-3">
                    {preventiveNotes.map((note) => (
                      <div
                        key={note.id}
                        className="rounded-lg border border-slate-800/80 bg-[#0C111D] p-3 space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <strong className="text-slate-100">{note.title}</strong>
                          <span className="rounded border border-sky-500/30 bg-sky-500/12 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
                            INFORMATIVO
                          </span>
                        </div>
                        <p className="text-slate-300 leading-relaxed">{note.observedSummary}</p>
                        <p className="text-slate-400">
                          <strong>Verificação DBA:</strong> {note.recommendedNextVerification}
                        </p>
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </div>

            {/* DIFERENCIAÇÃO SEMÂNTICA: TEMPO DO USUÁRIO vs TEMPO NO SQL vs TESTE DE CONECTIVIDADE (SEÇÃO 4) */}
            <div className="rounded-xl border border-slate-800/90 bg-[#0C111D] p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Clock className="h-4 w-4 text-sky-400" />
                  Diferenciação de Tempos: Usuário vs. SQL Interno vs. Conectividade Simples
                </h3>
                <span className="text-xs font-mono text-slate-400">
                  SELECT 1 não representa desempenho real do WEBRI
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div
                  className={`rounded-lg border p-3.5 ${
                    snapshot.latencySemantics.userPerceivedLatencyMs !== null
                      ? 'border-amber-500/30 bg-amber-500/[0.05]'
                      : 'border-slate-800/80 bg-[#090D17]'
                  }`}
                >
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Tempo percebido pelo usuário (WEBRI)
                  </span>
                  <div className="mt-1.5 text-lg font-bold font-mono tabular-nums">
                    {snapshot.latencySemantics.userPerceivedLatencyMs !== null ? (
                      <span className="text-amber-300">
                        {(snapshot.latencySemantics.userPerceivedLatencyMs / 1000)
                          .toFixed(1)
                          .replace('.', ',')}{' '}
                        s
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-2 text-slate-200">
                        <span className="h-2 w-2 rounded-full bg-emerald-400" />
                        Sem relato na janela
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {snapshot.latencySemantics.userPerceivedLatencyMs !== null
                      ? 'Inclui estação, rede, IIS/serviço SIPLAN e espera por locks no banco.'
                      : 'Nenhum incidente manual registrado na janela ativa; use "+ Registrar lentidão" apenas quando houver queixa real.'}
                  </p>
                </div>

                <div
                  className={`rounded-lg border p-3.5 ${
                    snapshot.latencySemantics.sqlObservedElapsedMs !== null &&
                    snapshot.latencySemantics.sqlObservedElapsedMs > 0
                      ? 'border-amber-500/30 bg-amber-500/[0.05]'
                      : 'border-slate-800/80 bg-[#090D17]'
                  }`}
                >
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Maior tempo retido dentro do SQL
                  </span>
                  <div
                    className={`mt-1.5 text-lg font-bold font-mono tabular-nums ${
                      snapshot.latencySemantics.sqlObservedElapsedMs !== null &&
                      snapshot.latencySemantics.sqlObservedElapsedMs > 0
                        ? 'text-amber-300'
                        : 'text-slate-100'
                    }`}
                  >
                    {snapshot.latencySemantics.sqlObservedElapsedMs === 0
                      ? '0,0 s (sem contenção)'
                      : snapshot.latencySemantics.sqlObservedElapsedMs !== null
                        ? `${(snapshot.latencySemantics.sqlObservedElapsedMs / 1000).toFixed(1).replace('.', ',')} s`
                        : 'Sem dados'}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Medido via sys.dm_exec_requests (requisições ativas/retidas em LCK_M_* / I/O).
                  </p>
                  {windowStats && windowStats.maxSqlElapsedMsInWindow !== null && (
                    <p className="mt-1.5 text-[11px] font-mono tabular-nums text-slate-400">
                      Pico na janela ({snapshot.activeWindow}):{' '}
                      <span
                        className={
                          windowStats.maxSqlElapsedMsInWindow > 0 ? 'text-amber-300' : 'text-slate-300'
                        }
                      >
                        {windowStats.maxSqlElapsedMsInWindow === 0
                          ? '0,0 s'
                          : `${(windowStats.maxSqlElapsedMsInWindow / 1000).toFixed(1).replace('.', ',')} s`}
                      </span>
                    </p>
                  )}
                </div>

                <div className="rounded-lg border border-slate-800/80 bg-[#090D17] p-3.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Teste simples de conectividade (SELECT 1)
                  </span>
                  <div
                    className={`mt-1.5 text-lg font-bold font-mono tabular-nums ${
                      (snapshot.latencySemantics.simpleConnectivityPingMs ?? 0) >= 100
                        ? 'text-amber-300'
                        : 'text-slate-100'
                    }`}
                  >
                    {formatMetricOrMissing(snapshot.latencySemantics.simpleConnectivityPingMs, ' ms')}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Testa apenas TCP/autenticação; não lê páginas bloqueadas do WEBRI.
                  </p>
                  {windowStats && windowStats.avgPingMs !== null && (
                    <p className="mt-1.5 text-[11px] font-mono tabular-nums text-slate-400">
                      Janela ({snapshot.activeWindow}): média{' '}
                      <span className="text-slate-300">
                        {formatMetricOrMissing(windowStats.avgPingMs, ' ms')}
                      </span>{' '}
                      · pico{' '}
                      <span className="text-slate-300">
                        {formatMetricOrMissing(windowStats.maxPingMs, ' ms')}
                      </span>
                    </p>
                  )}
                </div>
              </div>

              <p className="mt-3 text-xs text-slate-400">{snapshot.latencySemantics.explanation}</p>
            </div>
          </div>
        )}

        {/* =====================================================================
            ABAS 2–5 CARREGADAS SOB DEMANDA (Fase 4C)
           ===================================================================== */}
        {activeTab === 'sql_bloqueios' && (
          <SrvsqlSqlBloqueiosTab
            snapshot={snapshot}
            fileIoSort={fileIoSort}
            sortedFileIoDeltas={sortedFileIoDeltas}
            onFileIoSort={handleFileIoSort}
            onResetFileIoSort={() => setFileIoSort({ key: 'readLatencyDeltaMs', direction: 'desc' })}
            dbSpaceSort={dbSpaceSort}
            sortedDatabaseSpaces={sortedDatabaseSpaces}
            onDbSpaceSort={handleDbSpaceSort}
            costlyQuerySort={costlyQuerySort}
            sortedCostlyQueries={sortedCostlyQueries}
            onCostlyQuerySort={handleCostlyQuerySort}
            onResetCostlyQuerySort={() => setCostlyQuerySort({ key: null, direction: 'desc' })}
          />
        )}

        {activeTab === 'servicos' && (
          <SrvsqlServicosTab
            snapshot={snapshot}
            canManageConfig={canManageConfig}
            onToggleMysqlWebri={handleToggleMysqlWebri}
          />
        )}

        {activeTab === 'incidentes' && (
          <SrvsqlIncidentesTab
            snapshot={snapshot}
            canManageConfig={canManageConfig}
            liveDelaySeconds={liveDelaySeconds}
            alertRuleEvalById={alertRuleEvalById}
            editingAlertRules={editingAlertRules}
            savingAlertRules={savingAlertRules}
            alertRulesFeedback={alertRulesFeedback}
            alertRuleDrafts={alertRuleDrafts}
            onExportSiplanMarkdown={handleExportSiplanMarkdown}
            onExportSiplanJson={handleExportSiplanJson}
            onOpenSlownessModal={() => setIsSlownessModalOpen(true)}
            onStartEditingAlertRules={startEditingAlertRules}
            onCancelEditingAlertRules={cancelEditingAlertRules}
            onSaveAlertRules={() => void handleSaveAlertRules()}
            onResetAlertRules={() => void handleResetAlertRules()}
            onUpdateAlertRuleDraft={updateAlertRuleDraft}
          />
        )}

        {activeTab === 'coleta_acesso' && (
          <SrvsqlColetaAcessoTab
            snapshot={snapshot}
            copiedSqlNotice={copiedSqlNotice}
            onCopyText={handleCopyText}
          />
        )}

        {/* RODAPÉ */}
        <div className="border-t border-slate-800/80 pt-3 text-[11px] font-mono tabular-nums text-slate-400 flex flex-wrap items-center justify-between gap-2">
          <span>
            Coleta real SRVSQL · {formatBrtDateTime(snapshot.observedAt || snapshot.generatedAt)}
            {liveDelaySeconds !== null ? ` (há ${liveDelaySeconds}s)` : ''} · Coletor separado da UI
            {snapshot.collectorBudget.lastCollectionDurationMs !== null
              ? ` · Coleta em ${snapshot.collectorBudget.lastCollectionDurationMs} ms`
              : ''}
            {snapshot.collectorHealth.observedAvgIntervalSeconds
              ? ` · Intervalo médio: ${snapshot.collectorHealth.observedAvgIntervalSeconds}s`
              : ''}
          </span>
          <span>
            {snapshot.collectorHealth.storageUsedSamples.toLocaleString('pt-BR')} de{' '}
            {snapshot.collectorHealth.storageMaxSamples.toLocaleString('pt-BR')} amostras gravadas · Retenção:{' '}
            {snapshot.collectorBudget.retentionDays} dias
            {snapshot.collectorHealth.oldestSampleAt
              ? ` · Desde ${formatBrtDateTime(snapshot.collectorHealth.oldestSampleAt)}`
              : ''}
          </span>
        </div>
      </main>

      {/* MODAL: + REGISTRAR LENTIDÃO AGORA */}
      {isSlownessModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-[#0C111D] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">Registrar lentidão percebida no WEBRI</h2>
              <button
                type="button"
                onClick={() => setIsSlownessModalOpen(false)}
                className="text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Fechar
              </button>
            </div>

            <p className="text-xs text-slate-400">
              O registro será vinculado automaticamente às métricas de CPU, memória, disco, bloqueios e esperas coletadas antes e depois do incidente para compor o dossiê da SIPLAN.
            </p>

            <form onSubmit={handleRecordSlownessSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Operação afetada no WEBRI
                </label>
                <input
                  type="text"
                  required
                  value={slownessOperation}
                  onChange={(e) => setSlownessOperation(e.target.value)}
                  className="w-full rounded-lg border border-slate-700/80 bg-[#090D17] px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Duração percebida da lentidão / travamento (segundos)
                </label>
                <input
                  type="number"
                  min={1}
                  max={7200}
                  required
                  value={slownessDurationSec}
                  onChange={(e) => setSlownessDurationSec(e.target.value)}
                  className="w-full rounded-lg border border-slate-700/80 bg-[#090D17] px-3 py-2 text-sm font-mono tabular-nums text-white focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Observação (estação, tela, número de pedido/protocolo sem dados sensíveis)
                </label>
                <textarea
                  rows={3}
                  value={slownessObservation}
                  onChange={(e) => setSlownessObservation(e.target.value)}
                  placeholder="Ex.: Travamento ao salvar andamento na estação de Certidões; outras 4 máquinas pararam juntas."
                  className="w-full rounded-lg border border-slate-700/80 bg-[#090D17] px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                />
              </div>

              {slownessFeedback && (
                <div className="rounded-lg border border-sky-500/35 bg-sky-500/12 px-3 py-2 text-xs text-sky-200">
                  {slownessFeedback}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsSlownessModalOpen(false)}
                  className="rounded-lg border border-slate-800 bg-[#090D17] hover:bg-[#111827] px-4 py-2 text-xs font-semibold text-slate-300 cursor-pointer transition"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submittingSlowness}
                  className="rounded-lg border border-sky-500/35 bg-sky-500/15 hover:bg-sky-500/25 px-4 py-2 text-xs font-semibold text-sky-200 hover:text-white cursor-pointer disabled:opacity-50 transition"
                >
                  {submittingSlowness ? 'Vinculando métricas...' : 'Salvar e vincular métricas'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

