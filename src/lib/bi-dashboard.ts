import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { BoundedTtlMap } from '@/lib/security/bounded-ttl-map';

export interface BiDashboardFilters {
  startDate?: string;
  endDate?: string;
  tipoPrenotacao?: string;
  importId?: string;
  enabledCharts?: string[];
  includeSummary?: boolean;
}

const NATUREZA_NORMALIZADA_SQL = Prisma.sql`
  TRANSLATE(
    UPPER(COALESCE(TRIM("Natureza"), '')),
    'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
    'AAAAAEEEEIIIIOOOOOUUUUC'
  )
`;

const ZERO_DEADLINE_NATURE_CONDITION_SQL = Prisma.sql`
  (
    ${NATUREZA_NORMALIZADA_SQL} = 'INTIMACAO'
    OR ${NATUREZA_NORMALIZADA_SQL} = 'INTIMACAO ONLINE'
    OR ${NATUREZA_NORMALIZADA_SQL} = 'INDISPONIBILIDADE'
    OR ${NATUREZA_NORMALIZADA_SQL} = 'OFICIO - INDISPONIBILIDADE'
    OR ${NATUREZA_NORMALIZADA_SQL} = 'RETIFICACAO DE AREA'
    OR ${NATUREZA_NORMALIZADA_SQL} = 'PETICAO - RETIFICACAO DE AREA'
    OR ${NATUREZA_NORMALIZADA_SQL} = 'USUCAPIAO EXTRAJUDICIAL'
    OR ${NATUREZA_NORMALIZADA_SQL} = 'PETICAO - USUCAPIAO EXTRAJUDICIAL'
    OR ${NATUREZA_NORMALIZADA_SQL} = 'ADJUDICACAO COMPULSORIA'
    OR ${NATUREZA_NORMALIZADA_SQL} = 'PETICAO-ADJUDICACAO COMPULSORIA'
    OR ${NATUREZA_NORMALIZADA_SQL} LIKE 'REGULARIZACAO FUNDIARIA%'
  )
`;

const EXCEPTION_NATURE_CONDITION_SQL = Prisma.sql`
  (
    ${ZERO_DEADLINE_NATURE_CONDITION_SQL}
  )
`;

const GENERAL_NATURE_CONDITION_SQL = Prisma.sql`
  NOT (${EXCEPTION_NATURE_CONDITION_SQL})
`;

const EXCEPTION_NATURE_GROUP_SQL = Prisma.sql`
  CASE
    WHEN ${NATUREZA_NORMALIZADA_SQL} = 'INTIMACAO' THEN 'Intimação'
    WHEN ${NATUREZA_NORMALIZADA_SQL} = 'INTIMACAO ONLINE' THEN 'Intimação Online'
    WHEN ${NATUREZA_NORMALIZADA_SQL} IN ('INDISPONIBILIDADE', 'OFICIO - INDISPONIBILIDADE') THEN 'Ofício - Indisponibilidade'
    WHEN ${NATUREZA_NORMALIZADA_SQL} IN ('RETIFICACAO DE AREA', 'PETICAO - RETIFICACAO DE AREA') THEN 'Petição - Retificação de Área'
    WHEN ${NATUREZA_NORMALIZADA_SQL} IN ('USUCAPIAO EXTRAJUDICIAL', 'PETICAO - USUCAPIAO EXTRAJUDICIAL') THEN 'Petição - Usucapião Extrajudicial'
    WHEN ${NATUREZA_NORMALIZADA_SQL} IN ('ADJUDICACAO COMPULSORIA', 'PETICAO-ADJUDICACAO COMPULSORIA') THEN 'Petição-Adjudicação Compulsória'
    WHEN ${NATUREZA_NORMALIZADA_SQL} LIKE 'REGULARIZACAO FUNDIARIA%' THEN 'Regularização fundiária'
    ELSE 'Outras Exceções Legais'
  END
`;

function formatDateKey(value: string | Date) {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return String(value);
}

