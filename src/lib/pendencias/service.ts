import { prisma } from '@/lib/prisma';
import type { AuthenticatedUser } from '@/lib/auth-helpers';
import { canUserAccessAprendaMais } from '@/lib/aprenda-mais/http';
import { canReadAllDepartments } from '@/lib/aprenda-mais/access';
import {
  canReadTemaByDepartment,
  listActiveDepartamentosForTenant,
  matchUserDepartamento,
} from '@/lib/aprenda-mais/departamentos';
import { isAgendaEnabled, isAgendaSandboxMode } from '@/lib/agenda/feature-flags';
import { listPrismaNotificationsForUser } from '@/lib/agenda/prisma-store';
import {
  getAllowedCatalogItemsForUser,
  isRouteAllowedForUser,
} from '@/lib/nav-permissions/service';

export type PendenciaCategoria =
  | 'COMUNICADO'
  | 'IT'
  | 'APRENDA_MAIS'
  | 'HOLERITE'
  | 'MENSAGEM'
  | 'AGENDA';

export type PendenciaPrioridade = 'URGENTE' | 'ALTA' | 'NORMAL';

export interface UnifiedPendenciaItem {
  id: string;
  categoria: PendenciaCategoria;
  prioridade: PendenciaPrioridade;
  titulo: string;
  subtitulo: string;
  href: string;
  dueAt: string | null;
  isOverdue: boolean;
  requiresCiencia: boolean;
}

export interface UnifiedPendenciasCounts {
  total: number;
  cienciasTotal: number;
  comunicados: number;
  its: number;
  aprendaMais: number;
  holerites: number;
  mensagens: number;
  agenda: number;
  urgentes: number;
}

export interface UnifiedPendenciasSummary {
  items: UnifiedPendenciaItem[];
  counts: UnifiedPendenciasCounts;
}

export interface UnifiedCienciaReceipt {
  id: string;
  tipo: 'COMUNICADO' | 'APRENDA_MAIS';
  titulo: string;
  versao: number;
  dataCiencia: string;
  comprovanteHash: string;
  verifyHref: string;
}

const PRIORITY_RANK: Record<PendenciaPrioridade, number> = {
  URGENTE: 0,
  ALTA: 1,
  NORMAL: 2,
};

export function sortAndSummarizePendencias(
  items: UnifiedPendenciaItem[]
): UnifiedPendenciasSummary {
  const sorted = items.slice().sort((a, b) => {
    const pr = PRIORITY_RANK[a.prioridade] - PRIORITY_RANK[b.prioridade];
    if (pr !== 0) return pr;
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
    if (a.dueAt && b.dueAt) return new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();
    if (a.dueAt) return -1;
    if (b.dueAt) return 1;
    return a.titulo.localeCompare(b.titulo, 'pt-BR');
  });

  const counts: UnifiedPendenciasCounts = {
    total: sorted.length,
    cienciasTotal: 0,
    comunicados: 0,
    its: 0,
    aprendaMais: 0,
    holerites: 0,
    mensagens: 0,
    agenda: 0,
    urgentes: 0,
  };

  for (const item of sorted) {
    if (item.requiresCiencia) counts.cienciasTotal++;
    if (item.prioridade === 'URGENTE') counts.urgentes++;
    if (item.categoria === 'COMUNICADO') counts.comunicados++;
    else if (item.categoria === 'IT') counts.its++;
    else if (item.categoria === 'APRENDA_MAIS') counts.aprendaMais++;
    else if (item.categoria === 'HOLERITE') counts.holerites++;
    else if (item.categoria === 'MENSAGEM') counts.mensagens++;
    else if (item.categoria === 'AGENDA') counts.agenda++;
  }

  return { items: sorted, counts };
}

