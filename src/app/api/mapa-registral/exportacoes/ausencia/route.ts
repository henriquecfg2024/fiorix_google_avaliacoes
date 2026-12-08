import { z } from 'zod';
import { handleMapaApiError, mapaJsonReply } from '@/lib/mapa-registral/api-helpers';
import { requireMapaRegistralExportAccess } from '@/lib/mapa-registral/permissions';
import { registrarAusenciaAtosCompetencia } from '@/lib/mapa-registral/service';

export const dynamic = 'force-dynamic';

const ausenciaSchema = z.object({
  ano: z.number().int().min(2009).max(2100),
  mes: z.number().int().min(1).max(12),
  justificativa: z.string().min(10).max(1000),
  protocoloOnr: z.string().max(120).optional().nullable(),
});

export async function POST(req: Request) {
  try {
    const ctx = await requireMapaRegistralExportAccess(req);
    const body = await req.json().catch(() => ({}));
    const parsed = ausenciaSchema.safeParse(body);
    if (!parsed.success) {
      return mapaJsonReply(
        { error: 'Informe competência válida e justificativa com pelo menos 10 caracteres.' },
        400,
      );
    }

    const res = await registrarAusenciaAtosCompetencia({
      ctx,
      ano: parsed.data.ano,
      mes: parsed.data.mes,
      justificativa: parsed.data.justificativa,
      protocoloOnr: parsed.data.protocoloOnr,
    });
    return mapaJsonReply(res, res.statusHttp);
  } catch (error) {
    return handleMapaApiError(error);
  }
}
