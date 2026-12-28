import zlib from 'node:zlib';
import { z } from 'zod';
import { getSupabaseAdmin } from '@/lib/supabase';

export const LV2_OCR_BACKUP_BUCKET =
  process.env.SUPABASE_LV2_OCR_BACKUP_BUCKET?.trim() || 'fiorix-lv2-ocr-backup';

export const LV2_OCR_MAX_BLOCK_BYTES = 32 * 1024 * 1024; // 32 MB
export const LV2_BLOCK_SIZE = 1000;

const BUCKET_CHECK_CACHE_MS = 10 * 60 * 1000;
const MANIFEST_CACHE_TTL_MS = 10 * 60 * 1000;
const BLOCK_CACHE_TTL_MS = 15 * 60 * 1000;
const BLOCK_CACHE_MAX_ENTRIES = 12;

const TENANT_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const BLOCO_NAME_REGEX = /^\d{8}$/;

export interface Lv2OcrBackupPaginaV1 {
  pagina: number;
  texto: string;
}

export interface Lv2OcrBackupTitularV1 {
  nome: string | null;
  documento: string | null;
  tipoDocumento: string | null;
  percentual: string | null;
}

export interface Lv2OcrBackupIndisponibilidadeV1 {
  tipo: string | null;
  categoria: string | null;
  nomeTitular: string | null;
  descricao: string | null;
  atoReferencia: string | null;
  ativa: boolean;
}

export interface Lv2OcrBackupFiliacaoV1 {
  tipo: string | null;
  origem: string | null;
  matriculaVinculoNumero: string | null;
  ehMatricula: boolean;
  descricao: string | null;
}

/**
 * Contrato canônico v1 compartilhado entre Supabase Storage (Opção 1)
 * e a futura tabela Postgres FTS `fiorix_ia.ia_lv2_matricula_ocr` (Opção 2).
 */
export interface Lv2OcrBackupRecordV1 {
  v: 1;
  numeroMatricula: number;
  qtdPaginas: number;
  updatedAt: string | null;
  sha256: string;
  textoCompleto: string;
  paginas: Lv2OcrBackupPaginaV1[];
  titulares: Lv2OcrBackupTitularV1[];
  indisponibilidades: Lv2OcrBackupIndisponibilidadeV1[];
  filiacoes: Lv2OcrBackupFiliacaoV1[];
}

export const lv2OcrBlocoMetaSchema = z.object({
  count: z.number().int().min(0).max(1000),
  paginas: z.number().int().min(0).max(100_000),
  bytesRaw: z.number().int().min(0),
  bytesGzip: z.number().int().min(0).max(LV2_OCR_MAX_BLOCK_BYTES),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  updatedAt: z.string().min(10).max(64),
});

export const lv2OcrManifestSchema = z.object({
  schemaVersion: z.literal(1),
  updatedAt: z.string().min(10).max(64),
  lastFullScanAt: z.string().max(64).nullable(),
  lastIncrementalAt: z.string().max(64).nullable(),
  totalMatriculas: z.number().int().min(0),
  totalPaginas: z.number().int().min(0),
  totalBytesRaw: z.number().int().min(0),
  totalBytesGzip: z.number().int().min(0),
  blocos: z.record(z.string().regex(BLOCO_NAME_REGEX), lv2OcrBlocoMetaSchema),
});

export type Lv2OcrBackupManifestV1 = z.infer<typeof lv2OcrManifestSchema>;

export function computeLv2BlockName(numeroMatricula: number): string {
  const n = Math.trunc(Number(numeroMatricula));
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error('Número de matrícula inválido para bloco LV2.');
  }
  return String(Math.floor(n / LV2_BLOCK_SIZE) * LV2_BLOCK_SIZE).padStart(8, '0');
}

export function computeLv2BlockStoragePath(tenantId: string, bloco: string): string {
  const t = tenantId.trim();
  const b = bloco.trim();
  if (!TENANT_ID_REGEX.test(t)) throw new Error('tenantId inválido para backup OCR LV2.');
  if (!BLOCO_NAME_REGEX.test(b)) throw new Error('Nome de bloco LV2 inválido (esperado 8 dígitos).');
  return `${t}/v1/blocos/${b}.jsonl.gz`;
}

