import { z } from 'zod';
import { handleMapaApiError, mapaJsonReply } from '@/lib/mapa-registral/api-helpers';
import { requireMapaRegistralConfirmAccess } from '@/lib/mapa-registral/permissions';
import { confirmarEnvioExportacaoMapaRegistral } from '@/lib/mapa-registral/service';

export const dynamic = 'force-dynamic';

const confirmSchema = z.object({
  protocoloOnr: z.string().max(120).optional().nullable(),
  observacaoEnvio: z.string().max(1000).optional().nullable(),
  comprovanteNome: z.string().max(180).optional().nullable(),
  comprovanteMime: z.string().max(80).optional().nullable(),
  comprovanteBase64: z.string().max(6_000_000).optional().nullable(),
});

export async function POST(
  req: Request,
  context: { params: { id: string } },
) {
  try {
    const ctx = await requireMapaRegistralConfirmAccess(req);
    const body = await req.json().catch(() => ({}));
    const parsed = confirmSchema.safeParse(body || {});
    if (!parsed.success) {
      return mapaJsonReply({ error: 'Dados inválidos na confirmação de envio ao ONR.' }, 400);
    }

    const res = await confirmarEnvioExportacaoMapaRegistral({
      ctx,
      exportacaoId: context.params.id,
      protocoloOnr: parsed.data.protocoloOnr,
      observacaoEnvio: parsed.data.observacaoEnvio,
      comprovanteNome: parsed.data.comprovanteNome,
      comprovanteMime: parsed.data.comprovanteMime,
      comprovanteBase64: parsed.data.comprovanteBase64,
    });
    return mapaJsonReply(res, res.statusHttp);
  } catch (error) {
    return handleMapaApiError(error);
  }
}
