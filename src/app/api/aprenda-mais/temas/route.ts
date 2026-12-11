import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import { canCurateAprendaMais } from '@/lib/aprenda-mais/access';
import {
  buildAprendaMaisErrorResponse,
  handleAprendaMaisUnexpectedError,
  requireAprendaMaisSession,
} from '@/lib/aprenda-mais/http';
import { createOrUpdateTemaSchema, workflowActionSchema } from '@/lib/aprenda-mais/schemas';
import {
  loadHubDataForUser,
  loadTemaDetailForUser,
  runTemaWorkflowTransition,
  saveTemaCuradoria,
} from '@/lib/aprenda-mais/temas';
import {
  buildAgendaContextFromUser,
  syncTemaArchivedToAgenda,
  syncTemaPublishedToAgenda,
} from '@/lib/aprenda-mais/agenda-link';
import { getRequestIp } from '@/lib/security/requestIp';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const authRes = await requireAprendaMaisSession();
    if (!authRes.ok) return authRes.response;
    const { user } = authRes;

    const searchParams = req.nextUrl.searchParams;
    const slugParam = searchParams.get('slug')?.trim() || '';
    const idParam = searchParams.get('id')?.trim() || '';

    if (slugParam || idParam) {
      let targetSlug = slugParam;
      if (!targetSlug && idParam) {
        const found = await prisma.aprendaMaisTema.findFirst({
          where: { id: idParam, tenantId: user.tenantId },
          select: { slug: true },
        });
        if (!found) {
          return buildAprendaMaisErrorResponse(404, 'Tema não encontrado.');
        }
        targetSlug = found.slug;
      }

      const detail = await loadTemaDetailForUser({
        tenantId: user.tenantId,
        userId: user.id,
        role: String(user.role),
        userDepartamentoName: user.departamento,
        slug: targetSlug,
      });

      if (!detail.found) {
        return buildAprendaMaisErrorResponse(404, 'Tema não encontrado.');
      }
      if (detail.forbidden) {
        return buildAprendaMaisErrorResponse(
          403,
          'Você não possui permissão para acessar este tema.'
        );
      }
      return NextResponse.json({ success: true, tema: detail.tema, taxRates: detail.taxRates });
    }

    const includeAllDepartments = searchParams.get('allDepartments') === 'true';
    const search = searchParams.get('q') ?? undefined;

    const hub = await loadHubDataForUser({
      tenantId: user.tenantId,
      userId: user.id,
      role: String(user.role),
      userDepartamentoName: user.departamento,
      includeAllDepartments,
      search,
    });

    return NextResponse.json({ success: true, ...hub });
  } catch (err) {
    return handleAprendaMaisUnexpectedError(err, 'GET /api/aprenda-mais/temas');
  }
}

export async function POST(req: NextRequest) {
  try {
    const authRes = await requireAprendaMaisSession();
    if (!authRes.ok) return authRes.response;
    const { user } = authRes;

    if (!canCurateAprendaMais(user.role)) {
      return buildAprendaMaisErrorResponse(403, 'Sem permissão para editar temas de curadoria.');
    }

    const body: unknown = await req.json().catch(() => null);
    const parsed = createOrUpdateTemaSchema.safeParse(body);
    if (!parsed.success) {
      return buildAprendaMaisErrorResponse(400, 'Dados inválidos para salvar o tema.', {
        issues: parsed.error.flatten(),
      });
    }

    const isUpdate = Boolean(parsed.data.id);
    const saved = await saveTemaCuradoria({
      tenantId: user.tenantId,
      userId: user.id,
      input: parsed.data,
    });

    await recordAuditLog({
      modulo: 'APRENDA_MAIS',
      acao: isUpdate ? 'ALTERACAO' : 'INCLUSAO',
      registroId: saved.tema.id,
      registroDescricao: `${saved.tema.titulo} (v${saved.tema.versao})`,
      detalhes: {
        slug: saved.tema.slug,
        status: saved.tema.status,
        bumpedVersion: saved.bumpedVersion,
      },
      userOverride: user,
      ipOrigem: getRequestIp(req),
    });

    return NextResponse.json(
      {
        success: true,
        tema: {
          id: saved.tema.id,
          slug: saved.tema.slug,
          status: saved.tema.status,
          versao: saved.tema.versao,
          hashConteudo: saved.tema.hashConteudo,
        },
        bumpedVersion: saved.bumpedVersion,
      },
      { status: isUpdate ? 200 : 201 }
    );
  } catch (err) {
    if (err instanceof Error && err.message.includes('Departamento(s) inválido(s)')) {
      return buildAprendaMaisErrorResponse(400, err.message);
    }
    if (err instanceof Error && err.message.includes('Tema não encontrado')) {
      return buildAprendaMaisErrorResponse(404, err.message);
    }
    return handleAprendaMaisUnexpectedError(err, 'POST /api/aprenda-mais/temas');
  }
}

