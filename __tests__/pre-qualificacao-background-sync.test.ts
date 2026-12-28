import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PRE_QUAL_INTERVALO_CATCHUP_MS,
  PRE_QUAL_INTERVALO_EXPEDIENTE_MS,
  PRE_QUAL_INTERVALO_FORA_EXPEDIENTE_MS,
  __resetPreQualBackgroundStateForTests,
  calcularIntervaloPreQualificacaoMs,
  executarCicloPreQualificacaoBackgroundConnector,
} from '../src/services/pre-qualificacao-background-sync.js';
import * as api from '../src/services/api.js';
import { runtimeDirective } from '../src/services/runtime-directive.js';

describe('pre-qualificacao-background-sync', () => {
  beforeEach(() => {
    __resetPreQualBackgroundStateForTests();
    delete process.env.PRE_QUAL_BACKGROUND_ENABLED;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.PRE_QUAL_BACKGROUND_ENABLED;
  });

  it('calcula intervalos de catch-up, expediente e fora do expediente', () => {
    expect(
      calcularIntervaloPreQualificacaoMs({
        isBusinessHoursNow: true,
        temRestantesProdutivos: true,
      }),
    ).toBe(PRE_QUAL_INTERVALO_CATCHUP_MS);
    expect(
      calcularIntervaloPreQualificacaoMs({
        isBusinessHoursNow: false,
        temRestantesProdutivos: true,
      }),
    ).toBe(PRE_QUAL_INTERVALO_CATCHUP_MS);
    expect(
      calcularIntervaloPreQualificacaoMs({
        isBusinessHoursNow: true,
        temRestantesProdutivos: false,
      }),
    ).toBe(PRE_QUAL_INTERVALO_EXPEDIENTE_MS);
    expect(
      calcularIntervaloPreQualificacaoMs({
        isBusinessHoursNow: false,
        temRestantesProdutivos: false,
      }),
    ).toBe(PRE_QUAL_INTERVALO_FORA_EXPEDIENTE_MS);
  });

  it('não executa quando o nó está em STANDBY / pausado', async () => {
    vi.spyOn(runtimeDirective, 'shouldRunSqlSync').mockReturnValue(false);
    const spyApi = vi.spyOn(api, 'triggerPreQualificacaoBackground');

    const res = await executarCicloPreQualificacaoBackgroundConnector('STARTUP');
    expect(res).toEqual({ skipped: true, reason: 'standby_or_paused' });
    expect(spyApi).not.toHaveBeenCalled();
  });

  it('não executa quando PRE_QUAL_BACKGROUND_ENABLED=false', async () => {
    process.env.PRE_QUAL_BACKGROUND_ENABLED = 'false';
    const spyApi = vi.spyOn(api, 'triggerPreQualificacaoBackground');

    const res = await executarCicloPreQualificacaoBackgroundConnector('STARTUP');
    expect(res).toEqual({ skipped: true, reason: 'disabled_by_env' });
    expect(spyApi).not.toHaveBeenCalled();
  });

  it('aplica trava inFlight para impedir execuções sobrepostas', async () => {
    vi.spyOn(runtimeDirective, 'shouldRunSqlSync').mockReturnValue(true);

    let resolveFn!: (v: Record<string, unknown>) => void;
    const pendente = new Promise<Record<string, unknown>>((resolve) => {
      resolveFn = resolve;
    });
    vi.spyOn(api, 'triggerPreQualificacaoBackground').mockReturnValue(pendente);

    const primeira = executarCicloPreQualificacaoBackgroundConnector('STARTUP');
    const segunda = await executarCicloPreQualificacaoBackgroundConnector('PERIODIC');
    expect(segunda).toEqual({ skipped: true, reason: 'in_flight' });

    resolveFn({
      ok: true,
      skipped: false,
      concluidos: 3,
      falhas: 0,
      restantesEstimados: 10,
      duracaoMs: 4200,
    });
    const resPrimeira = await primeira;
    expect(resPrimeira.skipped).toBe(false);
    expect(resPrimeira.concluidos).toBe(3);
    expect(resPrimeira.restantesEstimados).toBe(10);
  });
});
