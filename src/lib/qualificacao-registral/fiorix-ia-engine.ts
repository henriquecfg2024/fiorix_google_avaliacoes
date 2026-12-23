import crypto from 'node:crypto';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import type { FatorExigenciaNota } from './dossie-workspace';
import { inferirFatorExigencia } from './modelos-nota-engine';
import {
  CORPUS_CANONICO_7RI,
  TIPO_NORMA_LABELS,
  TOTAL_DISPOSITIVOS_CANONICOS_7RI,
  combinarRankingRrf,
  formatarVectorSqlLiteral,
  inferirEsferaPorTipoNorma,
  mapearStatusRadarParaIa,
  mapearTipoRadarParaIa,
  particionarTextoEmDispositivos,
  validarCitacoesClosedBook,
  validarUrlOficialSegura,
  type AcervoNotaDevolutivaHitDTO,
  type EsferaFiorixIa,
  type FiorixIaChunkCitacaoDTO,
  type FiorixIaEstatisticasDTO,
  type FiorixIaNormaResumoDTO,
  type FiorixIaRespostaAssistenteDTO,
  type FiorixIaSugestaoExigenciaDTO,
  type PromptAto7RiResumoDTO,
  type StatusNormaFiorixIa,
  type TipoNormaFiorixIa,
} from './fiorix-ia-corpus';

const EXPECTED_EMBEDDING_DIM = 768;
const FATORES_VALIDOS = new Set<FatorExigenciaNota>([
  'DISPONIBILIDADE',
  'CONTINUIDADE',
  'ESPECIALIDADE',
  'QUALIFICACAO_REPRESENTACAO',
  'FISCAL_TRIBUTARIO',
  'FORMALIDADE',
]);

function sha256Hex(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function makeStableId(prefix: string, raw: string): string {
  return `${prefix}-${sha256Hex(raw).slice(0, 20)}`;
}

function normalizeL2(vec: number[]): number[] {
  let sumSq = 0;
  for (const v of vec) sumSq += v * v;
  const norm = Math.sqrt(sumSq);
  if (!Number.isFinite(norm) || norm === 0) return vec;
  return vec.map((v) => v / norm);
}

function getGeminiKey(): string {
  return (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    ''
  ).trim();
}

function getOpenAiKey(): string {
  return (process.env.OPENAI_API_KEY || '').trim();
}

export function getEmbeddingProviderConfigurado(): 'GEMINI' | 'OPENAI' | null {
  if (getGeminiKey()) return 'GEMINI';
  if (getOpenAiKey()) return 'OPENAI';
  return null;
}

/**
 * Gera embedding de 768 dimensões usando Gemini ou OpenAI quando a chave estiver configurada.
 * Retorna `null` silenciosamente quando nenhuma chave de IA estiver presente no ambiente.
 */
export async function gerarEmbedding768(
  texto: string,
): Promise<{ vector: number[]; provider: string } | null> {
  const clean = texto.replace(/\s+/g, ' ').trim().slice(0, 6000);
  if (!clean) return null;

  const geminiKey = getGeminiKey();
  if (geminiKey) {
    try {
      const genAI = new GoogleGenerativeAI(geminiKey);
      for (const modelName of ['gemini-embedding-001', 'text-embedding-004']) {
        try {
          const model = genAI.getGenerativeModel({ model: modelName });
          const reqPromise = model.embedContent(clean);
          const timeoutPromise = new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Timeout embedding Gemini (6s)')), 6000),
          );
          const res = await Promise.race([reqPromise, timeoutPromise]);
          const vals = res.embedding?.values;
          if (Array.isArray(vals) && vals.length >= EXPECTED_EMBEDDING_DIM) {
            const vec =
              vals.length === EXPECTED_EMBEDDING_DIM
                ? vals
                : normalizeL2(vals.slice(0, EXPECTED_EMBEDDING_DIM));
            return { vector: vec, provider: `gemini:${modelName}` };
          }
        } catch {
          // Tenta próximo modelo Gemini
        }
      }
    } catch {
      // Fallback para OpenAI ou FTS determinístico
    }
  }

  const openAiKey = getOpenAiKey();
  if (openAiKey) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      const res = await fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openAiKey}`,
        },
        body: JSON.stringify({
          model: 'text-embedding-3-small',
          dimensions: EXPECTED_EMBEDDING_DIM,
          input: clean,
        }),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));
      if (res.ok) {
        const json = (await res.json()) as { data?: Array<{ embedding?: number[] }> };
        const vals = json?.data?.[0]?.embedding;
        if (Array.isArray(vals) && vals.length === EXPECTED_EMBEDDING_DIM) {
          return { vector: vals, provider: 'openai:text-embedding-3-small' };
        }
      }
    } catch {
      // Fallback para FTS determinístico
    }
  }

  return null;
}

/**
 * Garante que o corpus canônico inicial do 7º RI esteja presente em `fiorix_ia`.
 * Idempotente e seguro para múltiplas chamadas.
 */
export async function garantirSeedBaseFiorixIa(): Promise<void> {
  const [normaRows, chunkRows] = await Promise.all([
    prisma.$queryRaw<Array<{ total: number }>>`
      SELECT COUNT(*)::int AS total FROM fiorix_ia.ia_norma WHERE id LIKE 'seed-%';
    `,
    prisma.$queryRaw<Array<{ total: number }>>`
      SELECT COUNT(*)::int AS total FROM fiorix_ia.ia_norma_dispositivo_chunk WHERE norma_id LIKE 'seed-%';
    `,
  ]);
  if (
    (normaRows[0]?.total ?? 0) >= CORPUS_CANONICO_7RI.length &&
    (chunkRows[0]?.total ?? 0) >= TOTAL_DISPOSITIVOS_CANONICOS_7RI
  ) {
    return;
  }

  for (const norma of CORPUS_CANONICO_7RI) {
    const normaHash = sha256Hex(
      `${norma.identificacao}|${norma.titulo}|${norma.dispositivos.map((d) => d.textoIntegral).join('|')}`,
    );

    await prisma.$executeRaw`
      INSERT INTO fiorix_ia.ia_norma (
        id, tipo_norma, esfera, identificacao, titulo, orgao_emissor,
        status, vigencia_inicio, url_oficial, hash_sha256, versao, resumo_executivo
      )
      VALUES (
        ${norma.id},
        ${norma.tipoNorma},
        ${norma.esfera},
        ${norma.identificacao},
        ${norma.titulo},
        ${norma.orgaoEmissor},
        ${norma.status},
        ${norma.vigenciaInicio ? Prisma.sql`${norma.vigenciaInicio}::date` : Prisma.sql`NULL`},
        ${norma.urlOficial},
        ${normaHash},
        1,
        ${norma.resumoExecutivo}
      )
      ON CONFLICT (identificacao, versao) DO NOTHING;
    `;

    // Busca o id efetivo (caso já existisse com outro id)
    const normaRow = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM fiorix_ia.ia_norma
      WHERE identificacao = ${norma.identificacao} AND versao = 1
      LIMIT 1;
    `;
    const targetNormaId = normaRow[0]?.id ?? norma.id;

    for (const disp of norma.dispositivos) {
      const chunkId = makeStableId('chk', `${targetNormaId}:${disp.codigoDispositivo}`);
      const chunkHash = sha256Hex(`${disp.codigoDispositivo}|${disp.textoIntegral}|${disp.resumoPratico}`);
      await prisma.$executeRaw`
        INSERT INTO fiorix_ia.ia_norma_dispositivo_chunk (
          id, norma_id, codigo_dispositivo, caminho_hierarquico,
          texto_integral, resumo_pratico, status, vigencia_inicio, chunk_hash_sha256
        )
        VALUES (
          ${chunkId},
          ${targetNormaId},
          ${disp.codigoDispositivo},
          ${disp.caminhoHierarquico},
          ${disp.textoIntegral},
          ${disp.resumoPratico},
          ${norma.status},
          ${norma.vigenciaInicio ? Prisma.sql`${norma.vigenciaInicio}::date` : Prisma.sql`NULL`},
          ${chunkHash}
        )
        ON CONFLICT (norma_id, codigo_dispositivo) DO NOTHING;
      `;
    }
  }
}

/**
 * Gera embeddings de 768 dimensões em lote usando `gemini-embedding-001:batchEmbedContents`.
 * Em caso de erro de cota/429, retorna `quotaExceeded: true` sem lançar exceção para que a
 * sincronização das normas do Radar sempre conclua com sucesso.
 */
