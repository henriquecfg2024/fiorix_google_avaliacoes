import { NextResponse } from 'next/server';
import { buscarFilaQualificacaoViaConnector } from '@/lib/qualificacao-registral/connector-bridge';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';
import { listarNormasRadarQualificacao } from '@/lib/qualificacao-registral/radar-bridge';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const ctx = await requireQualificacaoAccess();
    const url = new URL(req.url);
    const limitRaw = Number(url.searchParams.get('limit') || 30);
    const cursorRaw = url.searchParams.get('cursorId');
    const apenasAbertos = url.searchParams.get('apenasAbertos') === '1' || url.searchParams.get('apenasAbertos') === 'true';
    const roboStatus = url.searchParams.get('roboStatus')?.trim() || null;
    const searchProtocolo = url.searchParams.get('searchProtocolo')?.trim() || null;

    const [filaRes, normas] = await Promise.all([
      buscarFilaQualificacaoViaConnector({
        tenantId: ctx.tenantId,
        userId: ctx.user.id,
        limit: Number.isFinite(limitRaw) ? Math.min(100, Math.max(1, Math.trunc(limitRaw))) : 30,
        cursorId: cursorRaw && Number.isFinite(Number(cursorRaw)) ? Math.trunc(Number(cursorRaw)) : null,
        apenasAbertos,
        roboStatus,
        searchProtocolo,
      }),
      listarNormasRadarQualificacao(),
    ]);

    return NextResponse.json(
      {
        ok: filaRes.ok,
        connectorOnline: filaRes.ok,
        connectorId: filaRes.connectorId,
        fila: filaRes.data?.items ?? [],
        coletadoEm: filaRes.data?.coletadoEm ?? null,
        normas,
        acesso: {
          papelSistema: ctx.papelSistema,
          papelRegistral: ctx.papelRegistral,
          canHomologarGate: ctx.canHomologarGate,
        },
        aviso: filaRes.error,
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro interno ao consultar a fila de Qualificação Registral.' },
      { status: 500 },
    );
  }
}
