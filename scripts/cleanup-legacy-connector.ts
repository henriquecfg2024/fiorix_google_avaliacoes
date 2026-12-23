/**
 * Higiene segura de registros placeholder legados na tabela "Connector".
 *
 * Uso:
 *   npx tsx scripts/cleanup-legacy-connector.ts --dry-run   (padrão)
 *   npx tsx scripts/cleanup-legacy-connector.ts --apply
 *
 * Regras invioláveis:
 * - Remove SOMENTE IDs explicitamente listados em LEGACY_CONNECTOR_PLACEHOLDER_IDS.
 * - Jamais remove conectores reais (ex.: conn_*).
 * - Exige enabled === false e 0 referências em TODAS as 6 tabelas com FK para "Connector".
 * - Nunca exibe secrets, hashes ou variáveis de ambiente.
 */

export const LEGACY_CONNECTOR_PLACEHOLDER_IDS = ['substituir_pelo_id_fornecido'] as const;

export interface LegacyConnectorFkCounts {
  ConnectorSyncBatch: number;
  ConnectorSourceStatus: number;
  ConnectorSyncStaging: number;
  ConnectorSyncRecord: number;
  DocumentSearchRequest: number;
  fiorix_connector_ha_nodes: number;
}

export interface LegacyConnectorCandidate {
  id: string;
  enabled: boolean;
  fkCounts: LegacyConnectorFkCounts;
}

export interface LegacyConnectorEligibilityResult {
  podeRemover: boolean;
  totalFks: number;
  motivo: string;
}

export function avaliarElegibilidadeRemocaoConectorLegado(
  input: LegacyConnectorCandidate,
): LegacyConnectorEligibilityResult {
  const fkValues = Object.values(input.fkCounts);
  const totalFks = fkValues.reduce((acc, n) => acc + (Number.isFinite(n) ? n : 0), 0);

  if (!(LEGACY_CONNECTOR_PLACEHOLDER_IDS as readonly string[]).includes(input.id)) {
    return {
      podeRemover: false,
      totalFks,
      motivo: `ID "${input.id}" não consta na allowlist de placeholders legados.`,
    };
  }

  if (input.enabled) {
    return {
      podeRemover: false,
      totalFks,
      motivo: `Conector "${input.id}" está habilitado (enabled=true); remoção bloqueada.`,
    };
  }

  if (totalFks > 0) {
    const tabelasComRef = Object.entries(input.fkCounts)
      .filter(([, count]) => count > 0)
      .map(([table, count]) => `${table}=${count}`)
      .join(', ');
    return {
      podeRemover: false,
      totalFks,
      motivo: `Conector "${input.id}" possui referências FK ativas (${tabelasComRef}).`,
    };
  }

  return {
    podeRemover: true,
    totalFks: 0,
    motivo: 'Placeholder legado desabilitado com 0 referências FK em todas as tabelas.',
  };
}

function isExecutedDirectly(): boolean {
  const entry = process.argv[1] ?? '';
  return /(^|[\\/])cleanup-legacy-connector\.(ts|js|mjs|cjs)$/.test(entry);
}

