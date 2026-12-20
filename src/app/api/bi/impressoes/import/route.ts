import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth-helpers";
import { ensureImpressoesImportsTable } from "@/lib/import-history";
import { Prisma } from "@prisma/client";
import { recordAuditLog } from "@/lib/audit";
import { unpackLiveRecords } from "@/lib/connector/unpack-live";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const user = await requireRole("ADMIN", "MASTER");
    const body = await request.json();

    if (body.action === "mark_failed") {
      const { importMeta } = body;
      if (importMeta?.importKey) {
        await prisma.$executeRaw(
          Prisma.sql`
            UPDATE public.fiorix_impressoes_imports
            SET status = 'FAILED'
            WHERE tenant_id = ${user.tenantId} AND import_key = ${importMeta.importKey}
          `
        );
      }
      return NextResponse.json({ success: true });
    }

    const { rows, importMeta } = body;

    if (!Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json({ error: "Nenhum registro para importar" }, { status: 400 });
    }

    if (!importMeta?.batchNumber || importMeta.batchNumber === 1) {
      await ensureImpressoesImportsTable();
    }

    const periodStr = `${importMeta?.periodStart || ""}|${importMeta?.periodEnd || ""}`;

    if (importMeta?.importKey) {
      await prisma.$executeRaw(
        Prisma.sql`
          INSERT INTO public.fiorix_impressoes_imports (
            tenant_id, import_key, arquivo, periodo, linhas, inseridas, importado_por, status
          ) VALUES (
            ${user.tenantId}, ${importMeta.importKey}, ${importMeta.fileName || "impressoes.csv"},
            ${periodStr}, ${importMeta.totalRows || rows.length}, 0,
            ${importMeta.importedBy || "Manual CSV"}, 'PROCESSING'
          )
          ON CONFLICT (tenant_id, import_key) DO UPDATE SET
            linhas = EXCLUDED.linhas,
            status = 'PROCESSING';
        `
      );
    }

    // Grava dados usando o handler unificado
    await unpackLiveRecords({
      tenantId: user.tenantId,
      source: "impressoes",
      records: rows,
    });

    if (importMeta?.importKey) {
      await prisma.$executeRaw(
        Prisma.sql`
          UPDATE public.fiorix_impressoes_imports
          SET inseridas = COALESCE(inseridas, 0) + ${rows.length}
          WHERE tenant_id = ${user.tenantId} AND import_key = ${importMeta.importKey}
        `
      );

      if (importMeta.batchNumber >= importMeta.totalBatches) {
        await prisma.$executeRaw(
          Prisma.sql`
            UPDATE public.fiorix_impressoes_imports
            SET status = 'Concluído'
            WHERE tenant_id = ${user.tenantId} AND import_key = ${importMeta.importKey}
          `
        );

        await recordAuditLog({
          modulo: "BI_IMPORTACOES",
          acao: "IMPORTACAO",
          registroDescricao: `Importação de Impressões via CSV concluída: ${importMeta.fileName} (${importMeta.totalRows} linhas)`,
          userOverride: user,
        });
      }
    }

    return NextResponse.json({ success: true, count: rows.length });
  } catch (err: unknown) {
    console.error("IMPORT_IMPRESSOES_ROUTE_ERROR:", err);
    return NextResponse.json({ error: (err instanceof Error ? err.message : String(err)) || "Erro interno ao importar impressões" }, { status: 500 });
  }
}
