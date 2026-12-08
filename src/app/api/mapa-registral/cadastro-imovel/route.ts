import { z } from 'zod';
import { handleMapaApiError, mapaJsonReply } from '@/lib/mapa-registral/api-helpers';
import { requireMapaRegistralEditAccess } from '@/lib/mapa-registral/permissions';
import { salvarCadastroMemoriaImovel } from '@/lib/mapa-registral/service';

export const dynamic = 'force-dynamic';

const cadastroSchema = z.object({
  matricula: z.number().int().positive(),
  cnm: z.string().max(40).nullable().optional(),
  naturezaConfirmada: z.enum(['RURAL', 'URBANO_FEDERAL']).optional(),
  carFederal: z.string().max(60).nullable().optional(),
  sicarEstadual: z.string().max(40).nullable().optional(),
  cib: z.string().max(40).nullable().optional(),
  codSncr: z.string().max(40).nullable().optional(),
  ccir: z.string().max(40).nullable().optional(),
  certificacaoIncra: z.boolean().optional(),
  codigoIncra: z.string().max(60).nullable().optional(),
  nomeImovel: z.string().max(150).nullable().optional(),
  areaTotalM2: z.number().nonnegative().nullable().optional(),
  logradouro: z.string().max(150).nullable().optional(),
  complemento: z.string().max(150).nullable().optional(),
  cep: z.string().max(12).nullable().optional(),
  codIbgeMunicipio: z.number().int().optional(),
  uf: z.number().int().optional(),
});

export async function POST(req: Request) {
  try {
    const ctx = await requireMapaRegistralEditAccess(req);
    const body = await req.json().catch(() => ({}));
    const parsed = cadastroSchema.safeParse(body);
    if (!parsed.success) {
      return mapaJsonReply({ error: 'Dados inválidos para memória permanente do imóvel.' }, 400);
    }

    const saved = await salvarCadastroMemoriaImovel({
      ctx,
      ...parsed.data,
    });
    return mapaJsonReply({ ok: true, cadastroMemoria: saved }, 200);
  } catch (error) {
    if (error instanceof Error && (error.message.includes('SICAR-SP') || error.message.includes('CAR Federal'))) {
      return mapaJsonReply({ error: error.message }, 422);
    }
    return handleMapaApiError(error);
  }
}
