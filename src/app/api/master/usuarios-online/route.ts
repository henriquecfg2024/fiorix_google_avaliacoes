import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth-helpers';
import { listOnlineUsersForMaster } from '@/lib/presence/presence-service';

export const dynamic = 'force-dynamic';

/**
 * Monitoramento em tempo real de usuários online e tempo conectado.
 * Acesso 100% restrito ao perfil MASTER.
 */
export async function GET() {
  try {
    const user = await requireRole('MASTER');
    const data = await listOnlineUsersForMaster(user.tenantId);

    return NextResponse.json(
      { ok: true, ...data },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error || '');
    if (
      msg.includes('Não autenticado') ||
      msg.includes('Sessão expirada') ||
      msg.includes('Conta desativada')
    ) {
      return NextResponse.json(
        { ok: false, error: 'Não autenticado.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    if (
      msg.includes('Acesso negado') ||
      msg.includes('Permissão insuficiente') ||
      msg.includes('Tenant não associado')
    ) {
      return NextResponse.json(
        { ok: false, error: 'Acesso exclusivo ao perfil MASTER.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } },
      );
    }
    console.error('[MASTER_USUARIOS_ONLINE]', msg);
    return NextResponse.json(
      { ok: false, error: 'Erro ao consultar usuários online.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