async function runCli(): Promise<void> {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const dryRun = !apply || args.includes('--dry-run');

  // Carregamento silencioso de .env.local/.env se dotenv estiver disponível
  try {
    const dotenv = await import('dotenv');
    dotenv.config({ path: '.env.local', override: false, quiet: true } as {
      path: string;
      override: boolean;
    });
    dotenv.config({ path: '.env', override: false, quiet: true } as {
      path: string;
      override: boolean;
    });
  } catch {
    // Segue com variáveis já presentes no ambiente
  }

  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();

  try {
    console.log(
      `[cleanup-legacy-connector] Modo: ${apply && !dryRun ? 'APPLY (escrita)' : 'DRY-RUN (somente leitura)'}`,
    );

    for (const placeholderId of LEGACY_CONNECTOR_PLACEHOLDER_IDS) {
      const rows = await prisma.$queryRawUnsafe<
        Array<{
          id: string;
          name: string;
          status: string;
          version: string | null;
          enabled: boolean;
          lastSeenAt: Date | null;
        }>
      >(
        `SELECT id, name, status, version, enabled, "lastSeenAt"
         FROM "Connector"
         WHERE id = $1
         LIMIT 1`,
        placeholderId,
      );

      if (rows.length === 0) {
        console.log(`[cleanup-legacy-connector] Placeholder "${placeholderId}" já não existe.`);
        continue;
      }

      const row = rows[0];
      const [batches, sourceStatuses, staging, syncRecords, docSearches, haNodes] =
        await Promise.all([
          prisma.$queryRawUnsafe<Array<{ c: number }>>(
            `SELECT COUNT(*)::int AS c FROM "ConnectorSyncBatch" WHERE "connectorId" = $1`,
            placeholderId,
          ),
          prisma.$queryRawUnsafe<Array<{ c: number }>>(
            `SELECT COUNT(*)::int AS c FROM "ConnectorSourceStatus" WHERE "connectorId" = $1`,
            placeholderId,
          ),
          prisma.$queryRawUnsafe<Array<{ c: number }>>(
            `SELECT COUNT(*)::int AS c FROM "ConnectorSyncStaging" WHERE "connectorId" = $1`,
            placeholderId,
          ),
          prisma.$queryRawUnsafe<Array<{ c: number }>>(
            `SELECT COUNT(*)::int AS c FROM "ConnectorSyncRecord" WHERE "connectorId" = $1`,
            placeholderId,
          ),
          prisma.$queryRawUnsafe<Array<{ c: number }>>(
            `SELECT COUNT(*)::int AS c FROM "DocumentSearchRequest" WHERE "connectorId" = $1`,
            placeholderId,
          ),
          prisma.$queryRawUnsafe<Array<{ c: number }>>(
            `SELECT COUNT(*)::int AS c FROM public.fiorix_connector_ha_nodes WHERE connector_id = $1`,
            placeholderId,
          ),
        ]);

      const fkCounts: LegacyConnectorFkCounts = {
        ConnectorSyncBatch: batches[0]?.c ?? 0,
        ConnectorSourceStatus: sourceStatuses[0]?.c ?? 0,
        ConnectorSyncStaging: staging[0]?.c ?? 0,
        ConnectorSyncRecord: syncRecords[0]?.c ?? 0,
        DocumentSearchRequest: docSearches[0]?.c ?? 0,
        fiorix_connector_ha_nodes: haNodes[0]?.c ?? 0,
      };

      const avaliacao = avaliarElegibilidadeRemocaoConectorLegado({
        id: row.id,
        enabled: Boolean(row.enabled),
        fkCounts,
      });

      console.log(
        '[cleanup-legacy-connector] Candidato:',
        JSON.stringify({
          id: row.id,
          name: row.name,
          status: row.status,
          version: row.version,
          enabled: row.enabled,
          lastSeenAt: row.lastSeenAt,
          fkCounts,
          avaliacao,
        }),
      );

      if (!avaliacao.podeRemover) {
        console.error(`[cleanup-legacy-connector] BLOQUEADO: ${avaliacao.motivo}`);
        process.exitCode = 1;
        return;
      }

      if (apply && !dryRun) {
        await prisma.$transaction(async (tx) => {
          const deleted = await tx.$executeRawUnsafe(
            `DELETE FROM "Connector" WHERE id = $1 AND enabled = false`,
            placeholderId,
          );
          console.log(
            `[cleanup-legacy-connector] Removido "${placeholderId}" (linhas afetadas: ${deleted}).`,
          );
        });
      }
    }

    const remaining = await prisma.$queryRawUnsafe<
      Array<{
        id: string;
        name: string;
        status: string;
        version: string | null;
        enabled: boolean;
        lastSeenAt: Date | null;
      }>
    >(
      `SELECT id, name, status, version, enabled, "lastSeenAt"
       FROM "Connector"
       ORDER BY "lastSeenAt" DESC NULLS LAST`,
    );
    console.log(
      '[cleanup-legacy-connector] Conectores restantes:',
      JSON.stringify(remaining, null, 2),
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (isExecutedDirectly()) {
  runCli().catch((err) => {
    console.error('[cleanup-legacy-connector] Erro:', err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
}
