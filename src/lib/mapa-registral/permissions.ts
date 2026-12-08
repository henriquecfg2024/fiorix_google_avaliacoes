import { requireAuth, type AuthenticatedUser } from '@/lib/auth-helpers';
import { isSameOriginRequest } from '@/lib/documental/origin';
import {
  getAllowedNavItemsForUser,
  isNavPermissionsFeatureEnabled,
  isRouteAllowedForUser,
} from '@/lib/nav-permissions/service';

export class MapaRegistralAccessError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'MapaRegistralAccessError';
    this.status = status;
  }
}

export interface MapaRegistralAccessContext {
  user: AuthenticatedUser;
  canView: boolean;
  canEdit: boolean;
  canExportJson: boolean;
  canConfirmEnvio: boolean;
  isReadOnly: boolean;
  isMaster: boolean;
}

export async function requireMapaRegistralAccess(): Promise<MapaRegistralAccessContext> {
  let user: AuthenticatedUser;
  try {
    user = await requireAuth();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Não autorizado.';
    throw new MapaRegistralAccessError(msg, 401);
  }

  const roleUpper = String(user.role || '').toUpperCase();

  if (isNavPermissionsFeatureEnabled()) {
    const allowedRoute = await isRouteAllowedForUser('/mapa-registral', user);
    if (!allowedRoute) {
      throw new MapaRegistralAccessError(
        'Acesso negado à Central Mapa Registral. Solicite habilitação ao administrador em Permissões de Navegação.',
        403,
      );
    }

    if (roleUpper === 'VISITANTE') {
      return {
        user,
        canView: true,
        canEdit: false,
        canExportJson: false,
        canConfirmEnvio: false,
        isReadOnly: true,
        isMaster: false,
      };
    }

    if (roleUpper === 'MASTER') {
      return {
        user,
        canView: true,
        canEdit: true,
        canExportJson: true,
        canConfirmEnvio: true,
        isReadOnly: false,
        isMaster: true,
      };
    }

    const { allowedItemIds } = await getAllowedNavItemsForUser(user);
    const canExportJson = allowedItemIds.includes('mapa_registral_exportar_json');
    const canConfirmEnvio = allowedItemIds.includes('mapa_registral_confirmar_envio');
    const canEdit = canExportJson || canConfirmEnvio || ['ADMIN', 'SUBSTITUTO', 'USER', 'COLABORADOR'].includes(roleUpper);

    return {
      user,
      canView: true,
      canEdit,
      canExportJson,
      canConfirmEnvio,
      isReadOnly: !canEdit,
      isMaster: false,
    };
  }

  if (roleUpper === 'VISITANTE') {
    return {
      user,
      canView: true,
      canEdit: false,
      canExportJson: false,
      canConfirmEnvio: false,
      isReadOnly: true,
      isMaster: false,
    };
  }

  const allowedLegacyRoles = new Set(['MASTER', 'ADMIN', 'SUBSTITUTO', 'USER', 'COLABORADOR']);
  if (!allowedLegacyRoles.has(roleUpper)) {
    throw new MapaRegistralAccessError('Perfil sem acesso à Central Mapa Registral.', 403);
  }

  const canWriteLegacy = ['MASTER', 'ADMIN', 'SUBSTITUTO'].includes(roleUpper);
  return {
    user,
    canView: true,
    canEdit: canWriteLegacy,
    canExportJson: canWriteLegacy,
    canConfirmEnvio: canWriteLegacy,
    isReadOnly: !canWriteLegacy,
    isMaster: roleUpper === 'MASTER',
  };
}

export async function requireMapaRegistralEditAccess(
  req?: Request,
): Promise<MapaRegistralAccessContext> {
  if (req && !isSameOriginRequest(req)) {
    throw new MapaRegistralAccessError('Origem da requisição inválida.', 403);
  }
  const ctx = await requireMapaRegistralAccess();
  if (ctx.isReadOnly || !ctx.canEdit) {
    throw new MapaRegistralAccessError(
      'Permissão insuficiente: perfil em modo somente leitura.',
      403,
    );
  }
  return ctx;
}

export async function requireMapaRegistralExportAccess(
  req?: Request,
): Promise<MapaRegistralAccessContext> {
  if (req && !isSameOriginRequest(req)) {
    throw new MapaRegistralAccessError('Origem da requisição inválida.', 403);
  }
  const ctx = await requireMapaRegistralAccess();
  if (ctx.isReadOnly || !ctx.canExportJson) {
    throw new MapaRegistralAccessError(
      'Permissão insuficiente: perfil em modo somente leitura ou sem permissão para exportar JSON ITN 003.',
      403,
    );
  }
  return ctx;
}

export async function requireMapaRegistralConfirmAccess(
  req?: Request,
): Promise<MapaRegistralAccessContext> {
  if (req && !isSameOriginRequest(req)) {
    throw new MapaRegistralAccessError('Origem da requisição inválida.', 403);
  }
  const ctx = await requireMapaRegistralAccess();
  if (ctx.isReadOnly || !ctx.canConfirmEnvio) {
    throw new MapaRegistralAccessError(
      'Permissão insuficiente: perfil sem permissão para confirmar envio ao Mapa ONR.',
      403,
    );
  }
  return ctx;
}

export async function requireMapaRegistralMasterAccess(
  req?: Request,
): Promise<MapaRegistralAccessContext> {
  if (req && !isSameOriginRequest(req)) {
    throw new MapaRegistralAccessError('Origem da requisição inválida.', 403);
  }
  const ctx = await requireMapaRegistralAccess();
  if (!ctx.isMaster) {
    throw new MapaRegistralAccessError(
      'Operação exclusiva do perfil MASTER.',
      403,
    );
  }
  return ctx;
}
