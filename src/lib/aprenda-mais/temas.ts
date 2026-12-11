/**
 * Repositório e motor de regras dos Temas do Aprenda Mais (SPEC §3.1–3.5).
 */
import { prisma } from '@/lib/prisma';
import {
  canCurateAprendaMais,
  canPublishAprendaMais,
  canReadAllDepartments,
} from './access';
import {
  canReadTemaByDepartment,
  listActiveDepartamentosForTenant,
  matchUserDepartamento,
  resolveDepartamentoNames,
  validateDepartamentoIdsForTenant,
  type DepartamentoRecord,
} from './departamentos';
import {
  canPublishTema,
  computeTemaContentHash,
  validateReviewApproval,
} from './revisao';
import type { z } from 'zod';
import type { createOrUpdateTemaSchema } from './schemas';

export type CreateOrUpdateTemaInput = z.infer<typeof createOrUpdateTemaSchema>;

export interface TemaHubCardDTO {
  id: string;
  slug: string;
  titulo: string;
  resumo: string;
  categoria: string;
  impacto: string;
  departamentoIds: string[];
  departamentoNomes: string[];
  dataEfeito: string | null;
  status: string;
  versao: number;
  exigeCiencia: boolean;
  ferramentas: string[];
  destaques: string[];
  publicadoEm: string | null;
  atualizadoEm: string;
  cienciaStatus: 'DISPENSADA' | 'PENDENTE' | 'CIENTE';
  cienciaData: string | null;
  normasCount: number;
  modulosCount: number;
}

export interface HubDataResult {
  departamentos: DepartamentoRecord[];
  userDepartamento: DepartamentoRecord | null;
  temas: TemaHubCardDTO[];
  novos30d: TemaHubCardDTO[];
  emBreve: TemaHubCardDTO[];
  pendentesCiencia: TemaHubCardDTO[];
  arquivados: TemaHubCardDTO[];
}

export async function loadHubDataForUser(params: {
  tenantId: string;
  userId: string;
  role: string;
  userDepartamentoName: string | null | undefined;
  includeAllDepartments?: boolean;
  search?: string;
}): Promise<HubDataResult> {
  const departamentos = await listActiveDepartamentosForTenant(params.tenantId);
  const userDepartamento = matchUserDepartamento(params.userDepartamentoName, departamentos);
  const crossDeptAllowed = canReadAllDepartments(params.role);
  const curatorAllowed = canCurateAprendaMais(params.role);

  const whereStatuses = curatorAllowed
    ? ['PUBLICADO', 'ARQUIVADO', 'EM_REVISAO', 'RASCUNHO']
    : ['PUBLICADO', 'ARQUIVADO'];

  const rawTemas = await prisma.aprendaMaisTema.findMany({
    where: {
      tenantId: params.tenantId,
      status: { in: whereStatuses },
    },
    include: {
      modulos: { select: { id: true } },
      normas: { select: { normaId: true } },
      ciencias: {
        where: { usuarioId: params.userId },
        select: { temaVersao: true, dataCiencia: true },
      },
    },
    orderBy: [{ publicadoEm: 'desc' }, { atualizadoEm: 'desc' }],
  });

  const searchNorm = (params.search ?? '').trim().toLowerCase();
  const visibleCards: TemaHubCardDTO[] = [];

  for (const tema of rawTemas) {
    // RASCUNHO / EM_REVISAO somente visíveis para curador do tema ou ADMIN/MASTER
    if (tema.status === 'RASCUNHO' || tema.status === 'EM_REVISAO') {
      const canSeeDraft =
        canPublishAprendaMais(params.role) || tema.curadorId === params.userId;
      if (!canSeeDraft) continue;
    }

    const canSeeDept = canReadTemaByDepartment({
      temaDepartamentoIds: tema.departamentoIds,
      userDepartamentoId: userDepartamento?.id ?? null,
      canCrossDepartments: crossDeptAllowed && Boolean(params.includeAllDepartments),
    });

    // Quando crossDeptAllowed e includeAllDepartments=false, ainda mostramos filtro padrão do depto do usuário (se houver)
    if (!canSeeDept) {
      if (!crossDeptAllowed || params.includeAllDepartments) continue;
      // Para liderança sem departamento definido ou alternância "Meu departamento", só filtra se pediu especificamente
      if (userDepartamento) continue;
    }

    if (searchNorm) {
      const hay = `${tema.titulo} ${tema.resumo} ${tema.categoria} ${tema.destaques.join(' ')}`.toLowerCase();
      if (!hay.includes(searchNorm)) continue;
    }

    const ack = tema.ciencias.find((c) => c.temaVersao === tema.versao && c.dataCiencia);
    const cienciaStatus: TemaHubCardDTO['cienciaStatus'] = !tema.exigeCiencia
      ? 'DISPENSADA'
      : ack
        ? 'CIENTE'
        : 'PENDENTE';

    visibleCards.push({
      id: tema.id,
      slug: tema.slug,
      titulo: tema.titulo,
      resumo: tema.resumo,
      categoria: tema.categoria,
      impacto: tema.impacto,
      departamentoIds: tema.departamentoIds,
      departamentoNomes: resolveDepartamentoNames(tema.departamentoIds, departamentos),
      dataEfeito: tema.dataEfeito ? tema.dataEfeito.toISOString().slice(0, 10) : null,
      status: tema.status,
      versao: tema.versao,
      exigeCiencia: tema.exigeCiencia,
      ferramentas: tema.ferramentas,
      destaques: tema.destaques,
      publicadoEm: tema.publicadoEm ? tema.publicadoEm.toISOString() : null,
      atualizadoEm: tema.atualizadoEm.toISOString(),
      cienciaStatus,
      cienciaData: ack?.dataCiencia ? ack.dataCiencia.toISOString() : null,
      normasCount: tema.normas.length,
      modulosCount: tema.modulos.length,
    });
  }

  const nowMs = Date.now();
  const thirtyDaysMs = 30 * 86_400_000;
  const published = visibleCards.filter((t) => t.status === 'PUBLICADO');
  const arquivados = visibleCards.filter((t) => t.status === 'ARQUIVADO');
  const novos30d = published.filter((t) => {
    const refMs = t.publicadoEm ? new Date(t.publicadoEm).getTime() : 0;
    return nowMs - refMs <= thirtyDaysMs;
  });
  const emBreve = published.filter((t) => {
    if (!t.dataEfeito) return false;
    const effMs = new Date(`${t.dataEfeito}T23:59:59.000Z`).getTime();
    return effMs >= nowMs;
  });
  const pendentesCiencia = published.filter((t) => t.cienciaStatus === 'PENDENTE');

  return {
    departamentos,
    userDepartamento,
    temas: published,
    novos30d,
    emBreve,
    pendentesCiencia,
    arquivados,
  };
}

