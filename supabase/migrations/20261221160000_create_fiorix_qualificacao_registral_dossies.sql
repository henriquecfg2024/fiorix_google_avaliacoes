-- ==============================================================================
-- FIORIX: Mesa de Qualificação Registral — Dossiê WORM, Nota Devolutiva,
-- Gate Humano Nominal e Auditoria de Exportações .DOCX
-- Migration: 20261221160000_create_fiorix_qualificacao_registral_dossies.sql
-- Aditiva, idempotente, multi-tenant, com RLS Deny-by-Default para anon/authenticated
-- e acesso exclusivo via service_role / Prisma (sem FORCE ROW LEVEL SECURITY).
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.fiorix_qualificacao_dossies (
  id                                TEXT NOT NULL PRIMARY KEY,
  tenant_id                         TEXT NOT NULL REFERENCES public."Tenant"(id) ON DELETE CASCADE,
  recepcao_processo_id              INTEGER NOT NULL,
  numero_protocolo                  TEXT NOT NULL,
  matriculas_json                   JSONB NOT NULL DEFAULT '[]'::jsonb,
  natureza_titulo                   TEXT,
  data_limite_validade              TIMESTAMP(3),
  status_canonico                   TEXT NOT NULL DEFAULT 'EM_QUALIFICACAO',
  qualificador_atual_id             TEXT,
  qualificador_atual_nome           TEXT,
  iniciado_em                       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ultima_atividade_em               TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  checklist_json                    JSONB NOT NULL DEFAULT '[]'::jsonb,
  exigencias_json                   JSONB NOT NULL DEFAULT '[]'::jsonb,
  nota_devolutiva_texto             TEXT,
  nota_devolutiva_hash_sha256       TEXT,
  minuta_texto                      TEXT,
  minuta_hash_sha256                TEXT,
  contraditorio_ao_vivo_confirmado  BOOLEAN NOT NULL DEFAULT false,
  contraditorio_confirmado_por_id   TEXT,
  contraditorio_confirmado_por_nome TEXT,
  contraditorio_confirmado_em       TIMESTAMP(3),
  gate_decisao                      TEXT,
  gate_usuario_id                   TEXT,
  gate_usuario_nome                 TEXT,
  gate_papel_registral              TEXT,
  gate_hash_minuta_aprovada         TEXT,
  gate_justificativa                TEXT,
  gate_decidido_em                  TIMESTAMP(3),
  created_at                        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at                        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS fiorix_qualif_dossies_tenant_proc_key
  ON public.fiorix_qualificacao_dossies (tenant_id, recepcao_processo_id);
CREATE INDEX IF NOT EXISTS fiorix_qualif_dossies_tenant_status_idx
  ON public.fiorix_qualificacao_dossies (tenant_id, status_canonico);
CREATE INDEX IF NOT EXISTS fiorix_qualif_dossies_tenant_proto_idx
  ON public.fiorix_qualificacao_dossies (tenant_id, numero_protocolo);

CREATE TABLE IF NOT EXISTS public.fiorix_qualificacao_anotacoes (
  id                      TEXT NOT NULL PRIMARY KEY,
  tenant_id               TEXT NOT NULL REFERENCES public."Tenant"(id) ON DELETE CASCADE,
  dossie_id               TEXT NOT NULL REFERENCES public.fiorix_qualificacao_dossies(id) ON DELETE CASCADE,
  usuario_id              TEXT NOT NULL,
  usuario_nome            TEXT NOT NULL,
  papel_registral         TEXT NOT NULL DEFAULT 'SEM_OUTORGA',
  etapa_documento         TEXT,
  tipo_anotacao           TEXT NOT NULL,
  texto                   TEXT NOT NULL,
  referencia_pagina_ou_ato TEXT,
  retifica_anotacao_id    TEXT,
  hash_evento_sha256      TEXT NOT NULL,
  created_at              TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS fiorix_qualif_anotacoes_tenant_dossie_idx
  ON public.fiorix_qualificacao_anotacoes (tenant_id, dossie_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.fiorix_qualificacao_exportacoes (
  id                TEXT NOT NULL PRIMARY KEY,
  tenant_id         TEXT NOT NULL REFERENCES public."Tenant"(id) ON DELETE CASCADE,
  dossie_id         TEXT NOT NULL REFERENCES public.fiorix_qualificacao_dossies(id) ON DELETE CASCADE,
  tipo_documento    TEXT NOT NULL,
  formato           TEXT NOT NULL DEFAULT 'docx',
  status_no_momento TEXT NOT NULL,
  nome_arquivo      TEXT NOT NULL,
  hash_sha256       TEXT NOT NULL,
  usuario_id        TEXT NOT NULL,
  usuario_nome      TEXT NOT NULL,
  created_at        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS fiorix_qualif_exportacoes_tenant_dossie_idx
  ON public.fiorix_qualificacao_exportacoes (tenant_id, dossie_id, created_at DESC);

-- ==============================================================================
-- Trigger WORM (Append-Only) em fiorix_qualificacao_anotacoes
-- Proíbe UPDATE/DELETE: retificações entram sempre como novo evento vinculado.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.fn_prevent_fiorix_qualificacao_anotacoes_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION 'fiorix_qualificacao_anotacoes é estritamente append-only (WORM). Operação % bloqueada.', TG_OP;
END;
$$;

DROP TRIGGER IF EXISTS tg_worm_fiorix_qualificacao_anotacoes ON public.fiorix_qualificacao_anotacoes;
CREATE TRIGGER tg_worm_fiorix_qualificacao_anotacoes
  BEFORE UPDATE OR DELETE ON public.fiorix_qualificacao_anotacoes
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_prevent_fiorix_qualificacao_anotacoes_mutation();

-- ==============================================================================
-- RLS & Privilégios (sem FORCE ROW LEVEL SECURITY para preservar service_role)
-- ==============================================================================

REVOKE ALL ON TABLE public.fiorix_qualificacao_dossies FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.fiorix_qualificacao_anotacoes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.fiorix_qualificacao_exportacoes FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.fiorix_qualificacao_dossies TO service_role;
GRANT ALL ON TABLE public.fiorix_qualificacao_anotacoes TO service_role;
GRANT ALL ON TABLE public.fiorix_qualificacao_exportacoes TO service_role;

ALTER TABLE public.fiorix_qualificacao_dossies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiorix_qualificacao_anotacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiorix_qualificacao_exportacoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS deny_all_fiorix_qualificacao_dossies ON public.fiorix_qualificacao_dossies;
CREATE POLICY deny_all_fiorix_qualificacao_dossies
  ON public.fiorix_qualificacao_dossies
  FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS deny_all_fiorix_qualificacao_anotacoes ON public.fiorix_qualificacao_anotacoes;
CREATE POLICY deny_all_fiorix_qualificacao_anotacoes
  ON public.fiorix_qualificacao_anotacoes
  FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS deny_all_fiorix_qualificacao_exportacoes ON public.fiorix_qualificacao_exportacoes;
CREATE POLICY deny_all_fiorix_qualificacao_exportacoes
  ON public.fiorix_qualificacao_exportacoes
  FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

COMMIT;
