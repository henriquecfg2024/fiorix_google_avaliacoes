import { NextResponse } from 'next/server';
import { handleMapaApiError, mapaJsonReply } from '@/lib/mapa-registral/api-helpers';
import { requireMapaRegistralAccess } from '@/lib/mapa-registral/permissions';
import { obterDownloadExportacaoMapaRegistral } from '@/lib/mapa-registral/service';

export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
  context: { params: { id: string } },
) {
  try {
    const ctx = await requireMapaRegistralAccess();
    const file = await obterDownloadExportacaoMapaRegistral({
      tenantId: ctx.user.tenantId,
      exportacaoId: context.params.id,
    });
    if (!file) {
      return mapaJsonReply({ error: 'Arquivo de exportação não encontrado.' }, 404);
    }

    const safeFileName = file.nomeArquivoJson.replace(/[^a-zA-Z0-9._-]/g, '_');
    return new NextResponse(file.jsonConteudo, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="${safeFileName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    return handleMapaApiError(error);
  }
}