const WORKFLOW_AUDIT_MAP = {
  SUBMIT_REVIEW: 'REVISAO',
  APPROVE_REVIEW: 'APROVACAO',
  REJECT_REVIEW: 'REJEICAO',
  PUBLISH: 'PUBLICACAO',
  ARCHIVE: 'ARQUIVAMENTO',
  RESEND_AGENDA: 'ALTERACAO',
} as const;

export async function PATCH(req: NextRequest) {
  try {
    const authRes = await requireAprendaMaisSession();
    if (!authRes.ok) return authRes.response;
    const { user } = authRes;

    if (!canCurateAprendaMais(user.role)) {
      return buildAprendaMaisErrorResponse(403, 'Sem permissão para alterar o fluxo editorial.');
    }

    const body: unknown = await req.json().catch(() => null);
    const parsed = workflowActionSchema.safeParse(body);
    if (!parsed.success) {
      return buildAprendaMaisErrorResponse(400, 'Ação de fluxo editorial inválida.', {
        issues: parsed.error.flatten(),
      });
    }

    const result = await runTemaWorkflowTransition({
      tenantId: user.tenantId,
      userId: user.id,
      role: String(user.role),
      action: parsed.data.action,
      temaId: parsed.data.temaId,
      motivo: parsed.data.action === 'REJECT_REVIEW' ? parsed.data.motivo : undefined,
    });

    if (!result.ok) {
      return buildAprendaMaisErrorResponse(result.status, result.error);
    }

    await recordAuditLog({
      modulo: 'APRENDA_MAIS',
      acao: WORKFLOW_AUDIT_MAP[parsed.data.action],
      registroId: result.tema.id,
      registroDescricao: `${result.tema.titulo} -> ${result.tema.status}`,
      detalhes: {
        action: parsed.data.action,
        status: result.tema.status,
        versao: result.tema.versao,
        ...(parsed.data.action === 'REJECT_REVIEW' ? { motivo: parsed.data.motivo } : {}),
      },
      userOverride: user,
      ipOrigem: getRequestIp(req),
    });

    let agendaSync: unknown = null;
    if (parsed.data.action === 'PUBLISH' || parsed.data.action === 'RESEND_AGENDA') {
      try {
        agendaSync = await syncTemaPublishedToAgenda({
          ctx: buildAgendaContextFromUser(user),
          temaId: result.tema.id,
        });
      } catch (agendaErr) {
        console.error('[PATCH /api/aprenda-mais/temas] Falha não bloqueante na Agenda:', agendaErr);
      }
    } else if (parsed.data.action === 'ARCHIVE') {
      try {
        agendaSync = await syncTemaArchivedToAgenda({
          ctx: buildAgendaContextFromUser(user),
          temaId: result.tema.id,
        });
      } catch (agendaErr) {
        console.error('[PATCH /api/aprenda-mais/temas] Falha ao arquivar na Agenda:', agendaErr);
      }
    }

    return NextResponse.json({
      success: true,
      tema: {
        id: result.tema.id,
        slug: result.tema.slug,
        status: result.tema.status,
        versao: result.tema.versao,
      },
      ...(agendaSync !== null ? { agendaSync } : {}),
    });
  } catch (err) {
    return handleAprendaMaisUnexpectedError(err, 'PATCH /api/aprenda-mais/temas');
  }
}
