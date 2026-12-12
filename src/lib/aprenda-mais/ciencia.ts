/**
 * Controle de ciência por versão do Aprenda Mais (SPEC §3.1, §3.3 e §7).
 *
 * Gravada exclusivamente pelo próprio usuário, idempotente por (temaId, temaVersao, usuarioId),
 * com hash criptográfico no mesmo padrão de FiorixComunicadoCiencia.
 */
import { prisma } from '@/lib/prisma';
import { generateCienciaHash } from '@/lib/security/hash';
import {
  canReadAprendaMais,
  canReadAllDepartments,
} from './access';
import {
  canReadTemaByDepartment,
  listActiveDepartamentosForTenant,
  matchUserDepartamento,
  resolveDepartamentoNames,
} from './departamentos';

export function buildPublicVerifyUrl(comprovanteHash: string): string {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL || 'https://fiorix.app')
    .trim()
    .replace(/\/+$/, '');
  return `${baseUrl}/verifica/${comprovanteHash}`;
}

export async function recordTemaViewOrCiencia(params: {
  tenantId: string;
  userId: string;
  temaId: string;
  action: 'VIEW' | 'CONFIRM';
  scrollPercent?: number;
  ip: string;
  userAgent: string;
}) {
  const tema = await prisma.aprendaMaisTema.findFirst({
    where: {
      id: params.temaId,
      tenantId: params.tenantId,
      status: 'PUBLICADO',
    },
  });
  if (!tema) {
    return { ok: false as const, status: 404, error: 'Tema publicado não encontrado.' };
  }

  const existing = await prisma.aprendaMaisCiencia.findUnique({
    where: {
      temaId_temaVersao_usuarioId: {
        temaId: tema.id,
        temaVersao: tema.versao,
        usuarioId: params.userId,
      },
    },
  });

  const now = new Date();
  const scrollSafe = Math.max(
    existing?.scrollPercent ?? 0,
    Math.min(100, Math.round(params.scrollPercent ?? (params.action === 'CONFIRM' ? 100 : 0)))
  );

  if (existing) {
    if (existing.dataCiencia || params.action === 'VIEW') {
      const updated = await prisma.aprendaMaisCiencia.update({
        where: { id: existing.id },
        data: {
          scrollPercent: scrollSafe,
          dataVisualizacao: existing.dataVisualizacao ?? now,
        },
      });
      return { ok: true as const, ciencia: updated, alreadyConfirmed: Boolean(existing.dataCiencia) };
    }

    const updated = await prisma.aprendaMaisCiencia.update({
      where: { id: existing.id },
      data: {
        dataCiencia: now,
        scrollPercent: Math.max(scrollSafe, 100),
        ip: params.ip,
        userAgent: params.userAgent,
      },
    });
    return { ok: true as const, ciencia: updated, alreadyConfirmed: false };
  }

  const comprovanteHash = generateCienciaHash({
    comunicadoId: `${tema.id}:v${tema.versao}`,
    usuarioId: params.userId,
    timestamp: now.toISOString(),
    comunicadoHash: tema.hashConteudo,
    ip: params.ip,
    userAgent: params.userAgent,
  });

  try {
    const created = await prisma.aprendaMaisCiencia.create({
      data: {
        tenantId: params.tenantId,
        temaId: tema.id,
        temaVersao: tema.versao,
        usuarioId: params.userId,
        dataVisualizacao: now,
        dataCiencia: params.action === 'CONFIRM' ? now : null,
        ip: params.action === 'CONFIRM' ? params.ip : null,
        userAgent: params.action === 'CONFIRM' ? params.userAgent : null,
        scrollPercent: scrollSafe,
        temaHash: tema.hashConteudo,
        comprovanteHash,
        qrCodeUrl: buildPublicVerifyUrl(comprovanteHash),
      },
    });

    return { ok: true as const, ciencia: created, alreadyConfirmed: false };
  } catch (err) {
    const isUniqueConflict =
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: string }).code === 'P2002';
    if (!isUniqueConflict) throw err;

    // Corrida concorrente (ex.: dupla montagem StrictMode): re-lê o registro existente
    const raceRow = await prisma.aprendaMaisCiencia.findUnique({
      where: {
        temaId_temaVersao_usuarioId: {
          temaId: tema.id,
          temaVersao: tema.versao,
          usuarioId: params.userId,
        },
      },
    });
    if (!raceRow) throw err;

    if (raceRow.dataCiencia || params.action === 'VIEW') {
      const updated = await prisma.aprendaMaisCiencia.update({
        where: { id: raceRow.id },
        data: {
          scrollPercent: Math.max(raceRow.scrollPercent ?? 0, scrollSafe),
          dataVisualizacao: raceRow.dataVisualizacao ?? now,
        },
      });
      return { ok: true as const, ciencia: updated, alreadyConfirmed: Boolean(raceRow.dataCiencia) };
    }

    const updated = await prisma.aprendaMaisCiencia.update({
      where: { id: raceRow.id },
      data: {
        dataCiencia: now,
        scrollPercent: Math.max(raceRow.scrollPercent ?? 0, scrollSafe, 100),
        ip: params.ip,
        userAgent: params.userAgent,
      },
    });
    return { ok: true as const, ciencia: updated, alreadyConfirmed: false };
  }
}

