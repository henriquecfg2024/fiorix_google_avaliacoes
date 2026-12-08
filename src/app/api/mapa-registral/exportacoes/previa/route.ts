import {
  handleMapaApiError,
  mapaJsonReply,
  parseCompetenciaFromUrl,
} from '@/lib/mapa-registral/api-helpers';
import { requireMapaRegistralAccess } from '@/lib/mapa-registral/permissions';
import { montarPreviaExportacaoMapaRegistral } from '@/lib/mapa-registral/service';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const ctx = await requireMapaRegistralAccess();
    const { ano, mes } = parseCompetenciaFromUrl(req.url);
    const previa = await montarPreviaExportacaoMapaRegistral({
      tenantId: ctx.user.tenantId,
      ano,
      mes,
    });
    return mapaJsonReply(previa, 200);
  } catch (error) {
    return handleMapaApiError(error);
  }
}
