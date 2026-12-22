import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import { canWriteRadar } from '@/lib/aprenda-mais/access';
import {
  buildAprendaMaisErrorResponse,
  handleAprendaMaisUnexpectedError,
  requireAprendaMaisSession,
} from '@/lib/aprenda-mais/http';
import {
  createManualNorma,
  getGlobalNormaById,
  listGlobalNormas,
  updateManualNorma,
  updateNormaValidationStatus,
} from '@/lib/aprenda-mais/normas';
import {
  createNormaSchema,
  updateNormaSchema,
  validateNormaSchema,
} from '@/lib/aprenda-mais/schemas';
import {
  buildAgendaContextFromUser,
  syncNormaValidatedToAgenda,
} from '@/lib/aprenda-mais/agenda-link';
import { syncNormaRadarParaFiorixIa } from '@/lib/qualificacao-registral/fiorix-ia-engine';
import { getRequestIp } from '@/lib/security/requestIp';

export const dynamic = 'force-dynamic';

const NORMA_FIELD_LABELS: Record<string, string> = {
  id: 'ID',
  tipo: 'Tipo',
  numero: 'Número',
  ano: 'Ano',
  orgao: 'Órgão',
  esfera: 'Esfera',
  titulo: 'Título',
  ementa: 'Ementa',
  dataPublicacao: 'Data de publicação',
  fonteUrl: 'URL oficial',
  status: 'Status',
  textoIntegral: 'Texto integral',
};

function formatNormaZodError(flattened: {
  fieldErrors: Record<string, string[] | undefined>;
}): string {
  const details = Object.entries(flattened.fieldErrors)
    .flatMap(([field, msgs]) =>
      (msgs ?? []).map((msg) => `${NORMA_FIELD_LABELS[field] ?? field}: ${msg}`)
    )
    .slice(0, 4);
  return details.length > 0
    ? `Dados da norma inválidos — ${details.join(' | ')}`
    : 'Dados da norma inválidos.';
}

export async function GET(req: NextRequest) {
  try {
    const authRes = await requireAprendaMaisSession();
    if (!authRes.ok) return authRes.response;

    const searchParams = req.nextUrl.searchParams;
    const id = searchParams.get('id')?.trim();
    if (id) {
      const norma = await getGlobalNormaById(id);
      if (!norma) {
        return buildAprendaMaisErrorResponse(404, 'Norma não encontrada.');
      }
      return NextResponse.json({ success: true, norma });
    }

    const status = searchParams.get('status')?.trim() || undefined;
    const orgao = searchParams.get('orgao')?.trim() || undefined;
    const temaId = searchParams.get('temaId')?.trim() || undefined;

    const normas = await listGlobalNormas({ status, orgao, temaId });
    return NextResponse.json({ success: true, normas });
  } catch (err) {
    return handleAprendaMaisUnexpectedError(err, 'GET /api/aprenda-mais/normas');
  }
}