async function loadComunicadosPendencias(
  tenantId: string,
  userId: string,
  roleStr: string,
  now: Date,
  targetHref: string
): Promise<UnifiedPendenciaItem[]> {
  try {
    const rows = await prisma.fiorixComunicado.findMany({
      where: {
        tenantId,
        status: 'PUBLICADO',
        exigeCiencia: true,
        OR: [
          { destinatarios: { has: 'TODOS' } },
          { destinatarios: { has: roleStr } },
          { destinatarios: { has: userId } },
        ],
        ciencias: { none: { usuarioId: userId } },
      },
      select: {
        id: true,
        titulo: true,
        prioridade: true,
        dataPublicacao: true,
        dataExpiracao: true,
      },
      orderBy: { dataPublicacao: 'desc' },
      take: 25,
    });

    return rows.map((c) => {
      const dueAt = c.dataExpiracao ? c.dataExpiracao.toISOString() : null;
      const isOverdue = Boolean(c.dataExpiracao && c.dataExpiracao.getTime() < now.getTime());
      const prioridade: PendenciaPrioridade =
        c.prioridade === 'URGENTE'
          ? 'URGENTE'
          : c.prioridade === 'IMPORTANTE'
            ? 'ALTA'
            : 'NORMAL';
      return {
        id: `com-${c.id}`,
        categoria: 'COMUNICADO',
        prioridade,
        titulo: c.titulo,
        subtitulo: c.dataExpiracao
          ? `Comunicado interno · ciência até ${c.dataExpiracao.toLocaleDateString('pt-BR')}`
          : 'Comunicado interno · ciência pendente',
        href: targetHref,
        dueAt,
        isOverdue,
        requiresCiencia: true,
      };
    });
  } catch {
    return [];
  }
}

async function loadItsPendencias(
  tenantId: string,
  userId: string,
  now: Date
): Promise<UnifiedPendenciaItem[]> {
  try {
    const rows = await prisma.$queryRawUnsafe<
      Array<{
        id: string;
        codigo: string | null;
        titulo: string;
        versao: string | null;
        vigencia: Date | string | null;
      }>
    >(
      `WITH minhas_its AS (
         SELECT DISTINCT i.id, i.codigo, i.titulo, i.versao, i.vigencia
         FROM public.fiorix_its_participants p
         JOIN public.fiorix_its i ON i.id = p.it_id
         WHERE p.tenant_id = $1
           AND p.usuario_id::text = $2
           AND p.status = 'ativo'
           AND i.tenant_id = $1
           AND i.deleted_at IS NULL
           AND i.status IN ('vigente', 'ativa', 'publicada')
         UNION
         SELECT i.id, i.codigo, i.titulo, i.versao, i.vigencia
         FROM public.fiorix_its i
         WHERE i.tenant_id = $1
           AND i.deleted_at IS NULL
           AND i.status IN ('vigente', 'ativa', 'publicada')
           AND i.responsavel_tecnico_id::text = $2
       )
       SELECT mi.id::text AS id, mi.codigo, mi.titulo, mi.versao::text AS versao, mi.vigencia
       FROM minhas_its mi
       WHERE NOT EXISTS (
         SELECT 1
         FROM public.fiorix_its_ciencias c
         WHERE c.tenant_id = $1
           AND c.it_id = mi.id
           AND c.usuario_id::text = $2
           AND c.versao = mi.versao
           AND c.status = 'ciente'
       )
       ORDER BY mi.vigencia ASC NULLS LAST, mi.titulo ASC
       LIMIT 25`,
      tenantId,
      userId
    );

    return rows.map((r) => {
      const vigDate = r.vigencia ? new Date(r.vigencia) : null;
      const validVig = vigDate && !Number.isNaN(vigDate.getTime()) ? vigDate : null;
      return {
        id: `it-${r.id}`,
        categoria: 'IT',
        prioridade: 'ALTA',
        titulo: r.titulo,
        subtitulo: [r.codigo || null, r.versao ? `v${r.versao}` : null, 'Ciência pendente']
          .filter(Boolean)
          .join(' · '),
        href: `/instrucoes-trabalho/${encodeURIComponent(r.id)}`,
        dueAt: validVig ? validVig.toISOString() : null,
        isOverdue: Boolean(validVig && validVig.getTime() < now.getTime()),
        requiresCiencia: true,
      };
    });
  } catch {
    return [];
  }
}

