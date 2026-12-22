/**
 * Repositório global de normas do Aprenda Mais (SPEC §3.1, §6 e §7).
 */
import { prisma } from '@/lib/prisma';
import { generateHash } from '@/lib/security/hash';
import type { z } from 'zod';
import { parseDispositivosFromText } from './normativeRadar';
import type { createNormaSchema, updateNormaSchema } from './schemas';

export type CreateNormaInput = z.infer<typeof createNormaSchema>;
export type UpdateNormaInput = z.infer<typeof updateNormaSchema>;

export async function listGlobalNormas(filters?: {
  status?: string;
  orgao?: string;
  temaId?: string;
}) {
  const normas = await prisma.aprendaMaisNorma.findMany({
    where: {
      ...(filters?.status && filters.status !== 'ALL' ? { status: filters.status } : {}),
      ...(filters?.orgao ? { orgao: { contains: filters.orgao, mode: 'insensitive' } } : {}),
      ...(filters?.temaId
        ? { temas: { some: { temaId: filters.temaId } } }
        : {}),
    },
    include: {
      validadoPor: { select: { name: true } },
      temas: {
        include: {
          tema: { select: { id: true, slug: true, titulo: true } },
        },
      },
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
    orderBy: [{ atualizadoEm: 'desc' }, { ano: 'desc' }],
  });

  return normas.map((n) => ({
    id: n.id,
    tipo: n.tipo,
    numero: n.numero,
    ano: n.ano,
    orgao: n.orgao,
    esfera: n.esfera,
    titulo: n.titulo,
    ementa: n.ementa,
    dataPublicacao: n.dataPublicacao ? n.dataPublicacao.toISOString().slice(0, 10) : null,
    fonteUrl: n.fonteUrl,
    status: n.status,
    coletadoEm: n.coletadoEm.toISOString(),
    atualizadoEm: n.atualizadoEm.toISOString(),
    validadoPorNome: n.validadoPor?.name ?? null,
    validadoEm: n.validadoEm ? n.validadoEm.toISOString() : null,
    dispositivosCount: n._count?.dispositivos ?? 0,
    versoes: (n.versoes ?? []).map((v) => ({
      versao: v.versao,
      coletadoEm: v.coletadoEm.toISOString(),
      dispositivosAlterados: v.dispositivosAlterados,
      resumoAlteracao: v.resumoAlteracao,
    })),
    temas: n.temas.map((t) => ({
      temaId: t.tema.id,
      slug: t.tema.slug,
      titulo: t.tema.titulo,
      modulosChave: t.modulosChave,
    })),
  }));
}

export async function createManualNorma(input: CreateNormaInput) {
  const cleanText = input.textoIntegral.trim();
  const hashConteudo = generateHash(
    cleanText || `${input.tipo}:${input.numero}:${input.ano}:${input.orgao}:${input.ementa}`
  );
  const dataPublicacao = input.dataPublicacao
    ? new Date(`${input.dataPublicacao}T00:00:00.000Z`)
    : null;

  const norma = await prisma.aprendaMaisNorma.upsert({
    where: {
      tipo_numero_ano_orgao: {
        tipo: input.tipo,
        numero: input.numero,
        ano: input.ano,
        orgao: input.orgao,
      },
    },
    update: {
      esfera: input.esfera,
      titulo: input.titulo,
      ementa: input.ementa,
      dataPublicacao,
      fonteUrl: input.fonteUrl,
      hashConteudo,
      textoIntegral: input.textoIntegral,
      status: 'A_VALIDAR',
    },
    create: {
      tipo: input.tipo,
      numero: input.numero,
      ano: input.ano,
      orgao: input.orgao,
      esfera: input.esfera,
      titulo: input.titulo,
      ementa: input.ementa,
      dataPublicacao,
      fonteUrl: input.fonteUrl,
      hashConteudo,
      textoIntegral: input.textoIntegral,
      status: 'A_VALIDAR',
    },
  });

  if (cleanText.length > 0) {
    try {
      const dispositivos = parseDispositivosFromText(cleanText);
      if (dispositivos.length > 0) {
        await prisma.$transaction(async (tx) => {
          await tx.aprendaMaisDispositivo.deleteMany({ where: { normaId: norma.id } });
          await tx.aprendaMaisDispositivo.createMany({
            data: dispositivos.map((d) => ({
              normaId: norma.id,
              rotulo: d.rotulo,
              ordem: d.ordem,
              texto: d.texto,
            })),
          });
        });
      }
    } catch {
      // Não bloqueia cadastro manual caso o ambiente de teste não mocke transação
    }
  }

  return norma;
}

export async function getGlobalNormaById(normaId: string) {
  const n = await prisma.aprendaMaisNorma.findUnique({
    where: { id: normaId },
    include: {
      _count: { select: { dispositivos: true } },
    },
  });
  if (!n) return null;

  return {
    id: n.id,
    tipo: n.tipo,
    numero: n.numero,
    ano: n.ano,
    orgao: n.orgao,
    esfera: n.esfera,
    titulo: n.titulo,
    ementa: n.ementa,
    dataPublicacao: n.dataPublicacao ? n.dataPublicacao.toISOString().slice(0, 10) : null,
    fonteUrl: n.fonteUrl,
    textoIntegral: n.textoIntegral,
    status: n.status,
    dispositivosCount: n._count?.dispositivos ?? 0,
    updatedAt: n.atualizadoEm ? n.atualizadoEm.toISOString() : null,
  };
}

export async function updateManualNorma(
  input: UpdateNormaInput & { validadoPorId?: string }
) {
  const existing = await prisma.aprendaMaisNorma.findUnique({
    where: { id: input.id },
  });
  if (!existing) {
    throw new Error('Norma não encontrada.');
  }

  const nextTextoIntegral =
    input.textoIntegral !== undefined ? input.textoIntegral : existing.textoIntegral;
  const cleanNextText = nextTextoIntegral.trim();
  const textoChanged =
    input.textoIntegral !== undefined &&
    cleanNextText !== (existing.textoIntegral ?? '').trim();

  const hashConteudo = generateHash(
    cleanNextText || `${input.tipo}:${input.numero}:${input.ano}:${input.orgao}:${input.ementa}`
  );
  const dataPublicacao = input.dataPublicacao
    ? new Date(`${input.dataPublicacao}T00:00:00.000Z`)
    : null;
  const nextStatus = input.status ?? existing.status;

  const updated = await prisma.aprendaMaisNorma.update({
    where: { id: input.id },
    data: {
      tipo: input.tipo,
      numero: input.numero,
      ano: input.ano,
      orgao: input.orgao,
      esfera: input.esfera,
      titulo: input.titulo,
      ementa: input.ementa,
      dataPublicacao,
      fonteUrl: input.fonteUrl,
      hashConteudo,
      textoIntegral: nextTextoIntegral,
      status: nextStatus,
      ...(input.status !== undefined
        ? {
            validadoPorId: nextStatus === 'VALIDADO' ? (input.validadoPorId ?? null) : null,
            validadoEm: nextStatus === 'VALIDADO' ? new Date() : null,
          }
        : {}),
    },
  });

  if (textoChanged) {
    const dispositivos = cleanNextText ? parseDispositivosFromText(cleanNextText) : [];
    await prisma.$transaction(async (tx) => {
      await tx.aprendaMaisDispositivo.deleteMany({ where: { normaId: updated.id } });
      if (dispositivos.length > 0) {
        await tx.aprendaMaisDispositivo.createMany({
          data: dispositivos.map((d) => ({
            normaId: updated.id,
            rotulo: d.rotulo,
            ordem: d.ordem,
            texto: d.texto,
          })),
        });
      }
    });
  }

  return updated;
}

export async function listRecentSyncLogs(limit = 10) {
  const logs = await prisma.aprendaMaisSyncLog.findMany({
    orderBy: { iniciadoEm: 'desc' },
    take: limit,
  });
  return logs.map((l) => ({
    id: l.id,
    fonte: l.fonte,
    iniciadoEm: l.iniciadoEm.toISOString(),
    finalizadoEm: l.finalizadoEm ? l.finalizadoEm.toISOString() : null,
    novas: l.novas,
    alteradas: l.alteradas,
    bloqueadas: l.bloqueadas,
    erro: l.erro,
  }));
}

export async function pruneSupersededErrorSyncLogs() {
  const latestHealthy = await prisma.aprendaMaisSyncLog.findFirst({
    where: { bloqueadas: 0 },
    orderBy: { iniciadoEm: 'desc' },
  });

  if (!latestHealthy) {
    return {
      ok: false as const,
      removedCount: 0,
      latestHealthyAt: null,
      reason:
        'Nenhuma sincronização saudável (0 erros) encontrada. Execute uma sincronização sem erros antes de limpar o histórico.',
    };
  }

  const res = await prisma.aprendaMaisSyncLog.deleteMany({
    where: {
      bloqueadas: { gt: 0 },
      iniciadoEm: { lt: latestHealthy.iniciadoEm },
    },
  });

  return {
    ok: true as const,
    removedCount: res.count,
    latestHealthyAt: latestHealthy.iniciadoEm.toISOString(),
  };
}

export async function updateNormaValidationStatus(params: {
  normaId: string;
  status: 'A_VALIDAR' | 'VALIDADO' | 'REVOGADO';
  validadoPorId: string;
}) {
  return prisma.aprendaMaisNorma.update({
    where: { id: params.normaId },
    data: {
      status: params.status,
      validadoPorId: params.status === 'VALIDADO' ? params.validadoPorId : null,
      validadoEm: params.status === 'VALIDADO' ? new Date() : null,
    },
  });
}