const DASHBOARD_CACHE_TTL_MS = 30_000;
const DASHBOARD_CACHE_MAX_ENTRIES = 64;
const dashboardCache = new BoundedTtlMap<string, unknown>(DASHBOARD_CACHE_MAX_ENTRIES, DASHBOARD_CACHE_TTL_MS);
const dashboardInFlight = new Map<string, Promise<unknown>>();

export function invalidateBiDashboardCache(tenantId?: string): void {
  if (!tenantId) {
    dashboardCache.clear();
    return;
  }
  const needle = `"tenantId":${JSON.stringify(tenantId)}`;
  dashboardCache.deleteWhere((key) => key.includes(needle));
}

function dashboardCacheKey(tenantId: string, filters?: BiDashboardFilters) {
  return JSON.stringify({
    tenantId,
    ...filters,
    enabledCharts: filters?.enabledCharts ? [...filters.enabledCharts].sort() : undefined,
  });
}

export async function queryBiDashboardData(
  tenantId: string,
  filters?: BiDashboardFilters
): Promise<Awaited<ReturnType<typeof queryBiDashboardDataUncached>>> {
  const key = dashboardCacheKey(tenantId, filters);
  const cached = dashboardCache.get(key);
  if (cached !== undefined) {
    return cached as Awaited<ReturnType<typeof queryBiDashboardDataUncached>>;
  }

  const running = dashboardInFlight.get(key);
  if (running) return running as Promise<Awaited<ReturnType<typeof queryBiDashboardDataUncached>>>;

  const request = (async () => {
    const value = await queryBiDashboardDataUncached(tenantId, filters);
    dashboardCache.set(key, value);
    return value;
  })();

  dashboardInFlight.set(key, request);
  try {
    return await request;
  } finally {
    dashboardInFlight.delete(key);
  }
}

