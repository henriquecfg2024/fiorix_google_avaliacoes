import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isSameOriginRequest } from '@/lib/documental/origin';
import { consultarContraditorioWebriViaConnector } from '@/lib/qualificacao-registral/connector-bridge';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';

export const dynamic = 'force-dynamic';

const requestSchema = z.object({
  numeroProtocolo: z.union([z.number().int().positive(), z.string().trim().min(1).max(40), z.null()]).optional(),
  matriculas: z
    .array(z.union([z.number().int().positive(), z.string().trim().min(1).max(20)]))
    .max(25)
    .default([]),
  siplaniaRoboAtualizadoEm: z.string().trim().max(64).nullable().optional(),
  ultimosAtosSiplania: z.record(z.string(), z.number().int().nonnegative().nullable()).optional(),
});

/**
 * Consulta ao vivo 100% SOMENTE LEITURA no `SRVSQL\WEBRI` para eliminar a janela cega
 * horária do robô do SiplanIA (status do protocolo, concorrentes, prioridade e sequência de atos).
 */
export async function POST(req: Request) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json({ ok: false, error: 'Origem inválida.' }, { status: 403 });
    }
    const ctx = await requireQualificacaoAccess();

    const rawBody = await req.json().catch(() => null);
    const parsed = requestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: 'Parâmetros inválidos para consulta de contraditório ao vivo.' },
        { status: 400 },
      );
    }

    const res = await consultarContraditorioWebriViaConnector({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      numeroProtocolo: parsed.data.numeroProtocolo ?? null,
      matriculas: parsed.data.matriculas,
      siplaniaRoboAtualizadoEm: parsed.data.siplaniaRoboAtualizadoEm ?? null,
      ultimosAtosSiplania: parsed.data.ultimosAtosSiplania ?? {},
    });

    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: res.error, connectorId: res.connectorId },
        { status: res.statusHttp },
      );
    }

    // Proteção contra Connector < v2.6.48: document-worker antigo cai no fallback de searchDocuments().
    if (!res.data?.contraditorioWebri) {
      return NextResponse.json(
        {
          ok: false,
          connectorUpdateRequired: true,
          connectorId: res.connectorId,
          error:
            'O FIORIX Connector em SRVFILES ainda está em versão anterior à v2.6.48. Aguarde a atualização OTA automática (ou acione em Central de Operações) para ativar o Contraditório ao Vivo no WebRI.',
        },
        { status: 503 },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        contraditorioWebri: res.data.contraditorioWebri,
        coletadoEm: res.data.coletadoEm ?? res.data.contraditorioWebri.consultadoEm,
        connectorId: res.connectorId,
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro interno ao consultar o contraditório ao vivo no WebRI.' },
      { status: 500 },
    );
  }
}
