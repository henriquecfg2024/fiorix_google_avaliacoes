import { NextRequest, NextResponse } from 'next/server';
import { isCronAuthorized } from '@/lib/agenda/permissions';
import { isAprendaMaisEnabledForRole } from '@/lib/aprenda-mais/feature-flags';
import { runNormativeRadarSync } from '@/lib/aprenda-mais/normativeRadar';
import { requireAuth } from '@/lib/auth-helpers';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function executeRadarSync(req: NextRequest) {
  if (!isAprendaMaisEnabledForRole('MASTER')) {
    return NextResponse.json({ error: 'Módulo Aprenda Mais desabilitado.' }, { status: 404 });
  }

  const hasCronToken = isCronAuthorized(req);
  if (!hasCronToken) {
    if (process.env.NODE_ENV === 'production') {
      return NextResponse.json({ error: 'Token CRON ausente ou inválido.' }, { status: 401 });
    }
    try {
      const user = await requireAuth();
      if (String(user.role).toUpperCase() !== 'MASTER') {
        return NextResponse.json(
          { error: 'Disparo manual restrito ao perfil MASTER.' },
          { status: 403 }
        );
      }
    } catch {
      return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 });
    }
  }

  const report = await runNormativeRadarSync({ dryRun: false });
  return NextResponse.json({ ok: true, report });
}

export async function GET(req: NextRequest) {
  return executeRadarSync(req);
}

export async function POST(req: NextRequest) {
  return executeRadarSync(req);
}
