import { prisma } from '@/lib/prisma';
import {
  lerMatriculaDoBackupLv2,
  readLv2OcrBackupManifest,
  type Lv2OcrBackupManifestV1,
  type Lv2OcrBackupRecordV1,
} from './lv2-ocr-backup-storage';

export type ModoOcrContingencia = 'storage_v1' | 'postgres_v2';
export type SituacaoBackupLv2 = 'PROTEGIDO' | 'CARGA_PARCIAL' | 'AGUARDANDO_CARGA' | 'ATRASADO';

export interface StatusBackupLv2Resumo {
  ativo: boolean;
  situacao: SituacaoBackupLv2;
  modo: ModoOcrContingencia;
  bucket: string;
  totalMatriculas: number;
  totalPaginas: number;
  totalBlocos: number;
  blocosEstimadosTotal: number;
  coberturaPercent: number;
  totalMbGzip: number;
  limiteStorageGb: number;
  atualizadoEm: string | null;
  lastFullScanAt: string | null;
  lastIncrementalAt: string | null;
  atrasadoHoras: number | null;
  alertaAtraso: boolean;
}

const STATUS_BACKUP_CACHE_TTL_MS = 60_000;
const BLOCOS_ESTIMADOS_MINIMO = 271;
const LIMITE_STORAGE_GB = 100;

interface CachedStatusBackupEntry {
  expiresAt: number;
  value: StatusBackupLv2Resumo;
}

const statusBackupCache = new Map<string, CachedStatusBackupEntry>();

export function invalidateStatusBackupLv2Cache(tenantId?: string): void {
  if (tenantId) {
    statusBackupCache.delete(tenantId);
  } else {
    statusBackupCache.clear();
  }
}

export function __resetStatusBackupLv2CacheForTests(): void {
  statusBackupCache.clear();
}

/**
 * Seleciona o backend de contingência de OCR LV2:
 *  - `storage_v1` (padrão · Opção 1 · custo adicional US$ 0,00/mês)
 *  - `postgres_v2` (Opção 2 · futura · ativa somente quando `LV2_OCR_CONTINGENCY_MODE=postgres_v2`)
 */
export function obterModoOcrContingencia(): ModoOcrContingencia {
  const raw = (process.env.LV2_OCR_CONTINGENCY_MODE || '').trim().toLowerCase();
  return raw === 'postgres_v2' ? 'postgres_v2' : 'storage_v1';
}

export async function consultarMatriculaOcrContingencia(
  tenantId: string,
  numeroMatricula: number,
  options?: {
    modoOverride?: ModoOcrContingencia;
    storageReader?: (t: string, n: number) => Promise<Lv2OcrBackupRecordV1 | null>;
    postgresReader?: (t: string, n: number) => Promise<Lv2OcrBackupRecordV1 | null>;
  },
): Promise<{
  record: Lv2OcrBackupRecordV1 | null;
  fonte: 'supabase_storage_v1' | 'supabase_postgres_v2' | 'nenhuma';
}> {
  const modo = options?.modoOverride ?? obterModoOcrContingencia();
  const readStorage = options?.storageReader ?? lerMatriculaDoBackupLv2;

  if (modo === 'postgres_v2') {
    const readPg =
      options?.postgresReader ??
      (async (t: string, n: number): Promise<Lv2OcrBackupRecordV1 | null> => {
        try {
          const rows = await prisma.$queryRawUnsafe<
            Array<{
              numero_matricula: number;
              qtd_paginas: number;
              updated_at_origem: Date | string | null;
              sha256: string;
              texto_completo: string;
              paginas_json: unknown;
              titulares_json: unknown;
              indisponibilidades_json: unknown;
              filiacoes_json: unknown;
            }>
          >(
            `SELECT numero_matricula, qtd_paginas, updated_at_origem, sha256, texto_completo,
                    paginas_json, titulares_json, indisponibilidades_json, filiacoes_json
             FROM fiorix_ia.ia_lv2_matricula_ocr
             WHERE tenant_id = $1 AND numero_matricula = $2
             LIMIT 1`,
            t,
            Math.trunc(n),
          );
          const r = rows[0];
          if (!r) return null;
          return {
            v: 1,
            numeroMatricula: Number(r.numero_matricula),
            qtdPaginas: Number(r.qtd_paginas || 0),
            updatedAt:
              r.updated_at_origem instanceof Date
                ? r.updated_at_origem.toISOString()
                : r.updated_at_origem
                  ? String(r.updated_at_origem)
                  : null,
            sha256: String(r.sha256 || ''),
            textoCompleto: String(r.texto_completo || ''),
            paginas: Array.isArray(r.paginas_json) ? (r.paginas_json as Lv2OcrBackupRecordV1['paginas']) : [],
            titulares: Array.isArray(r.titulares_json) ? (r.titulares_json as Lv2OcrBackupRecordV1['titulares']) : [],
            indisponibilidades: Array.isArray(r.indisponibilidades_json)
              ? (r.indisponibilidades_json as Lv2OcrBackupRecordV1['indisponibilidades'])
              : [],
            filiacoes: Array.isArray(r.filiacoes_json) ? (r.filiacoes_json as Lv2OcrBackupRecordV1['filiacoes']) : [],
          };
        } catch {
          return null;
        }
      });

    const pgRec = await readPg(tenantId, numeroMatricula);
    if (pgRec) {
      return { record: pgRec, fonte: 'supabase_postgres_v2' };
    }
  }

  const stRec = await readStorage(tenantId, numeroMatricula);
  return {
    record: stRec,
    fonte: stRec ? 'supabase_storage_v1' : 'nenhuma',
  };
}

