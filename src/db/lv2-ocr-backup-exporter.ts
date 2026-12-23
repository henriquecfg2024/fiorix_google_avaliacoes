import { createHash } from 'node:crypto';
import zlib from 'node:zlib';
import { getSaoPauloDateTime } from '../utils/businessHours.js';
import { getSiplaniaReadOnlyPool, registrarFalhaConexaoSiplanIa } from './siplania-readonly.js';

export interface Lv2OcrQueryable {
  query(text: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}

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
 * Contrato canônico v1 armazenado em `.jsonl.gz` no Supabase Storage (Opção 1)
 * e preparado para ingestão direta na futura tabela Postgres FTS (Opção 2).
 *
 * Sem `ocr_posicoes_json` e sem `texto_corrido` (redução de ~14 GB -> ~0,6 GB gzip).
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

export interface Lv2OcrBackupBlocoMetaV1 {
  count: number;
  paginas: number;
  bytesRaw: number;
  bytesGzip: number;
  sha256: string;
  updatedAt: string;
}

export interface Lv2OcrBackupManifestV1 {
  schemaVersion: 1;
  updatedAt: string;
  lastFullScanAt: string | null;
  lastIncrementalAt: string | null;
  totalMatriculas: number;
  totalPaginas: number;
  totalBytesRaw: number;
  totalBytesGzip: number;
  blocos: Record<string, Lv2OcrBackupBlocoMetaV1>;
}

export interface Lv2OcrBackupBlockPayload {
  bloco: string;
  blocoInicio: number;
  count: number;
  paginas: number;
  bytesRaw: number;
  bytesGzip: number;
  sha256: string;
  bufferGzip: Buffer;
  maxUpdatedAtIso: string | null;
}

export const LV2_BLOCK_SIZE = 1000;
const MAX_MATRICULA_BACKUP = 2_000_000;

export function computeLv2BlockStart(numeroMatricula: number): number {
  const n = Math.trunc(Number(numeroMatricula));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n / LV2_BLOCK_SIZE) * LV2_BLOCK_SIZE;
}

export function computeLv2BlockName(numeroMatriculaOrStart: number): string {
  const start = computeLv2BlockStart(numeroMatriculaOrStart);
  return String(start).padStart(8, '0');
}

/**
 * Janela noturna segura em horário de Brasília (21:00–06:40 BRT).
 * Garante 0% de impacto no expediente (07:00–19:00) e folga antes do rearme das 06:58.
 */
export function isJanelaNoturnaSegura(now: Date = new Date()): boolean {
  const sp = getSaoPauloDateTime(now);
  return sp.hour >= 21 || sp.hour < 6 || (sp.hour === 6 && sp.minute <= 40);
}

function toOptString(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  return s.length > 0 ? s : null;
}

function toIsoOrNull(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw.toISOString();
  }
  const s = String(raw).trim();
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toISOString();
}

function toBool(raw: unknown): boolean {
  if (typeof raw === 'boolean') return raw;
  const s = String(raw ?? '').trim().toLowerCase();
  return s === 'true' || s === 't' || s === '1';
}

function sha256Hex(input: string | Buffer): string {
  return createHash('sha256').update(input).digest('hex');
}

async function resolvePool(poolOverride?: Lv2OcrQueryable | null): Promise<Lv2OcrQueryable | null> {
  if (poolOverride) return poolOverride;
  return getSiplaniaReadOnlyPool();
}

/**
 * Lista blocos de 1.000 matrículas pendentes para exportação noturna.
 * - Com `sinceIso`: consulta indexada em `idx_matricula_dataalteracao` (sync incremental diário).
 * - Sem `sinceIso`: consulta `MIN`/`MAX(numero)` em `idx_matricula_tipodoc_numero` e pula blocos já presentes no manifesto.
 */
