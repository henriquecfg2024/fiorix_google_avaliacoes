import { isBusinessHours } from '../utils/businessHours.js';
import { logger } from '../utils/logger.js';
import { triggerPreQualificacaoBackground } from './api.js';
import { runtimeDirective } from './runtime-directive.js';

export const PRE_QUAL_INTERVALO_CATCHUP_MS = 30_000;
export const PRE_QUAL_INTERVALO_EXPEDIENTE_MS = 180_000;
export const PRE_QUAL_INTERVALO_FORA_EXPEDIENTE_MS = 900_000;

export function calcularIntervaloPreQualificacaoMs(params: {
  isBusinessHoursNow: boolean;
  temRestantesProdutivos: boolean;
}): number {
  if (params.temRestantesProdutivos) {
    return PRE_QUAL_INTERVALO_CATCHUP_MS;
  }
  return params.isBusinessHoursNow
    ? PRE_QUAL_INTERVALO_EXPEDIENTE_MS
    : PRE_QUAL_INTERVALO_FORA_EXPEDIENTE_MS;
}

export interface PreQualBackgroundConnectorResult {
  skipped: boolean;
  reason?: string;
  concluidos?: number;
  falhas?: number;
  restantesEstimados?: number;
  duracaoMs?: number;
}

let inFlight = false;
let lastRunAtMs = 0;
let lastCycleHadProductiveRemaining = false;

export function __resetPreQualBackgroundStateForTests(): void {
  inFlight = false;
  lastRunAtMs = 0;
  lastCycleHadProductiveRemaining = false;
}

export async function executarCicloPreQualificacaoBackgroundConnector(
  motivo: 'STARTUP' | 'PERIODIC',
): Promise<PreQualBackgroundConnectorResult> {
  if (process.env.PRE_QUAL_BACKGROUND_ENABLED === 'false') {
    return { skipped: true, reason: 'disabled_by_env' };
  }
  if (!runtimeDirective.shouldRunSqlSync()) {
    return { skipped: true, reason: 'standby_or_paused' };
  }
  if (inFlight) {
    return { skipped: true, reason: 'in_flight' };
  }

  const nowMs = Date.now();
  if (motivo === 'PERIODIC' && lastRunAtMs > 0) {
    const intervalo = calcularIntervaloPreQualificacaoMs({
      isBusinessHoursNow: isBusinessHours(new Date(nowMs)),
      temRestantesProdutivos: lastCycleHadProductiveRemaining,
    });
    if (nowMs - lastRunAtMs < intervalo - 1_000) {
      return { skipped: true, reason: 'interval_not_elapsed' };
    }
  }

  inFlight = true;
  lastRunAtMs = nowMs;

  try {
    const res = await triggerPreQualificacaoBackground({
      limitFila: 50,
      maxItensPorCiclo: 5,
    });

    const concluidos = Number(res.concluidos) || 0;
    const falhas = Number(res.falhas) || 0;
    const restantesEstimados = Number(res.restantesEstimados) || 0;
    const usadosPreRobo = Number(res.usadosPreRobo) || 0;
    const duracaoMs = Number(res.duracaoMs) || 0;

    lastCycleHadProductiveRemaining = concluidos > 0 && restantesEstimados > 0;

    if (concluidos > 0 || falhas > 0) {
      logger.info(
        `[PRE_QUAL_BG] Ciclo ${motivo}: ${concluidos} concluído(s)` +
          (usadosPreRobo > 0 ? ` (${usadosPreRobo} via Pré-Robô)` : '') +
          (falhas > 0 ? `, ${falhas} falha(s)` : '') +
          `, ${restantesEstimados} restante(s) (${duracaoMs} ms).`,
      );
    }

    return {
      skipped: Boolean(res.skipped),
      reason: typeof res.reason === 'string' ? res.reason : undefined,
      concluidos,
      falhas,
      restantesEstimados,
      duracaoMs,
    };
  } catch (err: unknown) {
    lastCycleHadProductiveRemaining = false;
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn(`[PRE_QUAL_BG] Falha no ciclo ${motivo}: ${msg}`);
    return { skipped: true, reason: 'error' };
  } finally {
    inFlight = false;
  }
}
