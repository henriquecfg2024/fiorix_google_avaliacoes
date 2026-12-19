import { NextResponse } from 'next/server';
import { requireTenant } from '@/lib/auth-helpers';
import { isRouteAllowedForUser } from '@/lib/nav-permissions/service';
import { loadProtocoloFicha, parseProtocoloNumber } from '@/lib/fichas/protocolo-service';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: { n: string } }
) {
  try {
    const user = await requireTenant();
    const protocoloNum = parseProtocoloNumber(params.n);
    if (!protocoloNum) {
      return NextResponse.json(
        { error: 'Número de protocolo inválido.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (!(await isRouteAllowedForUser(`/protocolo/${protocoloNum}`, user))) {
      return NextResponse.json(
        { error: 'Acesso negado à Ficha do Protocolo.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const data = await loadProtocoloFicha(user.tenantId, protocoloNum);
    if (!data.found) {
      return NextResponse.json(
        { error: 'Protocolo não localizado.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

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
    console.error('API_FICHA_PROTOCOLO_ERROR:', msg);
    return NextResponse.json(
      { error: 'Erro ao consultar a Ficha do Protocolo.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
