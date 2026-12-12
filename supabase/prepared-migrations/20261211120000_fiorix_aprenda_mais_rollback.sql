-- ============================================================================
-- ROLLBACK — Módulo Aprenda Mais
-- Remove apenas as 13 tabelas `fiorix_aprenda_mais_*` criadas na migration.
-- Limitação do PostgreSQL: o valor 'FINANCEIRO' adicionado ao enum public."Role"
-- não é removido por rollback automático (não há DROP VALUE seguro em enum).
-- ============================================================================

BEGIN;

DROP TABLE IF EXISTS public.fiorix_aprenda_mais_agenda_vinculos;
DROP TABLE IF EXISTS public.fiorix_aprenda_mais_sync_logs;
DROP TABLE IF EXISTS public.fiorix_aprenda_mais_simulacoes;
DROP TABLE IF EXISTS public.fiorix_aprenda_mais_tabela_emolumentos;
DROP TABLE IF EXISTS public.fiorix_aprenda_mais_tax_rates;
DROP TABLE IF EXISTS public.fiorix_aprenda_mais_ciencias;
DROP TABLE IF EXISTS public.fiorix_aprenda_mais_tema_normas;
DROP TABLE IF EXISTS public.fiorix_aprenda_mais_norma_versoes;
DROP TABLE IF EXISTS public.fiorix_aprenda_mais_dispositivos;
DROP TABLE IF EXISTS public.fiorix_aprenda_mais_faqs;
DROP TABLE IF EXISTS public.fiorix_aprenda_mais_modulos;
DROP TABLE IF EXISTS public.fiorix_aprenda_mais_normas;
DROP TABLE IF EXISTS public.fiorix_aprenda_mais_temas;

COMMIT;
