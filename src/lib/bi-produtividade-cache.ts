import { BoundedTtlMap } from '@/lib/security/bounded-ttl-map';

export const PRODUTIVIDADE_CACHE_TTL_MS = 60_000;
export const PRODUTIVIDADE_CACHE_MAX_TENANTS = 32;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const produtividadeTenantCache = new BoundedTtlMap<
  string,
  Record<string, unknown>[]
>(PRODUTIVIDADE_CACHE_MAX_TENANTS, PRODUTIVIDADE_CACHE_TTL_MS);

export const produtividadeLatestDateCache = new BoundedTtlMap<
  string,
  string | null
>(PRODUTIVIDADE_CACHE_MAX_TENANTS, PRODUTIVIDADE_CACHE_TTL_MS);

export function buildProdutividadeCacheKey(
  tenantId: string,
  dataInicio?: string | null,
  dataFim?: string | null
): string {
  if (!dataInicio && !dataFim) {
    return tenantId;
  }
  return `${tenantId}::${dataInicio || 'all'}::${dataFim || 'all'}`;
}

/**
 * Fase 4C: período padrão calculado no servidor (mês da data mais recente),
 * evitando enviar até 50 mil linhas ao navegador só para filtrar 1 mês.
 */
export function resolveDefaultProdutividadePeriod(latestIsoDate: string | null): {
  dataInicio: string | null;
  dataFim: string | null;
} {
  if (!latestIsoDate || !ISO_DATE_RE.test(latestIsoDate)) {
    return { dataInicio: null, dataFim: null };
  }
  return { dataInicio: `${latestIsoDate.slice(0, 7)}-01`, dataFim: latestIsoDate };
}

export function buildProdutividadeQueryUrl(params: {
  startDate?: string;
  endDate?: string;
  forceRefresh?: boolean;
}): string {
  const qs = new URLSearchParams();
  const start = params.startDate?.trim() || '';
  const end = params.endDate?.trim() || '';
  if (!start && !end) {
    qs.set('periodo', 'auto');
  } else {
    if (ISO_DATE_RE.test(start)) qs.set('dataInicio', start);
    if (ISO_DATE_RE.test(end)) qs.set('dataFim', end);
  }
  if (params.forceRefresh) {
    qs.set('refresh', 'true');
  }
  const str = qs.toString();
  return str ? `/api/bi/produtividade/data?${str}` : '/api/bi/produtividade/data';
}

export function invalidateProdutividadeTenantCache(tenantId?: string): void {
  if (!tenantId) {
    produtividadeTenantCache.clear();
    produtividadeLatestDateCache.clear();
    return;
  }
  produtividadeTenantCache.delete(tenantId);
  produtividadeTenantCache.deleteWhere((key) => key.startsWith(`${tenantId}::`));
  produtividadeLatestDateCache.delete(tenantId);
}
