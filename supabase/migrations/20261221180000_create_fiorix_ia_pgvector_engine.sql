-- ==============================================================================
-- FIORIX IA: Schema Vetorial Isolado (PostgreSQL + pgvector HNSW + FTS + RRF)
-- Migration: 20261221180000_create_fiorix_ia_pgvector_engine.sql
--
-- Isolamento:
--   Vive EXCLUSIVAMENTE no PostgreSQL SaaS do FIORIX (Supabase).
--   JAMAIS instalar pgvector ou alterar SRVSQL\WEBRI, SRVFILES ou SRVSIPLANIA.
--
-- Segurança:
--   REVOKE ALL de PUBLIC/anon/authenticated + GRANT para service_role +
--   RLS Deny-by-Default (sem FORCE ROW LEVEL SECURITY).
-- ==============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA extensions;

CREATE SCHEMA IF NOT EXISTS fiorix_ia;
REVOKE ALL ON SCHEMA fiorix_ia FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA fiorix_ia TO service_role;

CREATE TABLE IF NOT EXISTS fiorix_ia.ia_norma (
  id                    TEXT NOT NULL PRIMARY KEY,
  tipo_norma            TEXT NOT NULL,
  esfera                TEXT NOT NULL,
  identificacao         TEXT NOT NULL,
  titulo                TEXT NOT NULL,
  orgao_emissor         TEXT NOT NULL,
  status                TEXT NOT NULL DEFAULT 'VIGENTE',
  vigencia_inicio       DATE,
  vigencia_fim          DATE,
  url_oficial           TEXT,
  hash_sha256           TEXT NOT NULL,
  versao                INTEGER NOT NULL DEFAULT 1,
  aprenda_mais_norma_id TEXT,
  resumo_executivo      TEXT,
  criado_em             TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_fiorix_ia_norma_ident_versao UNIQUE (identificacao, versao)
);

CREATE INDEX IF NOT EXISTS idx_fiorix_ia_norma_status_tipo
  ON fiorix_ia.ia_norma (status, tipo_norma);
CREATE INDEX IF NOT EXISTS idx_fiorix_ia_norma_radar
  ON fiorix_ia.ia_norma (aprenda_mais_norma_id);

CREATE TABLE IF NOT EXISTS fiorix_ia.ia_norma_dispositivo_chunk (
  id                  TEXT NOT NULL PRIMARY KEY,
  norma_id            TEXT NOT NULL REFERENCES fiorix_ia.ia_norma(id) ON DELETE CASCADE,
  codigo_dispositivo  TEXT NOT NULL,
  caminho_hierarquico TEXT,
  texto_integral      TEXT NOT NULL,
  resumo_pratico      TEXT,
  status              TEXT NOT NULL DEFAULT 'VIGENTE',
  vigencia_inicio     DATE,
  vigencia_fim        DATE,
  chunk_hash_sha256   TEXT NOT NULL,
  embedding           extensions.vector(768),
  tsv                 tsvector GENERATED ALWAYS AS (
                        to_tsvector(
                          'portuguese',
                          coalesce(codigo_dispositivo, '') || ' ' ||
                          coalesce(caminho_hierarquico, '') || ' ' ||
                          coalesce(texto_integral, '') || ' ' ||
                          coalesce(resumo_pratico, '')
                        )
                      ) STORED,
  criado_em           TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_fiorix_ia_chunk_norma_codigo UNIQUE (norma_id, codigo_dispositivo)
);

CREATE INDEX IF NOT EXISTS idx_fiorix_ia_chunk_status_vig
  ON fiorix_ia.ia_norma_dispositivo_chunk (status, vigencia_inicio, vigencia_fim);
CREATE INDEX IF NOT EXISTS idx_fiorix_ia_chunk_tsv
  ON fiorix_ia.ia_norma_dispositivo_chunk USING GIN (tsv);
CREATE INDEX IF NOT EXISTS idx_fiorix_ia_chunk_embedding_hnsw
  ON fiorix_ia.ia_norma_dispositivo_chunk USING hnsw (embedding extensions.vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE TABLE IF NOT EXISTS fiorix_ia.ia_consulta_auditoria (
  id                  TEXT NOT NULL PRIMARY KEY,
  tenant_id           TEXT NOT NULL,
  usuario_id          TEXT NOT NULL,
  usuario_nome        TEXT NOT NULL,
  protocolo_ref       TEXT,
  pergunta            TEXT NOT NULL,
  modo_busca          TEXT NOT NULL,
  modelo_llm          TEXT,
  fontes_citadas_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  duracao_ms          INTEGER NOT NULL DEFAULT 0,
  criado_em           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fiorix_ia_auditoria_tenant_data
  ON fiorix_ia.ia_consulta_auditoria (tenant_id, criado_em DESC);

-- ==============================================================================
-- RLS & Privilégios (sem FORCE ROW LEVEL SECURITY para preservar service_role)
-- ==============================================================================

REVOKE ALL ON TABLE fiorix_ia.ia_norma FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE fiorix_ia.ia_norma_dispositivo_chunk FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE fiorix_ia.ia_consulta_auditoria FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE fiorix_ia.ia_norma TO service_role;
GRANT ALL ON TABLE fiorix_ia.ia_norma_dispositivo_chunk TO service_role;
GRANT ALL ON TABLE fiorix_ia.ia_consulta_auditoria TO service_role;

ALTER TABLE fiorix_ia.ia_norma ENABLE ROW LEVEL SECURITY;
ALTER TABLE fiorix_ia.ia_norma_dispositivo_chunk ENABLE ROW LEVEL SECURITY;
ALTER TABLE fiorix_ia.ia_consulta_auditoria ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS deny_all_fiorix_ia_norma ON fiorix_ia.ia_norma;
CREATE POLICY deny_all_fiorix_ia_norma
  ON fiorix_ia.ia_norma
  FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS deny_all_fiorix_ia_chunk ON fiorix_ia.ia_norma_dispositivo_chunk;
CREATE POLICY deny_all_fiorix_ia_chunk
  ON fiorix_ia.ia_norma_dispositivo_chunk
  FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS deny_all_fiorix_ia_auditoria ON fiorix_ia.ia_consulta_auditoria;
CREATE POLICY deny_all_fiorix_ia_auditoria
  ON fiorix_ia.ia_consulta_auditoria
  FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

COMMIT;
