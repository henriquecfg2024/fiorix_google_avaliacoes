import { NextRequest, NextResponse } from 'next/server';
import { normalizarPeriodoPainel } from '@/lib/qualificacao-registral/painel-oficial-engine';
import { carregarPainelOficial } from '@/lib/qualificacao-registral/painel-oficial-server';
import {
  QualificacaoAccessError,
  canAcessarPainelOficial,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  let ctx;
  try {
    ctx = await requireQualificacaoAccess('/qualificacao-registral/painel-oficial');
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: err.status, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    return NextResponse.json(
      { ok: false, error: 'Erro de autenticação ao consultar o Painel do Oficial.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  if (!canAcessarPainelOficial(ctx)) {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Acesso restrito ao Oficial, Substituto, Administradores ou escreventes com outorga registral nominal.',
      },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const sp = req.nextUrl.searchParams;
    const periodo = normalizarPeriodoPainel(sp.get('periodo'));
    const statusFiltro = sp.get('status');
    const qualificadorFiltro = sp.get('qualificador');
    const busca = sp.get('busca');

    const painel = await carregarPainelOficial({
      tenantId: ctx.tenantId,
      periodo,
      statusFiltro,
      qualificadorFiltro,
      busca,
    });

    return NextResponse.json(
      { ok: true, painel },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Falha ao consolidar indicadores do Painel do Oficial.';
    return NextResponse.json(
      { ok: false, error: msg },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
