-- ============================================================================
-- DIAGNÓSTICO 100% SOMENTE LEITURA — SRVSIPLANIA (10.0.0.6) / Base SiplanIA
-- Objetivo: Mapear tabelas e colunas onde o SiplanIA armazena:
--   1) OCR de títulos físicos escaneados e títulos baixados do ONR/SAEC
--   2) Saídas do robô horário (Contraditório, Extrato e Pré-Qualificação)
--   3) Chaves de vínculo com dbo.tblWRIRecepcao (WEBRI) e Matrícula LV2
--
-- Blindagem operacional:
--   - Zero escrita, zero DDL, zero DML, zero SELECT * em tabelas de negócio
--   - Zero exposição de PII (somente catálogos de metadados do PostgreSQL)
--   - Timeout curto para proteger as 4 vCPUs do SRVSIPLANIA
-- ============================================================================

SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY;
SET statement_timeout = '10000ms';
SET lock_timeout = '2000ms';

-- ----------------------------------------------------------------------------
-- Q1: Inventário de tabelas de usuário, linhas estimadas e tamanho total
-- ----------------------------------------------------------------------------
SELECT
    s.schemaname,
    s.relname AS table_name,
    s.n_live_tup AS estimated_rows,
    pg_size_pretty(pg_total_relation_size(s.relid)) AS total_size,
    pg_total_relation_size(s.relid) AS total_bytes,
    s.last_autoanalyze,
    s.last_autovacuum
FROM pg_stat_user_tables s
ORDER BY total_bytes DESC, s.schemaname, s.relname;

-- ----------------------------------------------------------------------------
-- Q2: Mapeamento de colunas candidatas (título, protocolo, robô, OCR, ONR...)
-- ----------------------------------------------------------------------------
SELECT
    c.table_schema,
    c.table_name,
    c.ordinal_position,
    c.column_name,
    c.data_type,
    c.is_nullable
FROM information_schema.columns c
WHERE c.table_schema NOT IN ('pg_catalog', 'information_schema')
  AND (
      c.table_name ~* '(titulo|protocol|prenot|contradit|extrato|qualific|onr|saec|ocr|robo|devol|nota|ato|matricula|recep)'
      OR c.column_name ~* '(titulo|protocol|prenot|contradit|extrato|qualific|onr|saec|ocr|robo|devol|nota|ato|matricula|recep)'
  )
ORDER BY c.table_schema, c.table_name, c.ordinal_position;

-- ----------------------------------------------------------------------------
-- Q3: Chaves primárias, chaves estrangeiras e índices (apoio a cursor leve)
-- ----------------------------------------------------------------------------
SELECT
    ns.nspname AS schema_name,
    cl.relname AS table_name,
    con.conname AS constraint_name,
    CASE con.contype
        WHEN 'p' THEN 'PRIMARY KEY'
        WHEN 'u' THEN 'UNIQUE'
        WHEN 'f' THEN 'FOREIGN KEY'
        ELSE con.contype::text
    END AS constraint_type,
    pg_get_constraintdef(con.oid, true) AS constraint_definition
FROM pg_constraint con
JOIN pg_class cl ON cl.oid = con.conrelid
JOIN pg_namespace ns ON ns.oid = cl.relnamespace
WHERE ns.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
  AND con.contype IN ('p', 'u', 'f')
ORDER BY ns.nspname, cl.relname, con.contype, con.conname;

SELECT
    schemaname,
    tablename,
    indexname,
    indexdef
FROM pg_indexes
WHERE schemaname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
ORDER BY schemaname, tablename, indexname;

-- ----------------------------------------------------------------------------
-- Q4: Privilégios atuais da role fiorix_reader
-- ----------------------------------------------------------------------------
SELECT
    table_schema,
    table_name,
    privilege_type,
    is_grantable
FROM information_schema.role_table_grants
WHERE grantee = 'fiorix_reader'
ORDER BY table_schema, table_name, privilege_type;

-- ----------------------------------------------------------------------------
-- Q5: Extensões instaladas e versão do PostgreSQL
-- ----------------------------------------------------------------------------
SELECT version() AS postgres_version;

SELECT
    extname,
    extversion,
    n.nspname AS schema_name
FROM pg_extension e
JOIN pg_namespace n ON n.oid = e.extnamespace
ORDER BY extname;

-- ============================================================================
-- MODELO PARA O DBA (DESCOMENTAR SOMENTE APÓS CONFIRMAR AS TABELAS EM Q1–Q3)
-- Regra: conceder SELECT apenas nas tabelas estritamente necessárias ao
-- adaptador read-only do FIORIX. NUNCA usar ALL TABLES IN SCHEMA public.
-- Após aplicar, atualizar obrigatoriamente o Memorial dos Servidores em:
--   fiorix/src/lib/memorial-infraestrutura/catalog.ts
-- ============================================================================
-- BEGIN;
-- GRANT SELECT ON TABLE public.<TABELA_TITULOS_OCR> TO fiorix_reader;
-- GRANT SELECT ON TABLE public.<TABELA_CONTRADITORIO_ROBO> TO fiorix_reader;
-- GRANT SELECT ON TABLE public.<TABELA_EXTRATO_QUALIFICACAO_ROBO> TO fiorix_reader;
-- COMMIT;
