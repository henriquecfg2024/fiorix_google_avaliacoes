/**
 * Integração Aprenda Mais ↔ Agenda Inteligente (SPEC §8B).
 *
 * Toda gravação/leitura nas entidades da Agenda passa obrigatoriamente pela camada
 * `src/lib/agenda/service.ts` e `src/lib/agenda/permissions.ts` (`canUserViewEvent`).
 * Falhas na Agenda jamais bloqueiam a publicação de um tema no Aprenda Mais.
 */
import type { AuthenticatedUser } from '@/lib/auth-helpers';
import { prisma } from '@/lib/prisma';
import { recordAuditLog } from '@/lib/audit';
import {
  isAgendaAprendaMaisLinkEnabled,
  isAgendaEnabled,
  isAgendaSandboxMode,
} from '@/lib/agenda/feature-flags';
import { canUserViewEvent, type AgendaAccessContext } from '@/lib/agenda/permissions';
import {
  addAudienceRemindersToEvent,
  changeAgendaOccurrenceStatus,
  createAgendaEvent,
  getAgendaEventById,
  markAudienceAgendaAlertsReadForUser,
  updateAgendaEvent,
  upsertAgendaCategory,
} from '@/lib/agenda/service';
import { DEFAULT_AGENDA_TIMEZONE, getZonedParts, localDateTimeToUtc } from '@/lib/agenda/timezone';
import type { AgendaPriority } from '@/lib/agenda/types';
import {
  listActiveDepartamentosForTenant,
  normalizeDepartmentName,
} from './departamentos';

export const NORMATIVAS_CATEGORY_SLUG = 'normativas-aprenda-mais';
export const MAX_AGENDA_RECIPIENTS_PER_RUN = 500;

export function buildAgendaContextFromUser(user: AuthenticatedUser): AgendaAccessContext {
  const roleUpper = String(user.role || 'USER').toUpperCase();
  const isReadOnly = roleUpper === 'VISITANTE';
  return {
    user,
    roleUpper,
    canView: true,
    canCreateOwn: !isReadOnly,
    canAssignOrCreateSetorial: ['MASTER', 'ADMIN', 'SUBSTITUTO', 'RH'].includes(roleUpper),
    canCreateInstitucional: ['MASTER', 'ADMIN'].includes(roleUpper),
    canManageCategories: ['MASTER', 'ADMIN'].includes(roleUpper),
    canManageModule: roleUpper === 'MASTER',
    isReadOnly,
  };
}

