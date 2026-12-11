/**
 * Repositório global de normas do Aprenda Mais (SPEC §3.1, §6 e §7).
 */
import { prisma } from '@/lib/prisma';
import { generateHash } from '@/lib/security/hash';
import type { z } from 'zod';
import type { createNormaSchema } from './schemas';

export type CreateNormaInput = z.infer<typeof createNormaSchema>;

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
  const hashConteudo = generateHash(
    input.textoIntegral.trim() || `${input.tipo}:${input.numero}:${input.ano}:${input.orgao}:${input.ementa}`
  );
  const dataPublicacao = input.dataPublicacao
    ? new Date(`${input.dataPublicacao}T00:00:00.000Z`)
    : null;

  return prisma.aprendaMaisNorma.upsert({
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