export async function listarBlocosParaBackupLv2ReadOnly(
  params: {
    sinceIso?: string | null;
    manifest?: Lv2OcrBackupManifestV1 | null;
    maxBlocks?: number;
  } = {},
  poolOverride?: Lv2OcrQueryable | null,
): Promise<number[]> {
  const pool = await resolvePool(poolOverride);
  if (!pool) return [];

  const maxBlocks = Math.max(1, Math.min(500, Math.trunc(params.maxBlocks ?? 300)));

  try {
    if (params.sinceIso && params.sinceIso.trim()) {
      const res = await pool.query(
        `
        SELECT DISTINCT (FLOOR(numero / 1000.0) * 1000)::int AS bloco_inicio
        FROM public.matricula
        WHERE (tipos_de_documentos_id = 1 OR tipos_de_documentos_id IS NULL)
          AND COALESCE(dataalteracao, datainclusao) >= $1::timestamp
          AND numero > 0
          AND numero <= $2
        ORDER BY bloco_inicio ASC
        LIMIT $3
        `,
        [params.sinceIso.trim(), MAX_MATRICULA_BACKUP, maxBlocks],
      );
      return res.rows
        .map((r) => Math.trunc(Number(r.bloco_inicio)))
        .filter((n) => Number.isFinite(n) && n >= 0 && n <= MAX_MATRICULA_BACKUP);
    }

    const boundsRes = await pool.query(
      `
      SELECT MIN(numero)::int AS min_num, MAX(numero)::int AS max_num
      FROM public.matricula
      WHERE (tipos_de_documentos_id = 1 OR tipos_de_documentos_id IS NULL)
        AND numero > 0
        AND numero <= $1
      `,
      [MAX_MATRICULA_BACKUP],
    );
    const minNum = Math.trunc(Number(boundsRes.rows[0]?.min_num ?? 0));
    const maxNum = Math.trunc(Number(boundsRes.rows[0]?.max_num ?? 0));
    if (!Number.isFinite(maxNum) || maxNum <= 0) return [];

    const firstBlock = computeLv2BlockStart(Math.max(1, minNum));
    const lastBlock = computeLv2BlockStart(maxNum);
    const existingBlocks = params.manifest?.blocos ?? {};
    const pending: number[] = [];

    for (let start = firstBlock; start <= lastBlock; start += LV2_BLOCK_SIZE) {
      const name = computeLv2BlockName(start);
      if (existingBlocks[name]) continue;
      pending.push(start);
      if (pending.length >= maxBlocks) break;
    }

    return pending;
  } catch (err) {
    registrarFalhaConexaoSiplanIa(err);
    throw err;
  }
}

/**
 * Exporta um único bloco (até 1.000 matrículas LV2) em JSONL gzip canônico `v1`.
 * Nunca lê `ocr_posicoes_json` nem `texto_corrido` (economia de > 90% de espaço).
 */