async function gerarEmbeddingsLoteGemini768(
  textos: string[],
): Promise<{
  vectors: number[][];
  provider: string | null;
  quotaExceeded: boolean;
}> {
  const geminiKey = getGeminiKey();
  if (!geminiKey || textos.length === 0) {
    return { vectors: [], provider: null, quotaExceeded: false };
  }

  const modelName = 'gemini-embedding-001';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:batchEmbedContents?key=${encodeURIComponent(geminiKey)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: textos.map((text) => ({
          model: `models/${modelName}`,
          content: {
            parts: [{ text: text.replace(/\s+/g, ' ').trim().slice(0, 1800) }],
          },
          outputDimensionality: EXPECTED_EMBEDDING_DIM,
        })),
      }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));

    if (res.status === 429) {
      return { vectors: [], provider: null, quotaExceeded: true };
    }
    if (!res.ok) {
      return { vectors: [], provider: null, quotaExceeded: false };
    }
    const json = (await res.json()) as {
      embeddings?: Array<{ values?: number[] }>;
    };
    const embs = json?.embeddings;
    if (!Array.isArray(embs) || embs.length !== textos.length) {
      return { vectors: [], provider: null, quotaExceeded: false };
    }
    const vectors: number[][] = [];
    for (const item of embs) {
      const vals = item?.values;
      if (!Array.isArray(vals) || vals.length < EXPECTED_EMBEDDING_DIM) {
        return { vectors: [], provider: null, quotaExceeded: false };
      }
      vectors.push(
        vals.length === EXPECTED_EMBEDDING_DIM
          ? vals
          : normalizeL2(vals.slice(0, EXPECTED_EMBEDDING_DIM)),
      );
    }
    return { vectors, provider: `gemini:${modelName}`, quotaExceeded: false };
  } catch {
    return { vectors: [], provider: null, quotaExceeded: false };
  }
}

/**
 * Sincroniza uma norma individual do Radar Normativo (`/aprenda-mais/radar`) para `fiorix_ia`.
 * Evita colisão na PK `ia_norma_pkey` quando o tipo/identificação da norma é editado no Radar.
 */
export async function syncNormaRadarParaFiorixIa(normaId: string): Promise<boolean> {
  const norma = await prisma.aprendaMaisNorma.findUnique({
    where: { id: normaId },
    include: { dispositivos: { orderBy: { ordem: 'asc' }, take: 60 } },
  });
  if (!norma) return false;

  const tipoNorma = mapearTipoRadarParaIa(norma.tipo, norma.esfera);
  const esfera: EsferaFiorixIa =
    norma.esfera === 'ESTADUAL'
      ? 'ESTADUAL_SP'
      : norma.esfera === 'MUNICIPAL'
      ? 'MUNICIPAL_SP'
      : 'FEDERAL';
  const statusIa = mapearStatusRadarParaIa(norma.status);
  const identificacao = `Radar: ${norma.tipo.replace(/_/g, ' ')} ${norma.numero}/${norma.ano}`;
  const iaId = makeStableId('radar', norma.id);
  const vigIso = norma.dataPublicacao ? norma.dataPublicacao.toISOString().slice(0, 10) : null;
  const resumoExec = norma.ementa.slice(0, 800);

  // Verifica primeiro por PK ou vínculo ao AprendaMaisNorma para evitar colisão em ia_norma_pkey
  const existingByLink = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM fiorix_ia.ia_norma
    WHERE id = ${iaId} OR aprenda_mais_norma_id = ${norma.id}
    LIMIT 1;
  `;

  let effectiveNormaId = existingByLink[0]?.id ?? '';

  if (effectiveNormaId) {
    try {
      await prisma.$executeRaw`
        UPDATE fiorix_ia.ia_norma
        SET tipo_norma = ${tipoNorma},
            esfera = ${esfera},
            identificacao = ${identificacao},
            titulo = ${norma.titulo},
            orgao_emissor = ${norma.orgao},
            status = ${statusIa},
            vigencia_inicio = ${vigIso ? Prisma.sql`${vigIso}::date` : Prisma.sql`NULL`},
            url_oficial = ${norma.fonteUrl},
            hash_sha256 = ${norma.hashConteudo},
            aprenda_mais_norma_id = ${norma.id},
            resumo_executivo = ${resumoExec},
            atualizado_em = now()
        WHERE id = ${effectiveNormaId};
      `;
    } catch {
      // Se outra norma já usar a mesma identificação, mantém a identificação atual e atualiza os demais campos
      await prisma.$executeRaw`
        UPDATE fiorix_ia.ia_norma
        SET tipo_norma = ${tipoNorma},
            esfera = ${esfera},
            titulo = ${norma.titulo},
            orgao_emissor = ${norma.orgao},
            status = ${statusIa},
            vigencia_inicio = ${vigIso ? Prisma.sql`${vigIso}::date` : Prisma.sql`NULL`},
            url_oficial = ${norma.fonteUrl},
            hash_sha256 = ${norma.hashConteudo},
            aprenda_mais_norma_id = ${norma.id},
            resumo_executivo = ${resumoExec},
            atualizado_em = now()
        WHERE id = ${effectiveNormaId};
      `;
    }
  } else {
    await prisma.$executeRaw`
      INSERT INTO fiorix_ia.ia_norma (
        id, tipo_norma, esfera, identificacao, titulo, orgao_emissor,
        status, vigencia_inicio, url_oficial, hash_sha256, versao,
        aprenda_mais_norma_id, resumo_executivo, atualizado_em
      )
      VALUES (
        ${iaId},
        ${tipoNorma},
        ${esfera},
        ${identificacao},
        ${norma.titulo},
        ${norma.orgao},
        ${statusIa},
        ${vigIso ? Prisma.sql`${vigIso}::date` : Prisma.sql`NULL`},
        ${norma.fonteUrl},
        ${norma.hashConteudo},
        1,
        ${norma.id},
        ${resumoExec},
        now()
      )
      ON CONFLICT (identificacao, versao) DO UPDATE SET
        tipo_norma = EXCLUDED.tipo_norma,
        esfera = EXCLUDED.esfera,
        titulo = EXCLUDED.titulo,
        orgao_emissor = EXCLUDED.orgao_emissor,
        status = EXCLUDED.status,
        vigencia_inicio = EXCLUDED.vigencia_inicio,
        url_oficial = EXCLUDED.url_oficial,
        hash_sha256 = EXCLUDED.hash_sha256,
        aprenda_mais_norma_id = EXCLUDED.aprenda_mais_norma_id,
        resumo_executivo = EXCLUDED.resumo_executivo,
        atualizado_em = now();
    `;

    const row = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM fiorix_ia.ia_norma
      WHERE identificacao = ${identificacao} AND versao = 1
      LIMIT 1;
    `;
    effectiveNormaId = row[0]?.id ?? iaId;
  }

  // Propaga imediatamente o novo status para todos os chunks já existentes da norma
  await prisma.$executeRaw`
    UPDATE fiorix_ia.ia_norma_dispositivo_chunk
    SET status = ${statusIa},
        atualizado_em = now()
    WHERE norma_id = ${effectiveNormaId}
      AND status <> ${statusIa};
  `;

  const rawDispositivos =
    norma.dispositivos.length > 0
      ? norma.dispositivos.map((d) => ({
          codigo: d.rotulo.slice(0, 80),
          texto: d.texto.slice(0, 4000),
          resumo: null as string | null,
        }))
      : [
          {
            codigo: 'Ementa',
            texto: `${norma.titulo}. ${norma.ementa}`.slice(0, 4000),
            resumo: norma.ementa.slice(0, 400),
          },
        ];

  // Deduplica dispositivos por código antes do upsert em lote
  const dispMap = new Map<string, { codigo: string; texto: string; resumo: string | null }>();
  for (const disp of rawDispositivos) {
    dispMap.set(disp.codigo, disp);
  }
  const dispositivos = Array.from(dispMap.values());
  const caminho = `Radar Normativo > ${norma.orgao}`;
  const BATCH = 30;

  for (let i = 0; i < dispositivos.length; i += BATCH) {
    const chunk = dispositivos.slice(i, i + BATCH);
    const values = chunk.map((disp) => {
      const chunkId = makeStableId('rchk', `${effectiveNormaId}:${disp.codigo}`);
      const chunkHash = sha256Hex(`${disp.codigo}|${disp.texto}`);
      return Prisma.sql`(
        ${chunkId},
        ${effectiveNormaId},
        ${disp.codigo},
        ${caminho},
        ${disp.texto},
        ${disp.resumo},
        ${statusIa},
        ${vigIso ? Prisma.sql`${vigIso}::date` : Prisma.sql`NULL`},
        ${chunkHash},
        now()
      )`;
    });

    await prisma.$executeRaw`
      INSERT INTO fiorix_ia.ia_norma_dispositivo_chunk (
        id, norma_id, codigo_dispositivo, caminho_hierarquico,
        texto_integral, resumo_pratico, status, vigencia_inicio, chunk_hash_sha256, atualizado_em
      )
      VALUES ${Prisma.join(values)}
      ON CONFLICT (norma_id, codigo_dispositivo) DO UPDATE SET
        texto_integral = EXCLUDED.texto_integral,
        status = EXCLUDED.status,
        embedding = CASE
          WHEN fiorix_ia.ia_norma_dispositivo_chunk.chunk_hash_sha256 <> EXCLUDED.chunk_hash_sha256
          THEN NULL
          ELSE fiorix_ia.ia_norma_dispositivo_chunk.embedding
        END,
        chunk_hash_sha256 = EXCLUDED.chunk_hash_sha256,
        atualizado_em = now();
    `;
  }

  return true;
}