async function loadAprendaMaisPendencias(
  authUser: AuthenticatedUser,
  now: Date
): Promise<UnifiedPendenciaItem[]> {
  try {
    const allowed = await canUserAccessAprendaMais(authUser);
    if (!allowed) return [];

    const roleStr = String(authUser.role);
    const readAll = canReadAllDepartments(roleStr);
    const [temas, departamentos] = await Promise.all([
      prisma.aprendaMaisTema.findMany({
        where: {
          tenantId: authUser.tenantId,
          status: 'PUBLICADO',
          exigeCiencia: true,
        },
        select: {
          id: true,
          slug: true,
          titulo: true,
          versao: true,
          impacto: true,
          dataEfeito: true,
          departamentoIds: true,
          ciencias: {
            where: {
              usuarioId: authUser.id,
              dataCiencia: { not: null },
            },
            select: { temaVersao: true },
          },
        },
        orderBy: { dataEfeito: 'asc' },
        take: 40,
      }),
      readAll ? Promise.resolve([]) : listActiveDepartamentosForTenant(authUser.tenantId),
    ]);

    const userDeptId = readAll
      ? null
      : matchUserDepartamento(authUser.departamento ?? null, departamentos)?.id ?? null;

    const pending = temas.filter((t) => {
      if (
        !canReadTemaByDepartment({
          temaDepartamentoIds: t.departamentoIds,
          userDepartamentoId: userDeptId,
          canCrossDepartments: readAll,
        })
      ) {
        return false;
      }
      return !t.ciencias.some((c) => c.temaVersao === t.versao);
    });

    return pending.slice(0, 20).map((t) => {
      const dueAt = t.dataEfeito ? t.dataEfeito.toISOString() : null;
      const isOverdue = Boolean(t.dataEfeito && t.dataEfeito.getTime() < now.getTime());
      const prioridade: PendenciaPrioridade =
        t.impacto === 'CRITICO' || t.impacto === 'ALTO' ? 'ALTA' : 'NORMAL';
      return {
        id: `am-${t.id}`,
        categoria: 'APRENDA_MAIS',
        prioridade,
        titulo: t.titulo,
        subtitulo: `Aprenda Mais · v${t.versao}${t.dataEfeito ? ` · vigência ${t.dataEfeito.toLocaleDateString('pt-BR')}` : ''}`,
        href: `/aprenda-mais/${encodeURIComponent(t.slug)}`,
        dueAt,
        isOverdue,
        requiresCiencia: true,
      };
    });
  } catch {
    return [];
  }
}

async function loadHoleritesPendencias(
  tenantId: string,
  userId: string
): Promise<UnifiedPendenciaItem[]> {
  const mesNomes = [
    'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
    'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez',
    '13º (1ª)', '13º (2ª)',
  ];
  try {
    const rows = await prisma.$queryRawUnsafe<
      Array<{ id: string; mes: number; ano: number; data_upload: Date | string }>
    >(
      `SELECT h.id, h.mes, h.ano, h.data_upload
       FROM public.fiorix_holerites h
       WHERE h.tenant_id = $1
         AND h.usuario_id = $2
         AND h.ciencia_confirmada_em IS NULL
         AND NOT EXISTS (
           SELECT 1
           FROM public.fiorix_acesso_log l
           WHERE l.tenant_id = $1
             AND l.usuario_id = $2
             AND l.tipo = 'holerite_ciencia_confirmada'
             AND l.recurso_id = h.id
         )
       ORDER BY h.ano DESC, h.mes DESC
       LIMIT 12`,
      tenantId,
      userId
    );
    return rows.map((h) => ({
      id: `hol-${h.id}`,
      categoria: 'HOLERITE',
      prioridade: 'NORMAL',
      titulo: `Holerite ${mesNomes[h.mes - 1] || h.mes}/${h.ano}`,
      subtitulo: 'Confirmação de recebimento / ciência pendente',
      href: '/pessoas/holerites',
      dueAt: null,
      isOverdue: false,
      requiresCiencia: true,
    }));
  } catch {
    try {
      const fallbackRows = await prisma.$queryRawUnsafe<
        Array<{ id: string; mes: number; ano: number; data_upload: Date | string }>
      >(
        `SELECT h.id, h.mes, h.ano, h.data_upload
         FROM public.fiorix_holerites h
         WHERE h.tenant_id = $1
           AND h.usuario_id = $2
           AND NOT EXISTS (
             SELECT 1
             FROM public.fiorix_acesso_log l
             WHERE l.tenant_id = $1
               AND l.usuario_id = $2
               AND l.tipo = 'holerite_ciencia_confirmada'
               AND l.recurso_id = h.id
           )
         ORDER BY h.ano DESC, h.mes DESC
         LIMIT 12`,
        tenantId,
        userId
      );
      return fallbackRows.map((h) => ({
        id: `hol-${h.id}`,
        categoria: 'HOLERITE',
        prioridade: 'NORMAL',
        titulo: `Holerite ${mesNomes[h.mes - 1] || h.mes}/${h.ano}`,
        subtitulo: 'Confirmação de recebimento / ciência pendente',
        href: '/pessoas/holerites',
        dueAt: null,
        isOverdue: false,
        requiresCiencia: true,
      }));
    } catch {
      return [];
    }
  }
}

