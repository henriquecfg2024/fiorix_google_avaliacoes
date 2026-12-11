import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import { canPublishAprendaMais, canViewCienciaPanel } from '@/lib/aprenda-mais/access';
import { loadCienciaPanelForTenant } from '@/lib/aprenda-mais/ciencia';
import { buildCsvUtf8Bom } from '@/lib/aprenda-mais/csv';
import {
  buildAprendaMaisErrorResponse,
  handleAprendaMaisUnexpectedError,
  requireAprendaMaisSession,
} from '@/lib/aprenda-mais/http';
import { exportCsvSchema } from '@/lib/aprenda-mais/schemas';
import { getRequestIp } from '@/lib/security/requestIp';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const authRes = await requireAprendaMaisSession();
    if (!authRes.ok) return authRes.response;
    const { user } = authRes;

    const body: unknown = await req.json().catch(() => null);
    const parsed = exportCsvSchema.safeParse(body);
    if (!parsed.success) {
      return buildAprendaMaisErrorResponse(400, 'Parâmetros inválidos para exportação CSV.', {
        issues: parsed.error.flatten(),
      });
    }

    let csvContent = '';
    let filename = 'aprenda-mais-export.csv';

    if (parsed.data.tipo === 'CIENCIA_TEMA') {
      if (!canViewCienciaPanel(user.role)) {
        return buildAprendaMaisErrorResponse(
          403,
          'Sem permissão para exportar relatórios de ciência.'
        );
      }

      const restrictDept = canPublishAprendaMais(user.role)
        ? null
        : (user.departamento ?? null);
      const painel = await loadCienciaPanelForTenant({
        tenantId: user.tenantId,
        temaId: parsed.data.temaId,
        restrictToDepartamentoName: restrictDept,
      });

      const rows: Array<Array<string | number>> = [
        [
          'Tema',
          'Versao',
          'Colaborador',
          'Email',
          'Departamento',
          'Perfil',
          'Status Ciencia',
          'Data Ciencia (ISO)',
          'Hash Comprovante',
        ],
      ];

      for (const tema of painel) {
        for (const item of tema.itens) {
          rows.push([
            tema.titulo,
            `v${tema.versao}`,
            item.nome,
            item.email,
            item.departamento,
            item.role,
            item.ciente ? 'CIENTE' : 'PENDENTE',
            item.dataCiencia ?? '',
            item.comprovanteHash ?? '',
          ]);
        }
      }

      csvContent = buildCsvUtf8Bom(rows);
      filename = `aprenda-mais-ciencias-${new Date().toISOString().slice(0, 10)}.csv`;
    } else {
      const inputRows = parsed.data.rows ?? [];
      if (inputRows.length === 0) {
        return buildAprendaMaisErrorResponse(400, 'Informe ao menos uma linha para exportação.');
      }
      csvContent = buildCsvUtf8Bom(inputRows);
      filename = `aprenda-mais-simulacao-${new Date().toISOString().slice(0, 10)}.csv`;
    }

    await recordAuditLog({
      modulo: 'APRENDA_MAIS',
      acao: 'EXPORTACAO_EXCEL',
      registroId: parsed.data.temaId ?? null,
      registroDescricao: `Exportação CSV (${parsed.data.tipo})`,
      detalhes: { tipo: parsed.data.tipo },
      userOverride: user,
      ipOrigem: getRequestIp(req),
    });

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    return handleAprendaMaisUnexpectedError(err, 'POST /api/aprenda-mais/export');
  }
}
