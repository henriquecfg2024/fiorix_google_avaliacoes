import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import {
  canPublishAprendaMais,
  canReadAllDepartments,
  canViewCienciaPanel,
} from '@/lib/aprenda-mais/access';
import {
  loadCienciaPanelForTenant,
  recordTemaViewOrCiencia,
} from '@/lib/aprenda-mais/ciencia';
import { generateComprovanteCienciaPdfBuffer } from '@/lib/aprenda-mais/comprovante-pdf';
import {
  canReadTemaByDepartment,
  listActiveDepartamentosForTenant,
  matchUserDepartamento,
} from '@/lib/aprenda-mais/departamentos';
import {
  buildAprendaMaisErrorResponse,
  handleAprendaMaisUnexpectedError,
  requireAprendaMaisSession,
} from '@/lib/aprenda-mais/http';
import { cienciaActionSchema } from '@/lib/aprenda-mais/schemas';
import { syncCienciaConfirmedToAgenda } from '@/lib/aprenda-mais/agenda-link';
import { getRequestIp } from '@/lib/security/requestIp';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const authRes = await requireAprendaMaisSession();
    if (!authRes.ok) return authRes.response;
    const { user } = authRes;

    const searchParams = req.nextUrl.searchParams;
    const format = searchParams.get('format')?.trim().toLowerCase();
    const temaId = searchParams.get('temaId')?.trim() || undefined;
    const targetUserId = searchParams.get('usuarioId')?.trim() || user.id;

    if (format === 'pdf') {
      if (!temaId) {
        return buildAprendaMaisErrorResponse(400, 'Informe temaId para gerar o comprovante PDF.');
      }
      if (targetUserId !== user.id && !canViewCienciaPanel(user.role)) {
        return buildAprendaMaisErrorResponse(
          403,
          'Sem permissão para baixar o comprovante de outro colaborador.'
        );
      }

      const registro = await prisma.aprendaMaisCiencia.findFirst({
        where: {
          tenantId: user.tenantId,
          temaId,
          usuarioId: targetUserId,
          dataCiencia: { not: null },
        },
        orderBy: { temaVersao: 'desc' },
        include: {
          usuario: { select: { name: true, email: true, departamento: true } },
          tema: { select: { titulo: true, slug: true, versao: true, hashConteudo: true } },
          tenant: { select: { name: true } },
        },
      });

      if (!registro || !registro.dataCiencia) {
        return buildAprendaMaisErrorResponse(
          404,
          'Comprovante de ciência confirmada não encontrado para este tema.'
        );
      }

      if (
        targetUserId !== user.id &&
        !canPublishAprendaMais(user.role) &&
        registro.usuario.departamento !== user.departamento
      ) {
        return buildAprendaMaisErrorResponse(
          403,
          'Substituto só pode consultar comprovantes do próprio departamento.'
        );
      }

      const pdfBytes = await generateComprovanteCienciaPdfBuffer({
        tenantNome: registro.tenant?.name || '7º Oficial de Registro de Imóveis da Capital – SP',
        temaTitulo: registro.tema.titulo,
        temaSlug: registro.tema.slug,
        temaVersao: registro.temaVersao,
        temaHash: registro.temaHash || registro.tema.hashConteudo,
        colaboradorNome: registro.usuario?.name || 'Colaborador',
        colaboradorEmail: registro.usuario?.email || '',
        departamento: registro.usuario?.departamento || 'Não informado',
        dataCienciaIso: registro.dataCiencia.toISOString(),
        comprovanteHash: registro.comprovanteHash,
        qrCodeUrl: registro.qrCodeUrl,
      });

      const safeSlug = registro.tema.slug.replace(/[^a-z0-9-]/gi, '-');
      return new NextResponse(Buffer.from(pdfBytes), {
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="comprovante-ciencia-${safeSlug}-v${registro.temaVersao}.pdf"`,
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    if (!canViewCienciaPanel(user.role)) {
      return buildAprendaMaisErrorResponse(403, 'Sem permissão para acessar o painel de ciência.');
    }

    const restrictDept = canPublishAprendaMais(user.role) ? null : (user.departamento ?? null);
    const painel = await loadCienciaPanelForTenant({
      tenantId: user.tenantId,
      temaId,
      restrictToDepartamentoName: restrictDept,
    });

    return NextResponse.json({ success: true, painel });
  } catch (err) {
    return handleAprendaMaisUnexpectedError(err, 'GET /api/aprenda-mais/ciencia');
  }
}

export async function POST(req: NextRequest) {
  try {
    const authRes = await requireAprendaMaisSession();
    if (!authRes.ok) return authRes.response;
    const { user } = authRes;

    const body: unknown = await req.json().catch(() => null);
    const parsed = cienciaActionSchema.safeParse(body);
    if (!parsed.success) {
      return buildAprendaMaisErrorResponse(400, 'Dados inválidos para registrar ciência.', {
        issues: parsed.error.flatten(),
      });
    }

    const tema = await prisma.aprendaMaisTema.findFirst({
      where: { id: parsed.data.temaId, tenantId: user.tenantId, status: 'PUBLICADO' },
      select: { id: true, titulo: true, versao: true, departamentoIds: true },
    });
    if (!tema) {
      return buildAprendaMaisErrorResponse(404, 'Tema publicado não encontrado.');
    }

    const departamentos = await listActiveDepartamentosForTenant(user.tenantId);
    const userDept = matchUserDepartamento(user.departamento, departamentos);
    const allowedByDept = canReadTemaByDepartment({
      temaDepartamentoIds: tema.departamentoIds,
      userDepartamentoId: userDept?.id ?? null,
      canCrossDepartments: canReadAllDepartments(user.role),
    });
    if (!allowedByDept) {
      return buildAprendaMaisErrorResponse(403, 'Tema restrito a outros departamentos.');
    }

    const ip = getRequestIp(req);
    const userAgent = String(req.headers.get('user-agent') || 'unknown').slice(0, 300);

    const res = await recordTemaViewOrCiencia({
      tenantId: user.tenantId,
      userId: user.id,
      temaId: parsed.data.temaId,
      action: parsed.data.action,
      scrollPercent: parsed.data.scrollPercent,
      ip,
      userAgent,
    });

    if (!res.ok) {
      return buildAprendaMaisErrorResponse(res.status, res.error);
    }

    if (parsed.data.action === 'CONFIRM' && !res.alreadyConfirmed) {
      await recordAuditLog({
        modulo: 'APRENDA_MAIS',
        acao: 'CIENCIA',
        registroId: res.ciencia.id,
        registroDescricao: `${tema.titulo} (v${tema.versao})`,
        detalhes: {
          temaId: tema.id,
          temaVersao: tema.versao,
          comprovanteHash: res.ciencia.comprovanteHash,
        },
        userOverride: user,
        ipOrigem: ip,
      });

      try {
        await syncCienciaConfirmedToAgenda({
          tenantId: user.tenantId,
          temaId: tema.id,
          temaVersao: tema.versao,
          userId: user.id,
        });
      } catch (agendaErr) {
        console.error('[POST /api/aprenda-mais/ciencia] Falha não bloqueante na Agenda:', agendaErr);
      }
    }

    return NextResponse.json({
      success: true,
      alreadyConfirmed: res.alreadyConfirmed,
      ciencia: {
        id: res.ciencia.id,
        temaVersao: res.ciencia.temaVersao,
        dataVisualizacao: res.ciencia.dataVisualizacao?.toISOString() ?? null,
        dataCiencia: res.ciencia.dataCiencia?.toISOString() ?? null,
        comprovanteHash: res.ciencia.comprovanteHash,
        qrCodeUrl: res.ciencia.qrCodeUrl,
      },
    });
  } catch (err) {
    return handleAprendaMaisUnexpectedError(err, 'POST /api/aprenda-mais/ciencia');
  }
}
