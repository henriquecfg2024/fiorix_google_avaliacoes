import crypto from 'node:crypto';
import { prisma } from '@/lib/prisma';
import {
  anonimizarTextoAtoWebri7Ri,
  compararMinutaFiorixComWebri,
  ranquearPromptsParaCalibracao7Ri,
  type AssertividadeAtoWebriItemDTO,
  type AtoPadraoOuroWebriDTO,
  type ClassificacaoAderenciaWebri,
  type ComparacaoMinutaWebriDTO,
  type PainelAssertividadeRedacaoWebriDTO,
} from './atos-webri-padrao-ouro-engine';
import type { QualificacaoWebriAtoEditorDTO } from './connector-bridge';
import type { AtoGerado7RiDTO } from './redator-atos-engine';

let schemaReady = false;
let schemaInitPromise: Promise<void> | null = null;

function isSchemaMissingError(err: unknown): boolean {
  const code = (err as { code?: string })?.code;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    code === 'P2021' ||
    code === 'P2022' ||
    msg.includes('42P01') ||
    msg.includes('does not exist')
  );
}

/**
 * Garante de forma idempotente as duas tabelas enxutas da Fase B dentro de `fiorix_ia`,
 * com RLS estrito (deny para `anon`/`authenticated`, sem `FORCE ROW LEVEL SECURITY`).
 */