export function computeLv2ManifestStoragePath(tenantId: string): string {
  const t = tenantId.trim();
  if (!TENANT_ID_REGEX.test(t)) throw new Error('tenantId inválido para manifesto OCR LV2.');
  return `${t}/v1/manifest.json`;
}

export function parseLv2OcrBlockGzip(
  bufferGzip: Buffer,
): Map<number, Lv2OcrBackupRecordV1> {
  const map = new Map<number, Lv2OcrBackupRecordV1>();
  if (!bufferGzip || bufferGzip.length === 0) return map;

  const raw = zlib.gunzipSync(bufferGzip).toString('utf8');
  if (!raw.trim()) return map;

  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as Lv2OcrBackupRecordV1;
      const num = Math.trunc(Number(parsed?.numeroMatricula));
      if (parsed?.v === 1 && Number.isFinite(num) && num > 0) {
        map.set(num, parsed);
      }
    } catch {
      // Ignora linha corrompida individual sem perder o resto do bloco
    }
  }
  return map;
}

let bucketVerifiedAt = 0;
let bucketEnsureInFlight: Promise<void> | null = null;

interface CachedBlockEntry {
  expiresAt: number;
  records: Map<number, Lv2OcrBackupRecordV1>;
}

interface CachedManifestEntry {
  expiresAt: number;
  manifest: Lv2OcrBackupManifestV1 | null;
}

const blockCache = new Map<string, CachedBlockEntry>();
const manifestCache = new Map<string, CachedManifestEntry>();

export function __resetLv2OcrBackupStorageCacheForTests(): void {
  bucketVerifiedAt = 0;
  bucketEnsureInFlight = null;
  blockCache.clear();
  manifestCache.clear();
}

export async function ensureLv2OcrBackupBucketExists(): Promise<void> {
  const now = Date.now();
  if (bucketVerifiedAt > 0 && now - bucketVerifiedAt < BUCKET_CHECK_CACHE_MS) {
    return;
  }
  if (bucketEnsureInFlight) {
    return bucketEnsureInFlight;
  }

  bucketEnsureInFlight = (async () => {
    const admin = getSupabaseAdmin();
    const { data: existing, error: getErr } = await admin.storage.getBucket(LV2_OCR_BACKUP_BUCKET);

    if (existing && !getErr) {
      if (existing.public) {
        await admin.storage.updateBucket(LV2_OCR_BACKUP_BUCKET, {
          public: false,
          fileSizeLimit: LV2_OCR_MAX_BLOCK_BYTES,
        });
      }
      bucketVerifiedAt = Date.now();
      return;
    }

    const { error: createErr } = await admin.storage.createBucket(LV2_OCR_BACKUP_BUCKET, {
      public: false,
      fileSizeLimit: LV2_OCR_MAX_BLOCK_BYTES,
    });
    if (createErr) {
      const msg = (createErr.message || '').toLowerCase();
      if (!msg.includes('already exists') && !msg.includes('duplicate')) {
        throw new Error(`Falha ao garantir bucket privado ${LV2_OCR_BACKUP_BUCKET}: ${createErr.message}`);
      }
    }
    bucketVerifiedAt = Date.now();
  })().finally(() => {
    bucketEnsureInFlight = null;
  });

  return bucketEnsureInFlight;
}

