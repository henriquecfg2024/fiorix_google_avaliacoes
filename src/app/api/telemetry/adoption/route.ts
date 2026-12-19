import { NextResponse } from 'next/server';
import { requireRole, requireTenant } from '@/lib/auth-helpers';
import { checkRateLimit } from '@/lib/security/rate-limit';
import {
  parseAdoptionPeriodDays,
  validateAdoptionEventKey,
} from '@/lib/telemetry/adoption';
import {
  getAdoptionSummary,
  recordAnonymousAdoptionEvent,
} from '@/lib/telemetry/adoption-store';

export const dynamic = 'force-dynamic';

function mapAuthErrorResponse(err: unknown): NextResponse {
  const msg = err instanceof Error ? err.message : '';
  if (msg.includes('Acesso negado')) {
    return NextResponse.json(
      { error: 'Acesso negado: restrito aos perfis MASTER e ADMIN.' },
      { status: 403 }
    );
  }
  return NextResponse.json(
    { error: 'Não autorizado: sessão inválida ou expirada.' },
    { status: 401 }
  );
}

export async function POST(request: Request) {
  let user;
  try {
    user = await requireTenant();
  } catch (err) {
    return mapAuthErrorResponse(err);
  }

  const rl = checkRateLimit(`adoption:${user.id}`, {
    windowMs: 60_000,
    max: 120,
  });
  if (!rl.ok) {
    return NextResponse.json({ ok: true, throttled: true }, { status: 202 });
  }

  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Corpo JSON inválido.' }, { status: 400 });
  }

  const rawEventKey =
    body && typeof body === 'object' && 'eventKey' in body
      ? (body as { eventKey?: unknown }).eventKey
      : undefined;

  const eventKey = validateAdoptionEventKey(rawEventKey);
  if (!eventKey) {
    return NextResponse.json(
      { error: 'Evento de telemetria inválido ou não permitido.' },
      { status: 400 }
    );
  }

  // Ignora propositalmente quaisquer campos extras do payload (zero PII).
  await recordAnonymousAdoptionEvent({
    tenantId: user.tenantId,
    eventKey,
    role: user.role,
  });

  return NextResponse.json({ ok: true }, { status: 202 });
}

export async function GET(request: Request) {
  let user;
  try {
    user = await requireRole('MASTER', 'ADMIN');
  } catch (err) {
    return mapAuthErrorResponse(err);
  }

  const url = new URL(request.url);
  const days = parseAdoptionPeriodDays(url.searchParams.get('days'));

  const summary = await getAdoptionSummary({
    tenantId: user.tenantId,
    days,
  });

  return NextResponse.json(
    { success: true, summary },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    }
  );
}
