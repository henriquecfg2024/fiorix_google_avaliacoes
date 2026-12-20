import { NextResponse } from 'next/server';
import { getVapidPublicKey } from '@/lib/webpush';
import { requireAuth } from '@/lib/auth-helpers';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireAuth();
    const publicKey = getVapidPublicKey();
    return NextResponse.json({ publicKey });
  } catch (error: unknown) {
    return NextResponse.json(
      { error: (error instanceof Error ? (error instanceof Error ? error.message : String(error)) : undefined) || 'Não autorizado' },
      { status: 401 }
    );
  }
}