async function queryBiDashboardDataUncached(tenantId: string, filters?: BiDashboardFilters) {
  const selectedCharts = filters?.enabledCharts?.length ? new Set(filters.enabledCharts) : null;
  const chartEnabled = (id: string) => !selectedCharts || selectedCharts.has(id);
  const includeSummary = filters?.includeSummary !== false;

  const tenantCondition = Prisma.sql`"tenant_id" = ${tenantId}`;

  let importCondition = Prisma.sql`1=1`;
  if (filters?.importId && filters.importId !== 'ALL') {
    importCondition = Prisma.sql`"import_id" = ${filters.importId}`;
  }

  let tipoCondition = Prisma.sql`1=1`;
  if (filters?.tipoPrenotacao && filters.tipoPrenotacao !== 'ALL') {
    tipoCondition = Prisma.sql`"TipoPrenotacao" = ${filters.tipoPrenotacao}`;
  }

  let dateCondition = Prisma.sql`1=1`;
  if (filters?.startDate || filters?.endDate) {
    if (filters.startDate && filters.endDate) {
      const endD = new Date(filters.endDate);
      endD.setHours(23, 59, 59, 999);
      dateCondition = Prisma.sql`"DtProtocolo" >= ${new Date(filters.startDate)} AND "DtProtocolo" <= ${endD}`;
    } else if (filters.startDate) {
      dateCondition = Prisma.sql`"DtProtocolo" >= ${new Date(filters.startDate)}`;
    } else if (filters.endDate) {
      const endD = new Date(filters.endDate);
      endD.setHours(23, 59, 59, 999);
      dateCondition = Prisma.sql`"DtProtocolo" <= ${endD}`;
    }
  }

  const baseCondition = Prisma.sql`${tenantCondition} AND ${importCondition} AND ${tipoCondition} AND ${dateCondition}`;
  const exceptionCondition = Prisma.sql`${baseCondition} AND ${EXCEPTION_NATURE_CONDITION_SQL}`;

  const aggregateTenantCondition = Prisma.sql`
    a.import_id IN (
      SELECT id
      FROM fiorix_bi_imports
      WHERE tenant_id = ${tenantId}
    )
  `;

  let aggregateImportCondition = Prisma.sql`1=1`;
  if (filters?.importId && filters.importId !== 'ALL') {
    aggregateImportCondition = Prisma.sql`a.import_id = ${filters.importId}`;
  }

  let aggregateTipoCondition = Prisma.sql`1=1`;
  if (filters?.tipoPrenotacao && filters.tipoPrenotacao !== 'ALL') {
    aggregateTipoCondition = Prisma.sql`a.tipo_prenotacao = ${filters.tipoPrenotacao}`;
  }

  let aggregateDateCondition = Prisma.sql`1=1`;
  if (filters?.startDate || filters?.endDate) {
    if (filters.startDate && filters.endDate) {
      aggregateDateCondition = Prisma.sql`
        a.day >= CAST(${filters.startDate} AS date)
        AND a.day <= CAST(${filters.endDate} AS date)
      `;
    } else if (filters.startDate) {
      aggregateDateCondition = Prisma.sql`a.day >= CAST(${filters.startDate} AS date)`;
    } else if (filters.endDate) {
      aggregateDateCondition = Prisma.sql`a.day <= CAST(${filters.endDate} AS date)`;
    }
  }

  const aggregateBaseCondition = Prisma.sql`
    ${aggregateTenantCondition}
    AND ${aggregateImportCondition}
    AND ${aggregateTipoCondition}
    AND ${aggregateDateCondition}
  `;
  const aggregateGeneralCondition = Prisma.sql`${aggregateBaseCondition} AND a.is_exception = false`;

  const pieRaw = (includeSummary || chartEnabled('1')) ? await prisma.$queryRaw<Array<{ situacao: string; cnt: bigint }>>`
    WITH totals AS (
      SELECT
        COALESCE(SUM(a.registered_no_prazo), 0)::bigint AS no_prazo,
        COALESCE(SUM(a.registered_atrasado), 0)::bigint AS atrasado,
        COALESCE(SUM(a.registered_devolucao), 0)::bigint AS devolucao
      FROM fiorix_bi_daily_agg a
      WHERE ${aggregateGeneralCondition}
    )
    SELECT 'No Prazo' AS situacao, no_prazo AS cnt FROM totals
    UNION ALL SELECT 'Atrasado', atrasado FROM totals
    UNION ALL SELECT 'Devolução', devolucao FROM totals
  ` : [];

  let noPrazoCount = 0;
  let atrasadoCount = 0;
  let devolucaoCount = 0;

  pieRaw.forEach((row) => {
    const cnt = Number(row.cnt);
    if (row.situacao === 'Devolução') devolucaoCount += cnt;
    else if (row.situacao === 'Atrasado') atrasadoCount += cnt;
    else noPrazoCount += cnt;
  });

  const totalRegistered = noPrazoCount + atrasadoCount + devolucaoCount || 1;
  const pieChartData = [
    { name: 'No Prazo', count: noPrazoCount, percentage: Number(((noPrazoCount / totalRegistered) * 100).toFixed(1)), fill: '#10b981' },
    { name: 'Atrasado', count: atrasadoCount, percentage: Number(((atrasadoCount / totalRegistered) * 100).toFixed(1)), fill: '#ef4444' },
    { name: 'Devolução', count: devolucaoCount, percentage: Number(((devolucaoCount / totalRegistered) * 100).toFixed(1)), fill: '#f59e0b' },
  ];

  const devolucaoSummaryRaw = includeSummary ? await prisma.$queryRaw<Array<{ cnt: bigint }>>`
    SELECT COALESCE(SUM(a.devolucao_all), 0)::bigint as cnt
    FROM fiorix_bi_daily_agg a
    WHERE ${aggregateGeneralCondition}
  ` : [];

  const avgNaturezaRaw = chartEnabled('7') ? await prisma.$queryRaw<Array<{ natureza: string; media_dias: number; total: bigint }>>`
    SELECT
      a.natureza,
      ROUND((SUM(a.sum_dias_corridos)::numeric / NULLIF(SUM(a.metric_count), 0)), 1)::float as media_dias,
      SUM(a.metric_count)::bigint as total
    FROM fiorix_bi_daily_agg a
    WHERE ${aggregateGeneralCondition}
    GROUP BY a.natureza
    ORDER BY media_dias DESC
    LIMIT 10
  ` : [];

  const avgDiasPorNatureza = avgNaturezaRaw.map((row) => ({
    natureza: row.natureza,
    mediaDias: Number(row.media_dias || 0),
    totalTitulos: Number(row.total || 0),
  }));
  void avgDiasPorNatureza;

  const delayBucketsRaw = chartEnabled('2') ? await prisma.$queryRaw<Array<{ bucket: string; cnt: bigint }>>`
    WITH buckets AS (
      SELECT
        CASE
          WHEN COALESCE("DiasAtraso", COALESCE("DiasCorridos", 0) - COALESCE("DiasPrometidos", 0)) BETWEEN 1 AND 3 THEN '1-3 dias'
          WHEN COALESCE("DiasAtraso", COALESCE("DiasCorridos", 0) - COALESCE("DiasPrometidos", 0)) BETWEEN 4 AND 7 THEN '4-7 dias'
          WHEN COALESCE("DiasAtraso", COALESCE("DiasCorridos", 0) - COALESCE("DiasPrometidos", 0)) BETWEEN 8 AND 15 THEN '8-15 dias'
          WHEN COALESCE("DiasAtraso", COALESCE("DiasCorridos", 0) - COALESCE("DiasPrometidos", 0)) BETWEEN 16 AND 30 THEN '16-30 dias'
          WHEN COALESCE("DiasAtraso", COALESCE("DiasCorridos", 0) - COALESCE("DiasPrometidos", 0)) >= 31 THEN '31+ dias'
          ELSE 'Outros'
        END as bucket,
        COUNT(*)::bigint as cnt
      FROM fiorix_bi_data
      WHERE ("DiasAtraso" > 0 OR ("DiasCorridos" > "DiasPrometidos" AND "DiasPrometidos" > 0)) AND ${baseCondition}
      GROUP BY 1
    )
    SELECT bucket, cnt
    FROM buckets
    WHERE bucket <> 'Outros'
    ORDER BY CASE bucket
      WHEN '1-3 dias' THEN 1
      WHEN '4-7 dias' THEN 2
      WHEN '8-15 dias' THEN 3
      WHEN '16-30 dias' THEN 4
      WHEN '31+ dias' THEN 5
      ELSE 6
    END
  ` : [];

  const delaySeverity = delayBucketsRaw.map((row) => ({
    bucket: row.bucket,
    count: Number(row.cnt || 0),
  }));

  const prazoVsRealRaw = chartEnabled('3') ? await prisma.$queryRaw<Array<{ natureza: string; prometidos: number; corridos: number; total: bigint }>>`
    SELECT
      a.natureza,
      ROUND((SUM(a.sum_dias_prometidos)::numeric / NULLIF(SUM(a.metric_count), 0)), 1)::float as prometidos,
      ROUND((SUM(a.sum_dias_corridos)::numeric / NULLIF(SUM(a.metric_count), 0)), 1)::float as corridos,
      SUM(a.metric_count)::bigint as total
    FROM fiorix_bi_daily_agg a
    WHERE ${aggregateGeneralCondition}
    GROUP BY a.natureza
    ORDER BY corridos DESC, prometidos DESC
    LIMIT 8
  ` : [];

  const trendRaw = chartEnabled('3') ? await prisma.$queryRaw<Array<{ data: Date | string; no_prazo: bigint; atrasado: bigint; devolucao: bigint }>>`
    SELECT
      a.day as data,
      SUM(a.registered_no_prazo)::bigint as no_prazo,
      SUM(a.registered_atrasado)::bigint as atrasado,
      SUM(a.registered_devolucao)::bigint as devolucao
    FROM fiorix_bi_daily_agg a
    WHERE a.day <> DATE '1900-01-01'
      AND ${aggregateGeneralCondition}
    GROUP BY a.day
    ORDER BY a.day
  ` : [];

  const prazoPrometidoVsCorridosPorNatureza = prazoVsRealRaw.map((row) => ({
    natureza: row.natureza,
    prometidos: Number(row.prometidos || 0),
    corridos: Number(row.corridos || 0),
    totalTitulos: Number(row.total || 0),
  }));
  void prazoPrometidoVsCorridosPorNatureza;

  const evolucaoPrazoPorDia = trendRaw.map((row) => ({
    data: formatDateKey(row.data),
    noPrazo: Number(row.no_prazo || 0),
    atrasado: Number(row.atrasado || 0),
    devolucao: Number(row.devolucao || 0),
  }));

  const totalRecordsRaw = includeSummary ? await prisma.$queryRaw<Array<{ cnt: bigint }>>`
    SELECT COALESCE(SUM(a.total_records), 0)::bigint as cnt
    FROM fiorix_bi_daily_agg a
    WHERE ${aggregateGeneralCondition}
  ` : [];

  const exceptionRecordsAggregateRaw = includeSummary ? await prisma.$queryRaw<Array<{ cnt: bigint }>>`
    SELECT COALESCE(SUM(a.total_records), 0)::bigint as cnt
    FROM fiorix_bi_daily_agg a
    WHERE ${aggregateBaseCondition}
      AND a.is_exception = true
  ` : [];

  const exceptionSummaryRaw = (chartEnabled('8') || chartEnabled('9') || chartEnabled('10')) ? await prisma.$queryRaw<Array<{
    total: bigint;
    protocolos: bigint;
    em_acompanhamento: bigint;
    finalizados: bigint;
    media_dias: number | null;
    maior_dias: number | null;
  }>>`
    SELECT
      COUNT(*)::bigint as total,
      COUNT(DISTINCT "Protocolo")::bigint as protocolos,
      SUM(CASE WHEN ("CodProcessamento" = 6 OR "CodProcessamento" = 5 OR "IsRegistrado" = true) THEN 0 ELSE 1 END)::bigint as em_acompanhamento,
      SUM(CASE WHEN ("CodProcessamento" = 6 OR "CodProcessamento" = 5 OR "IsRegistrado" = true) THEN 1 ELSE 0 END)::bigint as finalizados,
      ROUND(AVG(COALESCE("DiasCorridos", 0))::numeric, 1)::float as media_dias,
      MAX(COALESCE("DiasCorridos", 0))::int as maior_dias
    FROM fiorix_bi_data
    WHERE ${exceptionCondition}
  ` : [];

  const exceptionByNaturezaRaw = chartEnabled('9') ? await prisma.$queryRaw<Array<{
    natureza: string;
    total: bigint;
    protocolos: bigint;
    media_dias: number | null;
  }>>`
    SELECT
      ${EXCEPTION_NATURE_GROUP_SQL} as natureza,
      COUNT(*)::bigint as total,
      COUNT(DISTINCT "Protocolo")::bigint as protocolos,
      ROUND(AVG(COALESCE("DiasCorridos", 0))::numeric, 1)::float as media_dias
    FROM fiorix_bi_data
    WHERE ${exceptionCondition}
    GROUP BY 1
    ORDER BY total DESC, natureza
  ` : [];

  const tiposRaw = includeSummary ? await prisma.$queryRaw<Array<{ tipo: string }>>`
    SELECT DISTINCT a.tipo_prenotacao as tipo
    FROM fiorix_bi_daily_agg a
    WHERE ${aggregateTenantCondition} AND a.tipo_prenotacao != ''
    LIMIT 30
  ` : [];

  const totalRecords = Number(totalRecordsRaw[0]?.cnt || 0);
  const devolucaoGeneralCount = Number(devolucaoSummaryRaw[0]?.cnt || 0);
  const exceptionSummary = exceptionSummaryRaw[0];
  const exceptionRecordsExcluded = Number(exceptionSummary?.total || exceptionRecordsAggregateRaw[0]?.cnt || 0);
  const exceptionProtocolsExcluded = Number(exceptionSummary?.protocolos || 0);
  const exceptionEmAcompanhamento = Number(exceptionSummary?.em_acompanhamento || 0);
  const exceptionFinalizados = Number(exceptionSummary?.finalizados || 0);
  const exceptionAvgDias = Number(exceptionSummary?.media_dias || 0);
  const exceptionMaxDias = Number(exceptionSummary?.maior_dias || 0);

  return {
    summary: {
      totalRecords,
      totalRegistered,
      noPrazoCount,
      atrasadoCount,
      devolucaoCount: devolucaoGeneralCount,
      percentNoPrazo: Number(((noPrazoCount / totalRegistered) * 100).toFixed(1)) || 0,
      percentAtrasado: Number(((atrasadoCount / totalRegistered) * 100).toFixed(1)) || 0,
      percentDevolucao: Number(((devolucaoGeneralCount / (totalRecords || 1)) * 100).toFixed(1)) || 0,
      exceptionRecordsExcluded,
      exceptionProtocolsExcluded,
    },
    legalExceptions: {
      summary: {
        totalRecords: exceptionRecordsExcluded,
        totalProtocols: exceptionProtocolsExcluded,
        emAcompanhamento: exceptionEmAcompanhamento,
        finalizados: exceptionFinalizados,
        avgDiasCorridos: exceptionAvgDias,
        maxDiasCorridos: exceptionMaxDias,
      },
      charts: {
        statusPieData: [
          { name: 'Em acompanhamento', count: exceptionEmAcompanhamento, fill: '#f59e0b' },
          { name: 'Finalizados', count: exceptionFinalizados, fill: '#2563eb' },
        ],
        porNatureza: exceptionByNaturezaRaw.map((row) => ({
          natureza: row.natureza,
          total: Number(row.total || 0),
          protocolos: Number(row.protocolos || 0),
          mediaDias: Number(row.media_dias || 0),
        })),
      },
    },
    charts: {
      pieChartData,
      delaySeverity,
      evolucaoPrazoPorDia,
    },
    tiposPrenotacao: tiposRaw.map((row) => row.tipo).filter(Boolean).sort(),
  };
}

