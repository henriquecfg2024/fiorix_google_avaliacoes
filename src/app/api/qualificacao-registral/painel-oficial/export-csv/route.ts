import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import {
  gerarCsvCorreicaoCgjSp,
  normalizarPeriodoPainel,
} from '@/lib/qualificacao-registral/painel-oficial-engine';
import { carregarPainelOficial } from '@/lib/qualificacao-registral/painel-oficial-server';
import {
  QualificacaoAccessError,
  canAcessarPainelOficial,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';
import { getRequestIp } from '@/lib/security/requestIp';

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
      { ok: false, error: 'Erro de autenticação ao exportar relatório de correição.' },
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

    const csv = gerarCsvCorreicaoCgjSp(painel.filaPrioritaria);
    const today = new Date().toISOString().slice(0, 10);
    const filename = `correicao-qualificacao-7ri-${today}.csv`;

    try {
      await recordAuditLog({
        modulo: 'QUALIFICACAO_REGISTRAL' as never,
        acao: 'EXPORTACAO_EXCEL',
        registroId: `CORREICAO_CSV:${painel.periodo}`,
        registroDescricao: `Exportação CSV Correição CGJ-SP (${painel.filaPrioritaria.length} dossiês, período ${painel.periodo})`,
        detalhes: {
          periodo: painel.periodo,
          totalExportados: painel.filaPrioritaria.length,
          statusFiltro: statusFiltro || 'TODOS',
          qualificadorFiltro: qualificadorFiltro || 'TODOS',
          buscaAtiva: Boolean(busca && busca.trim()),
        },
        userOverride: ctx.user,
        ipOrigem: getRequestIp(req),
      });
    } catch {
      // Falha de auditoria secundária não impede o download autorizado
    }

    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Falha ao gerar CSV de correição CGJ-SP.';
    return NextResponse.json(
      { ok: false, error: msg },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
