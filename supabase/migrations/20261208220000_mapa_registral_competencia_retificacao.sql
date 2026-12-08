-- ==============================================================================
-- FIORIX: Proteção de Fechamento & Reabertura MASTER para Retificação (Mapa Registral)
-- Migration: 20261208220000_mapa_registral_competencia_retificacao.sql
-- Aditiva e idempotente.
-- ==============================================================================

BEGIN;

ALTER TABLE public.fiorix_mapa_registral_competencias
  ADD COLUMN IF NOT EXISTS retificacao_aberta_em TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS retificacao_aberta_por_user_id TEXT,
  ADD COLUMN IF NOT EXISTS retificacao_aberta_por_nome TEXT,
  ADD COLUMN IF NOT EXISTS retificacao_motivo TEXT;

COMMIT;