export async function ensureTabelasFaseBWebri(): Promise<void> {
  if (schemaReady) return;
  if (schemaInitPromise) return schemaInitPromise;

  schemaInitPromise = (async () => {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS fiorix_ia.ia_ato_padrao_ouro_webri (
        id TEXT PRIMARY KEY,
        negocio_id INTEGER NOT NULL,
        negocio_nome TEXT NOT NULL,
        tipo_ato TEXT NOT NULL,
        codigo_srei TEXT,
        prompt_slug TEXT,
        ano_ato INTEGER NOT NULL,
        versoes_revisao INTEGER NOT NULL DEFAULT 1,
        tem_conferencia BOOLEAN NOT NULL DEFAULT FALSE,
        linter_score INTEGER NOT NULL DEFAULT 0,
        tamanho_chars INTEGER NOT NULL DEFAULT 0,
        texto_anonimizado TEXT NOT NULL,
        hash_sha256 TEXT NOT NULL UNIQUE,
        tsv TSVECTOR GENERATED ALWAYS AS (
          to_tsvector('portuguese', coalesce(negocio_nome, '') || ' ' || coalesce(prompt_slug, '') || ' ' || coalesce(texto_anonimizado, ''))
        ) STORED,
        criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS idx_ia_ato_padrao_ouro_prompt
        ON fiorix_ia.ia_ato_padrao_ouro_webri (prompt_slug, linter_score DESC, ano_ato DESC);
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS idx_ia_ato_padrao_ouro_negocio
        ON fiorix_ia.ia_ato_padrao_ouro_webri (negocio_id, linter_score DESC, ano_ato DESC);
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS idx_ia_ato_padrao_ouro_tsv
        ON fiorix_ia.ia_ato_padrao_ouro_webri USING GIN (tsv);
    `);

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS fiorix_ia.ia_assertividade_ato_webri (
        id TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        recepcao_processo_id INTEGER,
        numero_protocolo TEXT NOT NULL,
        matricula TEXT,
        codigo_ato TEXT NOT NULL,
        tipo_ato TEXT,
        negocio_nome TEXT,
        prompt_slug TEXT,
        modelo_llm TEXT,
        linter_score_fiorix INTEGER,
        status TEXT NOT NULL DEFAULT 'AGUARDANDO_WEBRI',
        fiorix_texto TEXT NOT NULL,
        webri_ato_id INTEGER,
        webri_versao INTEGER,
        webri_status_registro TEXT,
        webri_texto_resumo_anon TEXT,
        similaridade_geral_pct INTEGER,
        aderencia_estrutural_pct INTEGER,
        classificacao TEXT,
        elementos_preservados_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        diferencas_detectadas_json JSONB NOT NULL DEFAULT '[]'::jsonb,
        comparado_em TIMESTAMPTZ,
        criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (tenant_id, numero_protocolo, codigo_ato)
      );
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS idx_ia_assert_ato_tenant_status
        ON fiorix_ia.ia_assertividade_ato_webri (tenant_id, status, atualizado_em DESC);
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS idx_ia_assert_ato_tenant_prompt
        ON fiorix_ia.ia_assertividade_ato_webri (tenant_id, prompt_slug)
        WHERE status = 'COMPARADO';
    `);

    await prisma.$executeRawUnsafe(`
      DO $$
      DECLARE
        v_tbl TEXT;
        v_pol TEXT;
      BEGIN
        FOREACH v_tbl IN ARRAY ARRAY['ia_ato_padrao_ouro_webri', 'ia_assertividade_ato_webri'] LOOP
          EXECUTE format('ALTER TABLE fiorix_ia.%I ENABLE ROW LEVEL SECURITY;', v_tbl);
          EXECUTE format('REVOKE ALL ON TABLE fiorix_ia.%I FROM PUBLIC, anon, authenticated;', v_tbl);
          v_pol := 'rls_' || v_tbl || '_deny_external';
          IF NOT EXISTS (
            SELECT 1 FROM pg_policies
            WHERE schemaname = 'fiorix_ia' AND tablename = v_tbl AND policyname = v_pol
          ) THEN
            EXECUTE format(
              'CREATE POLICY %I ON fiorix_ia.%I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);',
              v_pol,
              v_tbl
            );
          END IF;
        END LOOP;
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

function classLabelFromCode(code: string | null): string | null {
  switch (code) {
    case 'ALTA_ADERENCIA':
      return 'Alta aderência';
    case 'AJUSTE_LEVE':
      return 'Ajuste leve';
    case 'REVISAO_MODERADA':
      return 'Revisão moderada';
    case 'DIVERGENCIA_ESTRUTURAL':
      return 'Divergência estrutural';
    default:
      return null;
  }
}

function cleanProtocoloDigits(raw: string | number | null | undefined): string {
  const d = String(raw ?? '').replace(/\D+/g, '');
  return d ? String(Number.parseInt(d, 10)) : '';
}

export async function buscarExemplosPadraoOuro7Ri(params: {
  promptSlug?: string | null;
  negocioId?: number | null;
  termo?: string | null;
  limite?: number;
}): Promise<AtoPadraoOuroWebriDTO[]> {
  const limite = Math.max(1, Math.min(10, Math.trunc(params.limite ?? 2)));
  const slug = (params.promptSlug || '').trim();
  const termo = (params.termo || '').trim();
  const negId = typeof params.negocioId === 'number' && params.negocioId > 0 ? Math.trunc(params.negocioId) : null;

  try {
    let rows: Array<{
      id: string;
      negocio_id: number;
      negocio_nome: string;
      tipo_ato: string;
      codigo_srei: string | null;
      prompt_slug: string | null;
      ano_ato: number;
      versoes_revisao: number;
      tem_conferencia: boolean;
      linter_score: number;
      tamanho_chars: number;
      texto_anonimizado: string;
    }> = [];

    if (slug) {
      rows = await prisma.$queryRawUnsafe(
        `SELECT id, negocio_id, negocio_nome, tipo_ato, codigo_srei, prompt_slug,
                ano_ato, versoes_revisao, tem_conferencia, linter_score, tamanho_chars, texto_anonimizado
         FROM fiorix_ia.ia_ato_padrao_ouro_webri
         WHERE prompt_slug = $1
         ORDER BY tem_conferencia DESC, linter_score DESC, ano_ato DESC, versoes_revisao DESC
         LIMIT $2`,
        slug,
        limite,
      );
    }

    if (rows.length === 0 && negId !== null) {
      rows = await prisma.$queryRawUnsafe(
        `SELECT id, negocio_id, negocio_nome, tipo_ato, codigo_srei, prompt_slug,
                ano_ato, versoes_revisao, tem_conferencia, linter_score, tamanho_chars, texto_anonimizado
         FROM fiorix_ia.ia_ato_padrao_ouro_webri
         WHERE negocio_id = $1
         ORDER BY tem_conferencia DESC, linter_score DESC, ano_ato DESC
         LIMIT $2`,
        negId,
        limite,
      );
    }

    if (rows.length === 0 && termo.length >= 3) {
      rows = await prisma.$queryRawUnsafe(
        `SELECT id, negocio_id, negocio_nome, tipo_ato, codigo_srei, prompt_slug,
                ano_ato, versoes_revisao, tem_conferencia, linter_score, tamanho_chars, texto_anonimizado
         FROM fiorix_ia.ia_ato_padrao_ouro_webri
         WHERE tsv @@ plainto_tsquery('portuguese', $1)
         ORDER BY ts_rank(tsv, plainto_tsquery('portuguese', $1)) DESC, linter_score DESC, ano_ato DESC
         LIMIT $2`,
        termo,
        limite,
      );
    }

    return rows.map((r) => ({
      id: r.id,
      negocioId: Number(r.negocio_id),
      negocioNome: r.negocio_nome,
      tipoAto: r.tipo_ato,
      codigoSrei: r.codigo_srei ?? null,
      promptSlug: r.prompt_slug ?? null,
      anoAto: Number(r.ano_ato),
      versoesRevisao: Number(r.versoes_revisao),
      temConferencia: Boolean(r.tem_conferencia),
      linterScore: Number(r.linter_score),
      tamanhoChars: Number(r.tamanho_chars),
      textoAnonimizado: r.texto_anonimizado,
    }));
  } catch (err) {
    if (isSchemaMissingError(err)) return [];
    return [];
  }
}

export async function registrarMinutasGeradasParaAssertividade(params: {
  tenantId: string;
  recepcaoProcessoId: number | null;
  numeroProtocolo: string;
  atosGerados: ReadonlyArray<AtoGerado7RiDTO>;
}): Promise<void> {
  const proto = cleanProtocoloDigits(params.numeroProtocolo);
  if (!proto || params.atosGerados.length === 0) return;

  await ensureTabelasFaseBWebri();

  for (const ato of params.atosGerados) {
    const id = `aw-${crypto.createHash('sha256').update(`${params.tenantId}|${proto}|${ato.codigoPrevisto}`).digest('hex').slice(0, 20)}`;
    await prisma.$executeRawUnsafe(
      `INSERT INTO fiorix_ia.ia_assertividade_ato_webri (
         id, tenant_id, recepcao_processo_id, numero_protocolo, matricula,
         codigo_ato, tipo_ato, negocio_nome, prompt_slug, modelo_llm,
         linter_score_fiorix, status, fiorix_texto, atualizado_em
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'AGUARDANDO_WEBRI', $12, NOW())
       ON CONFLICT (tenant_id, numero_protocolo, codigo_ato) DO UPDATE SET
         recepcao_processo_id = COALESCE(EXCLUDED.recepcao_processo_id, fiorix_ia.ia_assertividade_ato_webri.recepcao_processo_id),
         matricula = COALESCE(EXCLUDED.matricula, fiorix_ia.ia_assertividade_ato_webri.matricula),
         tipo_ato = COALESCE(EXCLUDED.tipo_ato, fiorix_ia.ia_assertividade_ato_webri.tipo_ato),
         negocio_nome = COALESCE(EXCLUDED.negocio_nome, fiorix_ia.ia_assertividade_ato_webri.negocio_nome),
         prompt_slug = COALESCE(EXCLUDED.prompt_slug, fiorix_ia.ia_assertividade_ato_webri.prompt_slug),
         modelo_llm = EXCLUDED.modelo_llm,
         linter_score_fiorix = EXCLUDED.linter_score_fiorix,
         fiorix_texto = EXCLUDED.fiorix_texto,
         atualizado_em = NOW()`,
      id,
      params.tenantId,
      params.recepcaoProcessoId,
      proto,
      ato.matricula ?? null,
      ato.codigoPrevisto,
      ato.tipoAto,
      ato.nomeNegocio ?? null,
      ato.promptSlugUtilizado ?? null,
      ato.modeloLlm ?? null,
      Math.round(ato.linter?.score ?? 0),
      ato.textoMinuta.slice(0, 16000),
    );
  }
}

export async function registrarComparacaoMinutaWebri(params: {
  tenantId: string;
  recepcaoProcessoId: number | null;
  numeroProtocolo: string;
  matricula?: string | null;
  codigoAto: string;
  tipoAto?: string | null;
  negocioNome?: string | null;
  promptSlug?: string | null;
  modeloLlm?: string | null;
  linterScoreFiorix?: number | null;
  textoFiorix: string;
  webriAto: QualificacaoWebriAtoEditorDTO;
}): Promise<ComparacaoMinutaWebriDTO> {
  await ensureTabelasFaseBWebri();

  const proto = cleanProtocoloDigits(params.numeroProtocolo);
  const textoWebri = String(params.webriAto.textoPuro || '').trim();
  const comparacao = compararMinutaFiorixComWebri({
    textoFiorix: params.textoFiorix,
    textoWebri,
    codigoAto: params.codigoAto,
    negocioNome: params.negocioNome ?? params.webriAto.negocioNome,
  });

  // LGPD: grava somente resumo anonimizado da versão do WebRI
  const { textoAnonimizado } = anonimizarTextoAtoWebri7Ri(textoWebri.slice(0, 4000));
  const id = `aw-${crypto.createHash('sha256').update(`${params.tenantId}|${proto}|${params.codigoAto}`).digest('hex').slice(0, 20)}`;

  await prisma.$executeRawUnsafe(
    `INSERT INTO fiorix_ia.ia_assertividade_ato_webri (
       id, tenant_id, recepcao_processo_id, numero_protocolo, matricula,
       codigo_ato, tipo_ato, negocio_nome, prompt_slug, modelo_llm,
       linter_score_fiorix, status, fiorix_texto,
       webri_ato_id, webri_versao, webri_status_registro, webri_texto_resumo_anon,
       similaridade_geral_pct, aderencia_estrutural_pct, classificacao,
       elementos_preservados_json, diferencas_detectadas_json,
       comparado_em, atualizado_em
     )
     VALUES (
       $1, $2, $3, $4, $5,
       $6, $7, $8, $9, $10,
       $11, 'COMPARADO', $12,
       $13, $14, $15, $16,
       $17, $18, $19,
       $20::jsonb, $21::jsonb,
       NOW(), NOW()
     )
     ON CONFLICT (tenant_id, numero_protocolo, codigo_ato) DO UPDATE SET
       recepcao_processo_id = COALESCE(EXCLUDED.recepcao_processo_id, fiorix_ia.ia_assertividade_ato_webri.recepcao_processo_id),
       matricula = COALESCE(EXCLUDED.matricula, fiorix_ia.ia_assertividade_ato_webri.matricula),
       tipo_ato = COALESCE(EXCLUDED.tipo_ato, fiorix_ia.ia_assertividade_ato_webri.tipo_ato),
       negocio_nome = COALESCE(EXCLUDED.negocio_nome, fiorix_ia.ia_assertividade_ato_webri.negocio_nome),
       prompt_slug = COALESCE(EXCLUDED.prompt_slug, fiorix_ia.ia_assertividade_ato_webri.prompt_slug),
       modelo_llm = COALESCE(EXCLUDED.modelo_llm, fiorix_ia.ia_assertividade_ato_webri.modelo_llm),
       linter_score_fiorix = COALESCE(EXCLUDED.linter_score_fiorix, fiorix_ia.ia_assertividade_ato_webri.linter_score_fiorix),
       status = 'COMPARADO',
       fiorix_texto = EXCLUDED.fiorix_texto,
       webri_ato_id = EXCLUDED.webri_ato_id,
       webri_versao = EXCLUDED.webri_versao,
       webri_status_registro = EXCLUDED.webri_status_registro,
       webri_texto_resumo_anon = EXCLUDED.webri_texto_resumo_anon,
       similaridade_geral_pct = EXCLUDED.similaridade_geral_pct,
       aderencia_estrutural_pct = EXCLUDED.aderencia_estrutural_pct,
       classificacao = EXCLUDED.classificacao,
       elementos_preservados_json = EXCLUDED.elementos_preservados_json,
       diferencas_detectadas_json = EXCLUDED.diferencas_detectadas_json,
       comparado_em = NOW(),
       atualizado_em = NOW()`,
    id,
    params.tenantId,
    params.recepcaoProcessoId,
    proto,
    params.matricula ?? String(params.webriAto.matricula),
    params.codigoAto,
    params.tipoAto ?? null,
    params.negocioNome ?? params.webriAto.negocioNome ?? null,
    params.promptSlug ?? null,
    params.modeloLlm ?? null,
    params.linterScoreFiorix ?? null,
    params.textoFiorix.slice(0, 16000),
    params.webriAto.atoId,
    params.webriAto.versao,
    params.webriAto.statusRegistro,
    textoAnonimizado.slice(0, 3000),
    comparacao.similaridadeGeralPct,
    comparacao.aderenciaEstruturalPct,
    comparacao.classificacao,
    JSON.stringify(comparacao.elementosPreservados),
    JSON.stringify(comparacao.diferencasDetectadas),
  );

  return comparacao;
}

export interface PendenteAssertividadeWebriItem {
  recepcaoProcessoId: number | null;
  numeroProtocolo: string;
  matricula: string | null;
  codigoAto: string;
  tipoAto: string | null;
  negocioNome: string | null;
  promptSlug: string | null;
  modeloLlm: string | null;
  linterScoreFiorix: number | null;
  fiorixTexto: string;
}

export async function listarProtocolosPendentesAssertividadeWebri(
  tenantId: string,
  limite = 40,
): Promise<PendenteAssertividadeWebriItem[]> {
  const safeLimit = Math.max(1, Math.min(50, Math.trunc(limite)));
  const out: PendenteAssertividadeWebriItem[] = [];
  const seenKeys = new Set<string>();

  try {
    const rows = await prisma.$queryRawUnsafe<
      Array<{
        recepcao_processo_id: number | null;
        numero_protocolo: string;
        matricula: string | null;
        codigo_ato: string;
        tipo_ato: string | null;
        negocio_nome: string | null;
        prompt_slug: string | null;
        modelo_llm: string | null;
        linter_score_fiorix: number | null;
        fiorix_texto: string;
      }>
    >(
      `SELECT recepcao_processo_id, numero_protocolo, matricula, codigo_ato, tipo_ato,
              negocio_nome, prompt_slug, modelo_llm, linter_score_fiorix, fiorix_texto
       FROM fiorix_ia.ia_assertividade_ato_webri
       WHERE tenant_id = $1 AND status = 'AGUARDANDO_WEBRI'
       ORDER BY atualizado_em DESC
       LIMIT $2`,
      tenantId,
      safeLimit,
    );
    for (const r of rows) {
      const key = `${r.numero_protocolo}|${r.codigo_ato}`;
      seenKeys.add(key);
      out.push({
        recepcaoProcessoId: r.recepcao_processo_id,
        numeroProtocolo: cleanProtocoloDigits(r.numero_protocolo),
        matricula: r.matricula,
        codigoAto: r.codigo_ato,
        tipoAto: r.tipo_ato,
        negocioNome: r.negocio_nome,
        promptSlug: r.prompt_slug,
        modeloLlm: r.modelo_llm,
        linterScoreFiorix: r.linter_score_fiorix,
        fiorixTexto: r.fiorix_texto,
      });
    }
  } catch (err) {
    if (!isSchemaMissingError(err)) {
      // ignora erro transitório e tenta dossiês
    }
  }

  // Complementa com dossiês persistidos que já tenham minutaTexto gravada
  if (out.length < safeLimit) {
    try {
      const dossies = await prisma.fiorixQualificacaoDossie.findMany({
        where: {
          tenantId,
          minutaTexto: { not: null },
        },
        select: {
          recepcaoProcessoId: true,
          numeroProtocolo: true,
          matriculasJson: true,
          naturezaTitulo: true,
          minutaTexto: true,
        },
        orderBy: { ultimaAtividadeEm: 'desc' },
        take: safeLimit - out.length,
      });
      for (const d of dossies) {
        const proto = cleanProtocoloDigits(d.numeroProtocolo);
        const minuta = (d.minutaTexto || '').trim();
        if (!proto || minuta.length < 40) continue;
        const key = `${proto}|MINUTA_DOSSIE`;
        if (seenKeys.has(key)) continue;
        const mats = Array.isArray(d.matriculasJson)
          ? d.matriculasJson.map((m) => String(m)).filter(Boolean)
          : [];
        out.push({
          recepcaoProcessoId: d.recepcaoProcessoId,
          numeroProtocolo: proto,
          matricula: mats[0] ?? null,
          codigoAto: 'MINUTA_DOSSIE',
          tipoAto: null,
          negocioNome: d.naturezaTitulo ?? null,
          promptSlug: null,
          modeloLlm: null,
          linterScoreFiorix: null,
          fiorixTexto: minuta,
        });
      }
    } catch {
      // fallback gracioso
    }
  }

  return out;
}

export async function carregarResumoAssertividadeRedacaoWebri(
  tenantId: string,
): Promise<PainelAssertividadeRedacaoWebriDTO> {
  const empty: PainelAssertividadeRedacaoWebriDTO = {
    biblioteca: {
      totalAtos: 0,
      negociosCobertos: 0,
      promptsCobertos: 0,
      topNegocios: [],
    },
    redacao: {
      totalGerados: 0,
      aguardandoWebri: 0,
      totalComparados: 0,
      similaridadeMediaPct: null,
      aderenciaEstruturalMediaPct: null,
      altaAderenciaCount: 0,
      porPrompt: [],
      promptsParaCalibracao: [],
      comparacoesRecentes: [],
    },
  };

  try {
    const [bibStatsRows, topNegRows, redStatsRows, porPromptRows, recentRows, calibRows] =
      await Promise.all([
      prisma.$queryRawUnsafe<
        Array<{ total_atos: number; negocios: number; prompts: number }>
      >(
        `SELECT COUNT(*)::int AS total_atos,
                COUNT(DISTINCT negocio_id)::int AS negocios,
                COUNT(DISTINCT prompt_slug) FILTER (WHERE prompt_slug IS NOT NULL)::int AS prompts
         FROM fiorix_ia.ia_ato_padrao_ouro_webri`,
      ),
      prisma.$queryRawUnsafe<
        Array<{
          negocio_id: number;
          negocio_nome: string;
          tipo_ato: string;
          prompt_slug: string | null;
          qtd: number;
          linter_medio: number;
        }>
      >(
        `SELECT negocio_id, negocio_nome, tipo_ato,
                MAX(prompt_slug) AS prompt_slug,
                COUNT(*)::int AS qtd,
                ROUND(AVG(linter_score))::int AS linter_medio
         FROM fiorix_ia.ia_ato_padrao_ouro_webri
         GROUP BY negocio_id, negocio_nome, tipo_ato
         ORDER BY COUNT(*) DESC, negocio_nome ASC
         LIMIT 12`,
      ),
      prisma.$queryRawUnsafe<
        Array<{
          total_gerados: number;
          aguardando: number;
          comparados: number;
          sim_media: number | null;
          est_media: number | null;
          alta: number;
        }>
      >(
        `SELECT
           COUNT(*)::int AS total_gerados,
           COUNT(*) FILTER (WHERE status = 'AGUARDANDO_WEBRI')::int AS aguardando,
           COUNT(*) FILTER (WHERE status = 'COMPARADO')::int AS comparados,
           ROUND(AVG(similaridade_geral_pct) FILTER (WHERE status = 'COMPARADO'))::int AS sim_media,
           ROUND(AVG(aderencia_estrutural_pct) FILTER (WHERE status = 'COMPARADO'))::int AS est_media,
           COUNT(*) FILTER (WHERE status = 'COMPARADO' AND classificacao = 'ALTA_ADERENCIA')::int AS alta
         FROM fiorix_ia.ia_assertividade_ato_webri
         WHERE tenant_id = $1`,
        tenantId,
      ),
      prisma.$queryRawUnsafe<
        Array<{
          prompt_slug: string;
          total: number;
          sim_media: number;
          est_media: number;
        }>
      >(
        `SELECT
           COALESCE(prompt_slug, 'nao-classificado') AS prompt_slug,
           COUNT(*)::int AS total,
           ROUND(AVG(similaridade_geral_pct))::int AS sim_media,
           ROUND(AVG(aderencia_estrutural_pct))::int AS est_media
         FROM fiorix_ia.ia_assertividade_ato_webri
         WHERE tenant_id = $1 AND status = 'COMPARADO'
         GROUP BY COALESCE(prompt_slug, 'nao-classificado')
         ORDER BY COUNT(*) DESC
         LIMIT 10`,
        tenantId,
      ),
      prisma.$queryRawUnsafe<
        Array<{
          id: string;
          recepcao_processo_id: number | null;
          numero_protocolo: string;
          matricula: string | null;
          codigo_ato: string;
          tipo_ato: string | null;
          negocio_nome: string | null;
          prompt_slug: string | null;
          modelo_llm: string | null;
          linter_score_fiorix: number | null;
          status: 'AGUARDANDO_WEBRI' | 'COMPARADO';
          similaridade_geral_pct: number | null;
          aderencia_estrutural_pct: number | null;
          classificacao: ClassificacaoAderenciaWebri | null;
          elementos_preservados_json: unknown;
          diferencas_detectadas_json: unknown;
          webri_status_registro: string | null;
          webri_versao: number | null;
          atualizado_em: Date | string;
        }>
      >(
        `SELECT id, recepcao_processo_id, numero_protocolo, matricula, codigo_ato,
                tipo_ato, negocio_nome, prompt_slug, modelo_llm, linter_score_fiorix,
                status, similaridade_geral_pct, aderencia_estrutural_pct, classificacao,
                elementos_preservados_json, diferencas_detectadas_json,
                webri_status_registro, webri_versao, atualizado_em
         FROM fiorix_ia.ia_assertividade_ato_webri
         WHERE tenant_id = $1
         ORDER BY CASE WHEN status = 'COMPARADO' THEN 0 ELSE 1 END, atualizado_em DESC
         LIMIT 15`,
        tenantId,
      ),
      prisma.$queryRawUnsafe<
        Array<{
          prompt_slug: string | null;
          negocio_nome: string | null;
          similaridade_geral_pct: number | null;
          aderencia_estrutural_pct: number | null;
          diferencas_detectadas_json: unknown;
        }>
      >(
        `SELECT prompt_slug, negocio_nome, similaridade_geral_pct,
                aderencia_estrutural_pct, diferencas_detectadas_json
         FROM fiorix_ia.ia_assertividade_ato_webri
         WHERE tenant_id = $1 AND status = 'COMPARADO'
         ORDER BY atualizado_em DESC
         LIMIT 200`,
        tenantId,
      ),
    ]);

    const bs = bibStatsRows[0];
    const rs = redStatsRows[0];

    const comparacoesRecentes: AssertividadeAtoWebriItemDTO[] = recentRows.map((r) => ({
      id: r.id,
      recepcaoProcessoId: r.recepcao_processo_id,
      numeroProtocolo: r.numero_protocolo,
      matricula: r.matricula,
      codigoAto: r.codigo_ato,
      tipoAto: r.tipo_ato,
      negocioNome: r.negocio_nome,
      promptSlug: r.prompt_slug,
      modeloLlm: r.modelo_llm,
      linterScoreFiorix: r.linter_score_fiorix,
      status: r.status,
      similaridadeGeralPct: r.similaridade_geral_pct,
      aderenciaEstruturalPct: r.aderencia_estrutural_pct,
      classificacao: r.classificacao,
      classificacaoLabel: classLabelFromCode(r.classificacao),
      elementosPreservados: Array.isArray(r.elementos_preservados_json)
        ? r.elementos_preservados_json.map(String)
        : [],
      diferencasDetectadas: Array.isArray(r.diferencas_detectadas_json)
        ? r.diferencas_detectadas_json.map(String)
        : [],
      webriStatusRegistro: r.webri_status_registro,
      webriVersao: r.webri_versao,
      atualizadoEm:
        r.atualizado_em instanceof Date
          ? r.atualizado_em.toISOString()
          : String(r.atualizado_em),
    }));

    return {
      biblioteca: {
        totalAtos: Number(bs?.total_atos ?? 0),
        negociosCobertos: Number(bs?.negocios ?? 0),
        promptsCobertos: Number(bs?.prompts ?? 0),
        topNegocios: topNegRows.map((n) => ({
          negocioId: Number(n.negocio_id),
          negocioNome: n.negocio_nome,
          tipoAto: n.tipo_ato,
          promptSlug: n.prompt_slug,
          quantidade: Number(n.qtd),
          linterMedio: Number(n.linter_medio ?? 0),
        })),
      },
      redacao: {
        totalGerados: Number(rs?.total_gerados ?? 0),
        aguardandoWebri: Number(rs?.aguardando ?? 0),
        totalComparados: Number(rs?.comparados ?? 0),
        similaridadeMediaPct: rs?.sim_media !== null && rs?.sim_media !== undefined ? Number(rs.sim_media) : null,
        aderenciaEstruturalMediaPct:
          rs?.est_media !== null && rs?.est_media !== undefined ? Number(rs.est_media) : null,
        altaAderenciaCount: Number(rs?.alta ?? 0),
        porPrompt: porPromptRows.map((p) => ({
          promptSlug: p.prompt_slug,
          totalComparados: Number(p.total),
          similaridadeMediaPct: Number(p.sim_media ?? 0),
          aderenciaEstruturalMediaPct: Number(p.est_media ?? 0),
        })),
        promptsParaCalibracao: ranquearPromptsParaCalibracao7Ri(
          calibRows.map((c) => ({
            promptSlug: c.prompt_slug,
            negocioNome: c.negocio_nome,
            similaridadeGeralPct: Number(c.similaridade_geral_pct ?? 0),
            aderenciaEstruturalPct: Number(c.aderencia_estrutural_pct ?? 0),
            diferencasDetectadas: Array.isArray(c.diferencas_detectadas_json)
              ? c.diferencas_detectadas_json.map(String)
              : [],
          })),
        ),
        comparacoesRecentes,
      },
    };
  } catch (err) {
    if (isSchemaMissingError(err)) return empty;
    return empty;
  }
}
