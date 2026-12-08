import { z } from 'zod';
import { handleMapaApiError, mapaJsonReply } from '@/lib/mapa-registral/api-helpers';
import {
  requireMapaRegistralAccess,
  requireMapaRegistralEditAccess,
} from '@/lib/mapa-registral/permissions';
import {
  atualizarItemMapaRegistral,
  carregarDetalheItemMapaRegistral,
} from '@/lib/mapa-registral/service';

export const dynamic = 'force-dynamic';

const patchItemSchema = z.object({
  acao: z.enum(['SALVAR', 'DESCARTAR', 'REATIVAR']).optional(),
  motivoDescarte: z.string().max(500).nullable().optional(),
  categoriaExclusao: z.string().max(80).nullable().optional(),
  decisaoJud: z.boolean().optional(),
  sinalizacaoIptu: z.boolean().optional(),
  payloadJson: z.record(z.string(), z.unknown()).optional(),
  salvarMemoria: z.boolean().optional(),
  aplicarMesmoSicar: z.boolean().optional(),
  recalcularCnm: z.boolean().optional(),
});

export async function GET(
  _req: Request,
  context: { params: { id: string } },
) {
  try {
    const ctx = await requireMapaRegistralAccess();
    const detalhe = await carregarDetalheItemMapaRegistral({
      tenantId: ctx.user.tenantId,
      itemId: context.params.id,
    });
    if (!detalhe) {
      return mapaJsonReply({ error: 'Item do Mapa Registral não encontrado.' }, 404);
    }
    return mapaJsonReply(detalhe, 200);
  } catch (error) {
    return handleMapaApiError(error);
  }
}

export async function PATCH(
  req: Request,
  context: { params: { id: string } },
) {
  try {
    const ctx = await requireMapaRegistralEditAccess(req);
    const body = await req.json().catch(() => ({}));
    const parsed = patchItemSchema.safeParse(body);
    if (!parsed.success) {
      return mapaJsonReply({ error: 'Dados inválidos para atualizar o item do Mapa Registral.' }, 400);
    }

    const res = await atualizarItemMapaRegistral({
      ctx,
      itemId: context.params.id,
      patch: parsed.data,
    });
    return mapaJsonReply(res, res.statusHttp);
  } catch (error) {
    return handleMapaApiError(error);
  }
}
