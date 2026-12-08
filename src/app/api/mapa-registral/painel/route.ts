import {
  handleMapaApiError,
  mapaJsonReply,
  parseCompetenciaFromUrl,
  parseNaturezaFilter,
} from '@/lib/mapa-registral/api-helpers';
import { requireMapaRegistralAccess } from '@/lib/mapa-registral/permissions';
import { carregarPainelMapaRegistral } from '@/lib/mapa-registral/service';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const ctx = await requireMapaRegistralAccess();
    const { ano, mes } = parseCompetenciaFromUrl(req.url);
    const sp = new URL(req.url).searchParams;
    const busca = sp.get('busca')?.trim() || null;
    const natureza = parseNaturezaFilter(sp.get('natureza'));

    const painel = await carregarPainelMapaRegistral({
      tenantId: ctx.user.tenantId,
      ano,
      mes,
      busca,
      natureza,
    });

    return mapaJsonReply(painel, 200);
  } catch (error) {
    return handleMapaApiError(error);
  }
}
