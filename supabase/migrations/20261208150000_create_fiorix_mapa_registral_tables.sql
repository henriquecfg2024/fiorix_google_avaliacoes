-- ==============================================================================
-- FIORIX: Central Mapa Registral (Prov. CNJ 195/2025 • ITN 003 v1.3.0 ONR)
-- Migration: 20261208150000_create_fiorix_mapa_registral_tables.sql
-- Aditiva, idempotente, multi-tenant, com RLS Deny-by-Default para anon/authenticated
-- e acesso exclusivo via service_role / Prisma (sem FORCE ROW LEVEL SECURITY).
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.fiorix_mapa_registral_competencias (
  id                             TEXT NOT NULL PRIMARY KEY,
  tenant_id                      TEXT NOT NULL REFERENCES public."Tenant"(id) ON DELETE CASCADE,
  ano                            INTEGER NOT NULL,
  mes                            INTEGER NOT NULL,
  cns                            TEXT NOT NULL DEFAULT '124594',
  status                         TEXT NOT NULL DEFAULT 'AGUARDANDO_ENVIO',
  prazo_legal                    DATE NOT NULL,
  ultima_auditoria_em            TIMESTAMP(3),
  qtd_rurais                     INTEGER NOT NULL DEFAULT 0,
  qtd_urbanos_federais           INTEGER NOT NULL DEFAULT 0,
  qtd_aptos                      INTEGER NOT NULL DEFAULT 0,
  qtd_com_pendencia              INTEGER NOT NULL DEFAULT 0,
  qtd_descartados                INTEGER NOT NULL DEFAULT 0,
  ausencia_declarada_em          TIMESTAMP(3),
  ausencia_declarada_por_user_id TEXT,
  ausencia_declarada_por_nome    TEXT,
  ausencia_protocolo_onr         TEXT,
  ausencia_justificativa         TEXT,
  created_at                     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at                     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS fiorix_mapa_registral_competencias_tenant_ano_mes_key
  ON public.fiorix_mapa_registral_competencias (tenant_id, ano, mes);
CREATE INDEX IF NOT EXISTS fiorix_mapa_registral_competencias_tenant_status_idx
  ON public.fiorix_mapa_registral_competencias (tenant_id, status);

CREATE TABLE IF NOT EXISTS public.fiorix_mapa_registral_itens (
  id                              TEXT NOT NULL PRIMARY KEY,
  tenant_id                       TEXT NOT NULL REFERENCES public."Tenant"(id) ON DELETE CASCADE,
  competencia_id                  TEXT NOT NULL REFERENCES public.fiorix_mapa_registral_competencias(id) ON DELETE CASCADE,
  record_key                      TEXT NOT NULL,
  matricula                       INTEGER NOT NULL,
  cnm                             TEXT,
  cnm_calculado_automaticamente   BOOLEAN NOT NULL DEFAULT false,
  natureza                        TEXT NOT NULL,
  ato_tipo                        TEXT,
  tipo_ato                        INTEGER,
  numero_ato                      TEXT,
  data_ato                        DATE,
  protocolo_prenotacao            INTEGER,
  data_protocolo_prenotacao       DATE,
  decisao_jud                     BOOLEAN NOT NULL DEFAULT false,
  sinalizacao_iptu                BOOLEAN NOT NULL DEFAULT false,
  sicar_estadual_detectado        TEXT,
  entidade_federal_detectada      TEXT,
  status                          TEXT NOT NULL DEFAULT 'PENDENTE_REVISAO',
  motivo_descarte                 TEXT,
  categoria_exclusao              TEXT,
  trecho_ocr                      TEXT,
  payload_json                    JSONB NOT NULL,
  erros_validacao_json            JSONB,
  qtd_erros_onr                   INTEGER NOT NULL DEFAULT 0,
  revisado_por_user_id            TEXT,
  revisado_por_nome               TEXT,
  revisado_em                     TIMESTAMP(3),
  created_at                      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at                      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS fiorix_mapa_registral_itens_tenant_comp_rec_key
  ON public.fiorix_mapa_registral_itens (tenant_id, competencia_id, record_key);
CREATE INDEX IF NOT EXISTS fiorix_mapa_registral_itens_tenant_comp_status_idx
  ON public.fiorix_mapa_registral_itens (tenant_id, competencia_id, status);
CREATE INDEX IF NOT EXISTS fiorix_mapa_registral_itens_tenant_comp_nat_idx
  ON public.fiorix_mapa_registral_itens (tenant_id, competencia_id, natureza);
CREATE INDEX IF NOT EXISTS fiorix_mapa_registral_itens_tenant_mat_idx
  ON public.fiorix_mapa_registral_itens (tenant_id, matricula);

CREATE TABLE IF NOT EXISTS public.fiorix_mapa_registral_cadastro_imoveis (
  id                   TEXT NOT NULL PRIMARY KEY,
  tenant_id            TEXT NOT NULL REFERENCES public."Tenant"(id) ON DELETE CASCADE,
  matricula            INTEGER NOT NULL,
  cnm                  TEXT,
  natureza_confirmada  TEXT NOT NULL DEFAULT 'RURAL',
  car_federal          TEXT,
  sicar_estadual       TEXT,
  cib                  TEXT,
  cod_sncr             TEXT,
  ccir                 TEXT,
  certificacao_incra   BOOLEAN NOT NULL DEFAULT false,
  codigo_incra         TEXT,
  nome_imovel          TEXT,
  area_total_m2        DOUBLE PRECISION,
  logradouro           TEXT,
  complemento          TEXT,
  cep                  TEXT,
  cod_ibge_municipio   INTEGER NOT NULL DEFAULT 3550308,
  uf                   INTEGER NOT NULL DEFAULT 35,
  atualizado_por_user_id TEXT,
  atualizado_por_nome  TEXT,
  created_at           TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS fiorix_mapa_registral_cad_imoveis_tenant_mat_key
  ON public.fiorix_mapa_registral_cadastro_imoveis (tenant_id, matricula);
CREATE INDEX IF NOT EXISTS fiorix_mapa_registral_cad_imoveis_tenant_nat_idx
  ON public.fiorix_mapa_registral_cadastro_imoveis (tenant_id, natureza_confirmada);

CREATE TABLE IF NOT EXISTS public.fiorix_mapa_registral_exportacoes (
  id                             TEXT NOT NULL PRIMARY KEY,
  tenant_id                      TEXT NOT NULL REFERENCES public."Tenant"(id) ON DELETE CASCADE,
  competencia_id                 TEXT NOT NULL REFERENCES public.fiorix_mapa_registral_competencias(id) ON DELETE CASCADE,
  escopo                         TEXT NOT NULL,
  modo_geracao                   TEXT NOT NULL DEFAULT 'OFICIAL',
  versao_schema                  TEXT NOT NULL DEFAULT '1.3.0',
  nome_arquivo_json              TEXT NOT NULL,
  qtd_imoveis                    INTEGER NOT NULL DEFAULT 0,
  qtd_descartados_na_competencia INTEGER NOT NULL DEFAULT 0,
  sha256                         TEXT NOT NULL,
  json_conteudo                  TEXT NOT NULL,
  itens_resumo_json              JSONB,
  descartados_resumo_json        JSONB,
  validado_onr                   BOOLEAN NOT NULL DEFAULT false,
  erros_onr_count                INTEGER NOT NULL DEFAULT 0,
  erros_onr_json                 JSONB,
  gerado_por_user_id             TEXT NOT NULL,
  gerado_por_nome                TEXT,
  gerado_em                      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  enviado_em                     TIMESTAMP(3),
  protocolo_onr                  TEXT,
  observacao_envio               TEXT,
  comprovante_envio_nome         TEXT,
  comprovante_envio_mime         TEXT,
  comprovante_envio_base64       TEXT,
  confirmado_por_user_id         TEXT,
  confirmado_por_nome            TEXT,
  created_at                     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at                     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS fiorix_mapa_registral_exp_tenant_comp_idx
  ON public.fiorix_mapa_registral_exportacoes (tenant_id, competencia_id, gerado_em DESC);
CREATE INDEX IF NOT EXISTS fiorix_mapa_registral_exp_tenant_escopo_idx
  ON public.fiorix_mapa_registral_exportacoes (tenant_id, escopo);

-- ==============================================================================
-- RLS & Privilégios (sem FORCE ROW LEVEL SECURITY para preservar service_role)
-- ==============================================================================

REVOKE ALL ON TABLE public.fiorix_mapa_registral_competencias FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.fiorix_mapa_registral_itens FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.fiorix_mapa_registral_cadastro_imoveis FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.fiorix_mapa_registral_exportacoes FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE public.fiorix_mapa_registral_competencias TO service_role;
GRANT ALL ON TABLE public.fiorix_mapa_registral_itens TO service_role;
GRANT ALL ON TABLE public.fiorix_mapa_registral_cadastro_imoveis TO service_role;
GRANT ALL ON TABLE public.fiorix_mapa_registral_exportacoes TO service_role;

ALTER TABLE public.fiorix_mapa_registral_competencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiorix_mapa_registral_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiorix_mapa_registral_cadastro_imoveis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiorix_mapa_registral_exportacoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS deny_all_fiorix_mapa_registral_competencias ON public.fiorix_mapa_registral_competencias;
CREATE POLICY deny_all_fiorix_mapa_registral_competencias
  ON public.fiorix_mapa_registral_competencias
  FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS deny_all_fiorix_mapa_registral_itens ON public.fiorix_mapa_registral_itens;
CREATE POLICY deny_all_fiorix_mapa_registral_itens
  ON public.fiorix_mapa_registral_itens
  FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS deny_all_fiorix_mapa_registral_cadastro_imoveis ON public.fiorix_mapa_registral_cadastro_imoveis;
CREATE POLICY deny_all_fiorix_mapa_registral_cadastro_imoveis
  ON public.fiorix_mapa_registral_cadastro_imoveis
  FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS deny_all_fiorix_mapa_registral_exportacoes ON public.fiorix_mapa_registral_exportacoes;
CREATE POLICY deny_all_fiorix_mapa_registral_exportacoes
  ON public.fiorix_mapa_registral_exportacoes
  FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

COMMIT;