/**
 * Sincroniza o corpus canônico + todo o Radar Normativo e indexa embeddings pendentes (pgvector HNSW).
 */
export async function sincronizarEIndexarFiorixIa(opts?: {
  gerarEmbeddings?: boolean;
  limiteEmbeddings?: number;
}): Promise<{
  normasSincronizadas: number;
  chunksTotais: number;
  embeddingsGerados: number;
  providerEmbedding: string | null;
  avisoSemChave: string | null;
  avisoCota: string | null;
}> {
  await garantirSeedBaseFiorixIa();

  const radarIds = await prisma.aprendaMaisNorma.findMany({
    select: { id: true },
    orderBy: { atualizadoEm: 'desc' },
    take: 50,
  });

  let normasSincronizadas = 0;
  for (const r of radarIds) {
    const ok = await syncNormaRadarParaFiorixIa(r.id);
    if (ok) normasSincronizadas++;
  }

  const providerConfig = getEmbeddingProviderConfigurado();
  let embeddingsGerados = 0;
  let providerEmbedding: string | null = null;
  let avisoSemChave: string | null = null;
  let avisoCota: string | null = null;

  if (opts?.gerarEmbeddings !== false) {
    if (!providerConfig) {
      avisoSemChave =
        'Nenhuma chave GEMINI_API_KEY ou OPENAI_API_KEY configurada neste ambiente. A busca híbrida opera em modo FTS Determinístico (PostgreSQL tsvector) até a configuração da chave.';
    } else {
      const limit = Math.max(1, Math.min(100, opts?.limiteEmbeddings ?? 60));
      const pendentes = await prisma.$queryRaw<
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
          c.atualizado_em DESC
        LIMIT ${limit};
      `;

      if (pendentes.length > 0 && providerConfig === 'GEMINI') {
        const SUB_BATCH = 20;
        for (let idx = 0; idx < pendentes.length; idx += SUB_BATCH) {
          const slice = pendentes.slice(idx, idx + SUB_BATCH);
          const textos = slice.map(
            (p) => `${p.identificacao} ${p.codigo_dispositivo}\n${p.texto_integral}\n${p.resumo_pratico || ''}`,
          );
          const batchRes = await gerarEmbeddingsLoteGemini768(textos);
          if (batchRes.quotaExceeded) {
            avisoCota =
              'Cota temporária do Gemini atingida; as normas do Radar foram sincronizadas e os vetores pendentes poderão ser gerados quando a cota renovar.';
            break;
          }
          if (batchRes.vectors.length !== slice.length) {
            break;
          }
          providerEmbedding = batchRes.provider;
          const values = slice.map((p, i) =>
            Prisma.sql`(${p.id}, ${formatarVectorSqlLiteral(batchRes.vectors[i]!, EXPECTED_EMBEDDING_DIM)}::extensions.vector)`,
          );
          await prisma.$executeRaw`
            UPDATE fiorix_ia.ia_norma_dispositivo_chunk AS t
            SET embedding = v.vec,
                atualizado_em = now()
            FROM (VALUES ${Prisma.join(values)}) AS v(id, vec)
            WHERE t.id = v.id;
          `;
          embeddingsGerados += slice.length;
          if (idx + SUB_BATCH < pendentes.length) {
            await new Promise((resolve) => setTimeout(resolve, 1500));
          }
        }
      } else if (pendentes.length > 0) {
        for (const p of pendentes.slice(0, 20)) {
          const textToEmbed = `${p.identificacao} ${p.codigo_dispositivo}\n${p.texto_integral}\n${p.resumo_pratico || ''}`;
          const emb = await gerarEmbedding768(textToEmbed);
          if (!emb) break;
          const literal = formatarVectorSqlLiteral(emb.vector, EXPECTED_EMBEDDING_DIM);
          if (!literal) continue;
          providerEmbedding = emb.provider;
          await prisma.$executeRaw`
            UPDATE fiorix_ia.ia_norma_dispositivo_chunk
            SET embedding = ${literal}::extensions.vector,
                atualizado_em = now()
            WHERE id = ${p.id};
          `;
          embeddingsGerados++;
        }
      }
    }
  }

  const countChunks = await prisma.$queryRaw<Array<{ total: number }>>`
    SELECT COUNT(*)::int AS total FROM fiorix_ia.ia_norma_dispositivo_chunk;
  `;

  return {
    normasSincronizadas,
    chunksTotais: countChunks[0]?.total ?? 0,
    embeddingsGerados,
    providerEmbedding,
    avisoSemChave,
    avisoCota,
  };
}

interface RawChunkRow {
  id: string;
  norma_id: string;
  identificacao: string;
  titulo_norma: string;
  tipo_norma: string;
  status: string;
  codigo_dispositivo: string;
  caminho_hierarquico: string | null;
  texto_integral: string;
  resumo_pratico: string | null;
  url_oficial: string | null;
  score: number;
}

function mapRawChunk(row: RawChunkRow, scoreOverride?: number): FiorixIaChunkCitacaoDTO {
  return {
    id: row.id,
    normaId: row.norma_id,
    identificacao: row.identificacao,
    tituloNorma: row.titulo_norma,
    tipoNorma: row.tipo_norma as TipoNormaFiorixIa,
    status: row.status as StatusNormaFiorixIa,
    codigoDispositivo: row.codigo_dispositivo,
    caminhoHierarquico: row.caminho_hierarquico,
    textoIntegral: row.texto_integral,
    resumoPratico: row.resumo_pratico,
    urlOficial: row.url_oficial,
    score: Number((scoreOverride ?? row.score ?? 0).toFixed(4)),
  };
}

function extractFallbackTokens(query: string): string[] {
  return Array.from(
    new Set(
      query
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .split(' ')
        .filter((t) => t.length >= 3),
    ),
  ).slice(0, 6);
}

/**
 * Busca híbrida real: Pré-filtro SQL (status/tipoNorma) + Full-Text Search PostgreSQL (`tsvector`)
 * + Vetores `pgvector` HNSW (quando embedding disponível) combinados via Reciprocal Rank Fusion (RRF).
 */
export async function buscarBaseVetorialHibrida(params: {
  consulta: string;
  tipoNorma?: TipoNormaFiorixIa | null;
  incluirRevogadas?: boolean;
  limite?: number;
}): Promise<{
  modoBusca: 'HIBRIDO_PGVECTOR_RRF' | 'FTS_DETERMINISTICO';
  chunks: FiorixIaChunkCitacaoDTO[];
}> {
  await garantirSeedBaseFiorixIa();

  const limite = Math.max(1, Math.min(12, params.limite ?? 6));
  const statusFilter = params.incluirRevogadas
    ? Prisma.sql`TRUE`
    : Prisma.sql`c.status IN ('VIGENTE', 'A_VALIDAR')`;
  const tipoFilter = params.tipoNorma
    ? Prisma.sql`n.tipo_norma = ${params.tipoNorma}`
    : Prisma.sql`TRUE`;

  // 1) Busca FTS PostgreSQL (`websearch_to_tsquery`)
  const ftsRows = await prisma.$queryRaw<RawChunkRow[]>`
    SELECT
      c.id, c.norma_id, n.identificacao, n.titulo AS titulo_norma, n.tipo_norma,
      c.status, c.codigo_dispositivo, c.caminho_hierarquico,
      c.texto_integral, c.resumo_pratico, n.url_oficial,
      ts_rank_cd(c.tsv, websearch_to_tsquery('portuguese', ${params.consulta}))::float AS score
    FROM fiorix_ia.ia_norma_dispositivo_chunk c
    INNER JOIN fiorix_ia.ia_norma n ON n.id = c.norma_id
    WHERE ${statusFilter}
      AND ${tipoFilter}
      AND c.tsv @@ websearch_to_tsquery('portuguese', ${params.consulta})
    ORDER BY score DESC
    LIMIT 15;
  `;

  // 2) Busca Vetorial pgvector HNSW (somente se houver embeddings e chave configurada)
  let vectorRows: RawChunkRow[] = [];
  let modoBusca: 'HIBRIDO_PGVECTOR_RRF' | 'FTS_DETERMINISTICO' = 'FTS_DETERMINISTICO';

  const hasEmbRows = await prisma.$queryRaw<Array<{ total: number }>>`
    SELECT COUNT(*)::int AS total
    FROM fiorix_ia.ia_norma_dispositivo_chunk
    WHERE embedding IS NOT NULL;
  `;
  if ((hasEmbRows[0]?.total ?? 0) > 0 && getEmbeddingProviderConfigurado()) {
    const emb = await gerarEmbedding768(params.consulta);
    const literal = emb ? formatarVectorSqlLiteral(emb.vector, EXPECTED_EMBEDDING_DIM) : null;
    if (literal) {
      vectorRows = await prisma.$queryRaw<RawChunkRow[]>`
        SELECT
          c.id, c.norma_id, n.identificacao, n.titulo AS titulo_norma, n.tipo_norma,
          c.status, c.codigo_dispositivo, c.caminho_hierarquico,
          c.texto_integral, c.resumo_pratico, n.url_oficial,
          (1 - (c.embedding <=> ${literal}::extensions.vector))::float AS score
        FROM fiorix_ia.ia_norma_dispositivo_chunk c
        INNER JOIN fiorix_ia.ia_norma n ON n.id = c.norma_id
        WHERE ${statusFilter}
          AND ${tipoFilter}
          AND c.embedding IS NOT NULL
        ORDER BY c.embedding <=> ${literal}::extensions.vector ASC
        LIMIT 15;
      `;
      if (vectorRows.length > 0) {
        modoBusca = 'HIBRIDO_PGVECTOR_RRF';
      }
    }
  }

  // Fallback lexical por tokens apenas quando o ranking principal (FTS + pgvector) tiver poucos itens,
  // evitando que matches genéricos (ex.: "lei", "registro") poluam o topo do RRF semântico.
  const mergedFts = [...ftsRows];
  if (mergedFts.length < 4 && vectorRows.length < 4) {
    const tokens = extractFallbackTokens(params.consulta);
    if (tokens.length > 0) {
      const patterns = tokens.map((t) => `%${t}%`);
      const ilikeConds = patterns.map(
        (pat) => Prisma.sql`(
          LOWER(c.codigo_dispositivo) LIKE ${pat}
          OR LOWER(c.texto_integral) LIKE ${pat}
          OR LOWER(COALESCE(c.resumo_pratico, '')) LIKE ${pat}
          OR LOWER(n.identificacao) LIKE ${pat}
        )`,
      );
      const scoreExprs = patterns.map(
        (pat) => Prisma.sql`CASE WHEN (
          LOWER(c.codigo_dispositivo) LIKE ${pat}
          OR LOWER(c.texto_integral) LIKE ${pat}
          OR LOWER(COALESCE(c.resumo_pratico, '')) LIKE ${pat}
          OR LOWER(n.identificacao) LIKE ${pat}
        ) THEN 1 ELSE 0 END`,
      );
      const existingIds = new Set(mergedFts.map((r) => r.id));
      const fallbackRows = await prisma.$queryRaw<RawChunkRow[]>`
        SELECT
          c.id, c.norma_id, n.identificacao, n.titulo AS titulo_norma, n.tipo_norma,
          c.status, c.codigo_dispositivo, c.caminho_hierarquico,
          c.texto_integral, c.resumo_pratico, n.url_oficial,
          ((${Prisma.join(scoreExprs, ' + ')})::float / ${tokens.length}) AS score
        FROM fiorix_ia.ia_norma_dispositivo_chunk c
        INNER JOIN fiorix_ia.ia_norma n ON n.id = c.norma_id
        WHERE ${statusFilter}
          AND ${tipoFilter}
          AND (${Prisma.join(ilikeConds, ' OR ')})
        ORDER BY score DESC, CASE WHEN c.status = 'VIGENTE' THEN 0 ELSE 1 END ASC
        LIMIT 12;
      `;
      for (const r of fallbackRows) {
        if (!existingIds.has(r.id)) {
          mergedFts.push(r);
          existingIds.add(r.id);
        }
      }
    }
  }

  // 3) Reciprocal Rank Fusion (RRF)
  const rrfScores = combinarRankingRrf({
    ftsIds: mergedFts.map((r) => r.id),
    vectorIds: vectorRows.map((r) => r.id),
    k: 60,
  });

  const byId = new Map<string, RawChunkRow>();
  for (const r of mergedFts) byId.set(r.id, r);
  for (const r of vectorRows) {
    if (!byId.has(r.id)) byId.set(r.id, r);
  }

  const ranked = Array.from(rrfScores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limite)
    .map(([id, score]) => mapRawChunk(byId.get(id)!, score));

  return { modoBusca, chunks: ranked };
}

function buildDeterministicResponse(
  chunks: FiorixIaChunkCitacaoDTO[],
): {
  modeloLlm: string;
  respostaObjetiva: string;
  pontosPraticos: string[];
  sugestaoExigencia: FiorixIaSugestaoExigenciaDTO | null;
  fontesCitadas: FiorixIaChunkCitacaoDTO[];
} {
  const top = chunks[0];
  const respostaObjetiva = `Com base em ${chunks.length} dispositivo(s) indexado(s) em fiorix_ia, o fundamento principal encontra-se em ${top.identificacao} — ${top.codigoDispositivo}: ${top.textoIntegral}`;
  const pontosPraticos = chunks.slice(0, 4).map((c) =>
    `${c.identificacao} (${c.codigoDispositivo}): ${c.resumoPratico || c.textoIntegral.slice(0, 220)}`,
  );
  const fator = inferirFatorExigencia(`${top.identificacao} ${top.codigoDispositivo} ${top.textoIntegral}`);
  const sugestaoExigencia: FiorixIaSugestaoExigenciaDTO = {
    fator,
    titulo: `Conferência de ${top.codigoDispositivo} (${top.identificacao})`,
    descricao: top.resumoPratico || top.textoIntegral.slice(0, 320),
    baseLegal: `${top.identificacao}, ${top.codigoDispositivo}`,
  };
  return {
    modeloLlm: 'DETERMINISTICO_CLOSED_BOOK',
    respostaObjetiva,
    pontosPraticos,
    sugestaoExigencia,
    fontesCitadas: chunks,
  };
}

/**
 * Consultor Jurídico Registral Closed-Book fundamentado exclusivamente nos chunks de `fiorix_ia`.
 */
export async function consultarAssistenteRegistralFiorixIa(params: {
  tenantId: string;
  usuarioId: string;
  usuarioNome: string;
  pergunta: string;
  protocoloRef?: string | null;
  contextoProtocolo?: string | null;
  tipoNorma?: TipoNormaFiorixIa | null;
  incluirRevogadas?: boolean;
}): Promise<FiorixIaRespostaAssistenteDTO> {
  const startedAt = Date.now();
  const avisoVigencia =
    'Conferir vigência normativa atual na fonte oficial antes de homologar ato ou emitir Nota Devolutiva. A decisão final cabe ao Oficial/Escrevente autorizado (Lei nº 8.935/1994, art. 20).';

  const consultaEnriquecida = params.contextoProtocolo
    ? `${params.pergunta} ${params.contextoProtocolo.slice(0, 120)}`
    : params.pergunta;

  const { modoBusca, chunks } = await buscarBaseVetorialHibrida({
    consulta: consultaEnriquecida,
    tipoNorma: params.tipoNorma ?? null,
    incluirRevogadas: Boolean(params.incluirRevogadas),
    limite: 6,
  });

  if (chunks.length === 0) {
    const duracaoMs = Date.now() - startedAt;
    return {
      modoBusca,
      modeloLlm: 'DETERMINISTICO_CLOSED_BOOK',
      respostaObjetiva:
        'Não localizei dispositivos suficientes na base fiorix_ia para responder com segurança a esta pergunta sem inventar fundamentos. Tente termos mais objetivos ou consulte diretamente a legislação oficial e o Radar Normativo.',
      pontosPraticos: [],
      sugestaoExigencia: null,
      fontesCitadas: [],
      avisoVigencia,
      duracaoMs,
    };
  }

  // Enriquecimento opcional com precedentes anonimizados do acervo real de Notas Devolutivas (7º RI)
  let precedentesAcervoBlock = '';
  try {
    const { hits: acervoHits } = await buscarAcervoNotasDevolutivas7Ri({
      consulta: consultaEnriquecida,
      limite: 3,
    });
    if (acervoHits.length > 0) {
      precedentesAcervoBlock =
        '\n\nPRECEDENTES REAIS DO ACERVO DE NOTAS DEVOLUTIVAS DO 7º RI (ANONIMIZADOS — USAR COMO REFERÊNCIA DE REDAÇÃO/CONFERÊNCIA):\n' +
        acervoHits
          .map(
            (h, idx) =>
              `[ACERVO-${idx + 1}] Fator: ${h.fator} | Uso: ${h.frequenciaTotal}x (último ano: ${h.ultimoAno} · ${h.statusVigenciaAcervo})${h.alertaVigencia ? ` | ALERTA: ${h.alertaVigencia}` : ''}\n${h.textoExigenciaAnon.slice(0, 480)}`,
          )
          .join('\n\n');
    }
  } catch {
    // Degradação graciosa se tabela de acervo ainda estiver vazia/inacessível
  }

  let result = buildDeterministicResponse(chunks);

  const geminiKey = getGeminiKey();
  if (geminiKey) {
    const contextBlock = chunks
      .map(
        (c) =>
          `[ID=${c.id}] ${c.identificacao} | ${c.codigoDispositivo} | Status: ${c.status}\nTexto: ${c.textoIntegral}\nPrática: ${c.resumoPratico || ''}`,
      )
      .join('\n\n');

    const systemInstruction = `Você é um especialista em Direito Registral Imobiliário do 7º RI de São Paulo (Capital).
REGRAS INVIOLÁVEIS (CLOSED-BOOK):
1. Responda EXCLUSIVAMENTE com base nos trechos fornecidos abaixo.
2. NÃO invente artigos, provimentos, valores, prazos ou normas que não estejam nos trechos.
3. Precedentes do acervo com alerta de vigência devem ser citados apenas como referência sujeita à conferência atual.
4. Retorne SOMENTE um objeto JSON válido com as chaves:
   - respostaObjetiva: string (concisa, técnica e direta em português)
   - pontosPraticos: string[] (máximo 4 itens objetivos)
   - citacoesIds: string[] (somente IDs exatos da lista [ID=...])
   - sugestaoExigencia: { fator, titulo, descricao, baseLegal } | null`;

    const userPrompt = `Pergunta do escrevente: ${params.pergunta}
${params.contextoProtocolo ? `Contexto do protocolo: ${params.contextoProtocolo}` : ''}

TRECHOS OFICIAIS RECUPERADOS DE fiorix_ia:
${contextBlock}${precedentesAcervoBlock}`;

    try {
      const genAI = new GoogleGenerativeAI(geminiKey);
      for (const modelName of ['gemini-2.5-flash-lite', 'gemini-2.0-flash']) {
        try {
          const model = genAI.getGenerativeModel({
            model: modelName,
            systemInstruction,
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 700,
              responseMimeType: 'application/json',
            },
          });
          const genPromise = model.generateContent({
            contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          });
          const timeoutPromise = new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Timeout LLM (8s)')), 8000),
          );
          const res = await Promise.race([genPromise, timeoutPromise]);
          const rawText = res.response.text()?.trim();
          if (!rawText) continue;
          const cleaned = rawText.replace(/^```(?:json)?\s*/i, '').replace(/```$/i, '').trim();
          const parsed = JSON.parse(cleaned) as {
            respostaObjetiva?: string;
            pontosPraticos?: string[];
            citacoesIds?: string[];
            sugestaoExigencia?: {
              fator?: string;
              titulo?: string;
              descricao?: string;
              baseLegal?: string;
            } | null;
          };

          if (parsed.respostaObjetiva && typeof parsed.respostaObjetiva === 'string') {
            const citadas = validarCitacoesClosedBook(
              Array.isArray(parsed.citacoesIds) ? parsed.citacoesIds : [],
              chunks,
            );
            const sug = parsed.sugestaoExigencia;
            const sugValid: FiorixIaSugestaoExigenciaDTO | null =
              sug && sug.titulo && sug.descricao
                ? {
                    fator: FATORES_VALIDOS.has(sug.fator as FatorExigenciaNota)
                      ? (sug.fator as FatorExigenciaNota)
                      : inferirFatorExigencia(`${sug.titulo} ${sug.descricao}`),
                    titulo: String(sug.titulo).slice(0, 180),
                    descricao: String(sug.descricao).slice(0, 800),
                    baseLegal: String(sug.baseLegal || '').slice(0, 240),
                  }
                : null;

            result = {
              modeloLlm: `gemini:${modelName}`,
              respostaObjetiva: parsed.respostaObjetiva.slice(0, 1800),
              pontosPraticos: Array.isArray(parsed.pontosPraticos)
                ? parsed.pontosPraticos.slice(0, 4).map((p) => String(p).slice(0, 360))
                : result.pontosPraticos,
              sugestaoExigencia: sugValid,
              fontesCitadas: citadas.length > 0 ? citadas : chunks.slice(0, 3),
            };
            break;
          }
        } catch {
          // Tenta próximo modelo ou mantém síntese determinística
        }
      }
    } catch {
      // Mantém fallback determinístico fechado
    }
  }

  const duracaoMs = Date.now() - startedAt;

  // Auditoria não bloqueante
  try {
    await prisma.$executeRaw`
      INSERT INTO fiorix_ia.ia_consulta_auditoria (
        id, tenant_id, usuario_id, usuario_nome, protocolo_ref,
        pergunta, modo_busca, modelo_llm, fontes_citadas_json, duracao_ms
      )
      VALUES (
        ${crypto.randomUUID()},
        ${params.tenantId},
        ${params.usuarioId},
        ${params.usuarioNome},
        ${params.protocoloRef ?? null},
        ${params.pergunta.slice(0, 600)},
        ${modoBusca},
        ${result.modeloLlm},
        ${JSON.stringify(result.fontesCitadas.map((f) => ({ id: f.id, ref: `${f.identificacao} — ${f.codigoDispositivo}` })))}::jsonb,
        ${duracaoMs}
      );
    `;
  } catch {
    // Não bloqueia resposta ao usuário
  }

  return {
    modoBusca,
    ...result,
    avisoVigencia,
    duracaoMs,
  };
}

export async function obterEstatisticasFiorixIa(): Promise<FiorixIaEstatisticasDTO> {
  await garantirSeedBaseFiorixIa();

  const [extRows, normaStats, chunkStats, auditStats] = await Promise.all([
    prisma.$queryRaw<Array<{ ok: boolean }>>`
      SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') AS ok;
    `,
    prisma.$queryRaw<Array<{ total: number; vigentes: number; revogadas: number }>>`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'VIGENTE')::int AS vigentes,
        COUNT(*) FILTER (WHERE status IN ('REVOGADO', 'SUSPENSO'))::int AS revogadas
      FROM fiorix_ia.ia_norma;
    `,
    prisma.$queryRaw<
      Array<{ total: number; com_emb: number; ativos_total: number; ativos_com_emb: number }>
    >`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE embedding IS NOT NULL)::int AS com_emb,
        COUNT(*) FILTER (WHERE status IN ('VIGENTE', 'A_VALIDAR'))::int AS ativos_total,
        COUNT(*) FILTER (WHERE status IN ('VIGENTE', 'A_VALIDAR') AND embedding IS NOT NULL)::int AS ativos_com_emb
      FROM fiorix_ia.ia_norma_dispositivo_chunk;
    `,
    prisma.$queryRaw<Array<{ total: number }>>`
      SELECT COUNT(*)::int AS total FROM fiorix_ia.ia_consulta_auditoria;
    `,
  ]);

  let totalPrompts7Ri = 0;
  let promptsComEmbedding = 0;
  let totalTesesAcervoDevolucao = 0;
  let tesesAcervo20252026 = 0;
  let tesesAcervoComEmbedding = 0;
  let tesesAcervo20252026ComEmbedding = 0;
  let tesesAcervo20252026Recorrentes = 0;
  let tesesAcervo20252026RecorrentesComEmbedding = 0;
  let tesesAcervo20252026TopFreq3 = 0;
  let tesesAcervo20252026TopFreq3ComEmbedding = 0;
  let arquivosDevolucaoProcessados = 0;
  let arquivosDevolucaoTotal = 0;
  let ultimaIngestaoStatus: string | null = null;
  let totalAtosPadraoOuroWebri = 0;
  let negociosPadraoOuroCobertos = 0;

  try {
    const ouroRows = await prisma.$queryRaw<Array<{ total: number; negocios: number }>>`
      SELECT COUNT(*)::int AS total, COUNT(DISTINCT negocio_id)::int AS negocios
      FROM fiorix_ia.ia_ato_padrao_ouro_webri;
    `;
    totalAtosPadraoOuroWebri = ouroRows[0]?.total ?? 0;
    negociosPadraoOuroCobertos = ouroRows[0]?.negocios ?? 0;
  } catch {
    // Tabela Fase B ainda não criada em algum ambiente isolado
  }

  try {
    const [promptStats, acervoStats, runStats] = await Promise.all([
      prisma.$queryRaw<Array<{ total: number; com_emb: number }>>`
        SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE embedding IS NOT NULL)::int AS com_emb
        FROM fiorix_ia.ia_prompt_ato_7ri;
      `,
      prisma.$queryRaw<
        Array<{
          total: number;
          atuais: number;
          com_emb: number;
          atuais_com_emb: number;
          atuais_freq2: number;
          atuais_freq2_com_emb: number;
          atuais_freq3: number;
          atuais_freq3_com_emb: number;
        }>
      >`
        SELECT
          COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE status_vigencia_acervo = 'ATUAL_2025_2026')::int AS atuais,
          COUNT(*) FILTER (WHERE embedding IS NOT NULL)::int AS com_emb,
          COUNT(*) FILTER (WHERE status_vigencia_acervo = 'ATUAL_2025_2026' AND embedding IS NOT NULL)::int AS atuais_com_emb,
          COUNT(*) FILTER (WHERE status_vigencia_acervo = 'ATUAL_2025_2026' AND frequencia_total >= 2)::int AS atuais_freq2,
          COUNT(*) FILTER (WHERE status_vigencia_acervo = 'ATUAL_2025_2026' AND frequencia_total >= 2 AND embedding IS NOT NULL)::int AS atuais_freq2_com_emb,
          COUNT(*) FILTER (WHERE status_vigencia_acervo = 'ATUAL_2025_2026' AND frequencia_total >= 3)::int AS atuais_freq3,
          COUNT(*) FILTER (WHERE status_vigencia_acervo = 'ATUAL_2025_2026' AND frequencia_total >= 3 AND embedding IS NOT NULL)::int AS atuais_freq3_com_emb
        FROM fiorix_ia.ia_nota_devolutiva_acervo;
      `,
      prisma.$queryRaw<
        Array<{ status: string; arquivos_processados: number; arquivos_total: number }>
      >`
        SELECT status, arquivos_processados, arquivos_total
        FROM fiorix_ia.ia_acervo_ingestao_run
        WHERE fonte = 'DEVOLUCAO_7RI_ACERVO'
        ORDER BY iniciado_em DESC
        LIMIT 1;
      `,
    ]);
    totalPrompts7Ri = promptStats[0]?.total ?? 0;
    promptsComEmbedding = promptStats[0]?.com_emb ?? 0;
    totalTesesAcervoDevolucao = acervoStats[0]?.total ?? 0;
    tesesAcervo20252026 = acervoStats[0]?.atuais ?? 0;
    tesesAcervoComEmbedding = acervoStats[0]?.com_emb ?? 0;
    tesesAcervo20252026ComEmbedding = acervoStats[0]?.atuais_com_emb ?? 0;
    tesesAcervo20252026Recorrentes = acervoStats[0]?.atuais_freq2 ?? 0;
    tesesAcervo20252026RecorrentesComEmbedding = acervoStats[0]?.atuais_freq2_com_emb ?? 0;
    tesesAcervo20252026TopFreq3 = acervoStats[0]?.atuais_freq3 ?? 0;
    tesesAcervo20252026TopFreq3ComEmbedding = acervoStats[0]?.atuais_freq3_com_emb ?? 0;
    arquivosDevolucaoProcessados = runStats[0]?.arquivos_processados ?? 0;
    arquivosDevolucaoTotal = runStats[0]?.arquivos_total ?? 0;
    ultimaIngestaoStatus = runStats[0]?.status ?? null;
  } catch {
    // Tabelas de acervo ainda não migradas em algum ambiente isolado
  }

  return {
    pgvectorInstalado: Boolean(extRows[0]?.ok),
    totalNormas: normaStats[0]?.total ?? 0,
    normasVigentes: normaStats[0]?.vigentes ?? 0,
    normasRevogadasOuSuspensas: normaStats[0]?.revogadas ?? 0,
    totalChunks: chunkStats[0]?.total ?? 0,
    chunksComEmbedding: chunkStats[0]?.com_emb ?? 0,
    chunksAtivos: chunkStats[0]?.ativos_total ?? chunkStats[0]?.total ?? 0,
    chunksAtivosComEmbedding: chunkStats[0]?.ativos_com_emb ?? chunkStats[0]?.com_emb ?? 0,
    totalConsultasAuditadas: auditStats[0]?.total ?? 0,
    embeddingProviderConfigurado: getEmbeddingProviderConfigurado(),
    llmConfigurado: Boolean(getGeminiKey()),
    totalPrompts7Ri,
    promptsComEmbedding,
    totalTesesAcervoDevolucao,
    tesesAcervo20252026,
    tesesAcervoComEmbedding,
    tesesAcervo20252026ComEmbedding,
    tesesAcervo20252026Recorrentes,
    tesesAcervo20252026RecorrentesComEmbedding,
    tesesAcervo20252026TopFreq3,
    tesesAcervo20252026TopFreq3ComEmbedding,
    arquivosDevolucaoProcessados,
    arquivosDevolucaoTotal,
    ultimaIngestaoStatus,
    totalAtosPadraoOuroWebri,
    negociosPadraoOuroCobertos,
  };
}

/**
 * Busca híbrida (FTS + pgvector HNSW + RRF) no acervo real anonimizado de Notas Devolutivas
 * do 7º RI (`fiorix_ia.ia_nota_devolutiva_acervo`), aplicando boost temporal para 2025–2026.
 */
export async function buscarAcervoNotasDevolutivas7Ri(params: {
  consulta: string;
  fator?: string | null;
  apenasAtuais?: boolean;
  limite?: number;
}): Promise<{
  modoBusca: 'HIBRIDO_PGVECTOR_RRF' | 'FTS_DETERMINISTICO';
  hits: AcervoNotaDevolutivaHitDTO[];
}> {
  const q = params.consulta.trim().slice(0, 400);
  const limite = Math.max(1, Math.min(20, params.limite ?? 6));
  if (!q) return { modoBusca: 'FTS_DETERMINISTICO', hits: [] };

  const fatorCond = params.fator ? Prisma.sql`fator = ${params.fator}` : Prisma.sql`TRUE`;
  const vigCond = params.apenasAtuais
    ? Prisma.sql`status_vigencia_acervo = 'ATUAL_2025_2026'`
    : Prisma.sql`TRUE`;

  const ftsRows = await prisma.$queryRaw<
    Array<{
      id: string;
      fator: string;
      tipo_titulo: string;
      titulo_curto: string;
      texto_exigencia_anon: string;
      normas_citadas: string[];
      precedentes_citados: string[];
      pastas_origem: string[];
      frequencia_total: number;
      ocorrencias_2025_2026: number;
      primeiro_ano: number;
      ultimo_ano: number;
      status_vigencia_acervo: string;
      conferir_vigencia: boolean;
      rank: number;
    }>
  >`
    SELECT
      id, fator, tipo_titulo, titulo_curto, texto_exigencia_anon,
      normas_citadas, precedentes_citados, pastas_origem,
      frequencia_total, ocorrencias_2025_2026, primeiro_ano, ultimo_ano,
      status_vigencia_acervo, conferir_vigencia,
      ts_rank_cd(tsv, websearch_to_tsquery('portuguese', ${q}))::float AS rank
    FROM fiorix_ia.ia_nota_devolutiva_acervo
    WHERE ${fatorCond}
      AND ${vigCond}
      AND tsv @@ websearch_to_tsquery('portuguese', ${q})
    ORDER BY rank DESC, ocorrencias_2025_2026 DESC, frequencia_total DESC
    LIMIT 24;
  `;

  let modoBusca: 'HIBRIDO_PGVECTOR_RRF' | 'FTS_DETERMINISTICO' = 'FTS_DETERMINISTICO';
  type AcervoRow = (typeof ftsRows)[number];
  const byId = new Map<string, AcervoRow>();
  for (const r of ftsRows) byId.set(r.id, r);
  const vectorIds: string[] = [];

  const emb = await gerarEmbedding768(q);
  if (emb) {
    const literal = formatarVectorSqlLiteral(emb.vector, EXPECTED_EMBEDDING_DIM);
    if (literal) {
      try {
        const vecRows = await prisma.$queryRaw<AcervoRow[]>`
          SELECT
            id, fator, tipo_titulo, titulo_curto, texto_exigencia_anon,
            normas_citadas, precedentes_citados, pastas_origem,
            frequencia_total, ocorrencias_2025_2026, primeiro_ano, ultimo_ano,
            status_vigencia_acervo, conferir_vigencia,
            (1 - (embedding <=> ${literal}::extensions.vector))::float AS rank
          FROM fiorix_ia.ia_nota_devolutiva_acervo
          WHERE ${fatorCond}
            AND ${vigCond}
            AND embedding IS NOT NULL
          ORDER BY embedding <=> ${literal}::extensions.vector ASC
          LIMIT 24;
        `;
        if (vecRows.length > 0) {
          modoBusca = 'HIBRIDO_PGVECTOR_RRF';
          for (const vr of vecRows) {
            vectorIds.push(vr.id);
            if (!byId.has(vr.id)) byId.set(vr.id, vr);
          }
        }
      } catch {
        // Fallback para FTS
      }
    }
  }

  const rrfScores = combinarRankingRrf({
    ftsIds: ftsRows.map((r) => r.id),
    vectorIds,
  });

  const hits: AcervoNotaDevolutivaHitDTO[] = Array.from(byId.values())
    .map((r) => {
      const vigStatus = r.status_vigencia_acervo as AcervoNotaDevolutivaHitDTO['statusVigenciaAcervo'];
      const vigBoost =
        vigStatus === 'ATUAL_2025_2026'
          ? 1.45
          : vigStatus === 'RECENTE_2022_2024'
            ? 1.15
            : 0.85;
      const freqBoost = 1 + Math.min(0.4, Math.log10(Math.max(1, r.frequencia_total)) * 0.15);
      const baseScore = rrfScores.get(r.id) ?? 0.01;
      const finalScore = Number((baseScore * vigBoost * freqBoost).toFixed(6));

      return {
        id: r.id,
        fator: r.fator,
        tipoTitulo: r.tipo_titulo,
        tituloCurto: r.titulo_curto,
        textoExigenciaAnon: r.texto_exigencia_anon,
        normasCitadas: r.normas_citadas ?? [],
        precedentesCitados: r.precedentes_citados ?? [],
        pastasOrigem: r.pastas_origem ?? [],
        frequenciaTotal: r.frequencia_total,
        ocorrencias20252026: r.ocorrencias_2025_2026,
        primeiroAno: r.primeiro_ano,
        ultimoAno: r.ultimo_ano,
        statusVigenciaAcervo: vigStatus,
        conferirVigencia: r.conferir_vigencia,
        alertaVigencia:
          vigStatus === 'ATUAL_2025_2026'
            ? null
            : `Precedente de ${r.ultimo_ano} (${vigStatus === 'RECENTE_2022_2024' ? '2022–2024' : 'histórico ≤ 2021'}): conferir vigência legal atual antes de aplicar.`,
        score: finalScore,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limite);

  return { modoBusca, hits };
}

/**
 * Consulta os 200 Prompts Mestres + 5 Blocos Base + Exemplos Anonimizados do 7º RI.
 */
export async function buscarPromptAto7Ri(params: {
  slug?: string | null;
  webriPkId?: number | null;
  termo?: string | null;
  limite?: number;
}): Promise<PromptAto7RiResumoDTO[]> {
  const limite = Math.max(1, Math.min(20, params.limite ?? 5));
  const conds: Prisma.Sql[] = [Prisma.sql`TRUE`];

  if (params.slug?.trim()) {
    conds.push(Prisma.sql`slug = ${params.slug.trim()}`);
  }
  if (typeof params.webriPkId === 'number' && Number.isFinite(params.webriPkId)) {
    conds.push(Prisma.sql`${Math.trunc(params.webriPkId)} = ANY(webri_pk_ids)`);
  }
  if (params.termo?.trim()) {
    const q = params.termo.trim().slice(0, 200);
    conds.push(Prisma.sql`tsv @@ websearch_to_tsquery('portuguese', ${q})`);
  }

  const whereClause = Prisma.join(conds, ' AND ');
  const rows = await prisma.$queryRaw<
    Array<{
      id: string;
      slug: string;
      codigo_ordem: string | null;
      siplan_id: number | null;
      natureza_id_siplan: number | null;
      codigo_itn004: string | null;
      tipo_ato: string;
      nome_modelo: string;
      negocio_juridico: string;
      categoria: string | null;
      versao: string | null;
      status: string;
      webri_pk_ids: number[];
      blocos_utilizados: string[];
      tags: string[];
      prompt_mestre_md: string;
      exemplos_json: unknown;
      regras_anti_erro_json: unknown;
      linter_score: number;
      tem_embedding: boolean;
    }>
  >`
    SELECT
      id, slug, codigo_ordem, siplan_id, natureza_id_siplan, codigo_itn004,
      tipo_ato, nome_modelo, negocio_juridico, categoria, versao, status,
      webri_pk_ids, blocos_utilizados, tags, prompt_mestre_md,
      exemplos_json, regras_anti_erro_json, linter_score,
      (embedding IS NOT NULL) AS tem_embedding
    FROM fiorix_ia.ia_prompt_ato_7ri
    WHERE ${whereClause}
    ORDER BY
      CASE tipo_ato WHEN 'REGISTRO' THEN 0 WHEN 'AVERBACAO' THEN 1 ELSE 2 END ASC,
      codigo_ordem ASC NULLS LAST,
      slug ASC
    LIMIT ${limite};
  `;

  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    codigoOrdem: r.codigo_ordem,
    siplanId: r.siplan_id,
    naturezaIdSiplan: r.natureza_id_siplan,
    codigoItn004: r.codigo_itn004,
    tipoAto: r.tipo_ato as PromptAto7RiResumoDTO['tipoAto'],
    nomeModelo: r.nome_modelo,
    negocioJuridico: r.negocio_juridico,
    categoria: r.categoria,
    versao: r.versao,
    status: r.status,
    webriPkIds: r.webri_pk_ids ?? [],
    blocosUtilizados: r.blocos_utilizados ?? [],
    tags: r.tags ?? [],
    promptMestreMd: r.prompt_mestre_md,
    exemplosJson: r.exemplos_json,
    regrasAntiErroJson: r.regras_anti_erro_json,
    linterScore: r.linter_score,
    temEmbedding: Boolean(r.tem_embedding),
  }));
}

export async function listarNormasFiorixIa(opts?: {
  tipoNorma?: TipoNormaFiorixIa | null;
  status?: StatusNormaFiorixIa | null;
}): Promise<FiorixIaNormaResumoDTO[]> {
  await garantirSeedBaseFiorixIa();

  const tipoCond = opts?.tipoNorma ? Prisma.sql`n.tipo_norma = ${opts.tipoNorma}` : Prisma.sql`TRUE`;
  const statusCond = opts?.status ? Prisma.sql`n.status = ${opts.status}` : Prisma.sql`TRUE`;

  const rows = await prisma.$queryRaw<
    Array<{
      id: string;
      tipo_norma: string;
      esfera: string;
      identificacao: string;
      titulo: string;
      orgao_emissor: string;
      status: string;
      url_oficial: string | null;
      resumo_executivo: string | null;
      aprenda_mais_norma_id: string | null;
      qtd_chunks: number;
      qtd_embeddings: number;
      atualizado_em: Date;
    }>
  >`
    SELECT
      n.id, n.tipo_norma, n.esfera, n.identificacao, n.titulo, n.orgao_emissor,
      n.status, n.url_oficial, n.resumo_executivo, n.aprenda_mais_norma_id,
      COUNT(c.id)::int AS qtd_chunks,
      COUNT(c.embedding)::int AS qtd_embeddings,
      n.atualizado_em
    FROM fiorix_ia.ia_norma n
    LEFT JOIN fiorix_ia.ia_norma_dispositivo_chunk c ON c.norma_id = n.id
    WHERE ${tipoCond} AND ${statusCond}
    GROUP BY n.id
    ORDER BY
      CASE n.status WHEN 'VIGENTE' THEN 0 WHEN 'A_VALIDAR' THEN 1 ELSE 2 END ASC,
      n.identificacao ASC;
  `;

  return rows.map((r) => ({
    id: r.id,
    tipoNorma: r.tipo_norma as TipoNormaFiorixIa,
    esfera: r.esfera as EsferaFiorixIa,
    identificacao: r.identificacao,
    titulo: r.titulo,
    orgaoEmissor: r.orgao_emissor,
    status: r.status as StatusNormaFiorixIa,
    urlOficial: r.url_oficial,
    resumoExecutivo: r.resumo_executivo,
    aprendaMaisNormaId: r.aprenda_mais_norma_id,
    qtdChunks: r.qtd_chunks,
    qtdEmbeddings: r.qtd_embeddings,
    atualizadoEm: r.atualizado_em.toISOString(),
  }));
}

/**
 * Cadastra ou atualiza um registro na Memória Jurídica Exclusiva do 7º RI
 * (1ª VRP-SP, CSM-SP, Comunicado CGJ-SP ou Entendimento Interno 7º RI),
 * particionando em trechos e gerando embeddings pgvector quando a chave de IA estiver ativa.
 */
export async function cadastrarMemoriaJuridica7Ri(params: {
  tipoNorma: TipoNormaFiorixIa;
  identificacao: string;
  titulo: string;
  orgaoEmissor: string;
  resumoExecutivo?: string | null;
  textoIntegral: string;
  urlOficial?: string | null;
  vigenciaInicio?: string | null;
  status?: StatusNormaFiorixIa;
}): Promise<{
  normaId: string;
  chunksCriados: number;
  embeddingsGerados: number;
  avisoSemChave: string | null;
}> {
  await garantirSeedBaseFiorixIa();

  const identificacao = params.identificacao.trim();
  const titulo = params.titulo.trim();
  const orgaoEmissor = params.orgaoEmissor.trim();
  const status: StatusNormaFiorixIa = params.status ?? 'VIGENTE';
  const esfera = inferirEsferaPorTipoNorma(params.tipoNorma);
  const urlSegura = validarUrlOficialSegura(params.urlOficial);
  const resumoExecutivo =
    params.resumoExecutivo && params.resumoExecutivo.trim()
      ? params.resumoExecutivo.trim().slice(0, 600)
      : null;

  const dispositivos = particionarTextoEmDispositivos(params.textoIntegral, {
    prefixoCodigo: 'Trecho',
    caminhoBase: `${TIPO_NORMA_LABELS[params.tipoNorma]} > ${identificacao}`,
    maxCharsPorTrecho: 900,
    maxTrechos: 20,
  });

  if (dispositivos.length === 0) {
    throw new Error('O texto jurídico informado não possui conteúdo válido para indexação.');
  }

  const normaIdSeed = makeStableId(
    'mem7ri',
    `${params.tipoNorma}|${identificacao.toLowerCase()}`,
  );
  const normaHash = sha256Hex(
    [
      params.tipoNorma,
      identificacao,
      titulo,
      orgaoEmissor,
      status,
      resumoExecutivo ?? '',
      urlSegura ?? '',
      params.textoIntegral.trim(),
    ].join('|'),
  );
  const vigSql =
    params.vigenciaInicio && /^\d{4}-\d{2}-\d{2}$/.test(params.vigenciaInicio)
      ? params.vigenciaInicio
      : null;

  const upsertedRows = await prisma.$queryRaw<Array<{ id: string }>>`
    INSERT INTO fiorix_ia.ia_norma (
      id, tipo_norma, esfera, identificacao, titulo, orgao_emissor,
      status, vigencia_inicio, url_oficial, hash_sha256, versao, resumo_executivo
    )
    VALUES (
      ${normaIdSeed},
      ${params.tipoNorma},
      ${esfera},
      ${identificacao},
      ${titulo},
      ${orgaoEmissor},
      ${status},
      ${vigSql}::date,
      ${urlSegura},
      ${normaHash},
      1,
      ${resumoExecutivo}
    )
    ON CONFLICT (identificacao, versao) DO UPDATE SET
      tipo_norma = EXCLUDED.tipo_norma,
      esfera = EXCLUDED.esfera,
      titulo = EXCLUDED.titulo,
      orgao_emissor = EXCLUDED.orgao_emissor,
      status = EXCLUDED.status,
      vigencia_inicio = EXCLUDED.vigencia_inicio,
      url_oficial = EXCLUDED.url_oficial,
      hash_sha256 = EXCLUDED.hash_sha256,
      resumo_executivo = EXCLUDED.resumo_executivo,
      atualizado_em = now()
    RETURNING id;
  `;

  const normaId = upsertedRows[0]?.id ?? normaIdSeed;
  const codigosAtuais = dispositivos.map((d) => d.codigoDispositivo);

  // Remove trechos antigos caso o texto tenha sido reeditado com menos seções
  await prisma.$executeRaw`
    DELETE FROM fiorix_ia.ia_norma_dispositivo_chunk
    WHERE norma_id = ${normaId}
      AND NOT (codigo_dispositivo = ANY(${codigosAtuais}::text[]));
  `;

  let chunksCriados = 0;
  for (const disp of dispositivos) {
    const chunkId = makeStableId('chk', `${normaId}|${disp.codigoDispositivo}`);
    const chunkHash = sha256Hex(
      `${disp.codigoDispositivo}|${disp.textoIntegral}|${disp.resumoPratico}`,
    );

    await prisma.$executeRaw`
      INSERT INTO fiorix_ia.ia_norma_dispositivo_chunk (
        id, norma_id, codigo_dispositivo, caminho_hierarquico,
        texto_integral, resumo_pratico, status, vigencia_inicio, chunk_hash_sha256
      )
      VALUES (
        ${chunkId},
        ${normaId},
        ${disp.codigoDispositivo},
        ${disp.caminhoHierarquico},
        ${disp.textoIntegral},
        ${disp.resumoPratico},
        ${status},
        ${vigSql}::date,
        ${chunkHash}
      )
      ON CONFLICT (norma_id, codigo_dispositivo) DO UPDATE SET
        caminho_hierarquico = EXCLUDED.caminho_hierarquico,
        texto_integral = EXCLUDED.texto_integral,
        resumo_pratico = EXCLUDED.resumo_pratico,
        status = EXCLUDED.status,
        vigencia_inicio = EXCLUDED.vigencia_inicio,
        embedding = CASE
          WHEN fiorix_ia.ia_norma_dispositivo_chunk.chunk_hash_sha256 = EXCLUDED.chunk_hash_sha256
          THEN fiorix_ia.ia_norma_dispositivo_chunk.embedding
          ELSE NULL
        END,
        chunk_hash_sha256 = EXCLUDED.chunk_hash_sha256,
        atualizado_em = now();
    `;
    chunksCriados += 1;
  }

  // Gera embeddings imediatamente quando houver chave configurada
  let embeddingsGerados = 0;
  let avisoSemChave: string | null = null;
  if (!getEmbeddingProviderConfigurado()) {
    avisoSemChave =
      'Registro salvo e pronto para busca por texto. Configure a chave Gemini/OpenAI na produção para gerar os vetores semânticos.';
  } else {
    const pendentes = await prisma.$queryRaw<
      Array<{
        id: string;
        codigo_dispositivo: string;
        texto_integral: string;
        resumo_pratico: string | null;
      }>
    >`
      SELECT id, codigo_dispositivo, texto_integral, resumo_pratico
      FROM fiorix_ia.ia_norma_dispositivo_chunk
      WHERE norma_id = ${normaId}
        AND embedding IS NULL
      ORDER BY codigo_dispositivo ASC
      LIMIT 25;
    `;

    for (const p of pendentes) {
      const emb = await gerarEmbedding768(
        `${identificacao} ${p.codigo_dispositivo}\n${p.texto_integral}\n${p.resumo_pratico || ''}`,
      );
      if (!emb) break;
      const literal = formatarVectorSqlLiteral(emb.vector, EXPECTED_EMBEDDING_DIM);
      if (!literal) continue;
      await prisma.$executeRaw`
        UPDATE fiorix_ia.ia_norma_dispositivo_chunk
        SET embedding = ${literal}::extensions.vector,
            atualizado_em = now()
        WHERE id = ${p.id};
      `;
      embeddingsGerados += 1;
    }
  }

  return {
    normaId,
    chunksCriados,
    embeddingsGerados,
    avisoSemChave,
  };
}

/**
 * Atualiza a vigência de uma norma/decisão e propaga imediatamente para todos os seus trechos.
 */
export async function atualizarStatusNormaFiorixIa(params: {
  normaId: string;
  status: StatusNormaFiorixIa;
}): Promise<{ updated: boolean }> {
  const count = await prisma.$transaction(async (tx) => {
    const affected = await tx.$executeRaw`
      UPDATE fiorix_ia.ia_norma
      SET status = ${params.status},
          atualizado_em = now()
      WHERE id = ${params.normaId};
    `;
    if (affected > 0) {
      await tx.$executeRaw`
        UPDATE fiorix_ia.ia_norma_dispositivo_chunk
        SET status = ${params.status},
            atualizado_em = now()
        WHERE norma_id = ${params.normaId};
      `;
    }
    return Number(affected);
  });

  return { updated: count > 0 };
}
