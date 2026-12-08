import { z } from 'zod';
import { handleMapaApiError, mapaJsonReply } from '@/lib/mapa-registral/api-helpers';
import { requireMapaRegistralEditAccess } from '@/lib/mapa-registral/permissions';
import { cruzarCompetenciaComBaseSicar } from '@/lib/mapa-registral/sicar-matcher';

export const dynamic = 'force-dynamic';

const cruzarSchema = z.object({
  ano: z.number().int().min(2009).max(2100),
  mes: z.number().int().min(1).max(12),
  apenasPendentes: z.boolean().optional(),
});

export async function POST(req: Request) {
  try {
    const ctx = await requireMapaRegistralEditAccess(req);
    const body = await req.json().catch(() => ({}));
    const parsed = cruzarSchema.safeParse(body);
    if (!parsed.success) {
      return mapaJsonReply({ error: 'Informe ano e mês válidos para cruzar com a Base SICAR.' }, 400);
    }

    const res = await cruzarCompetenciaComBaseSicar({
      tenantId: ctx.user.tenantId,
      ano: parsed.data.ano,
      mes: parsed.data.mes,
      apenasPendentes: parsed.data.apenasPendentes ?? false,
    });

    return mapaJsonReply({ ok: true, ...res }, 200);
  } catch (error) {
    return handleMapaApiError(error);
  }
}
