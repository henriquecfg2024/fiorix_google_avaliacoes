import { NextRequest, NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth-helpers';
import { getOperationsHealth, sanitizeDatabaseError } from '@/lib/health/operations-service';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await requireRole('MASTER', 'ADMIN');
    const forceFresh = req.nextUrl.searchParams.get('refresh') === 'true';
    const health = await getOperationsHealth(user.tenantId, forceFresh);

    return NextResponse.json(health, {
      headers: {
        'Cache-Control': 'private, no-store, no-cache, must-revalidate',
      },
    });
  } catch (error: unknown) {
    if ((error instanceof Error ? error.message : String(error))?.includes('Acesso negado') || (error instanceof Error ? error.message : String(error))?.includes('Não autorizado') || (error instanceof Error ? error.message : String(error))?.includes('Sessão')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }

    const sanitized = sanitizeDatabaseError(error);
    return NextResponse.json({ error: sanitized.message, code: sanitized.code }, { status: 500 });
  }
}
