import { NextRequest, NextResponse } from 'next/server';
import {
  isAgendaAprendaMaisLinkEnabled,
  isAgendaEnabled,
} from '@/lib/agenda/feature-flags';
import { handleAgendaApiError } from '@/lib/agenda/api-helpers';
import { requireAgendaAccess } from '@/lib/agenda/permissions';
import { isAprendaMaisEnabledForRole } from '@/lib/aprenda-mais/feature-flags';
import { canUserAccessAprendaMais } from '@/lib/aprenda-mais/http';
import { loadHubDataForUser } from '@/lib/aprenda-mais/temas';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    if (!isAgendaEnabled()) {
      return NextResponse.json(
        { enabled: false, pendingCount: 0, items: [] },
        { status: 404 }
      );
    }

    const ctx = await requireAgendaAccess(req);

    if (
      !isAgendaAprendaMaisLinkEnabled() ||
      !isAprendaMaisEnabledForRole(ctx.user.role) ||
      !(await canUserAccessAprendaMais(ctx.user))
    ) {
      return NextResponse.json({
        enabled: false,
        pendingCount: 0,
        items: [],
      });
    }

    const hub = await loadHubDataForUser({
      tenantId: ctx.user.tenantId,
      userId: ctx.user.id,
      role: String(ctx.user.role),
      userDepartamentoName: ctx.user.departamento,
      includeAllDepartments: false,
    });

    const items = hub.temas
      .map((t) => ({
        id: t.id,
        slug: t.slug,
        titulo: t.titulo,
        impacto: t.impacto,
        dataEfeito: t.dataEfeito,
        cienciaPendente: t.cienciaStatus === 'PENDENTE',
      }))
      .sort((a, b) => Number(b.cienciaPendente) - Number(a.cienciaPendente));

    const pendingCount = items.filter((i) => i.cienciaPendente).length;

    return NextResponse.json({
      enabled: true,
      pendingCount,
      items,
    });
  } catch (err) {
    return handleAgendaApiError(err);
  }
}
