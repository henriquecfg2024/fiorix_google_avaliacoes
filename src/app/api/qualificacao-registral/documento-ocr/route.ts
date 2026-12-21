import { NextResponse } from 'next/server';
import { buscarPaginasOcrDocumentoViaConnector } from '@/lib/qualificacao-registral/connector-bridge';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const ctx = await requireQualificacaoAccess();
    const url = new URL(req.url);
    const docId = Number(url.searchParams.get('recepcaoDocumentoId'));
    const pagIni = Number(url.searchParams.get('paginaInicial') || 1);
    const limPag = Number(url.searchParams.get('limitePaginas') || 10);

    if (!Number.isInteger(docId) || docId <= 0) {
      return NextResponse.json(
        { ok: false, error: 'Informe recepcaoDocumentoId válido.' },
        { status: 400 },
      );
    }

    const res = await buscarPaginasOcrDocumentoViaConnector({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      recepcaoDocumentoId: docId,
      paginaInicial: Number.isInteger(pagIni) && pagIni > 0 ? pagIni : 1,
      limitePaginas: Number.isInteger(limPag) ? Math.min(25, Math.max(1, limPag)) : 10,
    });

    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: res.error, connectorId: res.connectorId },
        { status: res.statusHttp },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        paginas: res.data?.paginas ?? [],
        coletadoEm: res.data?.coletadoEm ?? null,
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro interno ao consultar OCR do documento.' },
      { status: 500 },
    );
  }
}
