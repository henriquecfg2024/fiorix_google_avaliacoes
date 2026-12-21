import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { buscarFilaQualificacaoViaConnector } from '@/lib/qualificacao-registral/connector-bridge';
import { serializeDossieResumoFila } from '@/lib/qualificacao-registral/dossie-server';
import type { DossieFiorixResumoFilaDTO } from '@/lib/qualificacao-registral/dossie-workspace';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';
import type { PreQualificacaoFilaResumoDTO } from '@/lib/qualificacao-registral/pre-analise-engine';
import { listarPreQualificacoesFila } from '@/lib/qualificacao-registral/pre-analise-server';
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

    const filaItems = filaRes.data?.items ?? [];
    const dossiesPorProcesso: Record<number, DossieFiorixResumoFilaDTO> = {};
    const resumoDossiesTenant: Record<string, number> = {};
    let preQualificacoesPorProcesso: Record<number, PreQualificacaoFilaResumoDTO> = {};

    try {
      const ids = filaItems.map((i) => i.id).filter((n) => Number.isInteger(n) && n > 0);
      const [rows, grouped, preQualMap] = await Promise.all([
        ids.length > 0
          ? prisma.fiorixQualificacaoDossie.findMany({
              where: {
                tenantId: ctx.tenantId,
                recepcaoProcessoId: { in: ids },
              },
            })
          : Promise.resolve([]),
        prisma.fiorixQualificacaoDossie.groupBy({
          by: ['statusCanonico'],
          where: { tenantId: ctx.tenantId },
          _count: { _all: true },
        }),
        listarPreQualificacoesFila({
          tenantId: ctx.tenantId,
          recepcaoProcessoIds: ids,
        }),
      ]);
      for (const row of rows) {
        dossiesPorProcesso[row.recepcaoProcessoId] = serializeDossieResumoFila(row);
      }
      for (const g of grouped) {
        resumoDossiesTenant[g.statusCanonico] = g._count._all;
      }
      preQualificacoesPorProcesso = preQualMap;
    } catch {
      // Fallback resiliente caso a migration ainda não esteja aplicada no ambiente
    }

    return NextResponse.json(
      {
        ok: filaRes.ok,
        connectorOnline: filaRes.ok,
        connectorId: filaRes.connectorId,
        fila: filaItems,
        dossiesPorProcesso,
        resumoDossiesTenant,
        preQualificacoesPorProcesso,
        coletadoEm: filaRes.data?.coletadoEm ?? null,
        normas,
        acesso: {
          usuarioId: ctx.user.id,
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
