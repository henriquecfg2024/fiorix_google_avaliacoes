/**
 * Ingestão 100% Somente Leitura de `B:\henrique-dev\siplan_ia\vault`
 * (5 Blocos Base + 200 Prompts Mestres ITN 004 + 199 arquivos de Exemplos Anonimizados)
 * para `fiorix_ia.ia_prompt_ato_7ri` (Supabase PostgreSQL + pgvector).
 *
 * Uso:
 *   npx tsx scripts/ingest-siplania-prompts-7ri.ts [--skip-embeddings] [--vault=B:\henrique-dev\siplan_ia\vault]
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { formatarVectorSqlLiteral } from '../src/lib/qualificacao-registral/fiorix-ia-corpus';
import { REGRAS_ANTI_ERRO_7RI, lintPrompt7Ri } from '../src/lib/qualificacao-registral/linter-7ri';
import { parseExamplesFromMarkdown } from '../src/lib/qualificacao-registral/rtf-generator-7ri';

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

function sha256(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function parseSimpleFrontmatter(raw: string): { meta: Record<string, string | string[]>; body: string } {
  const norm = raw.replace(/\r\n/g, '\n');
  if (!norm.startsWith('---\n')) {
    return { meta: {}, body: norm };
  }
  const endIdx = norm.indexOf('\n---\n', 4);
  if (endIdx === -1) {
    return { meta: {}, body: norm };
  }
  const fmText = norm.slice(4, endIdx);
  const body = norm.slice(endIdx + 5).trim();
  const meta: Record<string, string | string[]> = {};

  let currentArrayKey: string | null = null;
  for (const rawLine of fmText.split('\n')) {
    const listMatch = rawLine.match(/^\s+-\s+(.*)$/);
    if (listMatch && currentArrayKey) {
      const val = listMatch[1].trim().replace(/^['"]|['"]$/g, '');
      const existing = meta[currentArrayKey];
      if (Array.isArray(existing)) existing.push(val);
      else meta[currentArrayKey] = [val];
      continue;
    }
    currentArrayKey = null;
    const kv = rawLine.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1];
    const valRaw = kv[2].trim();
    if (!valRaw) {
      meta[key] = [];
      currentArrayKey = key;
    } else if (valRaw.startsWith('[') && valRaw.endsWith(']')) {
      meta[key] = valRaw
        .slice(1, -1)
        .split(',')
        .map((x) => x.trim().replace(/^['"]|['"]$/g, ''))
        .filter(Boolean);
    } else {
      meta[key] = valRaw.replace(/^['"]|['"]$/g, '');
    }
  }
  return { meta, body };
}

function extractPromptBlock(body: string): string {
  const markerMatch = body.match(
    /<!--\s*SIPLAN_PROMPT_START\s*-->\s*```(?:text|markdown|md)?\n([\s\S]*?)```\s*<!--\s*SIPLAN_PROMPT_END\s*-->/i,
  );
  if (markerMatch?.[1]) return markerMatch[1].trim();
  const codeBlock = body.match(/```(?:text|markdown|md)?\n([\s\S]{100,}?)```/);
  if (codeBlock?.[1]) return codeBlock[1].trim();
  return body.trim();
}

function asStr(val: string | string[] | undefined, fallback = ''): string {
  if (typeof val === 'string') return val.trim() || fallback;
  if (Array.isArray(val) && val[0]) return val[0].trim();
  return fallback;
}

function asStrArr(val: string | string[] | undefined): string[] {
  if (Array.isArray(val)) return val.map((x) => x.replace(/^\[\[|\]\]$/g, '').trim()).filter(Boolean);
  if (typeof val === 'string' && val.trim()) return [val.replace(/^\[\[|\]\]$/g, '').trim()];
  return [];
}

function asIntOrNull(val: string | string[] | undefined): number | null {
  const s = asStr(val);
  if (!s) return null;
  const n = Number.parseInt(s, 10);
  return Number.isFinite(n) ? n : null;
}

function asIntArr(val: string | string[] | undefined): number[] {
  return asStrArr(val)
    .map((x) => Number.parseInt(x, 10))
    .filter((n) => Number.isFinite(n));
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

  const clean = text.replace(/\s+/g, ' ').trim().slice(0, 5000);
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
  const skipEmbeddings = args.includes('--skip-embeddings');
  const vaultArg = args.find((a) => a.startsWith('--vault='));
  const vaultRoot = vaultArg
    ? vaultArg.slice('--vault='.length)
    : 'B:\\henrique-dev\\siplan_ia\\vault';

  const blocosDir = path.join(vaultRoot, '01_BLOCOS_BASE');
  const promptsDir = path.join(vaultRoot, '02_PROMPTS_SIPLAN');
  const exemplosDir = path.join(vaultRoot, '03_EXEMPLOS_APOSTILA');

  if (!fs.existsSync(promptsDir)) {
    throw new Error(`Diretório não encontrado: ${promptsDir}`);
  }

  // 1. Carregar índice de exemplos anonimizados em memória (chave = slug lowercase)
  const exemplosMap = new Map<string, ReturnType<typeof parseExamplesFromMarkdown>>();
  let exemplosFilesCount = 0;
  if (fs.existsSync(exemplosDir)) {
    for (const file of fs.readdirSync(exemplosDir)) {
      if (!file.endsWith('.md')) continue;
      exemplosFilesCount += 1;
      const slug = file.replace(/\.md$/i, '').toLowerCase();
      const raw = fs.readFileSync(path.join(exemplosDir, file), 'utf8');
      exemplosMap.set(slug, parseExamplesFromMarkdown(raw));
    }
  }

  // 2. Coletar 5 Blocos Base + 200 Prompts Mestres
  type RecordToUpsert = {
    id: string;
    slug: string;
    codigoOrdem: string | null;
    siplanId: number | null;
    naturezaIdSiplan: number | null;
    codigoItn004: string | null;
    tipoAto: 'REGISTRO' | 'AVERBACAO' | 'BLOCO_BASE';
    nomeModelo: string;
    negocioJuridico: string;
    categoria: string | null;
    versao: string | null;
    status: string;
    webriPkIds: number[];
    blocosUtilizados: string[];
    tags: string[];
    promptMestreMd: string;
    exemplos: ReturnType<typeof parseExamplesFromMarkdown>;
    linterScore: number;
    hashSha256: string;
  };

  const records: RecordToUpsert[] = [];

  if (fs.existsSync(blocosDir)) {
    for (const file of fs.readdirSync(blocosDir).sort()) {
      if (!file.endsWith('.md')) continue;
      const raw = fs.readFileSync(path.join(blocosDir, file), 'utf8');
      const { meta, body } = parseSimpleFrontmatter(raw);
      const slug = `bloco-${file.replace(/\.md$/i, '')}`;
      const nome = asStr(meta.titulo, asStr(meta.id, file.replace(/\.md$/i, '')));
      records.push({
        id: `prm-${sha256(slug).slice(0, 20)}`,
        slug,
        codigoOrdem: null,
        siplanId: null,
        naturezaIdSiplan: null,
        codigoItn004: null,
        tipoAto: 'BLOCO_BASE',
        nomeModelo: nome,
        negocioJuridico: 'Bloco Base Redacional 7º RI',
        categoria: 'bloco-base',
        versao: asStr(meta.versao, '1.0.0'),
        status: 'ATIVO',
        webriPkIds: [],
        blocosUtilizados: [],
        tags: asStrArr(meta.tags),
        promptMestreMd: body,
        exemplos: [],
        linterScore: 100,
        hashSha256: sha256(body),
      });
    }
  }

  for (const file of fs.readdirSync(promptsDir).sort()) {
    if (!file.endsWith('.md')) continue;
    const raw = fs.readFileSync(path.join(promptsDir, file), 'utf8');
    const { meta, body } = parseSimpleFrontmatter(raw);
    const slug = file.replace(/\.md$/i, '');
    const promptText = extractPromptBlock(body);
    const codigoMatch = slug.match(/^(\d+[a-z]?)-/i);
    const categoria = asStr(meta.categoria).toLowerCase();
    const tipoAto: 'REGISTRO' | 'AVERBACAO' = categoria.includes('registro')
      ? 'REGISTRO'
      : 'AVERBACAO';

    const exemplosRel = asStrArr(meta.exemplos_relacionados);
    const exemplosColetados: ReturnType<typeof parseExamplesFromMarkdown> = [];
    for (const ref of exemplosRel) {
      const hit = exemplosMap.get(ref.replace(/\.md$/i, '').toLowerCase());
      if (hit && hit.length > 0) {
        exemplosColetados.push(...hit);
      }
    }
    if (exemplosColetados.length === 0) {
      const fallback = exemplosMap.get(`ex-${slug}`.toLowerCase());
      if (fallback) exemplosColetados.push(...fallback);
    }

    const lint = lintPrompt7Ri(promptText);
    const nomeModelo = asStr(meta.nome_modelo, asStr(meta.negocio_juridico, slug));

    records.push({
      id: `prm-${sha256(slug).slice(0, 20)}`,
      slug,
      codigoOrdem: codigoMatch ? codigoMatch[1] : null,
      siplanId: asIntOrNull(meta.siplan_id),
      naturezaIdSiplan: asIntOrNull(meta.natureza_id_siplan),
      codigoItn004: asStr(meta.codigo_itn004) || null,
      tipoAto,
      nomeModelo,
      negocioJuridico: asStr(meta.negocio_juridico, nomeModelo),
      categoria: categoria || null,
      versao: asStr(meta.versao, '1.0.0'),
      status: asStr(meta.status, 'ativo').toUpperCase(),
      webriPkIds: asIntArr(meta.webri_ids),
      blocosUtilizados: asStrArr(meta.blocos_utilizados),
      tags: asStrArr(meta.tags),
      promptMestreMd: promptText,
      exemplos: exemplosColetados.slice(0, 25),
      linterScore: lint.score,
      hashSha256: sha256(`${promptText}|${JSON.stringify(exemplosColetados.slice(0, 25))}`),
    });
  }

  const runId = `run-siplan-${Date.now()}`;
  await prisma.$executeRaw`
    INSERT INTO fiorix_ia.ia_acervo_ingestao_run (
      id, fonte, onda, status, arquivos_total, pasta_atual, detalhes_json
    ) VALUES (
      ${runId}, 'SIPLAN_IA_VAULT', 'COMPLETA', 'EM_ANDAMENTO', ${records.length}, ${vaultRoot},
      ${JSON.stringify({ exemplosFilesCount })}::jsonb
    );
  `;

  let upserted = 0;
  let scoreSum = 0;
  let registros = 0;
  let averbacoes = 0;
  let blocos = 0;
  let totalExemplosVinculados = 0;

  for (const r of records) {
    if (r.tipoAto === 'REGISTRO') registros += 1;
    else if (r.tipoAto === 'AVERBACAO') averbacoes += 1;
    else blocos += 1;
    scoreSum += r.linterScore;
    totalExemplosVinculados += r.exemplos.length;

    await prisma.$executeRaw`
      INSERT INTO fiorix_ia.ia_prompt_ato_7ri (
        id, slug, codigo_ordem, siplan_id, natureza_id_siplan, codigo_itn004,
        tipo_ato, nome_modelo, negocio_juridico, categoria, versao, status,
        webri_pk_ids, blocos_utilizados, tags, prompt_mestre_md,
        exemplos_json, regras_anti_erro_json, linter_score, hash_sha256, atualizado_em
      )
      VALUES (
        ${r.id}, ${r.slug}, ${r.codigoOrdem}, ${r.siplanId}, ${r.naturezaIdSiplan}, ${r.codigoItn004},
        ${r.tipoAto}, ${r.nomeModelo}, ${r.negocioJuridico}, ${r.categoria}, ${r.versao}, ${r.status},
        ${r.webriPkIds}::int[], ${r.blocosUtilizados}::text[], ${r.tags}::text[], ${r.promptMestreMd},
        ${JSON.stringify(r.exemplos)}::jsonb, ${JSON.stringify(REGRAS_ANTI_ERRO_7RI)}::jsonb,
        ${r.linterScore}, ${r.hashSha256}, now()
      )
      ON CONFLICT (slug) DO UPDATE SET
        codigo_ordem = EXCLUDED.codigo_ordem,
        siplan_id = EXCLUDED.siplan_id,
        natureza_id_siplan = EXCLUDED.natureza_id_siplan,
        codigo_itn004 = EXCLUDED.codigo_itn004,
        tipo_ato = EXCLUDED.tipo_ato,
        nome_modelo = EXCLUDED.nome_modelo,
        negocio_juridico = EXCLUDED.negocio_juridico,
        categoria = EXCLUDED.categoria,
        versao = EXCLUDED.versao,
        status = EXCLUDED.status,
        webri_pk_ids = EXCLUDED.webri_pk_ids,
        blocos_utilizados = EXCLUDED.blocos_utilizados,
        tags = EXCLUDED.tags,
        prompt_mestre_md = EXCLUDED.prompt_mestre_md,
        exemplos_json = EXCLUDED.exemplos_json,
        regras_anti_erro_json = EXCLUDED.regras_anti_erro_json,
        linter_score = EXCLUDED.linter_score,
        embedding = CASE
          WHEN fiorix_ia.ia_prompt_ato_7ri.hash_sha256 = EXCLUDED.hash_sha256
          THEN fiorix_ia.ia_prompt_ato_7ri.embedding
          ELSE NULL
        END,
        hash_sha256 = EXCLUDED.hash_sha256,
        atualizado_em = now();
    `;
    upserted += 1;
  }

  let embeddingsGerados = 0;
  if (!skipEmbeddings) {
    const pendentes = await prisma.$queryRaw<
      Array<{
        id: string;
        tipo_ato: string;
        nome_modelo: string;
        negocio_juridico: string;
        codigo_itn004: string | null;
        prompt_mestre_md: string;
      }>
    >`
      SELECT id, tipo_ato, nome_modelo, negocio_juridico, codigo_itn004, prompt_mestre_md
      FROM fiorix_ia.ia_prompt_ato_7ri
      WHERE embedding IS NULL
      ORDER BY tipo_ato ASC, slug ASC;
    `;

    // Concorrência controlada de 2 embeddings por vez (evita HTTP 429 do Gemini)
    for (let i = 0; i < pendentes.length; i += 2) {
      const slice = pendentes.slice(i, i + 2);
      const results = await Promise.all(
        slice.map(async (p) => {
          const emb = await generateGeminiEmbedding768(
            `${p.tipo_ato} | ${p.nome_modelo} | ${p.negocio_juridico} | ITN004:${p.codigo_itn004 || ''}\n${p.prompt_mestre_md.slice(0, 2800)}`,
          );
          if (!emb) return false;
          const lit = formatarVectorSqlLiteral(emb, 768);
          if (!lit) return false;
          await prisma.$executeRaw`
            UPDATE fiorix_ia.ia_prompt_ato_7ri
            SET embedding = ${lit}::extensions.vector, atualizado_em = now()
            WHERE id = ${p.id};
          `;
          return true;
        }),
      );
      embeddingsGerados += results.filter(Boolean).length;
      await new Promise((r) => setTimeout(r, 150));
    }
  }

  const avgScore = records.length > 0 ? Math.round(scoreSum / records.length) : 0;
  await prisma.$executeRaw`
    UPDATE fiorix_ia.ia_acervo_ingestao_run
    SET status = 'CONCLUIDO',
        arquivos_processados = ${upserted},
        arquivos_extraidos_ok = ${upserted},
        teses_unicas_indexadas = ${upserted},
        teses_com_embedding = ${embeddingsGerados},
        detalhes_json = ${JSON.stringify({
          blocos,
          registros,
          averbacoes,
          exemplosFilesCount,
          totalExemplosVinculados,
          linterScoreMedio: avgScore,
        })}::jsonb,
        atualizado_em = now(),
        finalizado_em = now()
    WHERE id = ${runId};
  `;

  console.log(
    JSON.stringify(
      {
        ok: true,
        runId,
        totalUpserted: upserted,
        blocos,
        registros,
        averbacoes,
        exemplosFilesCount,
        totalExemplosVinculados,
        linterScoreMedio: avgScore,
        embeddingsGerados,
      },
      null,
      2,
    ),
  );
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error('[ingest-siplania-prompts-7ri] ERRO:', err instanceof Error ? err.message : err);
  await prisma.$disconnect().catch(() => {});
  process.exit(1);
});
