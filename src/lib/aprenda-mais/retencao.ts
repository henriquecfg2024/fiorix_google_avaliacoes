/**
 * Política de retenção e expurgo LGPD do Aprenda Mais (SPEC §3.7).
 *
 * - Ciências e vínculos com a agenda: 5 anos (alinhado a GOVERNANCA_5_ANOS);
 * - Simulações salvas e logs de sincronização: 12 meses.
 */
import { prisma } from '@/lib/prisma';

export const RETENTION_POLICY_DAYS = {
  cienciasEVinculosDias: 5 * 365, // 1825 dias (5 anos)
  simulacoesELogsDias: 365, // 12 meses
} as const;

export function computeRetentionCutoffs(now: Date = new Date()): {
  cincoAnosCutoff: Date;
  dozeMesesCutoff: Date;
} {
  const cincoAnosCutoff = new Date(
    now.getTime() - RETENTION_POLICY_DAYS.cienciasEVinculosDias * 86_400_000
  );
  const dozeMesesCutoff = new Date(
    now.getTime() - RETENTION_POLICY_DAYS.simulacoesELogsDias * 86_400_000
  );
  return { cincoAnosCutoff, dozeMesesCutoff };
}

export interface RetentionPreviewCounts {
  simulacoesExpiradas: number;
  cienciasExpiradas: number;
  vinculosExpirados: number;
  syncLogsExpirados: number;
  cutoffs: {
    cincoAnosIso: string;
    dozeMesesIso: string;
  };
}

export async function previewRetentionPurge(
  tenantId: string,
  now: Date = new Date()
): Promise<RetentionPreviewCounts> {
  const { cincoAnosCutoff, dozeMesesCutoff } = computeRetentionCutoffs(now);
  const [simulacoesExpiradas, cienciasExpiradas, vinculosExpirados, syncLogsExpirados] =
    await Promise.all([
      prisma.aprendaMaisSimulacao.count({
        where: { tenantId, criadoEm: { lt: dozeMesesCutoff } },
      }),
      prisma.aprendaMaisCiencia.count({
        where: { tenantId, dataCiencia: { lt: cincoAnosCutoff } },
      }),
      prisma.aprendaMaisAgendaVinculo.count({
        where: { tenantId, criadoEm: { lt: cincoAnosCutoff } },
      }),
      prisma.aprendaMaisSyncLog.count({
        where: { iniciadoEm: { lt: dozeMesesCutoff } },
      }),
    ]);

  return {
    simulacoesExpiradas,
    cienciasExpiradas,
    vinculosExpirados,
    syncLogsExpirados,
    cutoffs: {
      cincoAnosIso: cincoAnosCutoff.toISOString(),
      dozeMesesIso: dozeMesesCutoff.toISOString(),
    },
  };
}

export async function executeRetentionPurge(
  tenantId: string,
  includeGlobalLogs: boolean,
  now: Date = new Date()
): Promise<{
  simulacoesRemovidas: number;
  cienciasRemovidas: number;
  vinculosRemovidos: number;
  syncLogsRemovidos: number;
}> {
  const { cincoAnosCutoff, dozeMesesCutoff } = computeRetentionCutoffs(now);

  const [sim, cie, vin, sync] = await Promise.all([
    prisma.aprendaMaisSimulacao.deleteMany({
      where: { tenantId, criadoEm: { lt: dozeMesesCutoff } },
    }),
    prisma.aprendaMaisCiencia.deleteMany({
      where: { tenantId, dataCiencia: { lt: cincoAnosCutoff } },
    }),
    prisma.aprendaMaisAgendaVinculo.deleteMany({
      where: { tenantId, criadoEm: { lt: cincoAnosCutoff } },
    }),
    includeGlobalLogs
      ? prisma.aprendaMaisSyncLog.deleteMany({
          where: { iniciadoEm: { lt: dozeMesesCutoff } },
        })
      : Promise.resolve({ count: 0 }),
  ]);

  return {
    simulacoesRemovidas: sim.count,
    cienciasRemovidas: cie.count,
    vinculosRemovidos: vin.count,
    syncLogsRemovidos: sync.count,
  };
}
