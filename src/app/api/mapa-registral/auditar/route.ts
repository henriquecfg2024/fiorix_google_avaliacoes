import { z } from 'zod';
import { handleMapaApiError, mapaJsonReply } from '@/lib/mapa-registral/api-helpers';
import { auditarCompetenciaViaConnector } from '@/lib/mapa-registral/connector-audit';
import { requireMapaRegistralEditAccess } from '@/lib/mapa-registral/permissions';
import { verificarCompetenciaFechadaNoBanco } from '@/lib/mapa-registral/service';

export const dynamic = 'force-dynamic';

const auditarSchema = z.object({
  ano: z.number().int().min(2009).max(2100),
  mes: z.number().int().min(1).max(12),
  cns: z.string().regex(/^\d{6}$/).optional(),
});

export async function POST(req: Request) {
  try {
    const ctx = await requireMapaRegistralEditAccess(req);
    const body = await req.json().catch(() => ({}));
    const parsed = auditarSchema.safeParse(body);
    if (!parsed.success) {
      return mapaJsonReply({ error: 'Informe ano e mês válidos para auditar a competência.' }, 400);
    }

    const lock = await verificarCompetenciaFechadaNoBanco({
      tenantId: ctx.user.tenantId,
      ano: parsed.data.ano,
      mes: parsed.data.mes,
    });
    if (lock.fechadaCompetencia && !lock.emRetificacao) {
      return mapaJsonReply(
        {
          error:
            'Competência já enviada/regularizada no Mapa ONR. Para reauditar no SiplanIA, o perfil MASTER deve acionar "Reabrir para retificação".',
        },
        423,
      );
    }

    const res = await auditarCompetenciaViaConnector({
      tenantId: ctx.user.tenantId,
      userId: ctx.user.id,
      ano: parsed.data.ano,
      mes: parsed.data.mes,
      cns: parsed.data.cns || '124594',
    });

    return mapaJsonReply(res, res.statusHttp);
  } catch (error) {
    return handleMapaApiError(error);
  }
}
