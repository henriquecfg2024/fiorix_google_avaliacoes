/**
 * Helpers HTTP compartilhados para as APIs do módulo Aprenda Mais (OWASP ASVS L2).
 */
import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { requireAuth, type AuthenticatedUser } from '@/lib/auth-helpers';
import { canReadAprendaMais } from './access';
import { isAprendaMaisEnabledForRole } from './feature-flags';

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

  if (!canReadAprendaMais(user.role)) {
    return {
      ok: false,
      response: buildAprendaMaisErrorResponse(403, 'Perfil sem acesso ao módulo Aprenda Mais.'),
    };
  }

  return { ok: true, user };
}
