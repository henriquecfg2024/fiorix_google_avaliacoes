import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth-helpers';
import {
  loadRecentCienciaReceiptsForUser,
  loadUnifiedPendenciasForUser,
} from '@/lib/pendencias/service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const user = await requireAuth();
    const [summary, receipts] = await Promise.all([
      loadUnifiedPendenciasForUser(user),
      loadRecentCienciaReceiptsForUser(user.tenantId, user.id),
    ]);

    return NextResponse.json(
      {
        success: true,
        ...summary,
        receipts,
      },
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
        { success: false, error: 'Não autenticado.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    console.error('API_PENDENCIAS_ERROR:', msg);
    return NextResponse.json(
      { success: false, error: 'Erro ao carregar central de pendências.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
