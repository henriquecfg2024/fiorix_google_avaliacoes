import { NextRequest, NextResponse } from 'next/server';
import { requireTenant } from '@/lib/auth-helpers';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { recordUserPresenceHeartbeat } from '@/lib/presence/presence-service';
import { sanitizePresencePath } from '@/lib/presence/formatters';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const user = await requireTenant();

    const rl = checkRateLimit(`presence-heartbeat:${user.id}`, {
      windowMs: 60_000,
      max: 30,
    });
    if (!rl.ok) {
      return NextResponse.json(
        { ok: true, throttled: true },
        { status: 200, headers: { 'Cache-Control': 'no-store' } },
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      currentPath?: unknown;
      offline?: unknown;
    };

    const offline = body?.offline === true;
    const currentPath =
      typeof body?.currentPath === 'string' ? sanitizePresencePath(body.currentPath) : null;

    await recordUserPresenceHeartbeat({
      userId: user.id,
      tenantId: user.tenantId,
      currentPath,
      offline,
    });

    return NextResponse.json(
      { ok: true },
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
    console.error('[PRESENCE_HEARTBEAT]', msg);
    return NextResponse.json(
      { ok: false, error: 'Falha ao atualizar presença.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
