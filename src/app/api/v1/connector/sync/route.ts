import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { authenticateConnector } from '@/lib/connectorAuth';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { unpackLiveRecords } from '@/lib/connector/unpack-live';
import { evaluateConnectorSyncPermission } from '@/lib/connector/ha-manager';
import { isConnectorVerboseLogEnabled } from '@/lib/connector/verbose-log';

// Rate limiting em memória para evitar pressão adicional no banco.
// Cada connector_id é limitado a MAX_REQUESTS_PER_WINDOW por janela temporal.
const RATE_LIMIT_WINDOW_MS = 60_000; // 60 segundos
const MAX_REQUESTS_PER_WINDOW = 60;
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

let lastStagingPruneMs = 0;
const STAGING_PRUNE_INTERVAL_MS = 30 * 60_000;

function checkConnectorRateLimit(connectorId: string): { allowed: boolean; remaining: number } {
  const now = Date.now();
  const entry = rateLimitMap.get(connectorId);

  if (!entry || now >= entry.resetAt) {
    rateLimitMap.set(connectorId, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, remaining: MAX_REQUESTS_PER_WINDOW - 1 };
  }

  if (entry.count >= MAX_REQUESTS_PER_WINDOW) {
    return { allowed: false, remaining: 0 };
  }

  entry.count++;
  return { allowed: true, remaining: MAX_REQUESTS_PER_WINDOW - entry.count };
}

const syncPayloadSchema = z.object({
  // Legacy clients may send this field, but it never selects the tenant.
  tenant_id: z.string().optional(),
  connector_id: z.string(),
  source: z.enum([
    'bi',
    'produtividade',
    'metas',
    'tarefas',
    'retornos',
    'impressoes',
    'safras',
    'colaboradores_rh',
    'cartorio_virtual_certidoes',
    'reurb_regularizacoes',
  ]),
  batch_id: z.string(),
  generated_at: z.string().datetime(),
  records: z.array(z.object({}).passthrough()).max(10000, 'Máximo de 10.000 registros por chunk'),
  chunk_index: z.number().int().nonnegative().optional().default(0),
  chunk_count: z.number().int().positive().optional().default(1),
  sync_mode: z.enum(['full', 'incremental', 'reconciliation']).optional().default('full'),
}).superRefine(({ chunk_index, chunk_count }, ctx) => {
  if (chunk_index >= chunk_count) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid chunk range', path: ['chunk_index'] });
  }
}).superRefine(({ sync_mode, records }, ctx) => {
  if (sync_mode !== 'full' && records.some((record) => typeof record !== 'object' || record === null || typeof record.record_key !== 'string' || record.record_key.length === 0)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Incremental records require record_key', path: ['records'] });
  }
});

