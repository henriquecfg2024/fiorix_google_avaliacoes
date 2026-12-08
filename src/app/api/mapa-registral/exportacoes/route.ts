import {
  handleMapaApiError,
  mapaJsonReply,
  parseRelatorioPeriodoFromUrl,
} from '@/lib/mapa-registral/api-helpers';
import { requireMapaRegistralAccess } from '@/lib/mapa-registral/permissions';
import { listarExportacoesMapaRegistral } from '@/lib/mapa-registral/service';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const ctx = await requireMapaRegistralAccess();
    const { ano, mes } = parseRelatorioPeriodoFromUrl(req.url);
    const exportacoes = await listarExportacoesMapaRegistral({
      tenantId: ctx.user.tenantId,
      ano,
      mes,
    });
    return mapaJsonReply({ exportacoes }, 200);
  } catch (error) {
    return handleMapaApiError(error);
  }
}
