/**
 * Helpers HTTP compartilhados para as APIs do módulo Aprenda Mais (OWASP ASVS L2).
 */
import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireAuth, type AuthenticatedUser } from '@/lib/auth-helpers';
import { canCurateAprendaMais, canReadAprendaMais } from './access';
import { isAprendaMaisEnabledForRole } from './feature-flags';
import {
  isNavPermissionsFeatureEnabled,
  isRouteAllowedForUser,
} from '@/lib/nav-permissions/service';

export type AprendaMaisAccessUser = {
  id: string;
  role: string;
  tenantId: string;
  departamento?: string | null;
};

export async function canUserAccessAprendaMais(
  user: AprendaMaisAccessUser
): Promise<boolean> {
  if (!isAprendaMaisEnabledForRole(user.role)) return false;
  if (user.role === 'MASTER') return true;
  if (isNavPermissionsFeatureEnabled()) {
    return isRouteAllowedForUser('/aprenda-mais', user);
  }
  return canReadAprendaMais(user.role);
}

export async function canUserAccessAprendaMaisGestao(
  user: AprendaMaisAccessUser
): Promise<boolean> {
  if (!isAprendaMaisEnabledForRole(user.role)) return false;
  if (user.role === 'MASTER') return true;
  if (!canCurateAprendaMais(user.role)) return false;
  if (isNavPermissionsFeatureEnabled()) {
    return isRouteAllowedForUser('/aprenda-mais/gestao', user);
  }
  return true;
}

export function buildAprendaMaisErrorResponse(
  status: number,
  message: string,
  extra?: Record<string, unknown>
) {
  return NextResponse.json(
    {
      success: false,
      error: message,
      ...extra,
    },
    { status }
  );
}

export function handleAprendaMaisUnexpectedError(err: unknown, context: string) {
  const msg = err instanceof Error ? err.message : '';
  if (msg.startsWith('Não autorizado')) {
    return buildAprendaMaisErrorResponse(401, 'Não autorizado.');
  }
  if (msg.startsWith('Acesso negado') || msg.startsWith('Conta desativada')) {
    return buildAprendaMaisErrorResponse(403, 'Acesso negado.');
  }
  const requestId = crypto.randomUUID();
  console.error(`[${context}] requestId=${requestId}`, err);
  return buildAprendaMaisErrorResponse(
    500,
    'Erro interno ao processar a solicitação.',
    { requestId }
  );
}

export async function requireAprendaMaisSession(): Promise<
  { ok: true; user: AuthenticatedUser } | { ok: false; response: NextResponse }
> {
  let user: AuthenticatedUser;
  try {
    user = await requireAuth();
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.startsWith('Conta desativada')) {
      return { ok: false, response: buildAprendaMaisErrorResponse(403, 'Acesso negado.') };
    }
    return { ok: false, response: buildAprendaMaisErrorResponse(401, 'Não autorizado.') };
  }

  if (!isAprendaMaisEnabledForRole(user.role)) {
    return { ok: false, response: buildAprendaMaisErrorResponse(404, 'Módulo indisponível.') };
  }

  if (!(await canUserAccessAprendaMais(user))) {
    return {
      ok: false,
      response: buildAprendaMaisErrorResponse(403, 'Sem permissão de acesso ao módulo Aprenda Mais.'),
    };
  }

  return { ok: true, user };
}