export function stripHtmlTags(raw: string): string {
  return String(raw ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildPlainAgendaDescription(params: {
  slug: string;
  resumo: string;
  destaques: string[];
  departamentoNomes: string[];
}): string {
  const resumoLimpo = stripHtmlTags(params.resumo);
  const destaquesLimpos = params.destaques
    .slice(0, 6)
    .map((d) => `- ${stripHtmlTags(d)}`)
    .filter((d) => d.length > 2);
  const deptText = params.departamentoNomes.map(stripHtmlTags).join(', ');
  const relativeLink = `/aprenda-mais/${params.slug}`;

  const parts = [resumoLimpo];
  if (destaquesLimpos.length > 0) {
    parts.push(`O que muda:\n${destaquesLimpos.join('\n')}`);
  }
  if (deptText) {
    parts.push(`Departamentos afetados: ${deptText}`);
  }
  parts.push(`Acesse no Aprenda Mais: ${relativeLink}`);
  return parts.join('\n\n');
}

export function resolveTemaEventLocalDate(dataEfeito: Date | null, now: Date = new Date()): string {
  const todayStr = getZonedParts(now, DEFAULT_AGENDA_TIMEZONE).dateStr;
  if (!dataEfeito) return todayStr;
  const effectStr = dataEfeito.toISOString().slice(0, 10);
  return effectStr < todayStr ? todayStr : effectStr;
}

export function computeAgendaPriorityForTema(
  impacto: string,
  eventLocalDate: string,
  now: Date = new Date()
): AgendaPriority {
  const upper = String(impacto || 'BAIXO').toUpperCase();
  if (upper === 'BAIXO') return 'BAIXA';
  if (upper === 'MEDIO') return 'NORMAL';

  // ALTO -> CRITICA se faltam <= 7 dias para a vigência
  const todayStr = getZonedParts(now, DEFAULT_AGENDA_TIMEZONE).dateStr;
  const effMs = localDateTimeToUtc(eventLocalDate, '00:00', DEFAULT_AGENDA_TIMEZONE).getTime();
  const todayMs = localDateTimeToUtc(todayStr, '00:00', DEFAULT_AGENDA_TIMEZONE).getTime();
  const diffDays = Math.round((effMs - todayMs) / 86_400_000);
  return diffDays <= 7 ? 'CRITICA' : 'ALTA';
}

export async function ensureNormativasCategory(ctx: AgendaAccessContext) {
  return upsertAgendaCategory(ctx, {
    slug: NORMATIVAS_CATEGORY_SLUG,
    name: 'Novas normativas',
    scope: 'INSTITUCIONAL',
    isSystem: true,
    color: '#6D28D9',
    icon: 'GraduationCap',
  });
}

async function loadExistingImmediateRecipientsForEvent(params: {
  tenantId: string;
  eventId: string;
  idempotencySuffix: string;
}): Promise<Set<string>> {
  if (isAgendaSandboxMode()) {
    const { ensureTenantSandboxData } = await import('@/lib/agenda/sandbox-store');
    const store = ensureTenantSandboxData({ tenantId: params.tenantId });
    const prefix = `${params.eventId}::IMMEDIATE::${params.idempotencySuffix}::`;
    return new Set(
      store.jobs
        .filter((j) => j.eventId === params.eventId && j.idempotencyKey.startsWith(prefix))
        .map((j) => j.recipientUserId)
    );
  }
  const prefix = `${params.eventId}::IMMEDIATE::${params.idempotencySuffix}::`;
  const rows = await prisma.agendaNotificationJob.findMany({
    where: {
      tenantId: params.tenantId,
      eventId: params.eventId,
      idempotencyKey: { startsWith: prefix },
    },
    select: { recipientUserId: true },
  });
  return new Set(rows.map((r) => r.recipientUserId));
}

export interface SyncTemaAgendaResult {
  skipped: boolean;
  reason?: string;
  linkedCount: number;
  failedCount: number;
  remainingRecipientsCount: number;
  accentMismatchUsers: Array<{ userId: string; email: string; userDepartamento: string; esperado: string }>;
}

export async function syncTemaPublishedToAgenda(params: {
  ctx: AgendaAccessContext;
  temaId: string;
  now?: Date;
}): Promise<SyncTemaAgendaResult> {
  const now = params.now ?? new Date();
  if (!isAgendaEnabled() || !isAgendaAprendaMaisLinkEnabled()) {
    return {
      skipped: true,
      reason: 'Feature flag da Agenda ou do vínculo Aprenda Mais desligada.',
      linkedCount: 0,
      failedCount: 0,
      remainingRecipientsCount: 0,
      accentMismatchUsers: [],
    };
  }

  const { ctx, temaId } = params;
  const tema = await prisma.aprendaMaisTema.findFirst({
    where: { id: temaId, tenantId: ctx.user.tenantId, status: 'PUBLICADO' },
  });
  if (!tema) {
    return {
      skipped: true,
      reason: 'Tema publicado não encontrado.',
      linkedCount: 0,
      failedCount: 0,
      remainingRecipientsCount: 0,
      accentMismatchUsers: [],
    };
  }

  const [departamentos, activeUsers] = await Promise.all([
    listActiveDepartamentosForTenant(tema.tenantId),
    prisma.user.findMany({
      where: { tenantId: tema.tenantId, role: { not: 'VISITANTE' } },
      select: { id: true, tenantId: true, email: true, departamento: true },
    }),
  ]);

  const deptById = new Map(departamentos.map((d) => [d.id, d]));
  const targets: Array<{
    departamentoNome: string;
    visibility: 'INSTITUCIONAL' | 'SETORIAL';
    departmentField: string | null;
  }> =
    tema.departamentoIds.length === 0
      ? [{ departamentoNome: '*', visibility: 'INSTITUCIONAL', departmentField: null }]
      : tema.departamentoIds.map((id) => {
          const dep = deptById.get(id);
          return {
            departamentoNome: dep ? dep.nome : `DESCONHECIDO:${id}`,
            visibility: 'SETORIAL' as const,
            departmentField: dep ? dep.nome : null,
          };
        });

  const deptNamesForText =
    tema.departamentoIds.length === 0
      ? ['Todos os departamentos']
      : targets.map((t) => t.departamentoNome);

  const eventLocalDate = resolveTemaEventLocalDate(tema.dataEfeito, now);
  const priority = computeAgendaPriorityForTema(tema.impacto, eventLocalDate, now);
  const description = buildPlainAgendaDescription({
    slug: tema.slug,
    resumo: tema.resumo,
    destaques: tema.destaques,
    departamentoNomes: deptNamesForText,
  });

  // 1. Torna obsoletos os vínculos de versões anteriores deste tema
  const oldLinks = await prisma.aprendaMaisAgendaVinculo.findMany({
    where: {
      tenantId: tema.tenantId,
      temaId: tema.id,
      temaVersao: { lt: tema.versao },
      status: 'ATIVO',
    },
  });

  for (const oldLink of oldLinks) {
    if (oldLink.agendaEventId) {
      try {
        const oldEvent = await getAgendaEventById(ctx, oldLink.agendaEventId);
        const suffix = ` (substituída pela v${tema.versao})`;
        if (!oldEvent.title.includes(suffix)) {
          await updateAgendaEvent(
            ctx,
            oldLink.agendaEventId,
            { scope: 'ALL', title: `${oldEvent.title}${suffix}` },
            now
          );
        }
        await changeAgendaOccurrenceStatus(
          ctx,
          oldLink.agendaEventId,
          { action: 'CANCELAR', scope: 'ALL' },
          now
        );
      } catch {
        // Evento pode ter sido removido/inativado; prossegue marcando vínculo obsoleto
      }
    }
    await prisma.aprendaMaisAgendaVinculo.update({
      where: { id: oldLink.id },
      data: { status: 'OBSOLETO' },
    });
  }

  let category;
  try {
    category = await ensureNormativasCategory(ctx);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Falha ao garantir categoria na Agenda.';
    for (const target of targets) {
      await prisma.aprendaMaisAgendaVinculo.upsert({
        where: {
          temaId_temaVersao_departamentoNome: {
            temaId: tema.id,
            temaVersao: tema.versao,
            departamentoNome: target.departamentoNome,
          },
        },
        update: { status: 'FALHA', erro: errMsg },
        create: {
          tenantId: tema.tenantId,
          temaId: tema.id,
          temaVersao: tema.versao,
          departamentoNome: target.departamentoNome,
          status: 'FALHA',
          erro: errMsg,
        },
      });
    }
    await recordAuditLog({
      modulo: 'APRENDA_MAIS',
      acao: 'ALTERACAO',
      registroId: tema.id,
      registroDescricao: 'Falha ao garantir categoria Novas normativas na Agenda',
      detalhes: { erro: errMsg },
      userOverride: ctx.user,
    });
    return {
      skipped: false,
      linkedCount: 0,
      failedCount: targets.length,
      remainingRecipientsCount: 0,
      accentMismatchUsers: [],
    };
  }

  let linkedCount = 0;
  let failedCount = 0;
  let remainingRecipientsCount = 0;
  const accentMismatchUsers: SyncTemaAgendaResult['accentMismatchUsers'] = [];

  const title =
    tema.versao > 1
      ? `Normativa atualizada (v${tema.versao}): ${tema.titulo}`
      : `Nova normativa: ${tema.titulo}`;

  const immediateSuffix = `PUB_V${tema.versao}`;

  for (const target of targets) {
    try {
      const hasPermission =
        target.visibility === 'INSTITUCIONAL'
          ? ctx.canCreateInstitucional
          : ctx.canAssignOrCreateSetorial;

      if (!hasPermission || (target.visibility === 'SETORIAL' && !target.departmentField)) {
        throw new Error(
          !hasPermission
            ? 'Sem permissão na agenda para criar evento setorial/institucional.'
            : `Departamento não encontrado para vínculo (${target.departamentoNome}).`
        );
      }

      const existingLink = await prisma.aprendaMaisAgendaVinculo.findUnique({
        where: {
          temaId_temaVersao_departamentoNome: {
            temaId: tema.id,
            temaVersao: tema.versao,
            departamentoNome: target.departamentoNome,
          },
        },
      });

      let eventId = existingLink?.agendaEventId ?? null;
      let eventObj = null;
      if (eventId) {
        try {
          eventObj = await getAgendaEventById(ctx, eventId);
        } catch {
          eventObj = null;
          eventId = null;
        }
      }

      if (!eventObj) {
        const created = await createAgendaEvent(
          ctx,
          {
            title,
            description,
            categoryId: category.id,
            color: category.color,
            icon: category.icon,
            localStartDate: eventLocalDate,
            allDay: true,
            timezone: DEFAULT_AGENDA_TIMEZONE,
            priority,
            visibility: target.visibility,
            department: target.departmentField,
            isConfidential: false,
            retentionClass: 'GOVERNANCA_5_ANOS',
            reminders: [],
          },
          now
        );
        eventObj = created.event;
        eventId = created.event.id;
      }

      // Detecta divergência apenas de acentuação entre User.departamento e fiorix_departamentos
      if (target.visibility === 'SETORIAL' && target.departmentField) {
        const targetLower = target.departmentField.trim().toLowerCase();
        const targetNoAccent = normalizeDepartmentName(target.departmentField);
        for (const u of activeUsers) {
          const uDept = (u.departamento || '').trim();
          if (!uDept) continue;
          if (
            uDept.toLowerCase() !== targetLower &&
            normalizeDepartmentName(uDept) === targetNoAccent
          ) {
            accentMismatchUsers.push({
              userId: u.id,
              email: u.email,
              userDepartamento: uDept,
              esperado: target.departmentField,
            });
          }
        }
      }

      // Seleciona destinatários validando cada um com canUserViewEvent
      const eligible = activeUsers.filter((u) =>
        canUserViewEvent(eventObj!, {
          id: u.id,
          tenantId: u.tenantId,
          departamento: u.departamento ?? undefined,
        })
      );
      const alreadyNotified = await loadExistingImmediateRecipientsForEvent({
        tenantId: tema.tenantId,
        eventId: eventId!,
        idempotencySuffix: immediateSuffix,
      });

      const pendingRecipients = eligible.filter((u) => !alreadyNotified.has(u.id));
      const batch = pendingRecipients.slice(0, MAX_AGENDA_RECIPIENTS_PER_RUN);
      const batchRemaining = Math.max(0, pendingRecipients.length - batch.length);
      remainingRecipientsCount += batchRemaining;

      const eventStartMs = localDateTimeToUtc(
        eventLocalDate,
        '00:00',
        DEFAULT_AGENDA_TIMEZONE
      ).getTime();
      const reminders: Array<{ channel: 'POPUP'; offsetMinutes: number }> = [];
      if (eventStartMs - 10_080 * 60_000 > now.getTime()) {
        reminders.push({ channel: 'POPUP', offsetMinutes: 10_080 });
      }
      if (eventStartMs - 1_440 * 60_000 > now.getTime()) {
        reminders.push({ channel: 'POPUP', offsetMinutes: 1_440 });
      }

      const payloadJson = {
        origem: 'APRENDA_MAIS',
        temaId: tema.id,
        temaVersao: tema.versao,
        slug: tema.slug,
        impacto: tema.impacto,
      };

      if (batch.length > 0) {
        await addAudienceRemindersToEvent(
          ctx,
          {
            eventId: eventId!,
            recipients: batch.map((u) => ({
              id: u.id,
              tenantId: u.tenantId,
              departamento: u.departamento ?? undefined,
            })),
            reminders,
            payloadJson,
            immediateNotification: {
              idempotencySuffix: immediateSuffix,
              titleOverride: title,
              descriptionOverride: description,
            },
          },
          now
        );
      }

      await prisma.aprendaMaisAgendaVinculo.upsert({
        where: {
          temaId_temaVersao_departamentoNome: {
            temaId: tema.id,
            temaVersao: tema.versao,
            departamentoNome: target.departamentoNome,
          },
        },
        update: {
          agendaEventId: eventId,
          status: 'ATIVO',
          erro:
            batchRemaining > 0
              ? `Limite de ${MAX_AGENDA_RECIPIENTS_PER_RUN} destinatários aplicado; restam ${batchRemaining} para próximo reenvio.`
              : null,
        },
        create: {
          tenantId: tema.tenantId,
          temaId: tema.id,
          temaVersao: tema.versao,
          departamentoNome: target.departamentoNome,
          agendaEventId: eventId,
          status: 'ATIVO',
          erro:
            batchRemaining > 0
              ? `Limite de ${MAX_AGENDA_RECIPIENTS_PER_RUN} destinatários aplicado; restam ${batchRemaining} para próximo reenvio.`
              : null,
        },
      });
      linkedCount += 1;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Erro desconhecido ao integrar Agenda.';
      failedCount += 1;

      await prisma.aprendaMaisAgendaVinculo.upsert({
        where: {
          temaId_temaVersao_departamentoNome: {
            temaId: tema.id,
            temaVersao: tema.versao,
            departamentoNome: target.departamentoNome,
          },
        },
        update: { status: 'FALHA', erro: errMsg },
        create: {
          tenantId: tema.tenantId,
          temaId: tema.id,
          temaVersao: tema.versao,
          departamentoNome: target.departamentoNome,
          status: 'FALHA',
          erro: errMsg,
        },
      });

      await recordAuditLog({
        modulo: 'APRENDA_MAIS',
        acao: 'ALTERACAO',
        registroId: tema.id,
        registroDescricao: `Falha ao vincular tema à Agenda (${target.departamentoNome})`,
        detalhes: { erro: errMsg, departamento: target.departamentoNome },
        userOverride: ctx.user,
      });
    }
  }

  return {
    skipped: false,
    linkedCount,
    failedCount,
    remainingRecipientsCount,
    accentMismatchUsers,
  };
}

export async function syncCienciaConfirmedToAgenda(params: {
  tenantId: string;
  temaId: string;
  temaVersao: number;
  userId: string;
  now?: Date;
}): Promise<{ jobsMarkedRead: number; remindersDeactivated: number }> {
  if (!isAgendaEnabled() || !isAgendaAprendaMaisLinkEnabled()) {
    return { jobsMarkedRead: 0, remindersDeactivated: 0 };
  }

  const vinculos = await prisma.aprendaMaisAgendaVinculo.findMany({
    where: {
      tenantId: params.tenantId,
      temaId: params.temaId,
      temaVersao: params.temaVersao,
      status: 'ATIVO',
      agendaEventId: { not: null },
    },
    select: { agendaEventId: true },
  });

  const eventIds = vinculos
    .map((v) => v.agendaEventId)
    .filter((id): id is string => Boolean(id));

  if (eventIds.length === 0) {
    return { jobsMarkedRead: 0, remindersDeactivated: 0 };
  }

  return markAudienceAgendaAlertsReadForUser({
    tenantId: params.tenantId,
    eventIds,
    userId: params.userId,
    now: params.now,
  });
}

export async function syncTemaArchivedToAgenda(params: {
  ctx: AgendaAccessContext;
  temaId: string;
  now?: Date;
}): Promise<{ cancelledCount: number }> {
  const now = params.now ?? new Date();
  if (!isAgendaEnabled() || !isAgendaAprendaMaisLinkEnabled()) {
    return { cancelledCount: 0 };
  }

  const vinculos = await prisma.aprendaMaisAgendaVinculo.findMany({
    where: {
      tenantId: params.ctx.user.tenantId,
      temaId: params.temaId,
      status: 'ATIVO',
    },
  });

  let cancelledCount = 0;
  for (const v of vinculos) {
    if (v.agendaEventId) {
      try {
        await changeAgendaOccurrenceStatus(
          params.ctx,
          v.agendaEventId,
          { action: 'CANCELAR', scope: 'ALL' },
          now
        );
        cancelledCount += 1;
      } catch {
        // Ignora se evento já ausente
      }
    }
    await prisma.aprendaMaisAgendaVinculo.update({
      where: { id: v.id },
      data: { status: 'OBSOLETO' },
    });
  }

  return { cancelledCount };
}

export async function syncNormaValidatedToAgenda(params: {
  ctx: AgendaAccessContext;
  normaId: string;
  hashConteudo: string;
  now?: Date;
}): Promise<{ attachedCount: number }> {
  const now = params.now ?? new Date();
  if (!isAgendaEnabled() || !isAgendaAprendaMaisLinkEnabled()) {
    return { attachedCount: 0 };
  }

  const links = await prisma.aprendaMaisTemaNorma.findMany({
    where: {
      normaId: params.normaId,
      tema: {
        tenantId: params.ctx.user.tenantId,
        status: 'PUBLICADO',
      },
    },
    include: {
      tema: {
        include: {
          agendaVinculos: {
            where: { status: 'ATIVO', agendaEventId: { not: null } },
          },
        },
      },
    },
  });

  if (links.length === 0) return { attachedCount: 0 };

  const activeUsers = await prisma.user.findMany({
    where: { tenantId: params.ctx.user.tenantId, role: { not: 'VISITANTE' } },
    select: { id: true, tenantId: true, departamento: true },
  });

  let attachedCount = 0;
  const suffix = `NORMA_UPDATE_${params.normaId}_${params.hashConteudo.slice(0, 12)}`;

  for (const link of links) {
    const tema = link.tema;
    for (const v of tema.agendaVinculos) {
      if (!v.agendaEventId || v.temaVersao !== tema.versao) continue;
      try {
        const res = await addAudienceRemindersToEvent(
          params.ctx,
          {
            eventId: v.agendaEventId,
            recipients: activeUsers.map((u) => ({
              id: u.id,
              tenantId: u.tenantId,
              departamento: u.departamento ?? undefined,
            })),
            reminders: [],
            payloadJson: {
              origem: 'APRENDA_MAIS',
              temaId: tema.id,
              temaVersao: tema.versao,
              slug: tema.slug,
              impacto: tema.impacto,
              normaId: params.normaId,
            },
            immediateNotification: {
              idempotencySuffix: suffix,
              titleOverride: `Atualização normativa em ${tema.titulo}`,
            },
          },
          now
        );
        if (res.immediateCreated > 0) attachedCount += 1;
      } catch {
        // Não bloqueia fluxo da norma
      }
    }
  }

  return { attachedCount };
}
