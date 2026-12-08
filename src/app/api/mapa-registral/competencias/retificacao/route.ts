import { z } from 'zod';
import { handleMapaApiError, mapaJsonReply } from '@/lib/mapa-registral/api-helpers';
import { requireMapaRegistralMasterAccess } from '@/lib/mapa-registral/permissions';
import { alterarRetificacaoCompetenciaMapaRegistral } from '@/lib/mapa-registral/service';

export const dynamic = 'force-dynamic';

const retificacaoSchema = z.object({
  ano: z.number().int().min(2009).max(2100),
  mes: z.number().int().min(1).max(12),
  acao: z.enum(['REABRIR', 'FECHAR']),
  motivo: z.string().max(500).optional().nullable(),
});

export async function POST(req: Request) {
  try {
    const ctx = await requireMapaRegistralMasterAccess(req);
    const body = await req.json().catch(() => ({}));
    const parsed = retificacaoSchema.safeParse(body);
    if (!parsed.success) {
      return mapaJsonReply({ error: 'Dados inválidos para alterar estado de retificação.' }, 400);
    }

    const res = await alterarRetificacaoCompetenciaMapaRegistral({
      ctx,
      ano: parsed.data.ano,
      mes: parsed.data.mes,
      acao: parsed.data.acao,
      motivo: parsed.data.motivo,
    });
    return mapaJsonReply(res, res.statusHttp);
  } catch (error) {
    return handleMapaApiError(error);
  }
}
