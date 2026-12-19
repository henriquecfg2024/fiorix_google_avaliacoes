import type {
  AlertRuleLiveEvaluation,
  AlertRuleLiveState,
  AlertThresholdRule,
  CostlyQuerySortKey,
  FileIoSortKey,
} from '@/lib/srvsql-performance/types';

export type AlertRuleDraft = {
  warningThreshold: string;
  criticalThreshold: string;
  recoveryHysteresisThreshold: string;
  minDurationSeconds: string;
  enabled: boolean;
};

export const ALERT_RULE_STATE_BADGE: Record<
  AlertRuleLiveState,
  { label: string; className: string }
> = {
  NORMAL: {
    label: 'Normal',
    className: 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300',
  },
  WARNING: {
    label: 'Atenção',
    className: 'border-amber-500/35 bg-amber-500/12 text-amber-300',
  },
  CRITICAL: {
    label: 'Crítico',
    className: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  },
  HYSTERESIS: {
    label: 'Em histerese',
    className: 'border-sky-500/35 bg-sky-500/12 text-sky-300',
  },
  PENDING_DURATION: {
    label: 'Em observação',
    className: 'border-amber-500/30 bg-amber-500/10 text-amber-200',
  },
  NO_DATA: {
    label: 'Sem dados',
    className: 'border-slate-700 bg-slate-800/80 text-slate-400',
  },
  DISABLED: {
    label: 'Desativada',
    className: 'border-slate-800 bg-slate-900/60 text-slate-500',
  },
};

export function getEffectiveRuleDisplayEvaluation(
  rule: AlertThresholdRule,
  baseEval: AlertRuleLiveEvaluation | undefined,
  liveDelaySeconds: number | null,
): {
  liveState: AlertRuleLiveState;
  currentFormatted: string;
  sustainedSeconds: number;
  baselineSummary: string;
} {
  if (!rule.enabled) {
    return {
      liveState: 'DISABLED',
      currentFormatted: baseEval?.currentFormatted ?? 'Sem dados',
      sustainedSeconds: 0,
      baselineSummary: baseEval?.observedBaselineSummary || rule.baselineAdjustableNote,
    };
  }
  if (rule.metricKey === 'COLLECTOR_STALE_SECONDS' && liveDelaySeconds !== null) {
    const delay = Math.max(0, Math.round(liveDelaySeconds));
    let liveState: AlertRuleLiveState = 'NORMAL';
    if (delay >= rule.criticalThreshold) {
      liveState = delay >= rule.minDurationSeconds ? 'CRITICAL' : 'PENDING_DURATION';
    } else if (delay >= rule.warningThreshold) {
      liveState = delay >= rule.minDurationSeconds ? 'WARNING' : 'PENDING_DURATION';
    } else if (baseEval?.liveState === 'HYSTERESIS' && delay > rule.recoveryHysteresisThreshold) {
      liveState = 'HYSTERESIS';
    }
    return {
      liveState,
      currentFormatted: `${delay} s`,
      sustainedSeconds: delay >= rule.warningThreshold ? delay : 0,
      baselineSummary: baseEval?.observedBaselineSummary || rule.baselineAdjustableNote,
    };
  }
  return {
    liveState: baseEval?.liveState ?? 'NO_DATA',
    currentFormatted: baseEval?.currentFormatted ?? 'Sem dados',
    sustainedSeconds: baseEval?.sustainedSeconds ?? 0,
    baselineSummary: baseEval?.observedBaselineSummary || rule.baselineAdjustableNote,
  };
}

export const COSTLY_QUERY_COLUMNS: ReadonlyArray<{
  key: CostlyQuerySortKey;
  label: string;
  thClassName: string;
}> = [
  { key: 'queryHash', label: 'Query Hash', thClassName: 'py-2 pr-3' },
  { key: 'operationAndDb', label: 'Tipo / Banco', thClassName: 'py-2 px-3' },
  { key: 'executionCountDelta', label: 'Execuções (Δ)', thClassName: 'py-2 px-3' },
  { key: 'avgElapsedTimeMs', label: 'Duração Média Atual', thClassName: 'py-2 px-3' },
  { key: 'baseline', label: 'Linha de Base', thClassName: 'py-2 px-3' },
  { key: 'totalLogicalReadsDelta', label: 'Leituras Lógicas (Δ)', thClassName: 'py-2 px-3' },
  { key: 'lastWaitTypeHint', label: 'Espera Associada', thClassName: 'py-2 pl-3' },
];

export const FILE_IO_COLUMNS: ReadonlyArray<{
  key: FileIoSortKey;
  label: string;
  thClassName: string;
}> = [
  { key: 'databaseAndFile', label: 'Banco / Arquivo', thClassName: 'py-2 pr-2' },
  { key: 'fileType', label: 'Tipo', thClassName: 'py-2 px-2' },
  { key: 'readLatencyDeltaMs', label: 'Leitura (Δ)', thClassName: 'py-2 px-2' },
  { key: 'writeLatencyDeltaMs', label: 'Escrita (Δ)', thClassName: 'py-2 px-2' },
  { key: 'iopsDelta', label: 'IOPS (L/E)', thClassName: 'py-2 pl-2' },
];
