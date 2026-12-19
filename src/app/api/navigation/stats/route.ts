import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth-helpers";
import { countPendingCienciasForUser } from "@/lib/aprenda-mais/ciencia";
import { canUserAccessAprendaMais } from "@/lib/aprenda-mais/http";
import { getAllowedCatalogItemsForUser } from "@/lib/nav-permissions/service";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

async function countPendingItsForUser(tenantId: string, userId: string): Promise<number> {
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ total: number }>>(
      `WITH minhas_its AS (
         SELECT DISTINCT i.id AS it_id, i.versao
         FROM public.fiorix_its_participants p
         JOIN public.fiorix_its i ON i.id = p.it_id
         WHERE p.tenant_id = $1
           AND p.usuario_id::text = $2
           AND p.status = 'ativo'
           AND i.tenant_id = $1
           AND i.deleted_at IS NULL
           AND i.status IN ('vigente', 'ativa', 'publicada')
         UNION
         SELECT i.id AS it_id, i.versao
         FROM public.fiorix_its i
         WHERE i.tenant_id = $1
           AND i.deleted_at IS NULL
           AND i.status IN ('vigente', 'ativa', 'publicada')
           AND i.responsavel_tecnico_id::text = $2
       )
       SELECT count(*)::int AS total
       FROM minhas_its mi
       WHERE NOT EXISTS (
         SELECT 1
         FROM public.fiorix_its_ciencias c
         WHERE c.tenant_id = $1
           AND c.it_id = mi.it_id
           AND c.usuario_id::text = $2
           AND c.versao = mi.versao
           AND c.status = 'ciente'
       )`,
      tenantId,
      userId
    );
    return Number(rows?.[0]?.total || 0);
  } catch {
    return 0;
  }
}

async function countPendingHoleritesForUser(tenantId: string, userId: string): Promise<number> {
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ total: number }>>(
      `SELECT count(*)::int AS total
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
         )`,
      tenantId,
      userId
    );
    return Number(rows?.[0]?.total || 0);
  } catch {
    try {
      const fallbackRows = await prisma.$queryRawUnsafe<Array<{ total: number }>>(
        `SELECT count(*)::int AS total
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
           )`,
        tenantId,
        userId
      );
      return Number(fallbackRows?.[0]?.total || 0);
    } catch {
      return 0;
    }
  }
}

async function countUnreadMessagesForUser(tenantId: string, userId: string): Promise<number> {
  try {
    const rows = await prisma.$queryRawUnsafe<Array<{ total: number }>>(
      `SELECT count(*)::int AS total
       FROM public.fiorix_mensagens msg
       JOIN public.fiorix_conversa_membros m
         ON m.conversa_id = msg.conversa_id
       WHERE m.tenant_id = $1
         AND m.usuario_id = $2
         AND m.archived_at IS NULL
         AND msg.tenant_id = $1
         AND msg.is_deleted = false
         AND msg.remetente_id <> $2
         AND msg.created_at > m.last_read_at`,
      tenantId,
      userId
    );
    return Number(rows?.[0]?.total || 0);
  } catch {
    return 0;
  }
}

export async function GET() {
  try {
    const authUser = await requireAuth();
    const { tenantId, id: userId, role, departamento } = authUser;
    const roleStr = String(role);

    const [
      pendingReviewsCount,
      aprendaMaisPendentes,
      comunicadosPendentes,
      itsPendentes,
      holeritesPendentes,
      mensagensNaoLidas,
    ] = await Promise.all([
      prisma.review
        .count({ where: { tenantId, status: "PENDING", deletedFromGoogle: false } })
        .catch(() => 0),
      canUserAccessAprendaMais(authUser)
        .then((allowed) =>
          allowed
            ? countPendingCienciasForUser({
                tenantId,
                userId,
                role: roleStr,
                userDepartamentoName: departamento,
                accessGranted: true,
              }).catch(() => 0)
            : 0
        )
        .catch(() => 0),
      prisma.fiorixComunicado
        .count({
          where: {
            tenantId,
            status: "PUBLICADO",
            exigeCiencia: true,
            OR: [
              { destinatarios: { has: "TODOS" } },
              { destinatarios: { has: roleStr } },
              { destinatarios: { has: userId } },
            ],
            ciencias: { none: { usuarioId: userId } },
          },
        })
        .catch(() => 0),
      countPendingItsForUser(tenantId, userId),
      countPendingHoleritesForUser(tenantId, userId),
      countUnreadMessagesForUser(tenantId, userId),
    ]);

    const perms = await getAllowedCatalogItemsForUser(authUser).catch(() => null);
    const allowedSet =
      perms && Array.isArray(perms.allowedItemIds) ? new Set(perms.allowedItemIds) : null;
    const canComunicadosBell = allowedSet
      ? allowedSet.has("comunicados") || allowedSet.has("gestao_comunicados")
      : true;
    const canItsBell = allowedSet
      ? allowedSet.has("minha_it") || allowedSet.has("gestao_its")
      : true;
    const canHoleritesBell = allowedSet ? allowedSet.has("holerites") : true;
    const canMensagensBell = allowedSet ? allowedSet.has("mensagens") : true;

    const totalPendencias =
      (canComunicadosBell ? comunicadosPendentes : 0) +
      (canItsBell ? itsPendentes : 0) +
      aprendaMaisPendentes +
      (canHoleritesBell ? holeritesPendentes : 0) +
      (canMensagensBell ? mensagensNaoLidas : 0);

    return NextResponse.json({
      success: true,
      stats: {
        pendingReviewsCount,
        totalPendencias,
        ...(aprendaMaisPendentes > 0 ? { aprendaMaisPendentes } : {}),
        ...(comunicadosPendentes > 0 ? { comunicadosPendentes } : {}),
        ...(itsPendentes > 0 ? { itsPendentes } : {}),
        ...(holeritesPendentes > 0 ? { holeritesPendentes } : {}),
        ...(mensagensNaoLidas > 0 ? { mensagensNaoLidas } : {}),
      },
    });
  } catch (error: unknown) {
    console.error("Error fetching navigation stats:", error);
    const message = error instanceof Error ? error.message : "Erro ao carregar estatísticas.";
    return NextResponse.json(
      { success: false, error: message },
      { status: 500 }
    );
  }
}
