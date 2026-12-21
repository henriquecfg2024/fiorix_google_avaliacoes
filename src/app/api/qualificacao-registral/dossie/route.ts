import { NextResponse } from 'next/server';
import { buscarDossieQualificacaoViaConnector } from '@/lib/qualificacao-registral/connector-bridge';
import {
  QualificacaoAccessError,
  requireQualificacaoAccess,
} from '@/lib/qualificacao-registral/permissions';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const ctx = await requireQualificacaoAccess();
    const url = new URL(req.url);
    const idParam = url.searchParams.get('recepcaoProcessoId');
    const protocoloParam = url.searchParams.get('protocolo')?.trim();

    let recepcaoProcessoId: number | undefined;
    if (idParam) {
      const n = Number(idParam);
      if (!Number.isInteger(n) || n <= 0) {
        return NextResponse.json(
          { ok: false, error: 'recepcaoProcessoId inválido.' },
          { status: 400 },
        );
      }
      recepcaoProcessoId = n;
    }

    if (!recepcaoProcessoId && !protocoloParam) {
      return NextResponse.json(
        { ok: false, error: 'Informe recepcaoProcessoId ou protocolo.' },
        { status: 400 },
      );
    }

    if (protocoloParam && protocoloParam.length > 40) {
      return NextResponse.json(
        { ok: false, error: 'Protocolo excede o tamanho máximo permitido.' },
        { status: 400 },
      );
    }

    const res = await buscarDossieQualificacaoViaConnector({
      tenantId: ctx.tenantId,
      userId: ctx.user.id,
      recepcaoProcessoId,
      numeroProtocolo: protocoloParam,
    });

    if (!res.ok) {
      return NextResponse.json(
        { ok: false, error: res.error, connectorId: res.connectorId },
        { status: res.statusHttp },
      );
    }

    if (!res.data?.dossie) {
      return NextResponse.json(
        { ok: false, error: 'Protocolo não encontrado no SRVSIPLANIA\\SiplanIA.' },
        { status: 404 },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        dossie: res.data.dossie,
        coletadoEm: res.data.coletadoEm,
        acesso: {
          papelSistema: ctx.papelSistema,
          papelRegistral: ctx.papelRegistral,
          canHomologarGate: ctx.canHomologarGate,
        },
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof QualificacaoAccessError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { ok: false, error: 'Erro interno ao consultar o dossiê de Qualificação Registral.' },
      { status: 500 },
    );
  }
}
