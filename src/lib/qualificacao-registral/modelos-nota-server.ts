import { prisma } from '@/lib/prisma';
import type { FatorExigenciaNota } from './dossie-workspace';
import {
  MODELOS_NOTA_SEED_7RI,
  avaliarVigenciaEfetivaModelo,
  type ModeloNotaDevolutivaDTO,
  type NormaRadarResumoModelo,
  type StatusCuradoriaModelo,
} from './modelos-nota-engine';
import type { QualificacaoAccessContext } from './permissions';

const PAPEIS_CURADORIA_MODELOS = new Set(['MASTER', 'ADMIN', 'SUBSTITUTO']);

export function canCurarModelosNota(ctx: QualificacaoAccessContext): boolean {
  return PAPEIS_CURADORIA_MODELOS.has(ctx.papelSistema) || ctx.canHomologarGate;
}

export async function garantirSeedModelosNota(tenantId: string): Promise<void> {
  const existing = await prisma.fiorixQualificacaoModeloNota.count({
    where: { tenantId },
  });
  if (existing > 0) return;

  await prisma.fiorixQualificacaoModeloNota.createMany({
    data: MODELOS_NOTA_SEED_7RI.map((s) => ({
      tenantId,
      codigo: s.codigo,
      fator: s.fator,
      titulo: s.titulo,
      descricao: s.descricao,
      baseLegal: s.baseLegal,
      conferirVigencia: s.conferirVigencia,
      statusCuradoria: 'VIGENTE',
      curadoPorNome: 'Seed Padrão 7º RI',
      curadoEm: new Date(),
      ativo: true,
    })),
    skipDuplicates: true,
  });
}

type PrismaModeloComNorma = {
  id: string;
  codigo: string;
  fator: string;
  titulo: string;
  descricao: string;
  baseLegal: string;
  conferirVigencia: boolean;
  normaRadarId: string | null;
  normaHashValidado: string | null;
  statusCuradoria: string;
  curadoPorNome: string | null;
  curadoEm: Date | null;
  vezesUsada: number;
  ativo: boolean;
  createdAt: Date;
  updatedAt: Date;
  normaRadar: {
    id: string;
    tipo: string;
    numero: string;
    ano: number;
    titulo: string;
    status: string;
    hashConteudo: string;
    fonteUrl: string;
  } | null;
};

export function serializeModeloNota(row: PrismaModeloComNorma): ModeloNotaDevolutivaDTO {
  const normaRadar: NormaRadarResumoModelo | null = row.normaRadar
    ? {
        id: row.normaRadar.id,
        identificacao: `${row.normaRadar.tipo.replace(/_/g, ' ')} ${row.normaRadar.numero}/${row.normaRadar.ano}`,
        titulo: row.normaRadar.titulo,
        status: row.normaRadar.status,
        hashConteudo: row.normaRadar.hashConteudo,
        fonteUrl: row.normaRadar.fonteUrl,
      }
    : null;

  const { vigenciaEfetiva, motivoRevisaoNormativa } = avaliarVigenciaEfetivaModelo({
    ativo: row.ativo,
    statusCuradoria: row.statusCuradoria,
    normaHashValidado: row.normaHashValidado,
    normaRadar,
  });

  const statusCuradoria: StatusCuradoriaModelo =
    row.statusCuradoria === 'REVISAO_PENDENTE'
      ? 'REVISAO_PENDENTE'
      : row.statusCuradoria === 'ARQUIVADO'
      ? 'ARQUIVADO'
      : 'VIGENTE';

  return {
    id: row.id,
    codigo: row.codigo,
    fator: row.fator as FatorExigenciaNota,
    titulo: row.titulo,
    descricao: row.descricao,
    baseLegal: row.baseLegal,
    conferirVigencia: row.conferirVigencia,
    normaRadarId: row.normaRadarId,
    normaHashValidado: row.normaHashValidado,
    normaRadar,
    statusCuradoria,
    vigenciaEfetiva,
    motivoRevisaoNormativa,
    curadoPorNome: row.curadoPorNome,
    curadoEm: row.curadoEm ? row.curadoEm.toISOString() : null,
    vezesUsada: row.vezesUsada,
    ativo: row.ativo,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listarModelosNotaTenant(
  tenantId: string,
  opts?: { incluirArquivados?: boolean; fator?: FatorExigenciaNota },
): Promise<ModeloNotaDevolutivaDTO[]> {
  await garantirSeedModelosNota(tenantId);

  const rows = await prisma.fiorixQualificacaoModeloNota.findMany({
    where: {
      tenantId,
      ...(opts?.incluirArquivados ? {} : { ativo: true }),
      ...(opts?.fator ? { fator: opts.fator } : {}),
    },
    orderBy: [{ ativo: 'desc' }, { fator: 'asc' }, { codigo: 'asc' }],
    include: {
      normaRadar: {
        select: {
          id: true,
          tipo: true,
          numero: true,
          ano: true,
          titulo: true,
          status: true,
          hashConteudo: true,
          fonteUrl: true,
        },
      },
    },
  });

  return rows.map(serializeModeloNota);
}
