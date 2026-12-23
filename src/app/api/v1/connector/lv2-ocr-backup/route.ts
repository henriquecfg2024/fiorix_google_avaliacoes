import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticateConnector } from '@/lib/connectorAuth';
import {
  lv2OcrManifestSchema,
  prepareLv2OcrBlockSignedUpload,
  readLv2OcrBackupManifest,
  writeLv2OcrBackupManifest,
} from '@/lib/qualificacao-registral/lv2-ocr-backup-storage';
import { invalidateStatusBackupLv2Cache } from '@/lib/qualificacao-registral/lv2-ocr-provider';

export const dynamic = 'force-dynamic';

const reply = (value: unknown, status = 200) =>
  NextResponse.json(value, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });

const requestSchema = z.discriminatedUnion('action', [
  z.object({
    connectorId: z.string().min(1).max(128),
    action: z.literal('get_manifest'),
  }),
  z.object({
    connectorId: z.string().min(1).max(128),
    action: z.literal('prepare_block_upload'),
    bloco: z.string().regex(/^\d{8}$/),
    sizeBytes: z.number().int().positive().max(32 * 1024 * 1024),
  }),
  z.object({
    connectorId: z.string().min(1).max(128),
    action: z.literal('commit_manifest'),
    manifest: lv2OcrManifestSchema,
  }),
]);

export async function POST(req: Request) {
  const secret = req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!secret) {
    return reply({ error: 'Não autorizado: secret ausente no header.' }, 401);
  }

  try {
    const raw = await req.text();
    if (raw.length > 2 * 1024 * 1024) {
      return reply({ error: 'Payload excede o limite de 2 MB.' }, 413);
    }
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return reply({ error: 'JSON inválido.' }, 400);
    }

    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return reply({ error: 'Requisição inválida.', details: parsed.error.issues }, 400);
    }

    const msg = parsed.data;
    const auth = await authenticateConnector(msg.connectorId, secret);
    if (!auth.success || !auth.connector || !auth.tenant) {
      return reply({ error: `Não autorizado: ${auth.error || 'falha de autenticação'}` }, 401);
    }

    const tenantId = auth.tenant.id;

    if (msg.action === 'get_manifest') {
      const manifest = await readLv2OcrBackupManifest(tenantId);
      return reply({ ok: true, manifest });
    }

    if (msg.action === 'prepare_block_upload') {
      const prepared = await prepareLv2OcrBlockSignedUpload(tenantId, msg.bloco, msg.sizeBytes);
      return reply({ ok: true, ...prepared });
    }

    const saved = await writeLv2OcrBackupManifest(tenantId, msg.manifest);
    invalidateStatusBackupLv2Cache(tenantId);
    return reply({ ok: true, manifest: saved });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erro interno no serviço de backup OCR LV2.';
    return reply({ error: message }, 503);
  }
}
