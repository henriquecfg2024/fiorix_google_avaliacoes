import { prisma } from '@/lib/prisma';
import { allPublicTablesExist } from '@/lib/db/ddl-guard';
import {
  aggregateAdoptionRows,
  getBrtDateKey,
  getStartDayKeyForPeriod,
  normalizeRoleBucket,
  validateAdoptionEventKey,
  type AdoptionDailyRow,
  type AdoptionSummaryDTO,
} from './adoption';

let tableInitialized = false;

async function ensureAdoptionTable(): Promise<boolean> {
  if (tableInitialized) return true;

  const client = prisma as unknown as {
    $executeRawUnsafe?: (query: string, ...values: unknown[]) => Promise<unknown>;
  };
  if (typeof client?.$executeRawUnsafe !== 'function') {
    return false;
  }

  if (await allPublicTablesExist(['fiorix_conecta_adoption_daily'])) {
    tableInitialized = true;
    return true;
  }

  try {
    await client.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS public.fiorix_conecta_adoption_daily (
        tenant_id TEXT NOT NULL,
        day_brt DATE NOT NULL,
        event_key TEXT NOT NULL,
        role_bucket TEXT NOT NULL,
        event_count INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (tenant_id, day_brt, event_key, role_bucket)
      );
    `);
    await client.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS idx_fiorix_conecta_adoption_tenant_day
        ON public.fiorix_conecta_adoption_daily (tenant_id, day_brt DESC);
    `);
    await client.$executeRawUnsafe(`
      ALTER TABLE public.fiorix_conecta_adoption_daily ENABLE ROW LEVEL SECURITY;
    `);
    tableInitialized = true;
    return true;
  } catch (err) {
    console.warn('[adoption-telemetry] Falha ao garantir tabela agregada:', err);
    return false;
  }
}

export async function recordAnonymousAdoptionEvent(params: {
  tenantId: string;
  eventKey: unknown;
  role: unknown;
}): Promise<boolean> {
  const validKey = validateAdoptionEventKey(params.eventKey);
  if (!validKey || !params.tenantId) return false;

  const roleBucket = normalizeRoleBucket(params.role);
  const dayBrt = getBrtDateKey();

  try {
    const ready = await ensureAdoptionTable();
    if (!ready) return false;

    await prisma.$executeRawUnsafe(
      `
      INSERT INTO public.fiorix_conecta_adoption_daily (
        tenant_id,
        day_brt,
        event_key,
        role_bucket,
        event_count,
        updated_at
      )
      VALUES ($1, $2::date, $3, $4, 1, NOW())
      ON CONFLICT (tenant_id, day_brt, event_key, role_bucket)
      DO UPDATE SET
        event_count = public.fiorix_conecta_adoption_daily.event_count + 1,
        updated_at = NOW()
      `,
      params.tenantId,
      dayBrt,
      validKey,
      roleBucket
    );
    return true;
  } catch (err) {
    console.warn('[adoption-telemetry] Falha silenciosa ao gravar contador anônimo:', err);
    return false;
  }
}

interface RawAdoptionDbRow {
  day_brt: string;
  event_key: string;
  role_bucket: string;
  event_count: number | string | bigint;
}

export async function getAdoptionSummary(params: {
  tenantId: string;
  days: 7 | 30 | 90;
  now?: Date;
}): Promise<AdoptionSummaryDTO> {
  const now = params.now ?? new Date();
  const startDay = getStartDayKeyForPeriod(params.days, now);

  try {
    const ready = await ensureAdoptionTable();
    if (!ready) {
      return aggregateAdoptionRows([], params.days, now);
    }

    const rawRows = await prisma.$queryRawUnsafe<RawAdoptionDbRow[]>(
      `
      SELECT
        to_char(day_brt, 'YYYY-MM-DD') AS day_brt,
        event_key,
        role_bucket,
        event_count
      FROM public.fiorix_conecta_adoption_daily
      WHERE tenant_id = $1
        AND day_brt >= ($2::date)
      ORDER BY day_brt ASC
      `,
      params.tenantId,
      startDay
    );

    const rows: AdoptionDailyRow[] = (rawRows || []).map((r) => ({
      dayBrt: String(r.day_brt || ''),
      eventKey: String(r.event_key || ''),
      roleBucket: String(r.role_bucket || ''),
      eventCount: Number(r.event_count || 0),
    }));

    return aggregateAdoptionRows(rows, params.days, now);
  } catch (err) {
    console.warn('[adoption-telemetry] Falha ao consultar resumo agregado:', err);
    return aggregateAdoptionRows([], params.days, now);
  }
}
