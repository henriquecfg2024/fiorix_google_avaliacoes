-- ==============================================================================
-- FIORIX: Controle de Lotes Substituídos em Mapa Registral Exportações
-- Migration: 20261208213000_mapa_registral_exportacoes_status_substituido.sql
-- Aditiva, idempotente e retroativa para lotes anteriores de mesma competência+escopo.
-- ==============================================================================

BEGIN;

ALTER TABLE public.fiorix_mapa_registral_exportacoes
  ADD COLUMN IF NOT EXISTS status_envio TEXT NOT NULL DEFAULT 'PENDENTE',
  ADD COLUMN IF NOT EXISTS substituido_por_id TEXT,
  ADD COLUMN IF NOT EXISTS substituido_em TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS fiorix_mapa_registral_exp_comp_escopo_status_idx
  ON public.fiorix_mapa_registral_exportacoes (tenant_id, competencia_id, escopo, status_envio);

-- Backfill 1: garante status ENVIADO em todo lote já confirmado
UPDATE public.fiorix_mapa_registral_exportacoes
SET status_envio = 'ENVIADO'
WHERE enviado_em IS NOT NULL
  AND status_envio <> 'ENVIADO';

-- Backfill 2: marca como SUBSTITUIDO todo lote anterior não enviado da mesma
-- competência + escopo que já possua lote oficial confirmado (enviado_em IS NOT NULL)
UPDATE public.fiorix_mapa_registral_exportacoes AS old_e
SET
  status_envio = 'SUBSTITUIDO',
  substituido_por_id = sent_e.id,
  substituido_em = sent_e.enviado_em
FROM (
  SELECT DISTINCT ON (tenant_id, competencia_id, escopo)
    id, tenant_id, competencia_id, escopo, enviado_em, gerado_em
  FROM public.fiorix_mapa_registral_exportacoes
  WHERE modo_geracao = 'OFICIAL' AND enviado_em IS NOT NULL
  ORDER BY tenant_id, competencia_id, escopo, enviado_em DESC, gerado_em DESC
) AS sent_e
WHERE old_e.tenant_id = sent_e.tenant_id
  AND old_e.competencia_id = sent_e.competencia_id
  AND old_e.escopo = sent_e.escopo
  AND old_e.id <> sent_e.id
  AND old_e.enviado_em IS NULL
  AND old_e.gerado_em <= sent_e.gerado_em
  AND old_e.status_envio <> 'SUBSTITUIDO';

COMMIT;
