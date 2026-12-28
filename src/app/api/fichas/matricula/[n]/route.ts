import { NextResponse } from 'next/server';
import { requireTenant } from '@/lib/auth-helpers';
import { isRouteAllowedForUser } from '@/lib/nav-permissions/service';
import { loadMatriculaFicha, parseMatriculaNumber } from '@/lib/fichas/matricula-service';
import { checkRateLimit } from '@/lib/security/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: { n: string } }
) {
  try {
    const user = await requireTenant();
    const matriculaNum = parseMatriculaNumber(params.n);
    if (!matriculaNum) {
      return NextResponse.json(
        { error: 'Número de matrícula inválido.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (!(await isRouteAllowedForUser(`/matricula/${matriculaNum}`, user))) {
      return NextResponse.json(
        { error: 'Acesso negado à Ficha da Matrícula.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const rl = checkRateLimit(`ficha-matricula:${user.tenantId}:${user.id}`, {
      windowMs: 60_000,
      max: 120,
    });
    if (!rl.ok) {
      const retryAfterSec = Math.max(1, Math.ceil((rl.retryAfterMs ?? 60_000) / 1000));
      return NextResponse.json(
        { error: 'Limite temporário de consultas de matrículas atingido. Aguarde alguns segundos e tente novamente.' },
        {
          status: 429,
          headers: {
            'Cache-Control': 'no-store',
            'Retry-After': String(retryAfterSec),
          },
        }
      );
    }

    const data = await loadMatriculaFicha(user.tenantId, matriculaNum);
    return NextResponse.json(
      { success: true, data },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error || '');
    if (
      msg.includes('Não autenticado') ||
      msg.includes('Sessão expirada') ||
      msg.includes('Conta desativada')
    ) {
      return NextResponse.json(
        { error: 'Acesso não autorizado.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    if (msg.includes('Acesso negado') || msg.includes('Tenant não associado')) {
      return NextResponse.json(
        { error: 'Acesso negado.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    console.error('API_FICHA_MATRICULA_ERROR:', msg);
    return NextResponse.json(
      { error: 'Erro ao consultar a Ficha da Matrícula.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
