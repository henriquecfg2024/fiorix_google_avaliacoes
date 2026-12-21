import { requireAuth, type AuthenticatedUser } from '@/lib/auth-helpers';
import { prisma } from '@/lib/prisma';
import {
  isNavPermissionsFeatureEnabled,
  isRouteAllowedForUser,
} from '@/lib/nav-permissions/service';

export class QualificacaoAccessError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'QualificacaoAccessError';
    this.status = status;
  }
}

export interface QualificacaoAccessContext {
  user: AuthenticatedUser;
  tenantId: string;
  papelSistema: string;
  papelRegistral: string;
  canAccessWorkspace: boolean;
  canHomologarGate: boolean;
  isMaster: boolean;
}

const PAPEIS_BLOQUEADOS_LGPD = new Set(['RH', 'VISITANTE']);
const PAPEIS_COMPETENCIA_REGISTRAL = new Set([
  'OFICIAL',
  'OFICIAL_SUBSTITUTO',
  'ESCREVENTE_AUTORIZADO',
]);

export { canAcessarPainelOficial } from '@/lib/qualificacao-registral/painel-oficial-engine';

function isTabelaAutorizacaoPendente(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    code === 'P2021' ||
    code === 'P2022' ||
    msg.includes('42P01') ||
    msg.includes('does not exist') ||
    msg.includes('fiorix_cv_')
  );
}

/**
 * Valida acesso à Mesa de Qualificação Registral no servidor:
 * - Exige autenticação válida (401);
 * - Bloqueia perfis não registrais (RH, VISITANTE) por minimização LGPD (403);
 * - Respeita permissões granulares de navegação quando ativas (403);
 * - Separa RBAC técnico de Fé Pública (Lei nº 8.935/1994, art. 20):
 *   ADMIN/MASTER sozinhos NÃO recebem `canHomologarGate`.
 */
export async function requireQualificacaoAccess(
  routePath = '/qualificacao-registral',
): Promise<QualificacaoAccessContext> {
  let user: AuthenticatedUser;
  try {
    user = await requireAuth();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Não autorizado.';
    throw new QualificacaoAccessError(msg, 401);
  }

  const papelSistema = String(user.role || '').toUpperCase();
  if (PAPEIS_BLOQUEADOS_LGPD.has(papelSistema)) {
    throw new QualificacaoAccessError(
      'Acesso restrito: este perfil não possui autorização para consultar títulos, matrículas ou dossiês de qualificação registral.',
      403,
    );
  }

  if (isNavPermissionsFeatureEnabled() && papelSistema !== 'MASTER') {
    const allowed = await isRouteAllowedForUser(routePath, user);
    if (!allowed) {
      throw new QualificacaoAccessError(
        'Acesso negado à Mesa de Qualificação Registral. Solicite habilitação ao administrador em Permissões de Navegação.',
        403,
      );
    }
  }

  let papelRegistral = 'SEM_OUTORGA';
  let canHomologarGate = false;

  try {
    const authRow = await prisma.fiorixCvAutorizacao.findUnique({
      where: {
        tenantId_usuarioId: {
          tenantId: user.tenantId,
          usuarioId: user.id,
        },
      },
      select: {
        ativo: true,
        papelRegistral: true,
      },
    });
    if (authRow?.ativo && authRow.papelRegistral) {
      papelRegistral = String(authRow.papelRegistral).toUpperCase();
      canHomologarGate = PAPEIS_COMPETENCIA_REGISTRAL.has(papelRegistral);
    }
  } catch (err) {
    if (!isTabelaAutorizacaoPendente(err)) {
      throw err;
    }
    papelRegistral = 'SEM_OUTORGA';
    canHomologarGate = false;
  }

  return {
    user,
    tenantId: user.tenantId,
    papelSistema,
    papelRegistral,
    canAccessWorkspace: true,
    canHomologarGate,
    isMaster: papelSistema === 'MASTER',
  };
}
