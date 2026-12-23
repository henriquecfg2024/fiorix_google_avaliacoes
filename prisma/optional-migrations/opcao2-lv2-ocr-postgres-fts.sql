-- ============================================================================
-- MIGRATION OPCIONAL — OPÇÃO 2 (NÃO APLICAR ENQUANTO ESTIVER NA OPÇÃO 1!)
-- ============================================================================
-- Custo estimado se aplicada no Supabase Pro:
--   • Disk Postgres: ~5 GB (~US$ 0,70/mês se ultrapassar 8 GB inclusos)
--   • Compute recomendado: Small (2 GB RAM, +US$ 5/mês) ou Medium (4 GB RAM, +US$ 20/mês)
--
-- Objetivo:
--   Permite busca full-text (GIN tsvector) em todas as ~270.045 matrículas LV2
--   diretamente no Supabase mesmo se o SRVSIPLANIA (10.0.0.6) ficar semanas offline.
--
-- Como ativar no futuro:
--   1. Ajustar Compute do Supabase para Small ou Medium.
--   2. Executar este arquivo SQL no banco Supabase.
--   3. Executar: node scripts/migrate-lv2-ocr-storage-to-postgres.mjs <TENANT_ID>
--   4. Definir env var: LV2_OCR_CONTINGENCY_MODE=postgres_v2
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS fiorix_ia;

CREATE TABLE IF NOT EXISTS fiorix_ia.ia_lv2_matricula_ocr (
  tenant_id               TEXT        NOT NULL,
  numero_matricula        INTEGER     NOT NULL CHECK (numero_matricula > 0),
  qtd_paginas             INTEGER     NOT NULL DEFAULT 0,
  updated_at_origem       TIMESTAMPTZ NULL,
  sha256                  TEXT        NOT NULL,
  texto_completo          TEXT        NOT NULL DEFAULT '',
  texto_tsv               TSVECTOR    GENERATED ALWAYS AS (
    to_tsvector('portuguese', COALESCE(texto_completo, ''))
  ) STORED,
  paginas_json            JSONB       NOT NULL DEFAULT '[]'::jsonb,
  titulares_json          JSONB       NOT NULL DEFAULT '[]'::jsonb,
  indisponibilidades_json JSONB       NOT NULL DEFAULT '[]'::jsonb,
  filiacoes_json          JSONB       NOT NULL DEFAULT '[]'::jsonb,
  imported_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, numero_matricula)
);

CREATE INDEX IF NOT EXISTS idx_ia_lv2_matricula_ocr_tsv
  ON fiorix_ia.ia_lv2_matricula_ocr
  USING GIN (texto_tsv);

CREATE INDEX IF NOT EXISTS idx_ia_lv2_matricula_ocr_updated
  ON fiorix_ia.ia_lv2_matricula_ocr (tenant_id, updated_at_origem DESC);

COMMENT ON TABLE fiorix_ia.ia_lv2_matricula_ocr IS
  'Espelho quente enxuto (sem ocr_posicoes_json) para Opção 2 de contingência DR do SRVSIPLANIA.';
