-- ==============================================================================
-- FIORIX: Base Oficial SICAR (.gpkg) & Cruzamento Geodésico — Central Mapa Registral
-- Migration: 20261208180000_create_fiorix_mapa_registral_car_base.sql
-- Aditiva, idempotente, com RLS Deny-by-Default para anon/authenticated
-- e acesso exclusivo via service_role / Prisma (sem FORCE ROW LEVEL SECURITY).
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.fiorix_mapa_registral_car_base (
  id              TEXT NOT NULL PRIMARY KEY,
  cod_imovel      TEXT NOT NULL,
  uf              TEXT NOT NULL,
  municipio       TEXT NOT NULL,
  ind_status      TEXT NOT NULL,
  des_condic      TEXT,
  ind_tipo        TEXT,
  num_area_ha     DOUBLE PRECISION NOT NULL,
  mod_fiscal      DOUBLE PRECISION,
  dat_criacao     TEXT,
  dat_atualizacao TEXT,
  num_retific     INTEGER,
  centroid_lat    DOUBLE PRECISION NOT NULL,
  centroid_lon    DOUBLE PRECISION NOT NULL,
  bbox_min_lat    DOUBLE PRECISION NOT NULL,
  bbox_max_lat    DOUBLE PRECISION NOT NULL,
  bbox_min_lon    DOUBLE PRECISION NOT NULL,
  bbox_max_lon    DOUBLE PRECISION NOT NULL,
  rings_json      JSONB NOT NULL,
  arquivo_origem  TEXT,
  importado_em    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  importado_por   TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS fiorix_mapa_registral_car_base_cod_imovel_key
  ON public.fiorix_mapa_registral_car_base (cod_imovel);

CREATE INDEX IF NOT EXISTS fiorix_mapa_registral_car_base_uf_status_bbox_idx
  ON public.fiorix_mapa_registral_car_base (
    uf,
    ind_status,
    bbox_min_lat,
    bbox_max_lat,
    bbox_min_lon,
    bbox_max_lon
  );

CREATE INDEX IF NOT EXISTS fiorix_mapa_registral_car_base_dat_area_idx
  ON public.fiorix_mapa_registral_car_base (dat_criacao, num_area_ha);

ALTER TABLE public.fiorix_mapa_registral_itens
  ADD COLUMN IF NOT EXISTS car_match_score INTEGER,
  ADD COLUMN IF NOT EXISTS car_match_fonte TEXT,
  ADD COLUMN IF NOT EXISTS car_suggestions_json JSONB,
  ADD COLUMN IF NOT EXISTS geo_metadata_json JSONB;

-- ==============================================================================
-- RLS & Privilégios (sem FORCE ROW LEVEL SECURITY para preservar service_role)
-- ==============================================================================

REVOKE ALL ON TABLE public.fiorix_mapa_registral_car_base FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.fiorix_mapa_registral_car_base TO service_role;

ALTER TABLE public.fiorix_mapa_registral_car_base ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS deny_all_fiorix_mapa_registral_car_base ON public.fiorix_mapa_registral_car_base;
CREATE POLICY deny_all_fiorix_mapa_registral_car_base
  ON public.fiorix_mapa_registral_car_base
  FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

COMMIT;
