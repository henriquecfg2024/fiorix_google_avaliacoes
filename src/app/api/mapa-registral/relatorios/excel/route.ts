import { NextResponse } from 'next/server';
import {
  handleMapaApiError,
  parseRelatorioPeriodoFromUrl,
} from '@/lib/mapa-registral/api-helpers';
import { gerarBufferExcelMapaRegistral } from '@/lib/mapa-registral/excel-export';
import { requireMapaRegistralAccess } from '@/lib/mapa-registral/permissions';
import { montarRelatorioMapaRegistral } from '@/lib/mapa-registral/service';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const ctx = await requireMapaRegistralAccess();
    const { ano, mes } = parseRelatorioPeriodoFromUrl(req.url);
    const relatorio = await montarRelatorioMapaRegistral({
      tenantId: ctx.user.tenantId,
      ano,
      mes,
    });

    const buffer = gerarBufferExcelMapaRegistral(relatorio);
    const mesSuffix = mes === 'todos' ? 'ano_inteiro' : String(mes).padStart(2, '0');
    const safeName = `fiorix_mapa_registral_${ano}_${mesSuffix}.xlsx`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="${safeName}"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    return handleMapaApiError(error);
  }
}