type BiImportsListResult = Awaited<ReturnType<typeof prisma.fiorixBiImport.findMany>>;

export async function queryBiImportsList(tenantId: string): Promise<BiImportsListResult> {
  const cacheKey = `__imports__:${tenantId}`;
  const cached = dashboardCache.get(cacheKey) as { value: BiImportsListResult; expiresAt: number } | undefined;
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const running = dashboardInFlight.get(cacheKey);
  if (running) return running as Promise<BiImportsListResult>;

  const request = (async () => {
    const value = await prisma.fiorixBiImport.findMany({
      where: { tenantId },
      orderBy: { importedAt: 'desc' },
      take: 20,
    });
    dashboardCache.set(cacheKey, { value, expiresAt: Date.now() + DASHBOARD_CACHE_TTL_MS });
    return value;
  })();

  dashboardInFlight.set(cacheKey, request);
  try {
    return await request;
  } finally {
    dashboardInFlight.delete(cacheKey);
  }
}

export function invalidateBiImportsCache(tenantId: string) {
  const cacheKey = `__imports__:${tenantId}`;
  dashboardCache.delete(cacheKey);
}

export interface BiAtrasadosFilters extends BiDashboardFilters {
  page?: number;
  pageSize?: number;
  search?: string;
  rangeIndex?: number;
  queryMode?: 'atrasado' | 'full';
  statusFilter?: string;
  servicoFilter?: string;
}