export async function exportarBlocoLv2CompactadoReadOnly(
  rawBlocoInicio: number,
  poolOverride?: Lv2OcrQueryable | null,
): Promise<Lv2OcrBackupBlockPayload> {
  const blocoInicio = computeLv2BlockStart(rawBlocoInicio);
  const blocoFim = blocoInicio + LV2_BLOCK_SIZE - 1;
  const bloco = computeLv2BlockName(blocoInicio);

  const pool = await resolvePool(poolOverride);
  if (!pool) {
    throw new Error('Pool somente leitura do SRVSIPLANIA indisponível.');
  }

  let matRows: Record<string, unknown>[];
  try {
    const res = await pool.query(
      `
      SELECT
        m.id::bigint AS id,
        m.numero::int AS numero,
        COALESCE(m.texto, '') AS texto,
        COALESCE(m.qtdpaginas, 0)::int AS qtdpaginas,
        m.datainclusao,
        m.dataalteracao
      FROM public.matricula m
      WHERE (m.tipos_de_documentos_id = 1 OR m.tipos_de_documentos_id IS NULL)
        AND m.numero BETWEEN $1 AND $2
      ORDER BY m.numero ASC
      LIMIT 1000
      `,
      [blocoInicio, blocoFim],
    );
    matRows = res.rows ?? [];
  } catch (err) {
    registrarFalhaConexaoSiplanIa(err);
    throw err;
  }

  if (matRows.length === 0) {
    const emptyBuf = zlib.gzipSync(Buffer.alloc(0), { level: 6 });
    return {
      bloco,
      blocoInicio,
      count: 0,
      paginas: 0,
      bytesRaw: 0,
      bytesGzip: emptyBuf.length,
      sha256: sha256Hex(Buffer.alloc(0)),
      bufferGzip: emptyBuf,
      maxUpdatedAtIso: null,
    };
  }

  const matIds = matRows
    .map((r) => Math.trunc(Number(r.id)))
    .filter((n) => Number.isFinite(n) && n > 0);
  const matNums = matRows
    .map((r) => Math.trunc(Number(r.numero)))
    .filter((n) => Number.isFinite(n) && n > 0);

  const [pagSettled, titSettled, indSettled, filSettled] = await Promise.allSettled([
    pool.query(
      `
      SELECT mp.matricula_id::bigint AS matricula_id, mp.pagina, COALESCE(mp.texto, '') AS texto
      FROM public.matricula_pagina mp
      WHERE mp.matricula_id = ANY($1::bigint[])
      ORDER BY mp.matricula_id ASC,
               CASE WHEN mp.pagina ~ '^[0-9]+$' THEN mp.pagina::int ELSE 999999 END ASC
      `,
      [matIds],
    ),
    pool.query(
      `
      SELECT numero_matricula, nome, documento, tipo_documento, percentual
      FROM public.titularidade_matricula_json
      WHERE numero_matricula = ANY($1::int[])
      ORDER BY numero_matricula ASC, id ASC
      `,
      [matNums],
    ),
    pool.query(
      `
      SELECT numero_matricula, tipo, categoria, nome_titular, descricao, ato_referencia, ativa
      FROM public.indisponibilidade_matricula_json
      WHERE numero_matricula = ANY($1::int[])
      ORDER BY numero_matricula ASC, ativa DESC NULLS LAST, id DESC
      `,
      [matNums],
    ),
    pool.query(
      `
      SELECT numero_matricula, tipo, origem, matricula_vinculo_numero, eh_matricula, descricao
      FROM public.filiacao_matricula_json
      WHERE numero_matricula = ANY($1::int[])
      ORDER BY numero_matricula ASC, id ASC
      `,
      [matNums],
    ),
  ]);

  const paginasByMatId = new Map<number, Lv2OcrBackupPaginaV1[]>();
  if (pagSettled.status === 'fulfilled') {
    for (const r of pagSettled.value.rows) {
      const mid = Math.trunc(Number(r.matricula_id));
      const pgNum = Math.trunc(Number(r.pagina));
      if (!Number.isFinite(mid) || mid <= 0 || !Number.isFinite(pgNum) || pgNum <= 0) continue;
      const list = paginasByMatId.get(mid) ?? [];
      list.push({ pagina: pgNum, texto: String(r.texto ?? '') });
      paginasByMatId.set(mid, list);
    }
  } else {
    registrarFalhaConexaoSiplanIa(pagSettled.reason);
  }

  const titByNum = new Map<number, Lv2OcrBackupTitularV1[]>();
  if (titSettled.status === 'fulfilled') {
    for (const r of titSettled.value.rows) {
      const num = Math.trunc(Number(r.numero_matricula));
      if (!Number.isFinite(num) || num <= 0) continue;
      const list = titByNum.get(num) ?? [];
      list.push({
        nome: toOptString(r.nome),
        documento: toOptString(r.documento),
        tipoDocumento: toOptString(r.tipo_documento),
        percentual: toOptString(r.percentual),
      });
      titByNum.set(num, list);
    }
  }

  const indByNum = new Map<number, Lv2OcrBackupIndisponibilidadeV1[]>();
  if (indSettled.status === 'fulfilled') {
    for (const r of indSettled.value.rows) {
      const num = Math.trunc(Number(r.numero_matricula));
      if (!Number.isFinite(num) || num <= 0) continue;
      const list = indByNum.get(num) ?? [];
      list.push({
        tipo: toOptString(r.tipo),
        categoria: toOptString(r.categoria),
        nomeTitular: toOptString(r.nome_titular),
        descricao: toOptString(r.descricao),
        atoReferencia: toOptString(r.ato_referencia),
        ativa: toBool(r.ativa),
      });
      indByNum.set(num, list);
    }
  }

  const filByNum = new Map<number, Lv2OcrBackupFiliacaoV1[]>();
  if (filSettled.status === 'fulfilled') {
    for (const r of filSettled.value.rows) {
      const num = Math.trunc(Number(r.numero_matricula));
      if (!Number.isFinite(num) || num <= 0) continue;
      const list = filByNum.get(num) ?? [];
      list.push({
        tipo: toOptString(r.tipo),
        origem: toOptString(r.origem),
        matriculaVinculoNumero: toOptString(r.matricula_vinculo_numero),
        ehMatricula: toBool(r.eh_matricula),
        descricao: toOptString(r.descricao),
      });
      filByNum.set(num, list);
    }
  }

  const lines: string[] = [];
  let totalPaginas = 0;
  let maxUpdatedAtIso: string | null = null;

  for (const row of matRows) {
    const mid = Math.trunc(Number(row.id));
    const num = Math.trunc(Number(row.numero));
    if (!Number.isFinite(num) || num <= 0) continue;

    const paginas = paginasByMatId.get(mid) ?? [];
    totalPaginas += paginas.length;
    const textoConsolidado = String(row.texto ?? '');
    const updatedAt = toIsoOrNull(row.dataalteracao) ?? toIsoOrNull(row.datainclusao);
    if (updatedAt && (!maxUpdatedAtIso || updatedAt > maxUpdatedAtIso)) {
      maxUpdatedAtIso = updatedAt;
    }

    const recordBase = {
      v: 1 as const,
      numeroMatricula: num,
      qtdPaginas: Math.max(Math.trunc(Number(row.qtdpaginas) || 0), paginas.length),
      updatedAt,
      textoCompleto: textoConsolidado,
      paginas,
      titulares: titByNum.get(num) ?? [],
      indisponibilidades: indByNum.get(num) ?? [],
      filiacoes: filByNum.get(num) ?? [],
    };
    const record: Lv2OcrBackupRecordV1 = {
      ...recordBase,
      sha256: sha256Hex(
        `${num}|${textoConsolidado}|${paginas.map((p) => `${p.pagina}:${p.texto}`).join('\n')}`,
      ),
    };
    lines.push(JSON.stringify(record));
  }

  const rawBuf = Buffer.from(lines.join('\n'), 'utf8');
  const bufferGzip = zlib.gzipSync(rawBuf, { level: 6 });

  return {
    bloco,
    blocoInicio,
    count: lines.length,
    paginas: totalPaginas,
    bytesRaw: rawBuf.length,
    bytesGzip: bufferGzip.length,
    sha256: sha256Hex(rawBuf),
    bufferGzip,
    maxUpdatedAtIso,
  };
}
