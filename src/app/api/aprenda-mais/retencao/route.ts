import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import {
  buildAprendaMaisErrorResponse,
  handleAprendaMaisUnexpectedError,
  requireAprendaMaisSession,
} from '@/lib/aprenda-mais/http';
import {
  executeRetentionPurge,
  previewRetentionPurge,
  RETENTION_POLICY_DAYS,
} from '@/lib/aprenda-mais/retencao';
import { getRequestIp } from '@/lib/security/requestIp';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

const purgeRequestSchema = z.object({
  confirmPurge: z.boolean().default(false),
  includeGlobalLogs: z.boolean().default(false),
});

export async function GET() {
  try {
    const authRes = await requireAprendaMaisSession();
    if (!authRes.ok) return authRes.response;
    const { user } = authRes;

    if (String(user.role).toUpperCase() !== 'MASTER') {
      return buildAprendaMaisErrorResponse(
        403,
        'Somente o perfil MASTER pode consultar ou executar expurgo de retenção LGPD.'
      );
    }

    const preview = await previewRetentionPurge(user.tenantId);
    return NextResponse.json({
      success: true,
      policy: RETENTION_POLICY_DAYS,
      preview,
    });
  } catch (err) {
    return handleAprendaMaisUnexpectedError(err, 'GET /api/aprenda-mais/retencao');
  }
}

export async function POST(req: NextRequest) {
  try {
    const authRes = await requireAprendaMaisSession();
    if (!authRes.ok) return authRes.response;
    const { user } = authRes;

    if (String(user.role).toUpperCase() !== 'MASTER') {
      return buildAprendaMaisErrorResponse(
        403,
        'Somente o perfil MASTER pode executar expurgo de retenção LGPD.'
      );
    }

    const body: unknown = await req.json().catch(() => ({}));
    const parsed = purgeRequestSchema.safeParse(body);
    if (!parsed.success) {
      return buildAprendaMaisErrorResponse(400, 'Parâmetros inválidos para retenção LGPD.');
    }

    if (!parsed.data.confirmPurge) {
      const preview = await previewRetentionPurge(user.tenantId);
      return NextResponse.json({
        success: true,
        dryRun: true,
        policy: RETENTION_POLICY_DAYS,
        preview,
      });
    }

    const purged = await executeRetentionPurge(
      user.tenantId,
      parsed.data.includeGlobalLogs
    );

    await recordAuditLog({
      modulo: 'APRENDA_MAIS',
      acao: 'EXCLUSAO',
      registroDescricao: 'Expurgo automático de retenção LGPD (Aprenda Mais)',
      detalhes: purged,
      userOverride: user,
      ipOrigem: getRequestIp(req),
    });

    return NextResponse.json({
      success: true,
      dryRun: false,
      purged,
    });
  } catch (err) {
    return handleAprendaMaisUnexpectedError(err, 'POST /api/aprenda-mais/retencao');
  }
}
