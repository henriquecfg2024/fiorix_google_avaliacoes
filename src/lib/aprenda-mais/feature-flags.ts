/**
 * Aprenda Mais — feature flags do módulo (SPEC §3.6).
 *
 * Mesmo padrão de `src/lib/agenda/feature-flags.ts`: ligadas fora de produção e,
 * em produção, somente com valor explícito.
 */

export const APRENDA_MAIS_FEATURE_FLAG = 'FEATURE_APRENDA_MAIS_ENABLED';
export const APRENDA_MAIS_ASSISTENTE_FLAG = 'FEATURE_APRENDA_MAIS_ASSISTENTE_ENABLED';

type Env = Record<string, string | undefined>;

/** ALL = perfis de leitura; MASTER_ONLY = homologação em produção; OFF = módulo inexistente (404). */
export type AprendaMaisMode = 'ALL' | 'MASTER_ONLY' | 'OFF';

export function getAprendaMaisMode(env: Env = process.env): AprendaMaisMode {
  const explicit = String(env[APRENDA_MAIS_FEATURE_FLAG] ?? '')
    .trim()
    .toLowerCase();
  if (explicit === 'true') return 'ALL';
  if (explicit === 'master') return 'MASTER_ONLY';
  if (explicit === 'false') return 'OFF';
  return env.NODE_ENV === 'production' ? 'OFF' : 'ALL';
}

/** Verdadeiro se o módulo está liberado para o papel informado no modo atual. */
export function isAprendaMaisEnabledForRole(
  role: string | null | undefined,
  env: Env = process.env
): boolean {
  const mode = getAprendaMaisMode(env);
  if (mode === 'OFF') return false;
  if (mode === 'MASTER_ONLY') return String(role ?? '').toUpperCase() === 'MASTER';
  return true;
}

/** Interruptor independente do assistente com IA (Entrega 3). */
export function isAprendaMaisAssistenteEnabled(env: Env = process.env): boolean {
  const explicit = String(env[APRENDA_MAIS_ASSISTENTE_FLAG] ?? '')
    .trim()
    .toLowerCase();
  if (explicit === 'true') return true;
  if (explicit === 'false') return false;
  return env.NODE_ENV !== 'production';
}
