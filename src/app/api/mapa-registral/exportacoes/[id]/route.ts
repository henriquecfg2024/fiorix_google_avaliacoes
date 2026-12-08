import { NextResponse } from 'next/server';
import { handleMapaApiError, mapaJsonReply } from '@/lib/mapa-registral/api-helpers';
import {
  requireMapaRegistralAccess,
  requireMapaRegistralMasterAccess,
} from '@/lib/mapa-registral/permissions';
import { excluirExportacaoNaoEnviadaMapaRegistral } from '@/lib/mapa-registral/service';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

const SAFE_PROOF_MIMES = new Set(['image/png', 'image/jpeg', 'application/pdf']);

export async function GET(
  req: Request,
  context: { params: { id: string } },
) {
  try {
    const ctx = await requireMapaRegistralAccess();
    const row = await prisma.mapaRegistralExportacao.findFirst({
      where: { id: context.params.id, tenantId: ctx.user.tenantId },
      select: {
        id: true,
        comprovanteEnvioNome: true,
        comprovanteEnvioMime: true,
        comprovanteEnvioBase64: true,
      },
    });
    if (!row || !row.comprovanteEnvioBase64) {
      return mapaJsonReply({ error: 'Comprovante anexado não encontrado para este lote.' }, 404);
    }

    const mime =
      row.comprovanteEnvioMime && SAFE_PROOF_MIMES.has(row.comprovanteEnvioMime)
        ? row.comprovanteEnvioMime
        : 'application/octet-stream';
    const rawName = (row.comprovanteEnvioNome || 'comprovante_onr').replace(/[^A-Za-z0-9._-]/g, '_');
    const url = new URL(req.url);
    const asDownload = url.searchParams.get('download') === '1';
    const bytes = Buffer.from(row.comprovanteEnvioBase64, 'base64');

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Content-Disposition': `${asDownload ? 'attachment' : 'inline'}; filename="${rawName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    });
  } catch (error) {
    return handleMapaApiError(error);
  }
}

export async function DELETE(
  req: Request,
  context: { params: { id: string } },
) {
  try {
    const ctx = await requireMapaRegistralMasterAccess(req);
    const res = await excluirExportacaoNaoEnviadaMapaRegistral({
      ctx,
      exportacaoId: context.params.id,
    });
    return mapaJsonReply(res, res.statusHttp);
  } catch (error) {
    return handleMapaApiError(error);
  }
}
