import { z } from 'zod';
import { handleMapaApiError, mapaJsonReply } from '@/lib/mapa-registral/api-helpers';
import { requireMapaRegistralExportAccess } from '@/lib/mapa-registral/permissions';
import { gerarExportacaoMapaRegistral } from '@/lib/mapa-registral/service';

export const dynamic = 'force-dynamic';

const gerarSchema = z.object({
  ano: z.number().int().min(2009).max(2100),
  mes: z.number().int().min(1).max(12),
  escopo: z.enum(['RURAL', 'URBANO']),
  modoGeracao: z.enum(['OFICIAL', 'RASCUNHO_REVISAO']).optional(),
  apenasAptos: z.boolean().optional(),
});

export async function POST(req: Request) {
  try {
    const ctx = await requireMapaRegistralExportAccess(req);
    const body = await req.json().catch(() => ({}));
    const parsed = gerarSchema.safeParse(body);
    if (!parsed.success) {
      return mapaJsonReply({ error: 'Parâmetros inválidos para geração de JSON ITN 003.' }, 400);
    }

    const res = await gerarExportacaoMapaRegistral({
      ctx,
      ano: parsed.data.ano,
      mes: parsed.data.mes,
      escopo: parsed.data.escopo,
      modoGeracao: parsed.data.modoGeracao || 'OFICIAL',
      apenasAptos: Boolean(parsed.data.apenasAptos),
    });
    return mapaJsonReply(res, res.statusHttp);
  } catch (error) {
    return handleMapaApiError(error);
  }
}
