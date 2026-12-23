/**
 * Gera vetores semânticos (pgvector 768d via gemini-embedding-001) em lotes
 * para as principais teses de `fiorix_ia.ia_nota_devolutiva_acervo` e
 * (opcionalmente) para `fiorix_ia.ia_prompt_ato_7ri`.
 *
 * Totalmente idempotente (seleciona apenas `WHERE embedding IS NULL`).
 * Nunca imprime segredos (GEMINI_API_KEY / DATABASE_URL).
 */

import fs from 'node:fs';
import path from 'node:path';
import { Prisma } from '@prisma/client';

function loadEnvFiles(): void {
  for (const file of ['.env', '.env.local']) {
    const full = path.join(process.cwd(), file);
    if (!fs.existsSync(full)) continue;
    for (const line of fs.readFileSync(full, 'utf8').split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const eq = t.indexOf('=');
      if (eq <= 0) continue;
      const k = t.slice(0, eq).trim();
      let v = t.slice(eq + 1).trim();
      if (
        (v.startsWith('"') && v.endsWith('"')) ||
        (v.startsWith("'") && v.endsWith("'"))
      ) {
        v = v.slice(1, -1);
      }
      if (!(k in process.env)) process.env[k] = v;
    }
  }
}

loadEnvFiles();

const EXPECTED_DIM = 768;
const MODEL = 'gemini-embedding-001';
const RETRY_DELAYS_MS = [15_000, 30_000, 45_000, 60_000, 65_000];

class DailyQuotaExhaustedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DailyQuotaExhaustedError';
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeL2(vec: number[]): number[] {
  let sumSq = 0;
  for (const v of vec) sumSq += v * v;
  const norm = Math.sqrt(sumSq);
  if (!Number.isFinite(norm) || norm === 0) return vec;
  return vec.map((v) => v / norm);
}

function formatVectorLiteral(vec: number[]): string {
  const scaled = vec.length === EXPECTED_DIM ? vec : normalizeL2(vec.slice(0, EXPECTED_DIM));
  if (scaled.length !== EXPECTED_DIM) {
    throw new Error(`Dimensão inválida de embedding: ${scaled.length}`);
  }
  return `[${scaled.map((v) => (Number.isFinite(v) ? v.toFixed(6) : '0')).join(',')}]`;
}

function getGeminiKey(): string {
  const key = (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    ''
  ).trim();
  if (!key) {
    throw new Error('GEMINI_API_KEY não encontrada em .env / .env.local.');
  }
  return key;
}

