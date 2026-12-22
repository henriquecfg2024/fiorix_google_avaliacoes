-- ==============================================================================
-- FIORIX IA: Acervo Especialista 7º RI (Prompts Mestres + Exemplos + Notas Devolutivas)
-- Migration: 20261222130000_create_fiorix_ia_acervo_7ri.sql
--
-- Isolamento:
--   Vive EXCLUSIVAMENTE no PostgreSQL SaaS do FIORIX (Supabase), schema fiorix_ia.
--   JAMAIS aplicar em SRVSQL\WEBRI, SRVFILES ou SRVSIPLANIA.
--
-- Segurança:
--   REVOKE ALL de PUBLIC/anon/authenticated + GRANT ALL para service_role +
--   RLS Deny-by-Default (sem FORCE ROW LEVEL SECURITY).
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS fiorix_ia.ia_prompt_ato_7ri (
  id                    TEXT NOT NULL PRIMARY KEY,
  slug                  TEXT NOT NULL UNIQUE,
  codigo_ordem          TEXT,
  siplan_id             INTEGER,
  natureza_id_siplan    INTEGER,
  codigo_itn004         TEXT,
  tipo_ato              TEXT NOT NULL CHECK (tipo_ato IN ('REGISTRO', 'AVERBACAO', 'BLOCO_BASE')),
  nome_modelo           TEXT NOT NULL,
  negocio_juridico      TEXT NOT NULL,
  categoria             TEXT,
  versao                TEXT,
  status                TEXT NOT NULL DEFAULT 'ATIVO',
  webri_pk_ids          INTEGER[] NOT NULL DEFAULT '{}',
  blocos_utilizados     TEXT[] NOT NULL DEFAULT '{}',
  tags                  TEXT[] NOT NULL DEFAULT '{}',
  prompt_mestre_md      TEXT NOT NULL,
  exemplos_json         JSONB NOT NULL DEFAULT '[]'::jsonb,
  regras_anti_erro_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  linter_score          INTEGER NOT NULL DEFAULT 100,
  hash_sha256           TEXT NOT NULL,
  embedding             extensions.vector(768),
  tsv                   tsvector GENERATED ALWAYS AS (
                          to_tsvector(
                            'portuguese',
                            coalesce(slug, '') || ' ' ||
                            coalesce(nome_modelo, '') || ' ' ||
                            coalesce(negocio_juridico, '') || ' ' ||
                            coalesce(codigo_itn004, '') || ' ' ||
                            left(coalesce(prompt_mestre_md, ''), 6000)
                          )
                        ) STORED,
  criado_em             TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fiorix_ia_prompt_tipo_status
  ON fiorix_ia.ia_prompt_ato_7ri (tipo_ato, status);
CREATE INDEX IF NOT EXISTS idx_fiorix_ia_prompt_webri_gin
  ON fiorix_ia.ia_prompt_ato_7ri USING GIN (webri_pk_ids);
CREATE INDEX IF NOT EXISTS idx_fiorix_ia_prompt_tsv
  ON fiorix_ia.ia_prompt_ato_7ri USING GIN (tsv);
CREATE INDEX IF NOT EXISTS idx_fiorix_ia_prompt_embedding_hnsw
  ON fiorix_ia.ia_prompt_ato_7ri USING hnsw (embedding extensions.vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE TABLE IF NOT EXISTS fiorix_ia.ia_nota_devolutiva_acervo (
  id                      TEXT NOT NULL PRIMARY KEY,
  template_hash_sha256    TEXT NOT NULL UNIQUE,
  fator                   TEXT NOT NULL CHECK (fator IN (
                            'DISPONIBILIDADE',
                            'CONTINUIDADE',
                            'ESPECIALIDADE',
                            'QUALIFICACAO_REPRESENTACAO',
                            'FISCAL_TRIBUTARIO',
                            'FORMALIDADE',
                            'COMPETENCIA_DUPLICIDADE'
                          )),
  tipo_titulo             TEXT NOT NULL CHECK (tipo_titulo IN (
                            'ESCRITURA_PUBLICA',
                            'INSTRUMENTO_PARTICULAR',
                            'FORMAL_PARTILHA',
                            'TITULO_JUDICIAL',
                            'REQUERIMENTO',
                            'CONDOMINIO_INCORPORACAO',
                            'DESDOBRO_RETIFICACAO',
                            'REURB',
                            'PLANILHA_CONTROLE',
                            'OUTRO'
                          )),
  titulo_curto            TEXT NOT NULL,
  texto_exigencia_anon    TEXT NOT NULL,
  normas_citadas          TEXT[] NOT NULL DEFAULT '{}',
  precedentes_citados     TEXT[] NOT NULL DEFAULT '{}',
  pastas_origem           TEXT[] NOT NULL DEFAULT '{}',
  frequencia_total        INTEGER NOT NULL DEFAULT 1,
  ocorrencias_2025_2026   INTEGER NOT NULL DEFAULT 0,
  primeiro_ano            INTEGER NOT NULL,
  ultimo_ano              INTEGER NOT NULL,
  status_vigencia_acervo  TEXT NOT NULL CHECK (status_vigencia_acervo IN (
                            'ATUAL_2025_2026',
                            'RECENTE_2022_2024',
                            'HISTORICA_CONFERIR_VIGENCIA'
                          )),
  conferir_vigencia       BOOLEAN NOT NULL DEFAULT true,
  amostra_origem_relativa TEXT,
  embedding               extensions.vector(768),
  tsv                     tsvector GENERATED ALWAYS AS (
                            to_tsvector(
                              'portuguese',
                              coalesce(titulo_curto, '') || ' ' ||
                              coalesce(fator, '') || ' ' ||
                              coalesce(tipo_titulo, '') || ' ' ||
                              left(coalesce(texto_exigencia_anon, ''), 4000)
                            )
                          ) STORED,
  criado_em               TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fiorix_ia_devolucao_vig_freq
  ON fiorix_ia.ia_nota_devolutiva_acervo (status_vigencia_acervo, fator, frequencia_total DESC);
CREATE INDEX IF NOT EXISTS idx_fiorix_ia_devolucao_ultimo_ano
  ON fiorix_ia.ia_nota_devolutiva_acervo (ultimo_ano DESC, frequencia_total DESC);
CREATE INDEX IF NOT EXISTS idx_fiorix_ia_devolucao_tsv
  ON fiorix_ia.ia_nota_devolutiva_acervo USING GIN (tsv);
CREATE INDEX IF NOT EXISTS idx_fiorix_ia_devolucao_embedding_hnsw
  ON fiorix_ia.ia_nota_devolutiva_acervo USING hnsw (embedding extensions.vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE TABLE IF NOT EXISTS fiorix_ia.ia_acervo_ingestao_run (
  id                      TEXT NOT NULL PRIMARY KEY,
  fonte                   TEXT NOT NULL CHECK (fonte IN ('SIPLAN_IA_VAULT', 'DEVOLUCAO_7RI_ACERVO')),
  onda                    TEXT NOT NULL,
  status                  TEXT NOT NULL CHECK (status IN ('EM_ANDAMENTO', 'CONCLUIDO', 'PAUSADO', 'ERRO')),
  arquivos_total          INTEGER NOT NULL DEFAULT 0,
  arquivos_processados    INTEGER NOT NULL DEFAULT 0,
  arquivos_extraidos_ok   INTEGER NOT NULL DEFAULT 0,
  arquivos_ignorados      INTEGER NOT NULL DEFAULT 0,
  arquivos_erro           INTEGER NOT NULL DEFAULT 0,
  teses_unicas_indexadas  INTEGER NOT NULL DEFAULT 0,
  teses_com_embedding     INTEGER NOT NULL DEFAULT 0,
  pasta_atual             TEXT,
  detalhes_json           JSONB NOT NULL DEFAULT '{}'::jsonb,
  iniciado_em             TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em           TIMESTAMPTZ NOT NULL DEFAULT now(),
  finalizado_em           TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_fiorix_ia_ingestao_fonte_data
  ON fiorix_ia.ia_acervo_ingestao_run (fonte, iniciado_em DESC);

-- ==============================================================================
-- RLS & Privilégios (sem FORCE ROW LEVEL SECURITY para preservar service_role)
-- ==============================================================================

REVOKE ALL ON TABLE fiorix_ia.ia_prompt_ato_7ri FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE fiorix_ia.ia_nota_devolutiva_acervo FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE fiorix_ia.ia_acervo_ingestao_run FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE fiorix_ia.ia_prompt_ato_7ri TO service_role;
GRANT ALL ON TABLE fiorix_ia.ia_nota_devolutiva_acervo TO service_role;
GRANT ALL ON TABLE fiorix_ia.ia_acervo_ingestao_run TO service_role;

ALTER TABLE fiorix_ia.ia_prompt_ato_7ri ENABLE ROW LEVEL SECURITY;
ALTER TABLE fiorix_ia.ia_nota_devolutiva_acervo ENABLE ROW LEVEL SECURITY;
ALTER TABLE fiorix_ia.ia_acervo_ingestao_run ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS deny_all_fiorix_ia_prompt_ato_7ri ON fiorix_ia.ia_prompt_ato_7ri;
CREATE POLICY deny_all_fiorix_ia_prompt_ato_7ri
  ON fiorix_ia.ia_prompt_ato_7ri
  FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS deny_all_fiorix_ia_nota_devolutiva_acervo ON fiorix_ia.ia_nota_devolutiva_acervo;
CREATE POLICY deny_all_fiorix_ia_nota_devolutiva_acervo
  ON fiorix_ia.ia_nota_devolutiva_acervo
  FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS deny_all_fiorix_ia_acervo_ingestao_run ON fiorix_ia.ia_acervo_ingestao_run;
CREATE POLICY deny_all_fiorix_ia_acervo_ingestao_run
  ON fiorix_ia.ia_acervo_ingestao_run
  FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

COMMIT;
