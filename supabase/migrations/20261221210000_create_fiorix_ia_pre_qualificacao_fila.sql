-- ==============================================================================
-- FIORIX IA: Triagem / Pré-Qualificação Automática em Lote na Fila (Fase 2)
-- Migration: 20261221210000_create_fiorix_ia_pre_qualificacao_fila.sql
--
-- Isolamento:
--   Vive EXCLUSIVAMENTE no PostgreSQL SaaS do FIORIX (Supabase), schema fiorix_ia.
--   NÃO altera fiorix_qualificacao_dossies nem grava em SRVSQL\WEBRI, SRVFILES ou SRVSIPLANIA.
--
-- Segurança:
--   REVOKE ALL de PUBLIC/anon/authenticated + GRANT para service_role +
--   RLS Deny-by-Default (sem FORCE ROW LEVEL SECURITY).
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS fiorix_ia.ia_pre_qualificacao_fila (
  id                    TEXT NOT NULL PRIMARY KEY,
  tenant_id             TEXT NOT NULL,
  recepcao_processo_id  INTEGER NOT NULL,
  numero_protocolo      TEXT NOT NULL,
  robo_atualizado_em    TEXT,
  veredito              TEXT NOT NULL,
  veredito_label        TEXT NOT NULL,
  cobertura_pct         INTEGER NOT NULL DEFAULT 0,
  cobertura_faixa       TEXT NOT NULL DEFAULT 'MEDIA',
  criticos_count        INTEGER NOT NULL DEFAULT 0,
  atencao_count         INTEGER NOT NULL DEFAULT 0,
  ok_count              INTEGER NOT NULL DEFAULT 0,
  exigencias_count      INTEGER NOT NULL DEFAULT 0,
  atos_count            INTEGER NOT NULL DEFAULT 0,
  webri_semaforo        TEXT,
  modelos_7ri_json      JSONB NOT NULL DEFAULT '[]'::jsonb,
  resultado_json        JSONB NOT NULL,
  executado_por_id      TEXT NOT NULL,
  executado_por_nome    TEXT NOT NULL,
  duracao_ms            INTEGER NOT NULL DEFAULT 0,
  gerado_em             TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_fiorix_ia_prequal_tenant_proc UNIQUE (tenant_id, recepcao_processo_id)
);

CREATE INDEX IF NOT EXISTS idx_fiorix_ia_prequal_tenant_veredito
  ON fiorix_ia.ia_pre_qualificacao_fila (tenant_id, veredito, atualizado_em DESC);

-- ==============================================================================
-- RLS & Privilégios (sem FORCE ROW LEVEL SECURITY para preservar service_role)
-- ==============================================================================

REVOKE ALL ON TABLE fiorix_ia.ia_pre_qualificacao_fila FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE fiorix_ia.ia_pre_qualificacao_fila TO service_role;

ALTER TABLE fiorix_ia.ia_pre_qualificacao_fila ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS deny_all_fiorix_ia_pre_qualificacao_fila ON fiorix_ia.ia_pre_qualificacao_fila;
CREATE POLICY deny_all_fiorix_ia_pre_qualificacao_fila
  ON fiorix_ia.ia_pre_qualificacao_fila
  FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

COMMIT;
