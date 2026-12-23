import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import {
  segmentarNotaEmExigencias,
  type FatorAcervo7Ri,
  type TipoTituloAcervo7Ri,
} from './devolucao-acervo-parser';
import {
  buildEventHash,
  findOrReconcileDossieFiorix,
  sanitizeNomeUsuario,
  sha256Hex,
} from './dossie-server';
import type { ExigenciaNotaDTO } from './dossie-workspace';
import { formatarVectorSqlLiteral } from './fiorix-ia-corpus';
import { gerarEmbedding768 } from './fiorix-ia-engine';
import {
  compararNotaFiorixComWebri,
  contemPiiSensivelNaoMascarado,
  type AprendizadoNotaWebriDTO,
  type ComparacaoNotaWebriDTO,
  type OrigemAprendizadoNotaWebri,
  type TeseAprendidaNotaWebriDTO,
} from './nota-devolutiva-webri-engine';

const EXPECTED_EMBEDDING_DIM = 768;

let schemaReady = false;
let schemaInitPromise: Promise<void> | null = null;

function cleanProtocoloDigits(raw: string | number | null | undefined): string {
  const d = String(raw ?? '').replace(/\D+/g, '');
  return d ? String(Number.parseInt(d, 10)) : '';
}

function getCurrentYearBrt(): number {
  const yearStr = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
  }).format(new Date());
  const parsed = Number.parseInt(yearStr, 10);
  return Number.isInteger(parsed) && parsed >= 2024 ? parsed : new Date().getFullYear();
}

/**
 * Garante de forma idempotente a tabela `fiorix_ia.ia_aprendizado_nota_webri`
 * com checagem read-only prévia via `to_regclass` (evita DDLs em cold starts) e
 * RLS estrito (deny para `anon`/`authenticated`, sem `FORCE ROW LEVEL SECURITY`).
 */
