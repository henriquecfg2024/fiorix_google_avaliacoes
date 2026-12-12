'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { requireAuth } from '@/lib/auth-helpers';
import { recordAuditLog } from '@/lib/audit';
import {
  canReadAllDepartments,
} from '@/lib/aprenda-mais/access';
import {
  canUserAccessAprendaMais,
  canUserAccessAprendaMaisGestao,
} from '@/lib/aprenda-mais/http';
import { recordTemaViewOrCiencia } from '@/lib/aprenda-mais/ciencia';
import {
  canReadTemaByDepartment,
  listActiveDepartamentosForTenant,
  matchUserDepartamento,
} from '@/lib/aprenda-mais/departamentos';
import { isAprendaMaisEnabledForRole } from '@/lib/aprenda-mais/feature-flags';
import {
  cienciaActionSchema,
  createOrUpdateTemaSchema,
  workflowActionSchema,
} from '@/lib/aprenda-mais/schemas';
import {
  runTemaWorkflowTransition,
  saveTemaCuradoria,
} from '@/lib/aprenda-mais/temas';
import {
  buildAgendaContextFromUser,
  syncCienciaConfirmedToAgenda,
  syncTemaArchivedToAgenda,
  syncTemaPublishedToAgenda,
} from '@/lib/aprenda-mais/agenda-link';

const WORKFLOW_AUDIT_MAP = {
  SUBMIT_REVIEW: 'REVISAO',
  APPROVE_REVIEW: 'APROVACAO',
  REJECT_REVIEW: 'REJEICAO',
  PUBLISH: 'PUBLICACAO',
  ARCHIVE: 'ARQUIVAMENTO',
  RESEND_AGENDA: 'ALTERACAO',
} as const;

function getClientIpFromHeaders(): string {
  const hdrs = headers();
  const forwarded = hdrs.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || '127.0.0.1';
  return hdrs.get('x-real-ip') || '127.0.0.1';
}

export async function saveTemaCuradoriaAction(rawInput: unknown) {
  const user = await requireAuth();
  if (!isAprendaMaisEnabledForRole(user.role) || !(await canUserAccessAprendaMaisGestao(user))) {
    throw new Error('Acesso negado: perfil sem permissão de curadoria.');
  }

  const parsed = createOrUpdateTemaSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false as const,
      error: 'Dados inválidos no formulário de curadoria.',
    };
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
    ipOrigem: getClientIpFromHeaders(),
  });

  revalidatePath('/aprenda-mais');
  revalidatePath(`/aprenda-mais/${saved.tema.slug}`);
  revalidatePath('/aprenda-mais/gestao');

  return {
    success: true as const,
    temaId: saved.tema.id,
    slug: saved.tema.slug,
    status: saved.tema.status,
    versao: saved.tema.versao,
    bumpedVersion: saved.bumpedVersion,
  };
}

export async function transitionTemaWorkflowAction(rawInput: unknown) {
  const user = await requireAuth();
  if (!isAprendaMaisEnabledForRole(user.role) || !(await canUserAccessAprendaMaisGestao(user))) {
    throw new Error('Acesso negado: perfil sem permissão de fluxo editorial.');
  }

  const parsed = workflowActionSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { success: false as const, error: 'Ação editorial inválida.' };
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
    return { success: false as const, error: result.error };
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
    },
    userOverride: user,
    ipOrigem: getClientIpFromHeaders(),
  });

  if (parsed.data.action === 'PUBLISH' || parsed.data.action === 'RESEND_AGENDA') {
    try {
      await syncTemaPublishedToAgenda({
        ctx: buildAgendaContextFromUser(user),
        temaId: result.tema.id,
      });
    } catch (agendaErr) {
      console.error('[transitionTemaWorkflowAction] Falha não bloqueante na Agenda:', agendaErr);
    }
  } else if (parsed.data.action === 'ARCHIVE') {
    try {
      await syncTemaArchivedToAgenda({
        ctx: buildAgendaContextFromUser(user),
        temaId: result.tema.id,
      });
    } catch (agendaErr) {
      console.error('[transitionTemaWorkflowAction] Falha ao arquivar na Agenda:', agendaErr);
    }
  }

  revalidatePath('/aprenda-mais');
  revalidatePath(`/aprenda-mais/${result.tema.slug}`);
  revalidatePath('/aprenda-mais/gestao');

  return {
    success: true as const,
    status: result.tema.status,
  };
}

export async function confirmarCienciaAction(rawInput: unknown) {
  const user = await requireAuth();
  if (!isAprendaMaisEnabledForRole(user.role) || !(await canUserAccessAprendaMais(user))) {
    throw new Error('Acesso negado: sem permissão de acesso ao Aprenda Mais.');
  }

  const parsed = cienciaActionSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { success: false as const, error: 'Parâmetros inválidos para ciência.' };
  }

  const tema = await prisma.aprendaMaisTema.findFirst({
    where: { id: parsed.data.temaId, tenantId: user.tenantId, status: 'PUBLICADO' },
    select: { id: true, slug: true, titulo: true, versao: true, departamentoIds: true },
  });
  if (!tema) {
    return { success: false as const, error: 'Tema publicado não encontrado.' };
  }

  const departamentos = await listActiveDepartamentosForTenant(user.tenantId);
  const userDept = matchUserDepartamento(user.departamento, departamentos);
  if (
    !canReadTemaByDepartment({
      temaDepartamentoIds: tema.departamentoIds,
      userDepartamentoId: userDept?.id ?? null,
      canCrossDepartments: canReadAllDepartments(user.role),
    })
  ) {
    throw new Error('Acesso negado: tema restrito a outro departamento.');
  }

  const ip = getClientIpFromHeaders();
  const userAgent = String(headers().get('user-agent') || 'unknown').slice(0, 300);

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
    return { success: false as const, error: res.error };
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
      console.error('[confirmarCienciaAction] Falha não bloqueante na Agenda:', agendaErr);
    }
  }

  revalidatePath('/aprenda-mais');
  revalidatePath(`/aprenda-mais/${tema.slug}`);

  return {
    success: true as const,
    comprovanteHash: res.ciencia.comprovanteHash,
    dataCiencia: res.ciencia.dataCiencia?.toISOString() ?? null,
    alreadyConfirmed: res.alreadyConfirmed,
  };
}