async function loadMensagensPendencias(
  tenantId: string,
  userId: string
): Promise<UnifiedPendenciaItem[]> {
  try {
    const rows = await prisma.$queryRawUnsafe<
      Array<{ conversa_id: string; titulo: string | null; unread_count: number; last_at: Date | string }>
    >(
      `SELECT msg.conversa_id::text AS conversa_id,
              COALESCE(NULLIF(TRIM(c.titulo), ''), 'Conversa interna') AS titulo,
              count(*)::int AS unread_count,
              max(msg.created_at) AS last_at
       FROM public.fiorix_mensagens msg
       JOIN public.fiorix_conversa_membros m
         ON m.conversa_id = msg.conversa_id
       LEFT JOIN public.fiorix_conversas c
         ON c.id = msg.conversa_id
       WHERE m.tenant_id = $1
         AND m.usuario_id = $2
         AND m.archived_at IS NULL
         AND msg.tenant_id = $1
         AND msg.is_deleted = false
         AND msg.remetente_id <> $2
         AND msg.created_at > m.last_read_at
       GROUP BY msg.conversa_id, c.titulo
       ORDER BY max(msg.created_at) DESC
       LIMIT 10`,
      tenantId,
      userId
    );

    return rows.map((r) => ({
      id: `msg-${r.conversa_id}`,
      categoria: 'MENSAGEM',
      prioridade: 'NORMAL',
      titulo: r.titulo || 'Mensagem não lida',
      subtitulo:
        r.unread_count === 1
          ? '1 mensagem não lida'
          : `${r.unread_count} mensagens não lidas`,
      href: '/mensagens',
      dueAt: null,
      isOverdue: false,
      requiresCiencia: false,
    }));
  } catch {
    return [];
  }
}

async function loadAgendaPendencias(
  authUser: AuthenticatedUser,
  now: Date
): Promise<UnifiedPendenciaItem[]> {
  try {
    if (!isAgendaEnabled() || isAgendaSandboxMode()) return [];
    const allowed = await isRouteAllowedForUser('/agenda', authUser);
    if (!allowed) return [];

    const notifs = await listPrismaNotificationsForUser(authUser.tenantId, authUser.id, now);
    return (notifs.unread || []).slice(0, 10).map((job) => ({
      id: `ag-${job.id}`,
      categoria: 'AGENDA',
      prioridade:
        job.eventPriority === 'CRITICA'
          ? 'URGENTE'
          : job.eventPriority === 'ALTA'
            ? 'ALTA'
            : 'NORMAL',
      titulo: job.eventTitle,
      subtitulo: `Agenda · ${job.eventLocalDate.split('-').reverse().join('/')} às ${job.eventLocalTime}`,
      href: `/agenda?event=${encodeURIComponent(job.eventId)}`,
      dueAt: job.eventStartAt,
      isOverdue: new Date(job.eventStartAt).getTime() < now.getTime(),
      requiresCiencia: false,
    }));
  } catch {
    return [];
  }
}

