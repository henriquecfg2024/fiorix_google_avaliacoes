import { prisma } from '@/lib/prisma';
import {
  lerMatriculaDoBackupLv2,
  readLv2OcrBackupManifest,
  type Lv2OcrBackupRecordV1,
} from './lv2-ocr-backup-storage';

export type ModoOcrContingencia = 'storage_v1' | 'postgres_v2';

export interface StatusBackupLv2Resumo {
  ativo: boolean;
  modo: ModoOcrContingencia;
  bucket: string;
  totalMatriculas: number;
  totalPaginas: number;
  totalBlocos: number;
  totalMbGzip: number;
  atualizadoEm: string | null;
  lastFullScanAt: string | null;
  lastIncrementalAt: string | null;
  atrasadoHoras: number | null;
  alertaAtraso: boolean;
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

export async function obterStatusBackupLv2(tenantId: string): Promise<StatusBackupLv2Resumo> {
  const modo = obterModoOcrContingencia();
  const bucket = process.env.SUPABASE_LV2_OCR_BACKUP_BUCKET?.trim() || 'fiorix-lv2-ocr-backup';
  const manifest = await readLv2OcrBackupManifest(tenantId).catch(() => null);

  if (!manifest) {
    return {
      ativo: false,
      modo,
      bucket,
      totalMatriculas: 0,
      totalPaginas: 0,
      totalBlocos: 0,
      totalMbGzip: 0,
      atualizadoEm: null,
      lastFullScanAt: null,
      lastIncrementalAt: null,
      atrasadoHoras: null,
      alertaAtraso: true,
    };
  }

  const refIso = manifest.lastIncrementalAt || manifest.lastFullScanAt || manifest.updatedAt;
  const refMs = Date.parse(refIso);
  const atrasadoHoras = Number.isFinite(refMs)
    ? Number(Math.max(0, (Date.now() - refMs) / 3_600_000).toFixed(1))
    : null;

  return {
    ativo: manifest.totalMatriculas > 0,
    modo,
    bucket,
    totalMatriculas: manifest.totalMatriculas,
    totalPaginas: manifest.totalPaginas,
    totalBlocos: Object.keys(manifest.blocos).length,
    totalMbGzip: Number((manifest.totalBytesGzip / (1024 * 1024)).toFixed(2)),
    atualizadoEm: manifest.updatedAt,
    lastFullScanAt: manifest.lastFullScanAt,
    lastIncrementalAt: manifest.lastIncrementalAt,
    atrasadoHoras,
    alertaAtraso: atrasadoHoras === null || atrasadoHoras > 36,
  };
}
