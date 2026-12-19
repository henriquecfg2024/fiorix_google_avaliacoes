/**
 * Helpers puros e utilitário client-side para leitura e sincronização de
 * abas/filtros na query string sem provocar reloads ou exigir useSearchParams().
 */

function firstParam(raw: string | string[] | undefined): string | undefined {
  if (Array.isArray(raw)) return raw[0];
  return raw;
}

export function parseValidTab<T extends string>(
  raw: string | string[] | undefined,
  allowed: readonly T[],
  fallback: T
): T {
  const value = firstParam(raw)?.trim();
  if (!value) return fallback;
  return (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

export function parseValidAno(
  raw: string | string[] | undefined,
  fallback: number,
  min = 2000,
  max = 2100
): number {
  const value = firstParam(raw)?.trim();
  if (!value || !/^\d{4}$/.test(value)) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

export function parseValidMes(
  raw: string | string[] | undefined,
  fallback: number
): number {
  const value = firstParam(raw)?.trim();
  if (!value || !/^\d{1,2}$/.test(value)) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > 12) return fallback;
  return parsed;
}

export function buildUpdatedSearchString(
  currentSearch: string,
  patch: Record<string, string | number | null | undefined>
): string {
  const normalized = currentSearch.startsWith('?') ? currentSearch.slice(1) : currentSearch;
  const params = new URLSearchParams(normalized);

  for (const [key, value] of Object.entries(patch)) {
    if (value === null || value === undefined || value === '') {
      params.delete(key);
    } else {
      params.set(key, String(value));
    }
  }

  const next = params.toString();
  return next ? `?${next}` : '';
}

export function syncUrlParams(
  patch: Record<string, string | number | null | undefined>
): void {
  if (typeof window === 'undefined') return;
  const nextSearch = buildUpdatedSearchString(window.location.search, patch);
  if (nextSearch === window.location.search) return;
  const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`;
  window.history.replaceState(window.history.state, '', nextUrl);
}
