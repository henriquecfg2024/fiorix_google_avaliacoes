import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import { canWriteRadar } from '@/lib/aprenda-mais/access';
import {
  buildAprendaMaisErrorResponse,
  handleAprendaMaisUnexpectedError,
  requireAprendaMaisSession,
} from '@/lib/aprenda-mais/http';
import { listRecentSyncLogs, pruneSupersededErrorSyncLogs } from '@/lib/aprenda-mais/normas';
import { runNormativeRadarSync } from '@/lib/aprenda-mais/normativeRadar';
import { getRequestIp } from '@/lib/security/requestIp';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET() {
  try {
    const authRes = await requireAprendaMaisSession();
    if (!authRes.ok) return authRes.response;

    const logs = await listRecentSyncLogs(15);
    return NextResponse.json({ success: true, logs });
  } catch (err) {
    return handleAprendaMaisUnexpectedError(err, 'GET /api/aprenda-mais/sync');
  }
}

export async function POST(req: NextRequest) {
  try {
    const authRes = await requireAprendaMaisSession();
    if (!authRes.ok) return authRes.response;
    const { user } = authRes;

    if (!canWriteRadar(user.role)) {
      return buildAprendaMaisErrorResponse(
        403,
        'Somente o perfil MASTER pode acionar a sincronização manual do Radar Normativo.'
      );
    }

    const report = await runNormativeRadarSync({ dryRun: false });

    await recordAuditLog({
      modulo: 'APRENDA_MAIS',
      acao: 'ALTERACAO',
      registroId: report.syncLogId ?? null,
      registroDescricao: 'Sincronização manual do Radar Normativo',
      detalhes: {
        novas: report.novas,
        alteradas: report.alteradas,
        inalteradas: report.inalteradas,
        bloqueadas: report.bloqueadas,
        erros: report.erros,
        totalDispositivos: report.totalDispositivos,
      },
      userOverride: user,
      ipOrigem: getRequestIp(req),
    });

    return NextResponse.json({ success: true, report });
  } catch (err) {
    return handleAprendaMaisUnexpectedError(err, 'POST /api/aprenda-mais/sync');
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const authRes = await requireAprendaMaisSession();
    if (!authRes.ok) return authRes.response;
    const { user } = authRes;

    if (!canWriteRadar(user.role)) {
      return buildAprendaMaisErrorResponse(
        403,
        'Somente o perfil MASTER pode limpar logs antigos de erro do Radar Normativo.'
      );
    }

    const result = await pruneSupersededErrorSyncLogs();
    if (!result.ok) {
      return buildAprendaMaisErrorResponse(400, result.reason);
    }

    await recordAuditLog({
      modulo: 'APRENDA_MAIS',
      acao: 'EXCLUSAO',
      registroId: null,
      registroDescricao: 'Limpeza de logs históricos de erro já resolvidos do Radar Normativo',
      detalhes: {
        removedCount: result.removedCount,
        latestHealthyAt: result.latestHealthyAt,
      },
      userOverride: user,
      ipOrigem: getRequestIp(req),
    });

    return NextResponse.json({
      success: true,
      removedCount: result.removedCount,
      latestHealthyAt: result.latestHealthyAt,
    });
  } catch (err) {
    return handleAprendaMaisUnexpectedError(err, 'DELETE /api/aprenda-mais/sync');
  }
}
