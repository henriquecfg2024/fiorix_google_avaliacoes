/**
 * Minerador e Ingestor 100% SOMENTE LEITURA do acervo completo de Notas Devolutivas
 * do 7º Oficial de Registro de Imóveis de São Paulo (`\\srvfiles\DEPTOS\DEVOLUCAO`).
 *
 * Características:
 * - Suporta 100% dos 219.840 arquivos com checkpoint retomável em `scratch/devolucao-ingest-checkpoint.json`.
 * - Detecção por magic bytes: RTF (`{\rtf`), DOCX (`PK\x03\x04` -> mammoth), DOC/DOT (`D0CF11E0` -> word-extractor), XLSX/XLS (`xlsx`).
 * - Anonimização LGPD estrita ANTES de persistir qualquer texto no Supabase.
 * - Deduplicação canônica por SHA-256 com contagem de frequência, ocorrências 2025–2026 e range de anos.
 * - Controle gentil de concorrência para não impactar o SRVFILES.
 * - Verificação automática de 0 vazamentos CPF/CNPJ ao final.
 *
 * Uso:
 *   npx tsx scripts/ingest-acervo-devolucao-7ri.ts --wave=1 --concurrency=4 --embed-limit=400
 *   npx tsx scripts/ingest-acervo-devolucao-7ri.ts --wave=all --concurrency=4 --limit=500
 *   npx tsx scripts/ingest-acervo-devolucao-7ri.ts --wave=all --concurrency=4 --embed-limit=0
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Prisma, PrismaClient } from '@prisma/client';
import mammoth from 'mammoth';
import WordExtractor from 'word-extractor';
import * as XLSX from 'xlsx';
import { parseAtoRichText } from '../src/lib/qualificacao-registral/ato-rtf-parser';
import {
  segmentarNotaEmExigencias,
  type ExigenciaAcervoExtraida,
} from '../src/lib/qualificacao-registral/devolucao-acervo-parser';
import { formatarVectorSqlLiteral } from '../src/lib/qualificacao-registral/fiorix-ia-corpus';

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    if (process.env[key] !== undefined) continue;
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

loadEnvFile(path.resolve(process.cwd(), '.env.local'));
loadEnvFile(path.resolve(process.cwd(), '.env'));

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: process.env.DIRECT_URL || process.env.DATABASE_URL,
    },
  },
});

const wordExtractor = new WordExtractor();
const ROOT = fs.existsSync('W:\\DEVOLUCAO') ? 'W:\\DEVOLUCAO' : '\\\\srvfiles\\DEPTOS\\DEVOLUCAO';
const CHECKPOINT_PATH = path.resolve(process.cwd(), 'scratch', 'devolucao-ingest-checkpoint.json');
const MANIFEST_PATH = path.resolve(process.cwd(), 'scratch', 'devolucao-manifest.tsv');

const SKIP_DIRS_WAVE1 = new Set([
  'ESCREVENTES ANTIGOS',
  'DONI (SERVIÇO DE LIMEIRA)',
  'CFALANGA',
  'PONTELI',
  'YULLI',
]);

const THEMATIC_FOLDERS = new Set([
  'CORREIÇÃO INTERNA',
  'DECRETOS de RUAS',
  'CONTROLE FRAÇÕES IDEAIS',
  'DEPÓSITOS JUDICIAIS - LOTEAMENTO',
  'RESPOSTAS SEM OFÍCIO',
]);

const SUPPORTED_EXTS = new Set(['.doc', '.docx', '.dot', '.rtf', '.xlsx', '.xls']);

interface FileCandidate {
  fullPath: string;
  relPath: string;
  pastaOrigem: string;
  name: string;
  ext: string;
  mtimeMs: number;
  year: number;
  isThematicOrRoot: boolean;
}

interface CheckpointState {
  processedSet: string[];
  arquivosTotalVistos: number;
  arquivosProcessados: number;
  arquivosExtraidosOk: number;
  arquivosIgnorados: number;
  arquivosErro: number;
  updatedAt: string;
}

interface AggregatedTese {
  templateHash: string;
  id: string;
  fator: ExigenciaAcervoExtraida['fator'];
  tipoTitulo: ExigenciaAcervoExtraida['tipoTitulo'];
  tituloCurto: string;
  textoExigenciaAnon: string;
  normasCitadas: Set<string>;
  precedentesCitados: Set<string>;
  pastasOrigem: Set<string>;
  frequenciaTotal: number;
  ocorrencias20252026: number;
  primeiroAno: number;
  ultimoAno: number;
  statusVigencia: ExigenciaAcervoExtraida['statusVigencia'];
  conferirVigencia: boolean;
  amostraOrigemRelativa: string;
}

function sha256(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function loadCheckpoint(reset: boolean): {
  processed: Set<string>;
  stats: Omit<CheckpointState, 'processedSet' | 'updatedAt'>;
} {
  if (!reset && fs.existsSync(CHECKPOINT_PATH)) {
    try {
      const raw = JSON.parse(fs.readFileSync(CHECKPOINT_PATH, 'utf8')) as CheckpointState;
      return {
        processed: new Set(raw.processedSet || []),
        stats: {
          arquivosTotalVistos: raw.arquivosTotalVistos || 0,
          arquivosProcessados: raw.arquivosProcessados || 0,
          arquivosExtraidosOk: raw.arquivosExtraidosOk || 0,
          arquivosIgnorados: raw.arquivosIgnorados || 0,
          arquivosErro: raw.arquivosErro || 0,
        },
      };
    } catch {
      // Recomeça se corrompido
    }
  }
  return {
    processed: new Set(),
    stats: {
      arquivosTotalVistos: 0,
      arquivosProcessados: 0,
      arquivosExtraidosOk: 0,
      arquivosIgnorados: 0,
      arquivosErro: 0,
    },
  };
}

function saveCheckpoint(
  processed: Set<string>,
  stats: Omit<CheckpointState, 'processedSet' | 'updatedAt'>,
) {
  fs.mkdirSync(path.dirname(CHECKPOINT_PATH), { recursive: true });
  const payload: CheckpointState = {
    processedSet: Array.from(processed),
    ...stats,
    updatedAt: new Date().toISOString(),
  };
  const tmp = `${CHECKPOINT_PATH}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload));
  fs.renameSync(tmp, CHECKPOINT_PATH);
}

function buildOrLoadManifest(refresh: boolean): FileCandidate[] {
  if (!refresh && fs.existsSync(MANIFEST_PATH)) {
    const stat = fs.statSync(MANIFEST_PATH);
    if (Date.now() - stat.mtimeMs < 12 * 3600 * 1000 && stat.size > 1000) {
      const lines = fs.readFileSync(MANIFEST_PATH, 'utf8').split(/\r?\n/);
      const out: FileCandidate[] = [];
      for (const line of lines) {
        if (!line) continue;
        const parts = line.split('\t');
        if (parts.length < 3) continue;
        const relPath = parts[0];
        const size = Number(parts[1]);
        const mtimeMs = Number(parts[2]);
        if (!Number.isFinite(size) || size < 200 || size > 12 * 1024 * 1024) continue;
        const ext = path.extname(relPath).toLowerCase();
        if (!SUPPORTED_EXTS.has(ext)) continue;
        const baseName = path.basename(relPath);
        if (baseName.startsWith('~$') || baseName.toLowerCase() === 'thumbs.db') continue;
        const slashIdx = relPath.indexOf('/');
        const pastaOrigem = slashIdx === -1 ? 'RAIZ' : relPath.slice(0, slashIdx);
        const isThematicOrRoot = slashIdx === -1 || THEMATIC_FOLDERS.has(pastaOrigem);
        out.push({
          fullPath: path.join(ROOT, relPath.replace(/\//g, path.sep)),
          relPath,
          pastaOrigem,
          name: baseName,
          ext,
          mtimeMs,
          year: new Date(mtimeMs).getFullYear(),
          isThematicOrRoot,
        });
      }
      if (out.length > 0) return out;
    }
  }

  fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
  const rootEsc = ROOT.replace(/'/g, "''");
  const outEsc = MANIFEST_PATH.replace(/'/g, "''");
  const psScript = `
    $root = '${rootEsc}';
    $exts = @('.doc','.docx','.dot','.rtf','.xlsx','.xls');
    $sw = New-Object System.IO.StreamWriter('${outEsc}', $false, [System.Text.Encoding]::UTF8);
    try {
      Get-ChildItem -Path $root -File -Recurse -ErrorAction SilentlyContinue | ForEach-Object {
        $ext = $_.Extension.ToLowerInvariant();
        if ($exts -contains $ext -and -not $_.Name.StartsWith('~$') -and $_.Length -ge 200 -and $_.Length -le 12582912) {
          $rel = $_.FullName.Substring($root.Length).TrimStart('\\').Replace('\\','/');
          $ms = [DateTimeOffset]::new($_.LastWriteTimeUtc).ToUnixTimeMilliseconds();
          $sw.WriteLine("$rel\`t$($_.Length)\`t$ms");
        }
      }
    } finally { $sw.Dispose() }
  `;
  execFileSync('powershell.exe', ['-NoProfile', '-Command', psScript], {
    stdio: 'ignore',
    timeout: 180_000,
  });
  return buildOrLoadManifest(false);
}

function walkCandidates(wave: '1' | 'all', refreshManifest = false): {
  candidates: FileCandidate[];
  ignoredDuringScan: number;
} {
  const wave1CutoffMs = new Date('2025-01-01T00:00:00.000Z').getTime();
  const allSupported = buildOrLoadManifest(refreshManifest);
  const candidates: FileCandidate[] = [];
  let ignoredDuringScan = 0;

  for (const c of allSupported) {
    if (wave === '1') {
      if (SKIP_DIRS_WAVE1.has(c.pastaOrigem)) {
        ignoredDuringScan += 1;
        continue;
      }
      if (!c.isThematicOrRoot && c.mtimeMs < wave1CutoffMs) {
        ignoredDuringScan += 1;
        continue;
      }
    }
    candidates.push(c);
  }

  // Prioriza: 1) Pastas temáticas + raiz; 2) Mais recentes (2026 -> 2012)
  candidates.sort((a, b) => {
    if (a.isThematicOrRoot !== b.isThematicOrRoot) {
      return a.isThematicOrRoot ? -1 : 1;
    }
    return b.mtimeMs - a.mtimeMs;
  });

  return { candidates, ignoredDuringScan };
}

async function extractTextByMagicBytes(candidate: FileCandidate): Promise<string> {
  const buf = await fs.promises.readFile(candidate.fullPath);
  if (buf.length < 8) return '';

  const headAscii = buf.subarray(0, 8).toString('latin1');
  const headHex = buf.subarray(0, 4).toString('hex').toLowerCase();

  // Planilhas (.xlsx / .xls) — extrai células com conteúdo útil (ex.: QUALIFICAcaO.xlsx)
  if (candidate.ext === '.xlsx' || candidate.ext === '.xls') {
    const wb = XLSX.read(buf, { type: 'buffer' });
    const parts: string[] = [];
    for (const sheetName of wb.SheetNames.slice(0, 4)) {
      const sheet = wb.Sheets[sheetName];
      if (!sheet) continue;
      const rows = XLSX.utils.sheet_to_json<Array<string | number | boolean | null>>(sheet, {
        header: 1,
        defval: '',
      });
      for (const row of rows.slice(0, 120)) {
        const line = row
          .map((c) => String(c ?? '').trim())
          .filter(Boolean)
          .join(' | ');
        if (line.length >= 25) parts.push(line);
      }
    }
    return parts.join('\n').slice(0, 20_000);
  }

  // RTF (mesmo se salvo com extensão .doc!)
  if (headAscii.startsWith('{\\rtf')) {
    return parseAtoRichText(new TextDecoder('windows-1252').decode(buf)).plainText;
  }

  // DOCX / ZIP OOXML
  if (headHex === '504b0304') {
    const res = await mammoth.extractRawText({ buffer: buf });
    return res.value || '';
  }

  // DOC / DOT binário OLE2
  if (headHex === 'd0cf11e0') {
    const doc = await wordExtractor.extract(buf);
    const body = (doc.getBody() || '').trim();
    if (body.length >= 40) return body;
    const tb = (
      doc as unknown as {
        getTextboxes?: (opts?: { includeBody?: boolean; includeHeadersAndFooters?: boolean }) => string;
      }
    ).getTextboxes?.({ includeBody: true, includeHeadersAndFooters: false });
    const combined = `${body}\n${tb || ''}`.trim();
    return combined;
  }

  // Fallback texto puro (Windows-1252)
  const decoded = new TextDecoder('windows-1252').decode(buf);
  if (/[\x00-\x08]/.test(decoded.slice(0, 256))) return '';
  return decoded;
}

async function flushAggregatedBatch(batchMap: Map<string, AggregatedTese>): Promise<void> {
  if (batchMap.size === 0) return;
  const items = Array.from(batchMap.values());
  batchMap.clear();

  const CHUNK_SIZE = 50;
  for (let i = 0; i < items.length; i += CHUNK_SIZE) {
    const chunk = items.slice(i, i + CHUNK_SIZE);
    const values = chunk.map((it) => {
      const normas = Array.from(it.normasCitadas).slice(0, 20);
      const precs = Array.from(it.precedentesCitados).slice(0, 10);
      const pastas = Array.from(it.pastasOrigem).slice(0, 20);
      return Prisma.sql`(
        ${it.id},
        ${it.templateHash},
        ${it.fator},
        ${it.tipoTitulo},
        ${it.tituloCurto},
        ${it.textoExigenciaAnon},
        ${normas}::text[],
        ${precs}::text[],
        ${pastas}::text[],
        ${it.frequenciaTotal},
        ${it.ocorrencias20252026},
        ${it.primeiroAno},
        ${it.ultimoAno},
        ${it.statusVigencia},
        ${it.conferirVigencia},
        ${it.amostraOrigemRelativa}
      )`;
    });

    await prisma.$executeRaw`
      INSERT INTO fiorix_ia.ia_nota_devolutiva_acervo (
        id, template_hash_sha256, fator, tipo_titulo, titulo_curto, texto_exigencia_anon,
        normas_citadas, precedentes_citados, pastas_origem,
        frequencia_total, ocorrencias_2025_2026, primeiro_ano, ultimo_ano,
        status_vigencia_acervo, conferir_vigencia, amostra_origem_relativa
      )
      VALUES ${Prisma.join(values)}
      ON CONFLICT (template_hash_sha256) DO UPDATE SET
        frequencia_total = fiorix_ia.ia_nota_devolutiva_acervo.frequencia_total + EXCLUDED.frequencia_total,
        ocorrencias_2025_2026 = fiorix_ia.ia_nota_devolutiva_acervo.ocorrencias_2025_2026 + EXCLUDED.ocorrencias_2025_2026,
        primeiro_ano = LEAST(fiorix_ia.ia_nota_devolutiva_acervo.primeiro_ano, EXCLUDED.primeiro_ano),
        ultimo_ano = GREATEST(fiorix_ia.ia_nota_devolutiva_acervo.ultimo_ano, EXCLUDED.ultimo_ano),
        status_vigencia_acervo = CASE
          WHEN GREATEST(fiorix_ia.ia_nota_devolutiva_acervo.ultimo_ano, EXCLUDED.ultimo_ano) >= 2025 THEN 'ATUAL_2025_2026'
          WHEN GREATEST(fiorix_ia.ia_nota_devolutiva_acervo.ultimo_ano, EXCLUDED.ultimo_ano) >= 2022 THEN 'RECENTE_2022_2024'
          ELSE 'HISTORICA_CONFERIR_VIGENCIA'
        END,
        conferir_vigencia = (GREATEST(fiorix_ia.ia_nota_devolutiva_acervo.ultimo_ano, EXCLUDED.ultimo_ano) < 2025),
        pastas_origem = (
          SELECT ARRAY(
            SELECT DISTINCT x
            FROM unnest(fiorix_ia.ia_nota_devolutiva_acervo.pastas_origem || EXCLUDED.pastas_origem) AS t(x)
            LIMIT 25
          )
        ),
        normas_citadas = (
          SELECT ARRAY(
            SELECT DISTINCT x
            FROM unnest(fiorix_ia.ia_nota_devolutiva_acervo.normas_citadas || EXCLUDED.normas_citadas) AS t(x)
            LIMIT 25
          )
        ),
        precedentes_citados = (
          SELECT ARRAY(
            SELECT DISTINCT x
            FROM unnest(fiorix_ia.ia_nota_devolutiva_acervo.precedentes_citados || EXCLUDED.precedentes_citados) AS t(x)
            LIMIT 15
          )
        ),
        atualizado_em = now();
    `;
  }
}

function normalizeL2(vec: number[]): number[] {
  let sumSq = 0;
  for (const v of vec) sumSq += v * v;
  const norm = Math.sqrt(sumSq);
  if (!Number.isFinite(norm) || norm === 0) return vec;
  return vec.map((v) => v / norm);
}

async function generateGeminiEmbedding768(text: string): Promise<number[] | null> {
  const key = (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    ''
  ).trim();
  if (!key) return null;

  const clean = text.replace(/\s+/g, ' ').trim().slice(0, 3500);
  if (!clean) return null;

  for (const model of ['gemini-embedding-001', 'text-embedding-004']) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:embedContent?key=${encodeURIComponent(key)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              content: { parts: [{ text: clean }] },
              outputDimensionality: 768,
            }),
            signal: controller.signal,
          },
        ).finally(() => clearTimeout(timer));
        if (res.status === 429) {
          await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
          continue;
        }
        if (!res.ok) break;
        const json = (await res.json()) as { embedding?: { values?: number[] } };
        const vals = json?.embedding?.values;
        if (Array.isArray(vals) && vals.length >= 768) {
          return vals.length === 768 ? vals : normalizeL2(vals.slice(0, 768));
        }
      } catch {
        // Try next
      }
    }
  }
  return null;
}

async function main() {
  const args = process.argv.slice(2);
  const waveArg = args.find((a) => a.startsWith('--wave='))?.slice('--wave='.length);
  const wave: '1' | 'all' = waveArg === 'all' ? 'all' : '1';
  const concurrency = Math.max(
    1,
    Math.min(8, Number(args.find((a) => a.startsWith('--concurrency='))?.slice('--concurrency='.length) || '4')),
  );
  const limitRaw = args.find((a) => a.startsWith('--limit='))?.slice('--limit='.length);
  const limit = limitRaw ? Math.max(1, Number(limitRaw)) : Number.POSITIVE_INFINITY;
  const embedLimitRaw = args.find((a) => a.startsWith('--embed-limit='))?.slice('--embed-limit='.length);
  const embedLimit = embedLimitRaw !== undefined ? Math.max(0, Number(embedLimitRaw)) : 0;
  const maxDbMbRaw = args.find((a) => a.startsWith('--max-db-mb='))?.slice('--max-db-mb='.length);
  const maxDbMb = maxDbMbRaw ? Math.max(500, Number(maxDbMbRaw)) : 5500;
  const resetCheckpoint = args.includes('--reset-checkpoint');
  const refreshManifest = args.includes('--refresh-manifest');

  if (!fs.existsSync(ROOT)) {
    throw new Error(`Diretório inacessível: ${ROOT}`);
  }

  console.log(`[ingest-devolucao] Escaneando ${ROOT} (wave=${wave}, concurrency=${concurrency}, maxDbMb=${maxDbMb})...`);
  const tScan = Date.now();
  const { candidates, ignoredDuringScan } = walkCandidates(wave, refreshManifest);
  const { processed, stats } = loadCheckpoint(resetCheckpoint);
  const pending = candidates.filter((c) => !processed.has(c.relPath));
  const slice = Number.isFinite(limit) ? pending.slice(0, limit) : pending;

  console.log(
    `[ingest-devolucao] Scan em ${((Date.now() - tScan) / 1000).toFixed(1)}s | suportados=${candidates.length} | já_checkpoint=${processed.size} | fila_execução=${slice.length} | ignorados_scan=${ignoredDuringScan}`,
  );

  const runId = `run-devolucao-${Date.now()}`;
  await prisma.$executeRaw`
    INSERT INTO fiorix_ia.ia_acervo_ingestao_run (
      id, fonte, onda, status, arquivos_total, arquivos_processados, pasta_atual, detalhes_json
    ) VALUES (
      ${runId}, 'DEVOLUCAO_7RI_ACERVO', ${wave === '1' ? 'ONDA_1_2025_2026_TEMATICAS' : 'ONDA_COMPLETA_ALL'},
      'EM_ANDAMENTO', ${candidates.length}, ${processed.size}, ${ROOT},
      ${JSON.stringify({ ignoredDuringScan, limit: Number.isFinite(limit) ? limit : null })}::jsonb
    );
  `;

  const batchMap = new Map<string, AggregatedTese>();
  let localDone = 0;
  let localOk = 0;
  let localIgn = 0;
  let localErr = 0;
  let lastFolder = '';
  let nextIdx = 0;
  let stopRequested = false;
  let motivoPausa: string | null = null;
  let lastDbCheckDone = 0;

  async function processOne(candidate: FileCandidate) {
    lastFolder = candidate.pastaOrigem;
    try {
      const rawText = await extractTextByMagicBytes(candidate);
      if (!rawText || rawText.trim().length < 60) {
        localIgn += 1;
        stats.arquivosIgnorados += 1;
      } else {
        const exigencias = segmentarNotaEmExigencias(rawText, {
          nomeArquivo: candidate.name,
          pastaOrigem: candidate.pastaOrigem,
          ano: candidate.year,
        });
        if (exigencias.length === 0) {
          localIgn += 1;
          stats.arquivosIgnorados += 1;
        } else {
          localOk += 1;
          stats.arquivosExtraidosOk += 1;
          for (const ex of exigencias) {
            const templateHash = sha256(ex.canonicalKey);
            const existing = batchMap.get(templateHash);
            if (existing) {
              existing.frequenciaTotal += 1;
              if (candidate.year >= 2025) existing.ocorrencias20252026 += 1;
              if (candidate.year < existing.primeiroAno) existing.primeiroAno = candidate.year;
              if (candidate.year > existing.ultimoAno) existing.ultimoAno = candidate.year;
              if (existing.ultimoAno >= 2025) {
                existing.statusVigencia = 'ATUAL_2025_2026';
                existing.conferirVigencia = false;
              } else if (existing.ultimoAno >= 2022) {
                existing.statusVigencia = 'RECENTE_2022_2024';
                existing.conferirVigencia = true;
              }
              existing.pastasOrigem.add(candidate.pastaOrigem);
              ex.normasCitadas.forEach((n) => existing.normasCitadas.add(n));
              ex.precedentesCitados.forEach((p) => existing.precedentesCitados.add(p));
            } else {
              batchMap.set(templateHash, {
                templateHash,
                id: `nd-${templateHash.slice(0, 20)}`,
                fator: ex.fator,
                tipoTitulo: ex.tipoTitulo,
                tituloCurto: ex.tituloCurto,
                textoExigenciaAnon: ex.textoExigenciaAnon,
                normasCitadas: new Set(ex.normasCitadas),
                precedentesCitados: new Set(ex.precedentesCitados),
                pastasOrigem: new Set([candidate.pastaOrigem]),
                frequenciaTotal: 1,
                ocorrencias20252026: candidate.year >= 2025 ? 1 : 0,
                primeiroAno: candidate.year,
                ultimoAno: candidate.year,
                statusVigencia: ex.statusVigencia,
                conferirVigencia: ex.conferirVigencia,
                amostraOrigemRelativa: candidate.relPath.slice(0, 240),
              });
            }
          }
        }
      }
    } catch {
      localErr += 1;
      stats.arquivosErro += 1;
    } finally {
      processed.add(candidate.relPath);
      localDone += 1;
      stats.arquivosProcessados += 1;
    }
  }

  let flushInFlight: Promise<void> | null = null;
  async function maybeFlushAndCheckpoint(force = false) {
    if (!force && localDone % 500 !== 0) return;
    if (flushInFlight) await flushInFlight;
    flushInFlight = (async () => {
      await flushAggregatedBatch(batchMap);
      stats.arquivosTotalVistos = candidates.length;
      saveCheckpoint(processed, stats);
      await prisma.$executeRaw`
        UPDATE fiorix_ia.ia_acervo_ingestao_run
        SET arquivos_processados = ${stats.arquivosProcessados},
            arquivos_extraidos_ok = ${stats.arquivosExtraidosOk},
            arquivos_ignorados = ${stats.arquivosIgnorados},
            arquivos_erro = ${stats.arquivosErro},
            pasta_atual = ${lastFolder},
            atualizado_em = now()
        WHERE id = ${runId};
      `;
      console.log(
        `[progresso] lote=${localDone}/${slice.length} | ok=${localOk} ign=${localIgn} err=${localErr} | pasta=${lastFolder}`,
      );
      if (localDone - lastDbCheckDone >= 2500 || force) {
        lastDbCheckDone = localDone;
        try {
          const szRows = await prisma.$queryRaw<Array<{ db_mb: number }>>`
            SELECT (pg_database_size(current_database()) / 1048576)::int AS db_mb;
          `;
          const dbMb = szRows[0]?.db_mb ?? 0;
          if (dbMb >= maxDbMb) {
            stopRequested = true;
            motivoPausa = 'LIMITE_DISCO_SEGURANCA';
            console.warn(
              `[trava-disco] Banco atingiu ${dbMb} MB >= limite ${maxDbMb} MB. Pausando graciosamente com checkpoint salvo.`,
            );
          }
        } catch {
          // Segue sem interromper por falha transitória na leitura de tamanho
        }
      }
    })();
    await flushInFlight;
    flushInFlight = null;
  }

  const workers = Array.from({ length: concurrency }, async () => {
    while (!stopRequested) {
      const idx = nextIdx;
      nextIdx += 1;
      if (idx >= slice.length) break;
      await processOne(slice[idx]);
      if (localDone % 500 === 0) {
        await maybeFlushAndCheckpoint(false);
      }
    }
  });

  await Promise.all(workers);
  await maybeFlushAndCheckpoint(true);

  // Embeddings das teses mais frequentes/atuais sem vetor
  let embeddingsGerados = 0;
  if (embedLimit > 0) {
    const pendentesEmb = await prisma.$queryRaw<
      Array<{
        id: string;
        fator: string;
        tipo_titulo: string;
        titulo_curto: string;
        texto_exigencia_anon: string;
      }>
    >`
      SELECT id, fator, tipo_titulo, titulo_curto, texto_exigencia_anon
      FROM fiorix_ia.ia_nota_devolutiva_acervo
      WHERE embedding IS NULL
      ORDER BY
        CASE status_vigencia_acervo
          WHEN 'ATUAL_2025_2026' THEN 0
          WHEN 'RECENTE_2022_2024' THEN 1
          ELSE 2
        END ASC,
        frequencia_total DESC
      LIMIT ${embedLimit};
    `;
    console.log(`[ingest-devolucao] Gerando embeddings para ${pendentesEmb.length} teses prioritárias...`);
    for (let i = 0; i < pendentesEmb.length; i += 6) {
      const part = pendentesEmb.slice(i, i + 6);
      const res = await Promise.all(
        part.map(async (row) => {
          const emb = await generateGeminiEmbedding768(
            `${row.fator} | ${row.tipo_titulo} | ${row.titulo_curto}\n${row.texto_exigencia_anon.slice(0, 1800)}`,
          );
          if (!emb) return false;
          const lit = formatarVectorSqlLiteral(emb, 768);
          if (!lit) return false;
          await prisma.$executeRaw`
            UPDATE fiorix_ia.ia_nota_devolutiva_acervo
            SET embedding = ${lit}::extensions.vector, atualizado_em = now()
            WHERE id = ${row.id};
          `;
          return true;
        }),
      );
      embeddingsGerados += res.filter(Boolean).length;
    }
  }

  // Auditoria automática LGPD pós-carga (DEVE ser 0!)
  const [lgpdCheck, acervoTotals] = await Promise.all([
    prisma.$queryRaw<Array<{ cpf_leaks: number; cnpj_leaks: number }>>`
      SELECT
        COUNT(*) FILTER (WHERE texto_exigencia_anon ~ '\\m[0-9]{3}\\.[0-9]{3}\\.[0-9]{3}-[0-9]{2}\\M')::int AS cpf_leaks,
        COUNT(*) FILTER (WHERE texto_exigencia_anon ~ '\\m[0-9]{2}\\.[0-9]{3}\\.[0-9]{3}/[0-9]{4}-[0-9]{2}\\M')::int AS cnpj_leaks
      FROM fiorix_ia.ia_nota_devolutiva_acervo;
    `,
    prisma.$queryRaw<
      Array<{ total: number; atuais: number; recentes: number; historicas: number; com_emb: number }>
    >`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status_vigencia_acervo = 'ATUAL_2025_2026')::int AS atuais,
        COUNT(*) FILTER (WHERE status_vigencia_acervo = 'RECENTE_2022_2024')::int AS recentes,
        COUNT(*) FILTER (WHERE status_vigencia_acervo = 'HISTORICA_CONFERIR_VIGENCIA')::int AS historicas,
        COUNT(*) FILTER (WHERE embedding IS NOT NULL)::int AS com_emb
      FROM fiorix_ia.ia_nota_devolutiva_acervo;
    `,
  ]);

  const cpfLeaks = lgpdCheck[0]?.cpf_leaks ?? 0;
  const cnpjLeaks = lgpdCheck[0]?.cnpj_leaks ?? 0;
  const statusFinal = stopRequested || slice.length < pending.length ? 'PAUSADO' : 'CONCLUIDO';

  await prisma.$executeRaw`
    UPDATE fiorix_ia.ia_acervo_ingestao_run
    SET status = ${statusFinal},
        teses_unicas_indexadas = ${acervoTotals[0]?.total ?? 0},
        teses_com_embedding = ${acervoTotals[0]?.com_emb ?? 0},
        detalhes_json = ${JSON.stringify({
          localDone,
          localOk,
          localIgn,
          localErr,
          motivoPausa,
          maxDbMb,
          restantesNaFila: pending.length - slice.length,
          embeddingsGeradosNesteRun: embeddingsGerados,
          cpfLeaks,
          cnpjLeaks,
          acervoTotals: acervoTotals[0] ?? {},
        })}::jsonb,
        atualizado_em = now(),
        finalizado_em = CASE WHEN ${statusFinal} = 'CONCLUIDO' THEN now() ELSE NULL END
    WHERE id = ${runId};
  `;

  console.log(
    JSON.stringify(
      {
        ok: true,
        runId,
        statusFinal,
        localDone,
        localOk,
        localIgn,
        localErr,
        restantesNaFila: pending.length - slice.length,
        embeddingsGerados,
        cpfLeaks,
        cnpjLeaks,
        acervoTotals: acervoTotals[0] ?? {},
      },
      null,
      2,
    ),
  );

  await prisma.$disconnect();
  if (cpfLeaks > 0 || cnpjLeaks > 0) {
    process.exitCode = 2;
  }
}

main().catch(async (err) => {
  console.error('[ingest-acervo-devolucao-7ri] ERRO:', err instanceof Error ? err.message : err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
