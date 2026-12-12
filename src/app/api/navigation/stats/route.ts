import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth-helpers";
import { countPendingCienciasForUser } from "@/lib/aprenda-mais/ciencia";
import { canUserAccessAprendaMais } from "@/lib/aprenda-mais/http";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const getNavigationStatsForTenant = unstable_cache(
  async (tenantId: string) => {
    const [biTotal, metasTotal, prodTotal, auditoriaTotal, importTotal] =
      await Promise.all([
        prisma.fiorixBiData.count({ where: { tenantId } }).catch(() => 0),
        prisma.fiorixMetasDados.count({ where: { tenantId, status: "Atrasado" } }).catch(() => 0),
        prisma.fiorixBiData.count({ where: { tenantId, isRegistrado: true } }).catch(() => 0),
        prisma.fiorixMetasDados
          .count({ where: { tenantId, dBalcaoRegistrado: null, dBalcaoDevolvido: null } })
          .catch(() => 0),
        prisma.fiorixBiImport
          .aggregate({ where: { tenantId }, _sum: { rowsCount: true } })
          .then((result) => result._sum.rowsCount || 0)
          .catch(() => 0),
      ]);

    return { biTotal, metasTotal, prodTotal, auditoriaTotal, importTotal };
  },
  ["navigation-stats-v2"],
  { revalidate: 60, tags: ["navigation-stats-v2"] }
);

function formatNumber(num: number) {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(num);
}

export async function GET() {
  try {
    const authUser = await requireAuth();
    const { tenantId, id: userId, role, departamento } = authUser;
    const [
      { biTotal, metasTotal, prodTotal, auditoriaTotal, importTotal },
      pendingReviewsCount,
      aprendaMaisAllowed,
    ] = await Promise.all([
      getNavigationStatsForTenant(tenantId),
      prisma.review
        .count({ where: { tenantId, status: "PENDING", deletedFromGoogle: false } })
        .catch(() => 0),
      canUserAccessAprendaMais(authUser).catch(() => false),
    ]);
    const aprendaMaisPendentes = aprendaMaisAllowed
      ? await countPendingCienciasForUser({
          tenantId,
          userId,
          role: String(role),
          userDepartamentoName: departamento,
          accessGranted: true,
        }).catch(() => 0)
      : 0;

    return NextResponse.json({
      success: true,
      stats: {
        biCount: formatNumber(biTotal),
        metasCount: formatNumber(metasTotal),
        prodCount: formatNumber(prodTotal),
        auditoriaCount: formatNumber(auditoriaTotal),
        importCount: formatNumber(importTotal),
        pendingReviewsCount,
        ...(aprendaMaisPendentes > 0 ? { aprendaMaisPendentes } : {}),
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