async function batchEmbedGemini768(
  texts: string[],
  apiKey: string,
  maxCharsPerText = 480,
): Promise<number[][]> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:batchEmbedContents?key=${encodeURIComponent(apiKey)}`;
  const body = JSON.stringify({
    requests: texts.map((text) => ({
      model: `models/${MODEL}`,
      content: {
        parts: [{ text: text.replace(/\s+/g, ' ').trim().slice(0, maxCharsPerText) }],
      },
      outputDimensionality: EXPECTED_DIM,
    })),
  });

  let lastStatus = 0;
  let lastMsg = '';
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
    let customWaitMs: number | null = null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30_000);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (res.ok) {
        const json = (await res.json()) as {
          embeddings?: Array<{ values?: number[] }>;
        };
        const embs = json?.embeddings;
        if (!Array.isArray(embs) || embs.length !== texts.length) {
          throw new Error(
            `Resposta batchEmbedContents inconsistente: esperado ${texts.length}, recebido ${Array.isArray(embs) ? embs.length : 0}`,
          );
        }
        return embs.map((item, idx) => {
          const vals = item?.values;
          if (!Array.isArray(vals) || vals.length < EXPECTED_DIM) {
            throw new Error(`Embedding ausente ou curto no item ${idx}`);
          }
          return vals.length === EXPECTED_DIM ? vals : normalizeL2(vals.slice(0, EXPECTED_DIM));
        });
      }

      lastStatus = res.status;
      lastMsg = (await res.text().catch(() => '')).slice(0, 2500);
      if (
        res.status === 429 &&
        /PerDay|per_day|GenerateRequestsPerDay|EmbedContentRequestsPerDay/i.test(lastMsg)
      ) {
        throw new DailyQuotaExhaustedError(
          `Cota diária da API Gemini atingida: ${lastMsg.slice(0, 220)}`,
        );
      }
      if (res.status === 429) {
        const match = lastMsg.match(/retryDelay["']?\s*:\s*["'](\d+(?:\.\d+)?)s["']/i);
        if (match?.[1]) {
          const sec = Number.parseFloat(match[1]);
          if (Number.isFinite(sec) && sec > 0) {
            customWaitMs = Math.min(70_000, Math.ceil(sec * 1000) + 2500);
          }
        }
      }
      if (res.status !== 429 && res.status < 500) {
        throw new Error(`Erro HTTP ${res.status} na API Gemini: ${lastMsg.slice(0, 200)}`);
      }
    } catch (err) {
      if (err instanceof DailyQuotaExhaustedError) throw err;
      if (attempt === RETRY_DELAYS_MS.length) {
        throw err;
      }
      lastMsg = err instanceof Error ? err.message : String(err);
    }

    if (attempt < RETRY_DELAYS_MS.length) {
      const waitMs = customWaitMs ?? RETRY_DELAYS_MS[attempt]!;
      console.warn(
        `[embed-acervo] retry ${attempt + 1}/${RETRY_DELAYS_MS.length} após ${(waitMs / 1000).toFixed(1)}s (status=${lastStatus || 'net'}): ${lastMsg.slice(0, 140)}`,
      );
      await sleep(waitMs);
    }
  }

  throw new Error(`Falha após retries (status=${lastStatus}): ${lastMsg.slice(0, 200)}`);
}

async function getDbSizeMb(
  prisma: import('@prisma/client').PrismaClient,
): Promise<number> {
  const rows = await prisma.$queryRaw<Array<{ db_mb: number }>>`
    SELECT ROUND((pg_database_size(current_database())::numeric / 1048576), 1)::float AS db_mb;
  `;
  return rows[0]?.db_mb ?? 0;
}

async function main() {
  const args = process.argv.slice(2);
  const limitRaw = args.find((a) => a.startsWith('--limit='))?.slice('--limit='.length);
  const limitParsed = limitRaw !== undefined ? Number.parseInt(limitRaw, 10) : 5000;
  const limit = Number.isFinite(limitParsed) ? Math.max(0, limitParsed) : 5000;
  const batchRaw = args.find((a) => a.startsWith('--batch-size='))?.slice('--batch-size='.length);
  const batchSize = Math.max(1, Math.min(100, Number.parseInt(batchRaw ?? '25', 10) || 25));
  const scopeRaw = args.find((a) => a.startsWith('--scope='))?.slice('--scope='.length);
  const scope: 'atuais' | 'recentes' | 'all' =
    scopeRaw === 'recentes' ? 'recentes' : scopeRaw === 'all' ? 'all' : 'atuais';
  const maxDbMbRaw = args.find((a) => a.startsWith('--max-db-mb='))?.slice('--max-db-mb='.length);
  const maxDbMb = Math.max(500, Number.parseInt(maxDbMbRaw ?? '5500', 10) || 5500);
  const delayRaw = args.find((a) => a.startsWith('--delay-ms='))?.slice('--delay-ms='.length);
  const delayMs = Math.max(0, Number.parseInt(delayRaw ?? '6500', 10) || 6500);
  const minFreqRaw = args.find((a) => a.startsWith('--min-freq='))?.slice('--min-freq='.length);
  const minFreq = Math.max(1, Number.parseInt(minFreqRaw ?? '1', 10) || 1);
  const includePrompts = args.includes('--include-prompts');
  const includeNormas = args.includes('--include-normas');

  const apiKey = getGeminiKey();
  const { prisma } = await import('../src/lib/prisma');
  const { garantirSeedBaseFiorixIa } = await import(
    '../src/lib/qualificacao-registral/fiorix-ia-engine'
  );
  const startedAt = Date.now();
  let normasVetorizadasAgora = 0;
  let promptsVetorizadosAgora = 0;
  let tesesVetorizadasAgora = 0;
  let pausadoPorDisco = false;
  let pausadoPorCotaDiaria = false;

  try {
    console.log(
      `[embed-acervo] Iniciando (model=${MODEL}, scope=${scope}, minFreq=${minFreq}, limit=${limit}, batchSize=${batchSize}, includeNormas=${includeNormas}, includePrompts=${includePrompts}, maxDbMb=${maxDbMb}, delayMs=${delayMs})`,
    );

    // 0) Completa seed canônico + dispositivos em `ia_norma_dispositivo_chunk`
    if (includeNormas) {
      await garantirSeedBaseFiorixIa();
      const normasPendentes = await prisma.$queryRaw<
        Array<{
          id: string;
          identificacao: string;
          codigo_dispositivo: string;
          texto_integral: string;
          resumo_pratico: string | null;
        }>
      >`
        SELECT c.id, n.identificacao, c.codigo_dispositivo, c.texto_integral, c.resumo_pratico
        FROM fiorix_ia.ia_norma_dispositivo_chunk c
        INNER JOIN fiorix_ia.ia_norma n ON n.id = c.norma_id
        WHERE c.embedding IS NULL
          AND c.status IN ('VIGENTE', 'A_VALIDAR')
        ORDER BY
          CASE WHEN c.status = 'VIGENTE' THEN 0 ELSE 1 END ASC,
          CASE WHEN c.norma_id LIKE 'seed-%' THEN 0 ELSE 1 END ASC,
          n.identificacao ASC,
          c.codigo_dispositivo ASC;
      `;

      console.log(`[embed-normas] Dispositivos sem embedding: ${normasPendentes.length}`);
      for (let i = 0; i < normasPendentes.length; i += batchSize) {
        const chunk = normasPendentes.slice(i, i + batchSize);
        const texts = chunk.map(
          (p) =>
            `${p.identificacao} | ${p.codigo_dispositivo}\n${p.texto_integral}${p.resumo_pratico ? `\nPrática: ${p.resumo_pratico}` : ''}`,
        );
        let vectors: number[][];
        try {
          vectors = await batchEmbedGemini768(texts, apiKey, 1600);
        } catch (err) {
          if (err instanceof DailyQuotaExhaustedError) {
            console.warn(`[embed-normas] ${err.message} Pausando com segurança.`);
            pausadoPorCotaDiaria = true;
            break;
          }
          throw err;
        }
        const values = chunk.map((p, idx) =>
          Prisma.sql`(${p.id}, ${formatVectorLiteral(vectors[idx]!) }::extensions.vector)`,
        );
        await prisma.$executeRaw`
          UPDATE fiorix_ia.ia_norma_dispositivo_chunk AS t
          SET embedding = v.vec,
              atualizado_em = now()
          FROM (VALUES ${Prisma.join(values)}) AS v(id, vec)
          WHERE t.id = v.id;
        `;
        normasVetorizadasAgora += chunk.length;
        console.log(`[embed-normas] ok=${normasVetorizadasAgora}/${normasPendentes.length}`);
        if (delayMs > 0 && i + batchSize < normasPendentes.length) {
          await sleep(delayMs);
        }
      }
    }

    // 1) Completa prompts em `ia_prompt_ato_7ri`
    if (includePrompts && !pausadoPorCotaDiaria) {
      const promptsPendentes = await prisma.$queryRaw<
        Array<{
          id: string;
          tipo_ato: string;
          nome_modelo: string;
          negocio_juridico: string;
          prompt_snippet: string;
        }>
      >`
        SELECT
          id,
          tipo_ato,
          nome_modelo,
          negocio_juridico,
          LEFT(prompt_mestre_md, 1500) AS prompt_snippet
        FROM fiorix_ia.ia_prompt_ato_7ri
        WHERE embedding IS NULL
        ORDER BY id ASC;
      `;

      console.log(`[embed-acervo] Prompts sem embedding: ${promptsPendentes.length}`);
      for (let i = 0; i < promptsPendentes.length; i += batchSize) {
        const chunk = promptsPendentes.slice(i, i + batchSize);
        const texts = chunk.map(
          (p) => `${p.tipo_ato} | ${p.nome_modelo} | ${p.negocio_juridico}\n${p.prompt_snippet}`,
        );
        let vectors: number[][];
        try {
          vectors = await batchEmbedGemini768(texts, apiKey, 1600);
        } catch (err) {
          if (err instanceof DailyQuotaExhaustedError) {
            console.warn(`[embed-prompts] ${err.message} Pausando com segurança.`);
            pausadoPorCotaDiaria = true;
            break;
          }
          throw err;
        }
        const values = chunk.map((p, idx) =>
          Prisma.sql`(${p.id}, ${formatVectorLiteral(vectors[idx]!)}::extensions.vector)`,
        );

        await prisma.$executeRaw`
          UPDATE fiorix_ia.ia_prompt_ato_7ri AS t
          SET embedding = v.vec,
              atualizado_em = now()
          FROM (VALUES ${Prisma.join(values)}) AS v(id, vec)
          WHERE t.id = v.id;
        `;
        promptsVetorizadosAgora += chunk.length;
        console.log(
          `[embed-prompts] ok=${promptsVetorizadosAgora}/${promptsPendentes.length}`,
        );
        if (delayMs > 0 && i + batchSize < promptsPendentes.length) {
          await sleep(delayMs);
        }
      }
    }

    // 2) Vetoriza as principais teses de `ia_nota_devolutiva_acervo`
    if (limit > 0 && !pausadoPorCotaDiaria) {
      const scopeWhere =
        scope === 'atuais'
          ? Prisma.sql`status_vigencia_acervo = 'ATUAL_2025_2026'`
          : scope === 'recentes'
            ? Prisma.sql`status_vigencia_acervo IN ('ATUAL_2025_2026', 'RECENTE_2022_2024')`
            : Prisma.sql`TRUE`;
      const freqWhere = minFreq > 1 ? Prisma.sql`AND frequencia_total >= ${minFreq}` : Prisma.empty;

      const candidatos = await prisma.$queryRaw<
        Array<{
          id: string;
          fator: string;
          tipo_titulo: string;
          titulo_curto: string;
          texto_snippet: string;
          normas_citadas: string[];
        }>
      >`
        SELECT
          id,
          fator,
          tipo_titulo,
          titulo_curto,
          LEFT(texto_exigencia_anon, 320) AS texto_snippet,
          normas_citadas
        FROM fiorix_ia.ia_nota_devolutiva_acervo
        WHERE ${scopeWhere}
          ${freqWhere}
          AND embedding IS NULL
        ORDER BY
          ocorrencias_2025_2026 DESC,
          frequencia_total DESC,
          COALESCE(array_length(normas_citadas, 1), 0) DESC,
          ultimo_ano DESC,
          id ASC
        LIMIT ${limit};
      `;

      const totalLotes = Math.ceil(candidatos.length / batchSize);
      console.log(
        `[embed-acervo] Teses selecionadas (${scope}): ${candidatos.length} em ${totalLotes} lote(s)`,
      );

      let ultimoDbMb = await getDbSizeMb(prisma);
      for (let loteIdx = 0; loteIdx < totalLotes; loteIdx += 1) {
        const start = loteIdx * batchSize;
        const chunk = candidatos.slice(start, start + batchSize);
        const texts = chunk.map((r) => {
          const normas = Array.isArray(r.normas_citadas) ? r.normas_citadas.join(', ') : '';
          return `${r.fator} | ${r.tipo_titulo} | ${r.titulo_curto}\n${r.texto_snippet}${normas ? `\nNormas: ${normas}` : ''}`;
        });

        let vectors: number[][];
        try {
          vectors = await batchEmbedGemini768(texts, apiKey, 480);
        } catch (err) {
          if (err instanceof DailyQuotaExhaustedError) {
            console.warn(`[embed-acervo] ${err.message} Pausando com segurança.`);
            pausadoPorCotaDiaria = true;
            break;
          }
          throw err;
        }
        const values = chunk.map((r, idx) =>
          Prisma.sql`(${r.id}, ${formatVectorLiteral(vectors[idx]!)}::extensions.vector)`,
        );

        const executeUpdate = () =>
          prisma.$executeRaw`
            UPDATE fiorix_ia.ia_nota_devolutiva_acervo AS t
            SET embedding = v.vec,
                atualizado_em = now()
            FROM (VALUES ${Prisma.join(values)}) AS v(id, vec)
            WHERE t.id = v.id;
          `;
        try {
          await executeUpdate();
        } catch (dbErr) {
          console.warn(
            `[embed-acervo] reconectando ao pooler após erro transitório: ${dbErr instanceof Error ? dbErr.message.slice(0, 120) : String(dbErr)}`,
          );
          await sleep(1500);
          await executeUpdate();
        }

        tesesVetorizadasAgora += chunk.length;
        const loteNum = loteIdx + 1;
        if (loteNum % 10 === 0 || loteNum === totalLotes) {
          try {
            ultimoDbMb = await getDbSizeMb(prisma);
          } catch {
            // Ignora falha transitória na leitura do tamanho do banco
          }
          console.log(
            `[embed-acervo] lote=${loteNum}/${totalLotes} | ok=${tesesVetorizadasAgora}/${candidatos.length} | dbMb=${ultimoDbMb}`,
          );
          if (ultimoDbMb >= maxDbMb) {
            console.warn(
              `[embed-acervo] Trava de disco acionada (dbMb=${ultimoDbMb} >= maxDbMb=${maxDbMb}). Pausando com segurança.`,
            );
            pausadoPorDisco = true;
            break;
          }
        } else if (loteNum % 2 === 0) {
          console.log(
            `[embed-acervo] lote=${loteNum}/${totalLotes} | ok=${tesesVetorizadasAgora}/${candidatos.length}`,
          );
        }

        if (delayMs > 0 && loteNum < totalLotes) {
          await sleep(delayMs);
        }
      }
    }

    const totaisAcervoRows = await prisma.$queryRaw<
      Array<{
        total: number;
        atuais: number;
        atuais_com_emb: number;
        atuais_freq3: number;
        atuais_freq3_com_emb: number;
        atuais_freq2: number;
        atuais_freq2_com_emb: number;
        total_com_emb: number;
        acervo_mb: number;
        db_mb: number;
      }>
    >`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status_vigencia_acervo = 'ATUAL_2025_2026')::int AS atuais,
        COUNT(*) FILTER (WHERE status_vigencia_acervo = 'ATUAL_2025_2026' AND embedding IS NOT NULL)::int AS atuais_com_emb,
        COUNT(*) FILTER (WHERE status_vigencia_acervo = 'ATUAL_2025_2026' AND frequencia_total >= 3)::int AS atuais_freq3,
        COUNT(*) FILTER (WHERE status_vigencia_acervo = 'ATUAL_2025_2026' AND frequencia_total >= 3 AND embedding IS NOT NULL)::int AS atuais_freq3_com_emb,
        COUNT(*) FILTER (WHERE status_vigencia_acervo = 'ATUAL_2025_2026' AND frequencia_total >= 2)::int AS atuais_freq2,
        COUNT(*) FILTER (WHERE status_vigencia_acervo = 'ATUAL_2025_2026' AND frequencia_total >= 2 AND embedding IS NOT NULL)::int AS atuais_freq2_com_emb,
        COUNT(*) FILTER (WHERE embedding IS NOT NULL)::int AS total_com_emb,
        ROUND((pg_total_relation_size('fiorix_ia.ia_nota_devolutiva_acervo')::numeric / 1048576), 1)::float AS acervo_mb,
        ROUND((pg_database_size(current_database())::numeric / 1048576), 1)::float AS db_mb
      FROM fiorix_ia.ia_nota_devolutiva_acervo;
    `;

    const totaisNormasRows = await prisma.$queryRaw<
      Array<{ total: number; ativos: number; com_emb: number; ativos_com_emb: number }>
    >`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status IN ('VIGENTE', 'A_VALIDAR'))::int AS ativos,
        COUNT(*) FILTER (WHERE embedding IS NOT NULL)::int AS com_emb,
        COUNT(*) FILTER (WHERE status IN ('VIGENTE', 'A_VALIDAR') AND embedding IS NOT NULL)::int AS ativos_com_emb
      FROM fiorix_ia.ia_norma_dispositivo_chunk;
    `;

    const totaisPromptsRows = await prisma.$queryRaw<
      Array<{ total: number; com_emb: number }>
    >`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE embedding IS NOT NULL)::int AS com_emb
      FROM fiorix_ia.ia_prompt_ato_7ri;
    `;

    const duracaoSegundos = Number(((Date.now() - startedAt) / 1000).toFixed(1));
    const a = totaisAcervoRows[0];
    const n = totaisNormasRows[0];
    const p = totaisPromptsRows[0];

    console.log(
      JSON.stringify(
        {
          ok: true,
          pausadoPorDisco,
          pausadoPorCotaDiaria,
          model: MODEL,
          normasVetorizadasAgora,
          promptsVetorizadosAgora,
          tesesVetorizadasAgora,
          totaisNormas: {
            total: n?.total ?? 0,
            ativos: n?.ativos ?? 0,
            comEmb: n?.com_emb ?? 0,
            ativosComEmb: n?.ativos_com_emb ?? 0,
          },
          totaisAcervo: {
            total: a?.total ?? 0,
            atuais: a?.atuais ?? 0,
            atuaisComEmb: a?.atuais_com_emb ?? 0,
            atuaisFreqGe3: a?.atuais_freq3 ?? 0,
            atuaisFreqGe3ComEmb: a?.atuais_freq3_com_emb ?? 0,
            atuaisFreqGe2: a?.atuais_freq2 ?? 0,
            atuaisFreqGe2ComEmb: a?.atuais_freq2_com_emb ?? 0,
            totalComEmb: a?.total_com_emb ?? 0,
          },
          totaisPrompts: {
            total: p?.total ?? 0,
            comEmb: p?.com_emb ?? 0,
          },
          dbMb: a?.db_mb ?? 0,
          acervoMb: a?.acervo_mb ?? 0,
          duracaoSegundos,
        },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('[embed-acervo] ERRO:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