export async function loadTemaDetailForUser(params: {
  tenantId: string;
  slug: string;
  userId: string;
  role: string;
  userDepartamentoName: string | null | undefined;
}) {
  const tema = await prisma.aprendaMaisTema.findUnique({
    where: {
      tenantId_slug: {
        tenantId: params.tenantId,
        slug: params.slug,
      },
    },
    include: {
      curador: { select: { id: true, name: true } },
      revisadoPor: { select: { id: true, name: true } },
      publicadoPor: { select: { id: true, name: true } },
      modulos: { orderBy: { ordem: 'asc' } },
      faqs: { orderBy: { slug: 'asc' } },
      normas: {
        include: {
          norma: {
            select: {
              id: true,
              tipo: true,
              numero: true,
              ano: true,
              orgao: true,
              esfera: true,
              titulo: true,
              ementa: true,
              dataPublicacao: true,
              fonteUrl: true,
              status: true,
              atualizadoEm: true,
              _count: { select: { dispositivos: true } },
              versoes: {
                orderBy: { versao: 'desc' },
                take: 5,
                select: {
                  versao: true,
                  coletadoEm: true,
                  dispositivosAlterados: true,
                  resumoAlteracao: true,
                },
              },
            },
          },
        },
      },
      ciencias: {
        where: { usuarioId: params.userId, tenantId: params.tenantId },
        orderBy: { temaVersao: 'desc' },
      },
      agendaVinculos: {
        where: { status: 'ATIVO' },
        select: { id: true, departamentoNome: true, agendaEventId: true, status: true },
      },
    },
  });

  if (!tema) return { found: false as const, forbidden: false as const };

  if (tema.status === 'RASCUNHO' || tema.status === 'EM_REVISAO') {
    const canSeeDraft =
      canPublishAprendaMais(params.role) || tema.curadorId === params.userId;
    if (!canSeeDraft) return { found: true as const, forbidden: true as const };
  }

  const departamentos = await listActiveDepartamentosForTenant(params.tenantId);
  const userDepartamento = matchUserDepartamento(params.userDepartamentoName, departamentos);
  const crossDept = canReadAllDepartments(params.role);

  if (
    !canReadTemaByDepartment({
      temaDepartamentoIds: tema.departamentoIds,
      userDepartamentoId: userDepartamento?.id ?? null,
      canCrossDepartments: crossDept,
    })
  ) {
    return { found: true as const, forbidden: true as const };
  }

  const taxRates = await prisma.aprendaMaisTaxRate.findMany({
    orderBy: [{ vigenciaInicio: 'desc' }, { tributo: 'asc' }],
  });

  const currentCiencia = tema.ciencias.find((c) => c.temaVersao === tema.versao) ?? null;
  const lastConfirmedCiencia = tema.ciencias.find((c) => c.dataCiencia !== null) ?? null;

  return {
    found: true as const,
    forbidden: false as const,
    tema: {
      id: tema.id,
      slug: tema.slug,
      titulo: tema.titulo,
      resumo: tema.resumo,
      categoria: tema.categoria,
      impacto: tema.impacto,
      departamentoIds: tema.departamentoIds,
      departamentoNomes: resolveDepartamentoNames(tema.departamentoIds, departamentos),
      dataEfeito: tema.dataEfeito ? tema.dataEfeito.toISOString().slice(0, 10) : null,
      status: tema.status,
      versao: tema.versao,
      hashConteudo: tema.hashConteudo,
      exigeCiencia: tema.exigeCiencia,
      ferramentas: tema.ferramentas,
      destaques: tema.destaques,
      publicadoEm: tema.publicadoEm ? tema.publicadoEm.toISOString() : null,
      curadorNome: tema.curador.name ?? 'Curador',
      revisadoPorNome: tema.revisadoPor?.name ?? null,
      revisadoEm: tema.revisadoEm ? tema.revisadoEm.toISOString() : null,
      publicadoPorNome: tema.publicadoPor?.name ?? null,
      revisaoValida: Boolean(
        tema.revisadoPorId && tema.revisaoHash && tema.revisaoHash === tema.hashConteudo
      ),
      modulos: tema.modulos,
      faqs: tema.faqs,
      normas: tema.normas.map((tn) => ({
        ...tn.norma,
        dataPublicacao: tn.norma.dataPublicacao
          ? tn.norma.dataPublicacao.toISOString().slice(0, 10)
          : null,
        atualizadoEm: tn.norma.atualizadoEm.toISOString(),
        modulosChave: tn.modulosChave,
        dispositivosCount: tn.norma._count?.dispositivos ?? 0,
        versoes: (tn.norma.versoes ?? []).map((v) => ({
          versao: v.versao,
          coletadoEm: v.coletadoEm.toISOString(),
          dispositivosAlterados: v.dispositivosAlterados,
          resumoAlteracao: v.resumoAlteracao,
        })),
      })),
      minhaCiencia: currentCiencia
        ? {
            id: currentCiencia.id,
            dataVisualizacao: currentCiencia.dataVisualizacao?.toISOString() ?? null,
            dataCiencia: currentCiencia.dataCiencia?.toISOString() ?? null,
            comprovanteHash: currentCiencia.comprovanteHash,
            qrCodeUrl: currentCiencia.qrCodeUrl,
          }
        : null,
      ultimaCienciaConfirmada: lastConfirmedCiencia?.dataCiencia
        ? {
            temaVersao: lastConfirmedCiencia.temaVersao,
            dataCiencia: lastConfirmedCiencia.dataCiencia.toISOString(),
          }
        : null,
      agendaVinculos: tema.agendaVinculos,
    },
    taxRates: taxRates.map((r) => ({
      tributo: r.tributo,
      aliquotaPpm: r.aliquotaPpm,
      vigenciaInicio: r.vigenciaInicio.toISOString(),
      vigenciaFim: r.vigenciaFim ? r.vigenciaFim.toISOString() : null,
      splitObrigatorio: r.splitObrigatorio,
    })),
  };
}