export async function obterStatusBackupLv2(
  tenantId: string,
  options?: {
    bypassCache?: boolean;
    manifestReader?: (tenantId: string) => Promise<Lv2OcrBackupManifestV1 | null>;
    nowMs?: number;
  },
): Promise<StatusBackupLv2Resumo> {
  const canUseCache =
    !options?.bypassCache && !options?.manifestReader && options?.nowMs === undefined;
  const nowMs = options?.nowMs ?? Date.now();

  if (canUseCache) {
    const cached = statusBackupCache.get(tenantId);
    if (cached && cached.expiresAt > nowMs) {
      return cached.value;
    }
  }

  const modo = obterModoOcrContingencia();
  const bucket = process.env.SUPABASE_LV2_OCR_BACKUP_BUCKET?.trim() || 'fiorix-lv2-ocr-backup';

  const buildEmpty = (): StatusBackupLv2Resumo => ({
    ativo: false,
    situacao: 'AGUARDANDO_CARGA',
    modo,
    bucket,
    totalMatriculas: 0,
    totalPaginas: 0,
    totalBlocos: 0,
    blocosEstimadosTotal: BLOCOS_ESTIMADOS_MINIMO,
    coberturaPercent: 0,
    totalMbGzip: 0,
    limiteStorageGb: LIMITE_STORAGE_GB,
    atualizadoEm: null,
    lastFullScanAt: null,
    lastIncrementalAt: null,
    atrasadoHoras: null,
    alertaAtraso: false,
  });

  if (!options?.manifestReader && !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const empty = buildEmpty();
    if (canUseCache) {
      statusBackupCache.set(tenantId, {
        expiresAt: nowMs + STATUS_BACKUP_CACHE_TTL_MS,
        value: empty,
      });
    }
    return empty;
  }

  const readManifest = options?.manifestReader ?? readLv2OcrBackupManifest;
  const manifest = await readManifest(tenantId).catch(() => null);

  if (!manifest || manifest.totalMatriculas === 0) {
    const empty = buildEmpty();
    if (canUseCache) {
      statusBackupCache.set(tenantId, {
        expiresAt: nowMs + STATUS_BACKUP_CACHE_TTL_MS,
        value: empty,
      });
    }
    return empty;
  }

  const totalBlocos = Object.keys(manifest.blocos).length;
  const blocosEstimadosTotal = Math.max(BLOCOS_ESTIMADOS_MINIMO, totalBlocos);
  const coberturaPercent =
    totalBlocos === 0
      ? 0
      : manifest.lastFullScanAt
        ? 100
        : Math.min(99, Math.max(1, Math.round((totalBlocos / blocosEstimadosTotal) * 100)));

  const refIso = manifest.lastIncrementalAt || manifest.lastFullScanAt || manifest.updatedAt;
  const refMs = Date.parse(refIso);
  const atrasadoHoras = Number.isFinite(refMs)
    ? Number(Math.max(0, (nowMs - refMs) / 3_600_000).toFixed(1))
    : null;
  const alertaAtraso = atrasadoHoras === null || atrasadoHoras > 36;
  const situacao: SituacaoBackupLv2 = alertaAtraso
    ? 'ATRASADO'
    : manifest.lastFullScanAt
      ? 'PROTEGIDO'
      : 'CARGA_PARCIAL';

  const result: StatusBackupLv2Resumo = {
    ativo: manifest.totalMatriculas > 0,
    situacao,
    modo,
    bucket,
    totalMatriculas: manifest.totalMatriculas,
    totalPaginas: manifest.totalPaginas,
    totalBlocos,
    blocosEstimadosTotal,
    coberturaPercent,
    totalMbGzip: Number((manifest.totalBytesGzip / (1024 * 1024)).toFixed(2)),
    limiteStorageGb: LIMITE_STORAGE_GB,
    atualizadoEm: manifest.updatedAt,
    lastFullScanAt: manifest.lastFullScanAt,
    lastIncrementalAt: manifest.lastIncrementalAt,
    atrasadoHoras,
    alertaAtraso,
  };

  if (canUseCache) {
    statusBackupCache.set(tenantId, {
      expiresAt: nowMs + STATUS_BACKUP_CACHE_TTL_MS,
      value: result,
    });
  }

  return result;
}