export async function POST(req: Request) {
  try {
    const authHeader = req.headers.get('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      console.warn('CONNECTOR_AUTH_FAILURE: Missing or invalid Authorization header');
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const secret = authHeader.replace('Bearer ', '').trim();

    // Parse the body first to get connector_id for rate limiting
    let body;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
    }

    // Validate schema
    const parsed = syncPayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid payload schema', details: parsed.error.issues }, { status: 400 });
    }

    const { tenant_id, connector_id, source, batch_id, generated_at, records, chunk_index, chunk_count, sync_mode } = parsed.data;

    // Rate limit por connector_id (in-memory, sem pressão no banco)
    const rateCheck = checkConnectorRateLimit(connector_id);
    if (!rateCheck.allowed) {
      console.warn(`CONNECTOR_RATE_LIMIT: Connector ${connector_id} exceeded ${MAX_REQUESTS_PER_WINDOW} req/${RATE_LIMIT_WINDOW_MS / 1000}s`);
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    // Authenticate connector
    const authResult = await authenticateConnector(connector_id, secret);
    if (!authResult.success || !authResult.connector || !authResult.tenant) {
      console.warn(`CONNECTOR_AUTH_FAILURE: ${authResult.error} for connector ${connector_id}`);
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const authenticatedTenantId = authResult.connector.tenantId;
    if (!authenticatedTenantId) {
      console.warn(`CONNECTOR_AUTH_FAILURE: Connector ${connector_id} has no tenant`);
      return NextResponse.json({ error: 'Connector tenant is not configured' }, { status: 401 });
    }

    // A legacy tenant_id is only an assertion: the authenticated Connector
    // always determines the effective tenant.
    if (tenant_id !== undefined && tenant_id !== authenticatedTenantId) {
      console.warn(`CONNECTOR_AUTH_FAILURE: Tenant mismatch for connector ${connector_id}. Expected ${authResult.connector.tenantId}, got ${tenant_id}`);
      return NextResponse.json({ error: 'Tenant mismatch' }, { status: 403 });
    }

    const tenantId = authenticatedTenantId;

    const syncGate = await evaluateConnectorSyncPermission(tenantId, connector_id);
    if (!syncGate.allowed) {
      if (isConnectorVerboseLogEnabled()) {
        console.info(`SYNC_PAUSED_GATE: Tenant ${tenantId}, Connector ${connector_id} blocked (${syncGate.operationalState})`);
      }
      return NextResponse.json(
        {
          error: syncGate.reason || 'Connector paused by operator',
          operationalState: syncGate.operationalState,
        },
        { status: 423 },
      );
    }

    if (isConnectorVerboseLogEnabled()) {
      console.info(`SYNC_RECEIVED: Tenant ${tenantId}, Connector ${connector_id}, Source ${source}, Batch ${batch_id}`);
    }

    // Resolve batch metadata before opening a transaction. In Neon transaction
    // pooling, keeping JSON persistence and authentication inside an interactive
    // transaction can monopolize the available database connections.
    const startTime = Date.now();
    let batch = await prisma.connectorSyncBatch.findUnique({
      where: {
        tenantId_connectorId_source_batchId: {
          tenantId,
          connectorId: connector_id,
          source,
          batchId: batch_id,
        }
      }
    });

    if (!batch) {
      try {
        batch = await prisma.connectorSyncBatch.create({
          data: {
            tenantId,
            connectorId: connector_id,
            source,
            batchId: batch_id,
            generatedAt: new Date(generated_at),
            status: 'receiving',
            recordsReceived: 0,
            recordsInserted: 0,
            recordsUpdated: 0,
            chunkCount: chunk_count,
            chunksReceived: 0,
            syncMode: sync_mode,
          }
        });
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
        batch = await prisma.connectorSyncBatch.findUnique({
          where: {
            tenantId_connectorId_source_batchId: {
              tenantId,
              connectorId: connector_id,
              source,
              batchId: batch_id,
            }
          }
        });
      }
    }

    if (!batch) throw new Error('BATCH_NOT_AVAILABLE');
    if (batch.chunkCount !== chunk_count) throw new Error('CHUNK_COUNT_MISMATCH');
    if (batch.syncMode !== sync_mode) throw new Error('SYNC_MODE_MISMATCH');

    // Pre-check idempotency before running live unpack so duplicate retries never re-run heavy writes.
    const preExistingChunk = await prisma.connectorSyncStaging.findUnique({
      where: {
        tenantId_connectorId_source_batchId_chunkIndex: {
          tenantId,
          connectorId: connector_id,
          source,
          batchId: batch_id,
          chunkIndex: chunk_index,
        },
      },
    });

    if (preExistingChunk) {
      if (isConnectorVerboseLogEnabled()) {
        console.info(`SYNC_DUPLICATE: Chunk ${chunk_index} of batch ${batch_id} already processed`);
      }
      return NextResponse.json({
        success: true,
        alreadyProcessed: true,
        batch_id,
        chunk_index,
        chunk_count,
        recordsReceived: batch.recordsReceived,
        status: batch.status,
      });
    }

    // This upsert is idempotent and intentionally runs outside the interactive
    // transaction. A retry can safely execute it again without holding a pool
    // connection while the remaining bookkeeping is performed.
    if (sync_mode !== 'full' && records.length > 0) {
      try {
        const recordsJson = JSON.stringify(records);
        await prisma.$executeRaw(Prisma.sql`
          WITH batch_items AS (
            SELECT
              ${tenantId}::text AS "tenantId",
              ${connector_id}::text AS "connectorId",
              ${source}::text AS "source",
              (item->>'record_key')::text AS "recordKey",
              item AS "record",
              ${sync_mode}::text AS "syncMode",
              ord
            FROM jsonb_array_elements(${recordsJson}::jsonb) WITH ORDINALITY AS t(item, ord)
            WHERE item->>'record_key' IS NOT NULL AND item->>'record_key' <> ''
          ),
          deduped AS (
            SELECT DISTINCT ON ("recordKey")
              "tenantId", "connectorId", "source", "recordKey", "record", "syncMode"
            FROM batch_items
            ORDER BY "recordKey", ord DESC
          )
          INSERT INTO "ConnectorSyncRecord" (
            "tenantId", "connectorId", "source", "recordKey", "record", "syncMode", "createdAt", "updatedAt"
          )
          SELECT
            "tenantId", "connectorId", "source", "recordKey", "record", "syncMode", NOW(), NOW()
          FROM deduped
          ON CONFLICT ("tenantId", "connectorId", "source", "recordKey")
          DO UPDATE SET
            "record" = EXCLUDED."record",
            "syncMode" = EXCLUDED."syncMode",
            "updatedAt" = NOW()
        `);
      } catch (recErr) {
        console.warn('CONNECTOR_SYNC_RECORD_UPSERT_WARN:', recErr);
      }
    }

    // Descarrega registros em tempo real diretamente para as tabelas operacionais ANTES de confirmar o chunk.
    // Se falhar (CRIT-09), retorna HTTP 500 sem gravar staging, permitindo retry idempotente pelo conector.
    let unpackStats = { inserted: 0, updated: 0, unchanged: 0 };
    try {
      unpackStats = await unpackLiveRecords({ tenantId, source, records });
    } catch (err) {
      console.error('LIVE_UNPACK_ERROR:', err);
      const errMsg = err instanceof Error ? (err instanceof Error ? err.message : String(err)).slice(0, 500) : 'LIVE_UNPACK_ERROR';
      await prisma.connectorSyncBatch
        .update({
          where: { id: batch.id },
          data: { status: 'failed', errorMessage: errMsg },
        })
        .catch(() => {});
      await prisma.connectorSourceStatus
        .upsert({
          where: {
            tenantId_connectorId_source: {
              tenantId,
              connectorId: connector_id,
              source,
            },
          },
          update: { status: 'degraded', lastError: errMsg, lastSyncAt: new Date() },
          create: {
            tenantId,
            connectorId: connector_id,
            source,
            status: 'degraded',
            lastError: errMsg,
            lastSyncAt: new Date(),
          },
        })
        .catch(() => {});
      throw err;
    }

    // Only the idempotency marker and counters need atomicity. Keeping this
    // transaction small prevents one import from blocking every other request.
    const result = await prisma.$transaction(async (tx) => {
      const existingChunk = await tx.connectorSyncStaging.findUnique({
        where: {
          tenantId_connectorId_source_batchId_chunkIndex: {
            tenantId,
            connectorId: connector_id,
            source,
            batchId: batch_id,
            chunkIndex: chunk_index,
          }
        }
      });

      if (existingChunk) {
        return { alreadyProcessed: true, batch };
      }

      await tx.connectorSyncStaging.create({
        data: {
          tenantId,
          connectorId: connector_id,
          source,
          batchId: batch_id,
          // Unpack final e ConnectorSyncRecord já foram concluídos acima;
          // mantemos [] no marcador de idempotência para evitar duplicação massiva em JSONB.
          records: [],
          chunkIndex: chunk_index,
          chunkCount: chunk_count,
          syncMode: sync_mode,
        }
      });

      const completed = (batch.chunksReceived + 1) >= chunk_count;
      const status = completed ? 'completed' : 'partial';
      const finalizedBatch = await tx.connectorSyncBatch.update({
        where: { id: batch.id },
        data: {
          chunksReceived: { increment: 1 },
          recordsReceived: { increment: records.length },
          recordsInserted: { increment: unpackStats.inserted },
          recordsUpdated: { increment: unpackStats.updated },
          errorMessage: null,
          status,
          processedAt: completed ? new Date() : null,
          durationMs: completed ? Date.now() - startTime : null,
        }
      });

      return { alreadyProcessed: false, batch: finalizedBatch };
    }, { timeout: 10000, maxWait: 10000 });

    if (result.alreadyProcessed) {
      if (isConnectorVerboseLogEnabled()) {
        console.info(`SYNC_DUPLICATE: Chunk ${chunk_index} of batch ${batch_id} already processed`);
      }
      return NextResponse.json({
        success: true,
        alreadyProcessed: true,
        batch_id,
        chunk_index,
        chunk_count,
        recordsReceived: result.batch.recordsReceived,
        status: result.batch.status,
      });
    }

    const now = new Date();
    const completed = result.batch.status === 'completed';
    try {
      await prisma.connector.update({
        where: { id: connector_id },
        data: { lastSeenAt: now }
      });
    } catch (error) {
      console.warn('SYNC_METADATA_WARNING: lastSeenAt update failed', error);
    }
    try {
      await prisma.connectorSourceStatus.upsert({
        where: {
          tenantId_connectorId_source: {
            tenantId,
            connectorId: connector_id,
            source,
          }
        },
        update: {
          lastSyncAt: now,
          lastSuccessAt: completed ? now : undefined,
          recordsLastSync: result.batch.recordsReceived,
          status: completed ? 'healthy' : 'partial',
          lastError: null,
        },
        create: {
          tenantId,
          connectorId: connector_id,
          source,
          lastSyncAt: now,
          lastSuccessAt: completed ? now : null,
          recordsLastSync: result.batch.recordsReceived,
          status: completed ? 'healthy' : 'partial',
        }
      });
    } catch (error) {
      console.warn('SYNC_METADATA_WARNING: source status update failed', error);
    }

    if (completed && !process.env.VITEST && process.env.NODE_ENV !== 'test') {
      const nowMs = Date.now();
      if (
        nowMs - lastStagingPruneMs >= STAGING_PRUNE_INTERVAL_MS &&
        typeof prisma.$executeRawUnsafe === 'function'
      ) {
        lastStagingPruneMs = nowMs;
        void prisma
          .$executeRawUnsafe(
            `
            DELETE FROM public."ConnectorSyncStaging"
            WHERE id IN (
              SELECT s.id
              FROM public."ConnectorSyncStaging" s
              INNER JOIN public."ConnectorSyncBatch" b
                ON b."tenantId" = s."tenantId"
               AND b."connectorId" = s."connectorId"
               AND b.source = s.source
               AND b."batchId" = s."batchId"
              WHERE b.status = 'completed'
                AND s."createdAt" < NOW() - INTERVAL '7 days'
              LIMIT 2000
            );
          `,
          )
          .catch(() => {});
      }
    }

    if (isConnectorVerboseLogEnabled()) {
      console.info(`SYNC_SUCCESS: Batch ${batch_id} processed successfully`);
    }

    return NextResponse.json({
      success: true,
      alreadyProcessed: false,
      batch_id,
      chunk_index,
      chunk_count,
      recordsReceived: result.batch.recordsReceived,
      recordsInserted: result.batch.recordsInserted,
      recordsUpdated: result.batch.recordsUpdated,
      status: result.batch.status,
    });

  } catch (error) {
    console.error('SYNC_ERROR: Unexpected error processing sync', error);
    // Don't leak stack traces
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