export async function saveTemaCuradoria(params: {
  tenantId: string;
  userId: string;
  input: CreateOrUpdateTemaInput;
}) {
  const deptCheck = await validateDepartamentoIdsForTenant(
    params.tenantId,
    params.input.departamentoIds
  );
  if (!deptCheck.valid) {
    throw new Error(
      `Departamento(s) inválido(s) ou inativo(s) neste cartório: ${deptCheck.invalidIds.join(', ')}`
    );
  }

  const dataEfeito = params.input.dataEfeito
    ? new Date(`${params.input.dataEfeito}T00:00:00.000Z`)
    : null;

  const hashConteudo = computeTemaContentHash({
    titulo: params.input.titulo,
    resumo: params.input.resumo,
    categoria: params.input.categoria,
    impacto: params.input.impacto,
    departamentoIds: params.input.departamentoIds,
    dataEfeito: params.input.dataEfeito ?? null,
    exigeCiencia: params.input.exigeCiencia,
    ferramentas: params.input.ferramentas,
    destaques: params.input.destaques,
    modulos: params.input.modulos,
    faqs: params.input.faqs,
  });

  if (params.input.id) {
    const existing = await prisma.aprendaMaisTema.findFirst({
      where: { id: params.input.id, tenantId: params.tenantId },
    });
    if (!existing) throw new Error('Tema não encontrado neste cartório.');

    const bumpVersion = existing.status === 'PUBLICADO' && existing.hashConteudo !== hashConteudo;
    const contentChanged = existing.hashConteudo !== hashConteudo;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.aprendaMaisModulo.deleteMany({ where: { temaId: existing.id } });
      await tx.aprendaMaisFaq.deleteMany({ where: { temaId: existing.id } });
      await tx.aprendaMaisTemaNorma.deleteMany({ where: { temaId: existing.id } });

      return tx.aprendaMaisTema.update({
        where: { id: existing.id },
        data: {
          slug: params.input.slug,
          titulo: params.input.titulo,
          resumo: params.input.resumo,
          categoria: params.input.categoria,
          impacto: params.input.impacto,
          departamentoIds: params.input.departamentoIds,
          dataEfeito,
          exigeCiencia: params.input.exigeCiencia,
          ferramentas: params.input.ferramentas,
          destaques: params.input.destaques,
          hashConteudo,
          ultimoEditorId: params.userId,
          versao: bumpVersion ? existing.versao + 1 : existing.versao,
          status: bumpVersion ? 'RASCUNHO' : existing.status,
          // Qualquer alteração no conteúdo invalida a revisão aprovada anterior
          revisadoPorId: contentChanged ? null : existing.revisadoPorId,
          revisadoEm: contentChanged ? null : existing.revisadoEm,
          revisaoHash: contentChanged ? null : existing.revisaoHash,
          modulos: {
            create: params.input.modulos.map((m) => ({
              chave: m.chave,
              ordem: m.ordem,
              titulo: m.titulo,
              conteudoMd: m.conteudoMd,
            })),
          },
          faqs: {
            create: params.input.faqs.map((f) => ({
              slug: f.slug,
              pergunta: f.pergunta,
              palavrasChave: f.palavrasChave,
              resumoPratico: f.resumoPratico,
              normaIds: f.normaIds,
              exemploTipo: f.exemploTipo ?? null,
            })),
          },
          normas: {
            create: params.input.normaVinculos.map((nv) => ({
              normaId: nv.normaId,
              modulosChave: nv.modulosChave,
            })),
          },
        },
      });
    });

    return { tema: updated, bumpedVersion: bumpVersion };
  }

  const created = await prisma.aprendaMaisTema.create({
    data: {
      tenantId: params.tenantId,
      slug: params.input.slug,
      titulo: params.input.titulo,
      resumo: params.input.resumo,
      categoria: params.input.categoria,
      impacto: params.input.impacto,
      departamentoIds: params.input.departamentoIds,
      dataEfeito,
      status: 'RASCUNHO',
      versao: 1,
      hashConteudo,
      exigeCiencia: params.input.exigeCiencia,
      curadorId: params.userId,
      ultimoEditorId: params.userId,
      ferramentas: params.input.ferramentas,
      destaques: params.input.destaques,
      modulos: {
        create: params.input.modulos.map((m) => ({
          chave: m.chave,
          ordem: m.ordem,
          titulo: m.titulo,
          conteudoMd: m.conteudoMd,
        })),
      },
      faqs: {
        create: params.input.faqs.map((f) => ({
          slug: f.slug,
          pergunta: f.pergunta,
          palavrasChave: f.palavrasChave,
          resumoPratico: f.resumoPratico,
          normaIds: f.normaIds,
          exemploTipo: f.exemploTipo ?? null,
        })),
      },
      normas: {
        create: params.input.normaVinculos.map((nv) => ({
          normaId: nv.normaId,
          modulosChave: nv.modulosChave,
        })),
      },
    },
  });

  return { tema: created, bumpedVersion: false };
}