export async function POST(req: NextRequest) {
  try {
    const authRes = await requireAprendaMaisSession();
    if (!authRes.ok) return authRes.response;
    const { user } = authRes;

    if (!canWriteRadar(user.role)) {
      return buildAprendaMaisErrorResponse(
        403,
        'Somente o perfil MASTER pode cadastrar normas no Radar Normativo.'
      );
    }

    const body: unknown = await req.json().catch(() => null);
    const parsed = createNormaSchema.safeParse(body);
    if (!parsed.success) {
      const flattened = parsed.error.flatten();
      return buildAprendaMaisErrorResponse(400, formatNormaZodError(flattened), {
        issues: flattened,
      });
    }

    const norma = await createManualNorma(parsed.data);

    await recordAuditLog({
      modulo: 'APRENDA_MAIS',
      acao: 'INCLUSAO',
      registroId: norma.id,
      registroDescricao: `${norma.tipo} ${norma.numero}/${norma.ano} (${norma.orgao})`,
      detalhes: { fonteUrl: norma.fonteUrl, status: norma.status },
      userOverride: user,
      ipOrigem: getRequestIp(req),
    });

    return NextResponse.json(
      {
        success: true,
        norma: {
          id: norma.id,
          titulo: norma.titulo,
          status: norma.status,
          fonteUrl: norma.fonteUrl,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handleAprendaMaisUnexpectedError(err, 'POST /api/aprenda-mais/normas');
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const authRes = await requireAprendaMaisSession();
    if (!authRes.ok) return authRes.response;
    const { user } = authRes;

    if (!canWriteRadar(user.role)) {
      return buildAprendaMaisErrorResponse(
        403,
        'Somente o perfil MASTER pode validar ou revogar normas.'
      );
    }

    const body: unknown = await req.json().catch(() => null);
    const parsed = validateNormaSchema.safeParse(body);
    if (!parsed.success) {
      return buildAprendaMaisErrorResponse(400, 'Parâmetros de validação inválidos.', {
        issues: parsed.error.flatten(),
      });
    }

    const norma = await updateNormaValidationStatus({
      normaId: parsed.data.normaId,
      status: parsed.data.status,
      validadoPorId: user.id,
    });

    await recordAuditLog({
      modulo: 'APRENDA_MAIS',
      acao: parsed.data.status === 'VALIDADO' ? 'APROVACAO' : 'ALTERACAO',
      registroId: norma.id,
      registroDescricao: `${norma.titulo} -> ${norma.status}`,
      detalhes: { status: norma.status },
      userOverride: user,
      ipOrigem: getRequestIp(req),
    });

    if (parsed.data.status === 'VALIDADO') {
      try {
        await syncNormaValidatedToAgenda({
          ctx: buildAgendaContextFromUser(user),
          normaId: norma.id,
          hashConteudo: norma.hashConteudo,
        });
      } catch (agendaErr) {
        console.error('[PATCH /api/aprenda-mais/normas] Falha não bloqueante na Agenda:', agendaErr);
      }
    }

    try {
      await syncNormaRadarParaFiorixIa(norma.id);
    } catch (iaErr) {
      console.error('[PATCH /api/aprenda-mais/normas] Falha não bloqueante no sync fiorix_ia:', iaErr);
    }

    return NextResponse.json({
      success: true,
      norma: {
        id: norma.id,
        titulo: norma.titulo,
        status: norma.status,
        validadoEm: norma.validadoEm ? norma.validadoEm.toISOString() : null,
      },
    });
  } catch (err) {
    return handleAprendaMaisUnexpectedError(err, 'PATCH /api/aprenda-mais/normas');
  }
}

export async function PUT(req: NextRequest) {
  try {
    const authRes = await requireAprendaMaisSession();
    if (!authRes.ok) return authRes.response;
    const { user } = authRes;

    if (!canWriteRadar(user.role)) {
      return buildAprendaMaisErrorResponse(
        403,
        'Somente o perfil MASTER pode editar normas no Radar Normativo.'
      );
    }

    const body: unknown = await req.json().catch(() => null);
    const parsed = updateNormaSchema.safeParse(body);
    if (!parsed.success) {
      const flattened = parsed.error.flatten();
      return buildAprendaMaisErrorResponse(400, formatNormaZodError(flattened), {
        issues: flattened,
      });
    }

    let norma;
    try {
      norma = await updateManualNorma({
        ...parsed.data,
        validadoPorId: user.id,
      });
    } catch (updateErr) {
      if (updateErr instanceof Error && updateErr.message === 'Norma não encontrada.') {
        return buildAprendaMaisErrorResponse(404, 'Norma não encontrada.');
      }
      if (
        updateErr &&
        typeof updateErr === 'object' &&
        'code' in updateErr &&
        (updateErr as { code?: unknown }).code === 'P2002'
      ) {
        return buildAprendaMaisErrorResponse(
          409,
          'Já existe outra norma cadastrada com a mesma combinação de Tipo, Número, Ano e Órgão.'
        );
      }
      throw updateErr;
    }

    await recordAuditLog({
      modulo: 'APRENDA_MAIS',
      acao: 'ALTERACAO',
      registroId: norma.id,
      registroDescricao: `Edição manual: ${norma.tipo} ${norma.numero}/${norma.ano} (${norma.orgao})`,
      detalhes: {
        fonteUrl: norma.fonteUrl,
        status: norma.status,
        esfera: norma.esfera,
      },
      userOverride: user,
      ipOrigem: getRequestIp(req),
    });

    if (norma.status === 'VALIDADO') {
      try {
        await syncNormaValidatedToAgenda({
          ctx: buildAgendaContextFromUser(user),
          normaId: norma.id,
          hashConteudo: norma.hashConteudo,
        });
      } catch (agendaErr) {
        console.error('[PUT /api/aprenda-mais/normas] Falha não bloqueante na Agenda:', agendaErr);
      }
    }

    try {
      await syncNormaRadarParaFiorixIa(norma.id);
    } catch (iaErr) {
      console.error('[PUT /api/aprenda-mais/normas] Falha não bloqueante no sync fiorix_ia:', iaErr);
    }

    return NextResponse.json({
      success: true,
      norma: {
        id: norma.id,
        tipo: norma.tipo,
        numero: norma.numero,
        ano: norma.ano,
        orgao: norma.orgao,
        esfera: norma.esfera,
        titulo: norma.titulo,
        status: norma.status,
        fonteUrl: norma.fonteUrl,
      },
    });
  } catch (err) {
    return handleAprendaMaisUnexpectedError(err, 'PUT /api/aprenda-mais/normas');
  }
}
