import { recordAuditLog } from '@/lib/audit';
import { handleMapaApiError, mapaJsonReply } from '@/lib/mapa-registral/api-helpers';
import { parseSicarGeoPackageBuffer } from '@/lib/mapa-registral/gpkg-parser';
import { requireMapaRegistralEditAccess } from '@/lib/mapa-registral/permissions';
import { upsertBaseSicarCarEmLotes } from '@/lib/mapa-registral/sicar-matcher';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_GPKG_BYTES = 25 * 1024 * 1024; // 25 MB

export async function POST(req: Request) {
  try {
    const ctx = await requireMapaRegistralEditAccess(req);
    const formData = await req.formData().catch(() => null);
    if (!formData) {
      return mapaJsonReply({ error: 'Envie o arquivo .gpkg via multipart/form-data.' }, 400);
    }

    const fileEntry = formData.get('file');
    if (!(fileEntry instanceof File)) {
      return mapaJsonReply({ error: 'Campo "file" (.gpkg) é obrigatório.' }, 400);
    }

    if (fileEntry.size <= 0 || fileEntry.size > MAX_GPKG_BYTES) {
      return mapaJsonReply(
        { error: 'Tamanho do arquivo .gpkg inválido (limite máximo: 25 MB).' },
        400,
      );
    }

    if (!fileEntry.name.toLowerCase().endsWith('.gpkg')) {
      return mapaJsonReply(
        { error: 'Formato inválido: envie um arquivo com extensão .gpkg baixado do SICAR.' },
        400,
      );
    }

    const bytes = new Uint8Array(await fileEntry.arrayBuffer());
    const parsed = await parseSicarGeoPackageBuffer(bytes);
    if (parsed.validRecords === 0) {
      return mapaJsonReply(
        { error: 'Nenhum polígono CAR válido encontrado na camada AREA_IMOVEL do GeoPackage.' },
        422,
      );
    }

    const importadoPor = ctx.user.name || ctx.user.email || 'Operador FIORIX';
    const res = await upsertBaseSicarCarEmLotes({
      records: parsed.records,
      arquivoOrigem: fileEntry.name.slice(0, 180),
      importadoPor,
    });

    try {
      await recordAuditLog({
        modulo: 'MAPA_REGISTRAL',
        acao: 'IMPORTACAO',
        registroDescricao: `Base SICAR (.gpkg) importada: ${res.inseridosOuAtualizados} CARs (${fileEntry.name})`,
        detalhes: {
          arquivo: fileEntry.name,
          totalLidos: parsed.totalRows,
          validos: parsed.validRecords,
          inseridosOuAtualizados: res.inseridosOuAtualizados,
          statusBreakdown: parsed.statusBreakdown,
        },
        userOverride: {
          id: ctx.user.id,
          name: ctx.user.name,
          email: ctx.user.email,
          role: String(ctx.user.role),
          tenantId: ctx.user.tenantId,
        },
      });
    } catch {
      // auditoria best-effort
    }

    return mapaJsonReply(
      {
        ok: true,
        arquivo: fileEntry.name,
        totalLidos: parsed.totalRows,
        inseridosOuAtualizados: res.inseridosOuAtualizados,
        ativos: parsed.statusBreakdown.AT ?? 0,
        statusBreakdown: parsed.statusBreakdown,
        importadoEm: new Date().toISOString(),
      },
      200,
    );
  } catch (error) {
    return handleMapaApiError(error);
  }
}