export async function runTemaWorkflowTransition(params: {
  tenantId: string;
  userId: string;
  role: string;
  action:
    | 'SUBMIT_REVIEW'
    | 'APPROVE_REVIEW'
    | 'REJECT_REVIEW'
    | 'PUBLISH'
    | 'ARCHIVE'
    | 'RESEND_AGENDA';
  temaId: string;
  motivo?: string;
}) {
  const tema = await prisma.aprendaMaisTema.findFirst({
    where: { id: params.temaId, tenantId: params.tenantId },
  });
  if (!tema) return { ok: false as const, status: 404, error: 'Tema não encontrado.' };

  if (params.action === 'SUBMIT_REVIEW') {
    if (!canCurateAprendaMais(params.role)) {
      return { ok: false as const, status: 403, error: 'Sem permissão para enviar à revisão.' };
    }
    if (tema.status !== 'RASCUNHO') {
      return { ok: false as const, status: 400, error: 'Somente rascunhos seguem para revisão.' };
    }
    const updated = await prisma.aprendaMaisTema.update({
      where: { id: tema.id },
      data: { status: 'EM_REVISAO' },
    });
    return { ok: true as const, tema: updated };
  }

  // Demais ações exigem ADMIN ou MASTER
  if (!canPublishAprendaMais(params.role)) {
    return {
      ok: false as const,
      status: 403,
      error: 'Apenas ADMIN ou MASTER podem aprovar revisão, publicar ou arquivar temas.',
    };
  }

  if (params.action === 'APPROVE_REVIEW') {
    const check = validateReviewApproval({
      reviewerUserId: params.userId,
      curadorId: tema.curadorId,
      ultimoEditorId: tema.ultimoEditorId,
      status: tema.status,
    });
    if (!check.ok) {
      return { ok: false as const, status: 400, error: check.reason };
    }
    const updated = await prisma.aprendaMaisTema.update({
      where: { id: tema.id },
      data: {
        revisadoPorId: params.userId,
        revisadoEm: new Date(),
        revisaoHash: tema.hashConteudo,
      },
    });
    return { ok: true as const, tema: updated };
  }

  if (params.action === 'REJECT_REVIEW') {
    if (tema.status !== 'EM_REVISAO') {
      return { ok: false as const, status: 400, error: 'Somente temas em revisão podem ser devolvidos.' };
    }
    const updated = await prisma.aprendaMaisTema.update({
      where: { id: tema.id },
      data: {
        status: 'RASCUNHO',
        revisadoPorId: null,
        revisadoEm: null,
        revisaoHash: null,
      },
    });
    return { ok: true as const, tema: updated, motivo: params.motivo };
  }

  if (params.action === 'PUBLISH') {
    const check = canPublishTema({
      status: tema.status,
      hashConteudo: tema.hashConteudo,
      revisadoPorId: tema.revisadoPorId,
      revisaoHash: tema.revisaoHash,
      curadorId: tema.curadorId,
      ultimoEditorId: tema.ultimoEditorId,
    });
    if (!check.ok) {
      return { ok: false as const, status: 400, error: check.reason };
    }
    const updated = await prisma.aprendaMaisTema.update({
      where: { id: tema.id },
      data: {
        status: 'PUBLICADO',
        publicadoEm: new Date(),
        publicadoPorId: params.userId,
      },
    });
    return { ok: true as const, tema: updated };
  }

  if (params.action === 'RESEND_AGENDA') {
    if (tema.status !== 'PUBLICADO') {
      return {
        ok: false as const,
        status: 400,
        error: 'Somente temas publicados podem ser reenviados para a Agenda.',
      };
    }
    return { ok: true as const, tema };
  }

  // ARCHIVE
  if (tema.status !== 'PUBLICADO') {
    return { ok: false as const, status: 400, error: 'Somente temas publicados podem ser arquivados.' };
  }
  const updated = await prisma.aprendaMaisTema.update({
    where: { id: tema.id },
    data: { status: 'ARQUIVADO', arquivadoEm: new Date() },
  });
  return { ok: true as const, tema: updated };
}
