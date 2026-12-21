-- ==============================================================================
-- FIORIX: Biblioteca Inteligente de Modelos de Nota Devolutiva (7º RI)
-- Migration: 20261221170000_create_fiorix_qualificacao_modelos_nota.sql
-- Aditiva, idempotente, multi-tenant, com RLS Deny-by-Default para anon/authenticated
-- e acesso exclusivo via service_role / Prisma (sem FORCE ROW LEVEL SECURITY).
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.fiorix_qualificacao_modelos_nota (
  id                  TEXT NOT NULL PRIMARY KEY,
  tenant_id           TEXT NOT NULL REFERENCES public."Tenant"(id) ON DELETE CASCADE,
  codigo              TEXT NOT NULL,
  fator               TEXT NOT NULL,
  titulo              TEXT NOT NULL,
  descricao           TEXT NOT NULL,
  base_legal          TEXT NOT NULL DEFAULT '',
  conferir_vigencia   BOOLEAN NOT NULL DEFAULT true,
  norma_radar_id      TEXT REFERENCES public.fiorix_aprenda_mais_normas(id) ON DELETE SET NULL,
  norma_hash_validado TEXT,
  status_curadoria    TEXT NOT NULL DEFAULT 'VIGENTE',
  curado_por_id       TEXT,
  curado_por_nome     TEXT,
  curado_em           TIMESTAMP(3),
  vezes_usada         INTEGER NOT NULL DEFAULT 0,
  ativo               BOOLEAN NOT NULL DEFAULT true,
  created_at          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS fiorix_qualif_modelos_nota_tenant_codigo_key
  ON public.fiorix_qualificacao_modelos_nota (tenant_id, codigo);
CREATE INDEX IF NOT EXISTS fiorix_qualif_modelos_nota_tenant_fator_idx
  ON public.fiorix_qualificacao_modelos_nota (tenant_id, fator, ativo);

-- ==============================================================================
-- RLS & Privilégios (sem FORCE ROW LEVEL SECURITY para preservar service_role)
-- ==============================================================================

REVOKE ALL ON TABLE public.fiorix_qualificacao_modelos_nota FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.fiorix_qualificacao_modelos_nota TO service_role;

ALTER TABLE public.fiorix_qualificacao_modelos_nota ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS deny_all_fiorix_qualificacao_modelos_nota ON public.fiorix_qualificacao_modelos_nota;
CREATE POLICY deny_all_fiorix_qualificacao_modelos_nota
  ON public.fiorix_qualificacao_modelos_nota
  FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

COMMIT;