export async function loadUnifiedPendenciasForUser(
  authUser: AuthenticatedUser,
  now: Date = new Date()
): Promise<UnifiedPendenciasSummary> {
  const { tenantId, id: userId, role } = authUser;
  const roleStr = String(role);

  const perms = await getAllowedCatalogItemsForUser(authUser).catch(() => null);
  const allowedSet =
    perms && Array.isArray(perms.allowedItemIds) ? new Set(perms.allowedItemIds) : null;

  const canComunicadoPessoal = allowedSet ? allowedSet.has('comunicados') : true;
  const canComunicadoGestao = allowedSet ? allowedSet.has('gestao_comunicados') : false;
  const comunicadosHref = canComunicadoPessoal
    ? '/pessoas/comunicados'
    : canComunicadoGestao
      ? '/sistema/pessoas/comunicados'
      : null;

  const canIts = allowedSet ? allowedSet.has('minha_it') || allowedSet.has('gestao_its') : true;
  const canAprendaMais = allowedSet ? allowedSet.has('aprenda_mais_hub') : true;
  const canHolerites = allowedSet ? allowedSet.has('holerites') : true;
  const canMensagens = allowedSet ? allowedSet.has('mensagens') : true;
  const canAgenda = allowedSet ? allowedSet.has('agenda_inteligente') : true;

  const [comunicados, its, aprendaMais, holerites, mensagens, agenda] = await Promise.all([
    comunicadosHref
      ? loadComunicadosPendencias(tenantId, userId, roleStr, now, comunicadosHref)
      : Promise.resolve([]),
    canIts ? loadItsPendencias(tenantId, userId, now) : Promise.resolve([]),
    canAprendaMais ? loadAprendaMaisPendencias(authUser, now) : Promise.resolve([]),
    canHolerites ? loadHoleritesPendencias(tenantId, userId) : Promise.resolve([]),
    canMensagens ? loadMensagensPendencias(tenantId, userId) : Promise.resolve([]),
    canAgenda ? loadAgendaPendencias(authUser, now) : Promise.resolve([]),
  ]);

  return sortAndSummarizePendencias([
    ...comunicados,
    ...its,
    ...aprendaMais,
    ...holerites,
    ...mensagens,
    ...agenda,
  ]);
}

export async function loadRecentCienciaReceiptsForUser(
  tenantId: string,
  userId: string
): Promise<UnifiedCienciaReceipt[]> {
  const [comCiencias, amCiencias] = await Promise.all([
    prisma.fiorixComunicadoCiencia
      .findMany({
        where: { tenantId, usuarioId: userId, dataCiencia: { not: null } },
        select: {
          id: true,
          dataCiencia: true,
          comprovanteHash: true,
          comunicado: { select: { titulo: true, versao: true } },
        },
        orderBy: { dataCiencia: 'desc' },
        take: 10,
      })
      .catch(() => []),
    prisma.aprendaMaisCiencia
      .findMany({
        where: { tenantId, usuarioId: userId, dataCiencia: { not: null } },
        select: {
          id: true,
          temaVersao: true,
          dataCiencia: true,
          comprovanteHash: true,
          tema: { select: { titulo: true } },
        },
        orderBy: { dataCiencia: 'desc' },
        take: 10,
      })
      .catch(() => []),
  ]);

  const merged: UnifiedCienciaReceipt[] = [
    ...comCiencias.map((c) => ({
      id: `com-${c.id}`,
      tipo: 'COMUNICADO' as const,
      titulo: c.comunicado.titulo,
      versao: c.comunicado.versao ?? 1,
      dataCiencia: (c.dataCiencia ?? new Date()).toISOString(),
      comprovanteHash: c.comprovanteHash,
      verifyHref: `/verifica/${encodeURIComponent(c.comprovanteHash)}`,
    })),
    ...amCiencias.map((c) => ({
      id: `am-${c.id}`,
      tipo: 'APRENDA_MAIS' as const,
      titulo: c.tema.titulo,
      versao: c.temaVersao,
      dataCiencia: (c.dataCiencia ?? new Date()).toISOString(),
      comprovanteHash: c.comprovanteHash,
      verifyHref: `/verifica/${encodeURIComponent(c.comprovanteHash)}`,
    })),
  ];

  merged.sort((a, b) => new Date(b.dataCiencia).getTime() - new Date(a.dataCiencia).getTime());
  return merged.slice(0, 12);
}
