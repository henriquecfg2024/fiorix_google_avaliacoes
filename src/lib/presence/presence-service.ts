import { prisma } from '@/lib/prisma';
import {
  ONLINE_WINDOW_SECONDS,
  sanitizePresencePath,
} from './formatters';

export interface OnlineUserDTO {
  userId: string;
  name: string;
  email: string;
  role: string;
  departamento: string | null;
  currentPath: string | null;
  sessionStartedAt: string;
  lastSeenAt: string;
  onlineDurationSeconds: number;
  idleSeconds: number;
}

export interface OnlineUsersSnapshot {
  serverNow: string;
  onlineWindowSeconds: number;
  totalOnline: number;
  users: OnlineUserDTO[];
}

let tableReady = false;
let tableInitPromise: Promise<void> | null = null;

export async function ensureUserPresenceTable(): Promise<void> {
  if (tableReady) return;
  if (tableInitPromise) return tableInitPromise;

  tableInitPromise = (async () => {
    const check = await prisma.$queryRawUnsafe<Array<{ reg: string | null }>>(
      `SELECT to_regclass('public.fiorix_user_presence')::text AS reg;`,
    );
    if (check[0]?.reg) {
      tableReady = true;
      return;
    }

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS public.fiorix_user_presence (
        user_id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        session_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        current_path TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS idx_fiorix_user_presence_tenant_seen
        ON public.fiorix_user_presence (tenant_id, last_seen_at DESC);
    `);

    await prisma.$executeRawUnsafe(
      `ALTER TABLE public.fiorix_user_presence ENABLE ROW LEVEL SECURITY;`,
    );

    tableReady = true;
  })().finally(() => {
    tableInitPromise = null;
  });

  return tableInitPromise;
}

export async function recordUserPresenceHeartbeat(params: {
  userId: string;
  tenantId: string;
  currentPath?: string | null;
  offline?: boolean;
}): Promise<void> {
  await ensureUserPresenceTable();

  if (params.offline) {
    await prisma.$executeRawUnsafe(
      `DELETE FROM public.fiorix_user_presence WHERE user_id = $1 AND tenant_id = $2`,
      params.userId,
      params.tenantId,
    );
    return;
  }

  const cleanPath = sanitizePresencePath(params.currentPath);
  await prisma.$executeRawUnsafe(
    `INSERT INTO public.fiorix_user_presence (
       user_id, tenant_id, session_started_at, last_seen_at, current_path, updated_at
     )
     VALUES ($1, $2, NOW(), NOW(), $3, NOW())
     ON CONFLICT (user_id) DO UPDATE SET
       tenant_id = EXCLUDED.tenant_id,
       session_started_at = CASE
         WHEN public.fiorix_user_presence.last_seen_at >= NOW() - INTERVAL '300 seconds'
              AND public.fiorix_user_presence.tenant_id = EXCLUDED.tenant_id
           THEN public.fiorix_user_presence.session_started_at
         ELSE NOW()
       END,
       last_seen_at = NOW(),
       current_path = COALESCE(EXCLUDED.current_path, public.fiorix_user_presence.current_path),
       updated_at = NOW()`,
    params.userId,
    params.tenantId,
    cleanPath,
  );
}

export async function listOnlineUsersForMaster(
  tenantId: string,
): Promise<OnlineUsersSnapshot> {
  await ensureUserPresenceTable();

  const rows = await prisma.$queryRawUnsafe<
    Array<{
      user_id: string;
      name: string | null;
      email: string;
      role: string;
      departamento: string | null;
      current_path: string | null;
      session_started_at: Date | string;
      last_seen_at: Date | string;
      online_duration_seconds: number;
      idle_seconds: number;
    }>
  >(
    `SELECT
       p.user_id,
       u.name,
       u.email,
       u.role::text AS role,
       u.departamento,
       p.current_path,
       p.session_started_at,
       p.last_seen_at,
       GREATEST(0, EXTRACT(EPOCH FROM (NOW() - p.session_started_at)))::int AS online_duration_seconds,
       GREATEST(0, EXTRACT(EPOCH FROM (NOW() - p.last_seen_at)))::int AS idle_seconds
     FROM public.fiorix_user_presence p
     JOIN public."User" u ON u.id = p.user_id
     WHERE p.tenant_id = $1
       AND p.last_seen_at >= NOW() - INTERVAL '120 seconds'
     ORDER BY p.session_started_at ASC`,
    tenantId,
  );

  const users: OnlineUserDTO[] = rows.map((r) => ({
    userId: r.user_id,
    name: (r.name || r.email || 'Usuário').trim(),
    email: r.email,
    role: String(r.role || 'USER').toUpperCase(),
    departamento: r.departamento ?? null,
    currentPath: sanitizePresencePath(r.current_path),
    sessionStartedAt:
      r.session_started_at instanceof Date
        ? r.session_started_at.toISOString()
        : String(r.session_started_at),
    lastSeenAt:
      r.last_seen_at instanceof Date
        ? r.last_seen_at.toISOString()
        : String(r.last_seen_at),
    onlineDurationSeconds: Math.max(0, Number(r.online_duration_seconds || 0)),
    idleSeconds: Math.max(0, Number(r.idle_seconds || 0)),
  }));

  return {
    serverNow: new Date().toISOString(),
    onlineWindowSeconds: ONLINE_WINDOW_SECONDS,
    totalOnline: users.length,
    users,
  };
}