export async function readLv2OcrBackupManifest(
  tenantId: string,
  options?: { bypassCache?: boolean },
): Promise<Lv2OcrBackupManifestV1 | null> {
  const key = tenantId.trim();
  if (!options?.bypassCache) {
    const cached = manifestCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.manifest;
    }
  }

  const path = computeLv2ManifestStoragePath(tenantId);
  try {
    const admin = getSupabaseAdmin();
    const { data, error } = await admin.storage.from(LV2_OCR_BACKUP_BUCKET).download(path);
    if (error || !data) {
      manifestCache.set(key, {
        expiresAt: Date.now() + MANIFEST_CACHE_TTL_MS,
        manifest: null,
      });
      return null;
    }

    const text = await data.text();
    const parsed = lv2OcrManifestSchema.safeParse(JSON.parse(text));
    const manifest = parsed.success ? parsed.data : null;
    manifestCache.set(key, {
      expiresAt: Date.now() + MANIFEST_CACHE_TTL_MS,
      manifest,
    });
    return manifest;
  } catch {
    return null;
  }
}

export async function writeLv2OcrBackupManifest(
  tenantId: string,
  manifest: Lv2OcrBackupManifestV1,
): Promise<Lv2OcrBackupManifestV1> {
  const validated = lv2OcrManifestSchema.parse(manifest);
  const path = computeLv2ManifestStoragePath(tenantId);
  await ensureLv2OcrBackupBucketExists();
  const admin = getSupabaseAdmin();
  const body = Buffer.from(JSON.stringify(validated), 'utf8');
  const { error } = await admin.storage.from(LV2_OCR_BACKUP_BUCKET).upload(path, body, {
    contentType: 'application/json',
    upsert: true,
    cacheControl: '60',
  });
  if (error) {
    throw new Error(`Falha ao gravar manifesto de backup OCR LV2: ${error.message}`);
  }
  manifestCache.set(tenantId.trim(), {
    expiresAt: Date.now() + MANIFEST_CACHE_TTL_MS,
    manifest: validated,
  });
  return validated;
}

export async function prepareLv2OcrBlockSignedUpload(
  tenantId: string,
  bloco: string,
  sizeBytes: number,
): Promise<{ storagePath: string; signedUploadUrl: string; token: string | null }> {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > LV2_OCR_MAX_BLOCK_BYTES) {
    throw new Error(`Tamanho do bloco LV2 fora da faixa permitida (${sizeBytes} bytes).`);
  }
  const storagePath = computeLv2BlockStoragePath(tenantId, bloco);
  await ensureLv2OcrBackupBucketExists();
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.storage
    .from(LV2_OCR_BACKUP_BUCKET)
    .createSignedUploadUrl(storagePath, { upsert: true });

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Não foi possível emitir signed upload URL para o bloco LV2.');
  }

  // Invalida eventual cache local do bloco atualizado
  blockCache.delete(`${tenantId}|${bloco}`);

  return {
    storagePath,
    signedUploadUrl: data.signedUrl,
    token: data.token ?? null,
  };
}

/**
 * Lê uma matrícula individual do backup compactado no Supabase Storage (Opção 1)
 * com cache LRU de 12 blocos em memória (< 5 ms em leituras subsequentes do mesmo bloco).
 */
export async function lerMatriculaDoBackupLv2(
  tenantId: string,
  numeroMatricula: number,
): Promise<Lv2OcrBackupRecordV1 | null> {
  const num = Math.trunc(Number(numeroMatricula));
  if (!Number.isFinite(num) || num <= 0) return null;

  const bloco = computeLv2BlockName(num);
  const cacheKey = `${tenantId}|${bloco}`;
  const cached = blockCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    blockCache.delete(cacheKey);
    blockCache.set(cacheKey, cached);
    return cached.records.get(num) ?? null;
  }

  const storagePath = computeLv2BlockStoragePath(tenantId, bloco);
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.storage.from(LV2_OCR_BACKUP_BUCKET).download(storagePath);
  if (error || !data) return null;

  const buf = Buffer.from(await data.arrayBuffer());
  const records = parseLv2OcrBlockGzip(buf);

  if (blockCache.size >= BLOCK_CACHE_MAX_ENTRIES) {
    const oldest = blockCache.keys().next().value;
    if (oldest !== undefined) blockCache.delete(oldest);
  }
  blockCache.set(cacheKey, {
    expiresAt: Date.now() + BLOCK_CACHE_TTL_MS,
    records,
  });

  return records.get(num) ?? null;
}