export async function ensureTabelaAprendizadoNotaWebri(): Promise<void> {
  if (schemaReady) return;
  if (schemaInitPromise) return schemaInitPromise;

  schemaInitPromise = (async () => {
    const check = await prisma.$queryRawUnsafe<Array<{ reg: string | null }>>(
      `SELECT to_regclass('fiorix_ia.ia_aprendizado_nota_webri')::text AS reg;`,
    );
    if (check[0]?.reg) {
      schemaReady = true;
      return;
    }

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS fiorix_ia.ia_aprendizado_nota_webri (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        recepcao_processo_id INTEGER,
        numero_protocolo TEXT NOT NULL,
        natureza_titulo TEXT,
        origem TEXT NOT NULL,
        webri_versao_id INTEGER,
        webri_versao INTEGER,
        total_inseridas INTEGER NOT NULL DEFAULT 0,
        total_reforcadas INTEGER NOT NULL DEFAULT 0,
        embedding_gerado BOOLEAN NOT NULL DEFAULT FALSE,
        comparacao_json JSONB,
        teses_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        usuario_id TEXT,
        usuario_nome TEXT,
        aprendido_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS idx_ia_aprendizado_nota_webri_proto
        ON fiorix_ia.ia_aprendizado_nota_webri (tenant_id, numero_protocolo, aprendido_em DESC);
    `);

    await prisma.$executeRawUnsafe(`
      DO $$
      BEGIN
        ALTER TABLE fiorix_ia.ia_aprendizado_nota_webri ENABLE ROW LEVEL SECURITY;
        REVOKE ALL ON TABLE fiorix_ia.ia_aprendizado_nota_webri FROM PUBLIC, anon, authenticated;
        IF NOT EXISTS (
          SELECT 1 FROM pg_policies
          WHERE schemaname = 'fiorix_ia'
            AND tablename = 'ia_aprendizado_nota_webri'
            AND policyname = 'rls_ia_aprendizado_nota_webri_deny_external'
        ) THEN
          CREATE POLICY rls_ia_aprendizado_nota_webri_deny_external
            ON fiorix_ia.ia_aprendizado_nota_webri
            FOR ALL TO anon, authenticated
            USING (false) WITH CHECK (false);
        END IF;
      END;
      $$;
    `);

    schemaReady = true;
  })().catch((err) => {
    schemaInitPromise = null;
    throw err;
  });

  return schemaInitPromise;
}

export class AprendizadoNotaWebriError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'AprendizadoNotaWebriError';
    this.status = status;
  }
}

/**
 * Aprende com uma Nota Devolutiva oficial do WebRI (ao vivo ou colada manualmente):
 * - Anonimiza e segmenta em teses jurídicas individuais (LGPD estrita + trava fail-closed);
 * - Insere ou reforça cada tese em `fiorix_ia.ia_nota_devolutiva_acervo`;
 * - Tenta gerar embedding 768d (não bloqueante);
 * - Compara com o rascunho/exigências do FIORIX quando disponíveis;
 * - Registra histórico em `fiorix_ia.ia_aprendizado_nota_webri` e evento append-only no dossiê.
 */
export async function aprenderComNotaDevolutivaWebri(params: {
  tenantId: string;
  user: { id: string; name?: string | null; email?: string | null };
  papelRegistral: string;
  recepcaoProcessoId?: number | null;
  numeroProtocolo: string | number;
  naturezaTitulo?: string | null;
  origem: OrigemAprendizadoNotaWebri;
  webriVersaoId?: number | null;
  webriVersao?: number | null;
  textoWebri: string;
  textoFiorix?: string | null;
  exigenciasFiorix?: ExigenciaNotaDTO[];
}): Promise<AprendizadoNotaWebriDTO> {
  await ensureTabelaAprendizadoNotaWebri();

  const proto = cleanProtocoloDigits(params.numeroProtocolo) || String(params.numeroProtocolo).trim();
  const natureza = params.naturezaTitulo?.trim() || null;
  const anoAtual = getCurrentYearBrt();

  const tesesExtraidas = segmentarNotaEmExigencias(params.textoWebri, {
    nomeArquivo: `WEBRI_${proto}${natureza ? `_${natureza}` : ''}`,
    pastaOrigem: 'WEBRI_APRENDIZADO',
    ano: anoAtual,
  });

  if (tesesExtraidas.length === 0) {
    throw new AprendizadoNotaWebriError(
      'Texto da Nota Devolutiva muito curto ou sem conteúdo técnico aproveitável para aprendizado (mínimo de ~60 caracteres úteis).',
      400,
    );
  }

  for (const tese of tesesExtraidas) {
    if (
      contemPiiSensivelNaoMascarado(tese.textoExigenciaAnon) ||
      contemPiiSensivelNaoMascarado(tese.tituloCurto)
    ) {
      throw new AprendizadoNotaWebriError(
        'Bloqueio preventivo LGPD: foi identificado dado pessoal residual (CPF, CNPJ, e-mail ou processo CNJ) após a anonimização. Remova-o antes de gravar no acervo.',
        422,
      );
    }
  }

  const tesesAprendidas: TeseAprendidaNotaWebriDTO[] = [];
  let totalInseridas = 0;
  let totalReforcadas = 0;
  let embeddingGerado = false;

  for (const tese of tesesExtraidas) {
    const templateHash = sha256Hex(tese.canonicalKey);
    const id = `ndw-${templateHash.slice(0, 20)}`;

    const existingRows = await prisma.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM fiorix_ia.ia_nota_devolutiva_acervo
      WHERE template_hash_sha256 = ${templateHash}
      LIMIT 1;
    `;
    const jaExiste = existingRows.length > 0;
    const effectiveId = existingRows[0]?.id ?? id;

    const normas = tese.normasCitadas.slice(0, 20);
    const precs = tese.precedentesCitados.slice(0, 10);
    const pastas = ['WEBRI_APRENDIZADO'];
    const amostraOrigem = `WEBRI/${proto}${params.webriVersao ? `/v${params.webriVersao}` : ''}`.slice(
      0,
      120,
    );

    await prisma.$executeRaw`
      INSERT INTO fiorix_ia.ia_nota_devolutiva_acervo (
        id, template_hash_sha256, fator, tipo_titulo, titulo_curto, texto_exigencia_anon,
        normas_citadas, precedentes_citados, pastas_origem,
        frequencia_total, ocorrencias_2025_2026, primeiro_ano, ultimo_ano,
        status_vigencia_acervo, conferir_vigencia, amostra_origem_relativa
      )
      VALUES (
        ${effectiveId},
        ${templateHash},
        ${tese.fator},
        ${tese.tipoTitulo},
        ${tese.tituloCurto},
        ${tese.textoExigenciaAnon},
        ${normas}::text[],
        ${precs}::text[],
        ${pastas}::text[],
        1,
        1,
        ${anoAtual},
        ${anoAtual},
        'ATUAL_2025_2026',
        FALSE,
        ${amostraOrigem}
      )
      ON CONFLICT (template_hash_sha256) DO UPDATE SET
        frequencia_total = fiorix_ia.ia_nota_devolutiva_acervo.frequencia_total + 1,
        ocorrencias_2025_2026 = fiorix_ia.ia_nota_devolutiva_acervo.ocorrencias_2025_2026 + 1,
        ultimo_ano = GREATEST(fiorix_ia.ia_nota_devolutiva_acervo.ultimo_ano, ${anoAtual}),
        status_vigencia_acervo = 'ATUAL_2025_2026',
        conferir_vigencia = FALSE,
        pastas_origem = (
          SELECT ARRAY(
            SELECT DISTINCT x
            FROM unnest(fiorix_ia.ia_nota_devolutiva_acervo.pastas_origem || ARRAY['WEBRI_APRENDIZADO']) AS t(x)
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

    // Embedding 768d opcional (não bloqueante)
    try {
      const emb = await gerarEmbedding768(`${tese.tituloCurto}\n${tese.textoExigenciaAnon}`);
      if (emb) {
        const literal = formatarVectorSqlLiteral(emb.vector, EXPECTED_EMBEDDING_DIM);
        if (literal) {
          await prisma.$executeRaw`
            UPDATE fiorix_ia.ia_nota_devolutiva_acervo
            SET embedding = ${literal}::extensions.vector,
                atualizado_em = now()
            WHERE id = ${effectiveId};
          `;
          embeddingGerado = true;
        }
      }
    } catch {
      // Segue com indexação FTS determinística
    }

    if (jaExiste) {
      totalReforcadas += 1;
    } else {
      totalInseridas += 1;
    }

    tesesAprendidas.push({
      id: effectiveId,
      fator: tese.fator as FatorAcervo7Ri,
      tipoTitulo: tese.tipoTitulo as TipoTituloAcervo7Ri,
      tituloCurto: tese.tituloCurto,
      textoExigenciaAnon: tese.textoExigenciaAnon,
      normasCitadas: tese.normasCitadas,
      precedentesCitados: tese.precedentesCitados,
      acao: jaExiste ? 'REFORCADA' : 'INSERIDA',
    });
  }

  const comparacao = compararNotaFiorixComWebri({
    textoFiorix: params.textoFiorix,
    exigenciasFiorix: params.exigenciasFiorix,
    textoWebri: params.textoWebri,
  });

  const aprendizadoId = `anw-${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const now = new Date();
  const userNome = sanitizeNomeUsuario(params.user);

  await prisma.$executeRaw`
    INSERT INTO fiorix_ia.ia_aprendizado_nota_webri (
      id, tenant_id, recepcao_processo_id, numero_protocolo, natureza_titulo,
      origem, webri_versao_id, webri_versao,
      total_inseridas, total_reforcadas, embedding_gerado,
      comparacao_json, teses_json, usuario_id, usuario_nome, aprendido_em
    )
    VALUES (
      ${aprendizadoId},
      ${params.tenantId},
      ${params.recepcaoProcessoId ?? null},
      ${proto},
      ${natureza},
      ${params.origem},
      ${params.webriVersaoId ?? null},
      ${params.webriVersao ?? null},
      ${totalInseridas},
      ${totalReforcadas},
      ${embeddingGerado},
      ${comparacao ? Prisma.sql`${JSON.stringify(comparacao)}::jsonb` : Prisma.sql`NULL`},
      ${JSON.stringify(tesesAprendidas)}::jsonb,
      ${params.user.id},
      ${userNome},
      ${now}
    );
  `;

  if (params.recepcaoProcessoId) {
    const dossie = await findOrReconcileDossieFiorix({
      tenantId: params.tenantId,
      recepcaoProcessoId: params.recepcaoProcessoId,
      numeroProtocolo: proto,
    }).catch(() => null);

    if (dossie) {
      const textoEv =
        `Aprendizado com Nota Devolutiva do WebRI (${params.origem === 'SRVSQL_AO_VIVO' ? 'ao vivo' : 'colada'}): ` +
        `${totalInseridas} nova(s) tese(s), ${totalReforcadas} reforçada(s) no Acervo 7º RI` +
        `${comparacao ? ` · Similaridade FIORIX × WebRI: ${comparacao.similaridadeGeralPct}%` : ''}.`;

      await prisma.fiorixQualificacaoAnotacao
        .create({
          data: {
            tenantId: params.tenantId,
            dossieId: dossie.id,
            usuarioId: params.user.id,
            usuarioNome: userNome,
            papelRegistral: params.papelRegistral,
            etapaDocumento: 'Nota Devolutiva · WebRI',
            tipoAnotacao: 'APRENDIZADO_NOTA_WEBRI',
            texto: textoEv,
            hashEventoSha256: buildEventHash({
              tenantId: params.tenantId,
              dossieId: dossie.id,
              usuarioId: params.user.id,
              tipoAnotacao: 'APRENDIZADO_NOTA_WEBRI',
              texto: textoEv,
              timestampIso: now.toISOString(),
            }),
          },
        })
        .catch(() => {});
    }
  }

  return {
    id: aprendizadoId,
    numeroProtocolo: proto,
    origem: params.origem,
    webriVersaoId: params.webriVersaoId ?? null,
    webriVersao: params.webriVersao ?? null,
    comparacao,
    tesesAprendidas,
    totalInseridas,
    totalReforcadas,
    embeddingGerado,
    aprendidoEm: now.toISOString(),
  };
}

export async function listarAprendizadosNotaWebriProtocolo(
  tenantId: string,
  numeroProtocolo: string | number,
): Promise<AprendizadoNotaWebriDTO[]> {
  const proto = cleanProtocoloDigits(numeroProtocolo) || String(numeroProtocolo).trim();
  if (!proto) return [];

  try {
    const check = await prisma.$queryRawUnsafe<Array<{ reg: string | null }>>(
      `SELECT to_regclass('fiorix_ia.ia_aprendizado_nota_webri')::text AS reg;`,
    );
    if (!check[0]?.reg) return [];

    const rows = await prisma.$queryRawUnsafe<
      Array<{
        id: string;
        numero_protocolo: string;
        origem: string;
        webri_versao_id: number | null;
        webri_versao: number | null;
        total_inseridas: number;
        total_reforcadas: number;
        embedding_gerado: boolean;
        comparacao_json: ComparacaoNotaWebriDTO | null;
        teses_json: TeseAprendidaNotaWebriDTO[] | null;
        aprendido_em: Date | string;
      }>
    >(
      `SELECT id, numero_protocolo, origem, webri_versao_id, webri_versao,
              total_inseridas, total_reforcadas, embedding_gerado,
              comparacao_json, teses_json, aprendido_em
       FROM fiorix_ia.ia_aprendizado_nota_webri
       WHERE tenant_id = $1 AND numero_protocolo = $2
       ORDER BY aprendido_em DESC
       LIMIT 5;`,
      tenantId,
      proto,
    );

    return rows.map((r) => ({
      id: r.id,
      numeroProtocolo: r.numero_protocolo,
      origem:
        r.origem === 'SRVSQL_AO_VIVO' ? 'SRVSQL_AO_VIVO' : 'COLAGEM_MANUAL',
      webriVersaoId: r.webri_versao_id !== null ? Number(r.webri_versao_id) : null,
      webriVersao: r.webri_versao !== null ? Number(r.webri_versao) : null,
      comparacao: r.comparacao_json ?? null,
      tesesAprendidas: Array.isArray(r.teses_json) ? r.teses_json : [],
      totalInseridas: Number(r.total_inseridas ?? 0),
      totalReforcadas: Number(r.total_reforcadas ?? 0),
      embeddingGerado: Boolean(r.embedding_gerado),
      aprendidoEm:
        r.aprendido_em instanceof Date
          ? r.aprendido_em.toISOString()
          : String(r.aprendido_em),
    }));
  } catch {
    return [];
  }
}