export interface BiAtrasadosItem {
  id: string;
  protocolo: string;
  tipo: string;
  status: string;
  atraso: number;
  servico: string;
}

export interface BiAtrasadosResult {
  items: BiAtrasadosItem[];
  pagination: {
    page: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
  rangeCounts: number[];
}

export async function queryBiAtrasadosList(tenantId: string, filters?: BiAtrasadosFilters): Promise<BiAtrasadosResult> {
  const page = Math.max(1, Number(filters?.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(filters?.pageSize) || 20));
  const rangeIndex = Number(filters?.rangeIndex) || 0;
  const search = filters?.search?.trim() || '';
  const queryMode = filters?.queryMode || 'atrasado';
  const statusFilter = filters?.statusFilter || 'ALL';
  const servicoFilter = filters?.servicoFilter || 'ALL';

  const tenantCondition = Prisma.sql`"tenant_id" = ${tenantId}`;

  let importCondition = Prisma.sql`1=1`;
  if (filters?.importId && filters.importId !== 'ALL') {
    importCondition = Prisma.sql`"import_id" = ${filters.importId}`;
  }

  let tipoCondition = Prisma.sql`1=1`;
  if (filters?.tipoPrenotacao && filters.tipoPrenotacao !== 'ALL') {
    tipoCondition = Prisma.sql`"TipoPrenotacao" = ${filters.tipoPrenotacao}`;
  }

  let dateCondition = Prisma.sql`1=1`;
  if (filters?.startDate || filters?.endDate) {
    if (filters.startDate && filters.endDate) {
      const endD = new Date(filters.endDate);
      endD.setHours(23, 59, 59, 999);
      dateCondition = Prisma.sql`"DtProtocolo" >= ${new Date(filters.startDate)} AND "DtProtocolo" <= ${endD}`;
    } else if (filters.startDate) {
      dateCondition = Prisma.sql`"DtProtocolo" >= ${new Date(filters.startDate)}`;
    } else if (filters.endDate) {
      const endD = new Date(filters.endDate);
      endD.setHours(23, 59, 59, 999);
      dateCondition = Prisma.sql`"DtProtocolo" <= ${endD}`;
    }
  }

  const baseCondition = Prisma.sql`${tenantCondition} AND ${importCondition} AND ${tipoCondition} AND ${dateCondition}`;
  const generalCondition = Prisma.sql`${baseCondition} AND ${GENERAL_NATURE_CONDITION_SQL}`;

  const calculatedAtraso = Prisma.sql`COALESCE("DiasAtraso", COALESCE("DiasCorridos", 0) - COALESCE("DiasPrometidos", 0))`;
  const isExactSearch = search !== '' && /^\d+$/.test(search);

  let modeCondition = Prisma.sql`1=1`;
  if (queryMode === 'atrasado' && !isExactSearch) {
    modeCondition = Prisma.sql`("DiasAtraso" > 0 OR ("DiasCorridos" > "DiasPrometidos" AND "DiasPrometidos" > 0))`;
  }

  let statusCondition = Prisma.sql`1=1`;
  if (!isExactSearch && statusFilter !== 'ALL') {
    if (statusFilter === 'Atrasado') {
      statusCondition = Prisma.sql`("IsDevolucao" = true OR "DiasAtraso" > 0 OR ("DiasCorridos" > "DiasPrometidos" AND "DiasPrometidos" > 0))`;
    } else if (statusFilter === 'Em dia') {
      statusCondition = Prisma.sql`(COALESCE("IsDevolucao", false) = false AND COALESCE("DiasAtraso", 0) <= 0 AND (COALESCE("DiasCorridos", 0) <= COALESCE("DiasPrometidos", 0) OR COALESCE("DiasPrometidos", 0) = 0))`;
    }
  }

  let servicoCondition = Prisma.sql`1=1`;
  if (!isExactSearch && servicoFilter !== 'ALL') {
    if (servicoFilter === 'DEVOLVIDO') {
      servicoCondition = Prisma.sql`"IsDevolucao" = true`;
    } else if (servicoFilter === 'REGISTRADO') {
      servicoCondition = Prisma.sql`COALESCE("IsDevolucao", false) = false`;
    }
  }

  let searchCondition = Prisma.sql`1=1`;
  if (search !== '') {
    if (isExactSearch) {
      searchCondition = Prisma.sql`"Protocolo" = ${search}`;
    } else {
      searchCondition = Prisma.sql`CAST("Protocolo" AS TEXT) ILIKE ${'%' + search + '%'}`;
    }
  }

  let rangeCondition = Prisma.sql`1=1`;
  if (rangeIndex === 1) {
    rangeCondition = Prisma.sql`${calculatedAtraso} >= 1 AND ${calculatedAtraso} <= 3`;
  } else if (rangeIndex === 2) {
    rangeCondition = Prisma.sql`${calculatedAtraso} >= 4 AND ${calculatedAtraso} <= 7`;
  } else if (rangeIndex === 3) {
    rangeCondition = Prisma.sql`${calculatedAtraso} >= 8 AND ${calculatedAtraso} <= 15`;
  } else if (rangeIndex === 4) {
    rangeCondition = Prisma.sql`${calculatedAtraso} >= 16 AND ${calculatedAtraso} <= 30`;
  } else if (rangeIndex === 5) {
    rangeCondition = Prisma.sql`${calculatedAtraso} >= 31`;
  }

  const countsRaw = await prisma.$queryRaw<Array<{
    total: bigint;
    d1_3: bigint;
    d4_7: bigint;
    d8_15: bigint;
    d16_30: bigint;
    d31_plus: bigint;
  }>>`
    SELECT
      COUNT(*)::bigint AS total,
      COUNT(CASE WHEN ${calculatedAtraso} >= 1 AND ${calculatedAtraso} <= 3 THEN 1 END)::bigint AS d1_3,
      COUNT(CASE WHEN ${calculatedAtraso} >= 4 AND ${calculatedAtraso} <= 7 THEN 1 END)::bigint AS d4_7,
      COUNT(CASE WHEN ${calculatedAtraso} >= 8 AND ${calculatedAtraso} <= 15 THEN 1 END)::bigint AS d8_15,
      COUNT(CASE WHEN ${calculatedAtraso} >= 16 AND ${calculatedAtraso} <= 30 THEN 1 END)::bigint AS d16_30,
      COUNT(CASE WHEN ${calculatedAtraso} >= 31 THEN 1 END)::bigint AS d31_plus
    FROM fiorix_bi_data
    WHERE ${generalCondition}
      AND ${modeCondition}
      AND ${statusCondition}
      AND ${servicoCondition}
      AND ${searchCondition}
  `;

  const countRow = countsRaw[0] || { total: BigInt(0), d1_3: BigInt(0), d4_7: BigInt(0), d8_15: BigInt(0), d16_30: BigInt(0), d31_plus: BigInt(0) };
  const rangeCounts = [
    Number(countRow.total || 0),
    Number(countRow.d1_3 || 0),
    Number(countRow.d4_7 || 0),
    Number(countRow.d8_15 || 0),
    Number(countRow.d16_30 || 0),
    Number(countRow.d31_plus || 0),
  ];

  const totalItems = rangeIndex > 0 ? rangeCounts[rangeIndex] : rangeCounts[0];
  const totalPages = Math.ceil(totalItems / pageSize) || 1;
  const validPage = Math.min(page, totalPages);
  const offset = (validPage - 1) * pageSize;

  const rawQueryItems = await prisma.$queryRaw<Array<{
    id: string;
    protocolo: string;
    tipo: string;
    status: string;
    atraso_dias: number;
    servico: string;
  }>>`
    SELECT
      "id",
      "Protocolo" as protocolo,
      "TipoPrenotacao" as tipo,
      CASE 
        WHEN "IsDevolucao" = true THEN 'Atrasado'
        WHEN "DiasAtraso" > 0 OR ("DiasCorridos" > "DiasPrometidos" AND "DiasPrometidos" > 0) THEN 'Atrasado'
        ELSE 'Em dia'
      END as status,
      ${calculatedAtraso} as atraso_dias,
      CASE 
        WHEN "IsDevolucao" = true THEN 'DEVOLVIDO'
        ELSE 'REGISTRADO'
      END as servico
    FROM fiorix_bi_data
    WHERE ${generalCondition}
      AND ${modeCondition}
      AND ${statusCondition}
      AND ${servicoCondition}
      AND ${searchCondition}
      AND ${rangeCondition}
    ORDER BY atraso_dias DESC, "DtAndamento" DESC
    OFFSET ${offset}
    LIMIT ${pageSize}
  `;

  const items = rawQueryItems.map(row => ({
    id: row.id,
    protocolo: String(row.protocolo),
    tipo: row.tipo || 'PRENOTADO',
    status: row.status,
    atraso: Math.max(0, Number(row.atraso_dias)),
    servico: row.servico,
  }));

  return {
    items,
    pagination: {
      page: validPage,
      pageSize,
      totalItems,
      totalPages,
    },
    rangeCounts,
  };
}