export async function countPendingCienciasForUser(params: {
  tenantId: string;
  userId: string;
  role: string;
  userDepartamentoName: string | null | undefined;
  accessGranted?: boolean;
}): Promise<number> {
  if (params.accessGranted === false) return 0;
  if (params.accessGranted !== true && !canReadAprendaMais(params.role)) return 0;
  if (!prisma.aprendaMaisTema?.findMany) return 0;

  const [departamentos, temas] = await Promise.all([
    listActiveDepartamentosForTenant(params.tenantId),
    prisma.aprendaMaisTema.findMany({
      where: {
        tenantId: params.tenantId,
        status: 'PUBLICADO',
        exigeCiencia: true,
      },
      select: {
        id: true,
        versao: true,
        departamentoIds: true,
        ciencias: {
          where: { usuarioId: params.userId, dataCiencia: { not: null } },
          select: { temaVersao: true },
        },
      },
    }),
  ]);

  const userDept = matchUserDepartamento(params.userDepartamentoName, departamentos);
  const crossDept = canReadAllDepartments(params.role);

  let pending = 0;
  for (const t of temas) {
    if (
      !canReadTemaByDepartment({
        temaDepartamentoIds: t.departamentoIds,
        userDepartamentoId: userDept?.id ?? null,
        canCrossDepartments: crossDept,
      })
    ) {
      continue;
    }
    const confirmed = t.ciencias.some((c) => c.temaVersao === t.versao);
    if (!confirmed) pending += 1;
  }
  return pending;
}

export interface CienciaPanelItem {
  usuarioId: string;
  nome: string;
  email: string;
  departamento: string;
  role: string;
  ciente: boolean;
  dataCiencia: string | null;
  cienciaId: string | null;
  comprovanteHash: string | null;
}

export interface CienciaPanelTemaSummary {
  temaId: string;
  slug: string;
  titulo: string;
  versao: number;
  departamentosAfetados: string[];
  totalAlvo: number;
  totalCientes: number;
  percentual: number;
  itens: CienciaPanelItem[];
}

export async function loadCienciaPanelForTenant(params: {
  tenantId: string;
  temaId?: string;
  restrictToDepartamentoName?: string | null;
}): Promise<CienciaPanelTemaSummary[]> {
  const [departamentos, temas, users] = await Promise.all([
    listActiveDepartamentosForTenant(params.tenantId),
    prisma.aprendaMaisTema.findMany({
      where: {
        tenantId: params.tenantId,
        status: 'PUBLICADO',
        exigeCiencia: true,
        ...(params.temaId ? { id: params.temaId } : {}),
      },
      include: {
        ciencias: {
          where: { tenantId: params.tenantId },
          select: {
            id: true,
            usuarioId: true,
            temaVersao: true,
            dataCiencia: true,
            comprovanteHash: true,
          },
        },
      },
      orderBy: [{ publicadoEm: 'desc' }],
    }),
    prisma.user.findMany({
      where: {
        tenantId: params.tenantId,
        role: { not: 'VISITANTE' },
      },
      select: { id: true, name: true, email: true, departamento: true, role: true },
      orderBy: [{ name: 'asc' }],
    }),
  ]);

  const restrictDept = params.restrictToDepartamentoName
    ? matchUserDepartamento(params.restrictToDepartamentoName, departamentos)
    : null;

  return temas.map((tema) => {
    const ackByUser = new Map(
      tema.ciencias
        .filter((c) => c.temaVersao === tema.versao && c.dataCiencia)
        .map((c) => [c.usuarioId, c])
    );

    const targetUsers = users.filter((u) => {
      const uDept = matchUserDepartamento(u.departamento, departamentos);
      if (restrictDept && uDept?.id !== restrictDept.id) return false;
      if (tema.departamentoIds.length === 0) return true;
      return Boolean(uDept && tema.departamentoIds.includes(uDept.id));
    });

    const itens: CienciaPanelItem[] = targetUsers.map((u) => {
      const ack = ackByUser.get(u.id);
      return {
        usuarioId: u.id,
        nome: u.name || u.email,
        email: u.email,
        departamento: u.departamento || 'Sem departamento',
        role: u.role,
        ciente: Boolean(ack),
        dataCiencia: ack?.dataCiencia ? ack.dataCiencia.toISOString() : null,
        cienciaId: ack?.id ?? null,
        comprovanteHash: ack?.comprovanteHash ?? null,
      };
    });

    const totalCientes = itens.filter((i) => i.ciente).length;
    const totalAlvo = itens.length;
    const percentual = totalAlvo === 0 ? 0 : Math.round((totalCientes / totalAlvo) * 100);

    return {
      temaId: tema.id,
      slug: tema.slug,
      titulo: tema.titulo,
      versao: tema.versao,
      departamentosAfetados: resolveDepartamentoNames(tema.departamentoIds, departamentos),
      totalAlvo,
      totalCientes,
      percentual,
      itens,
    };
  });
}
