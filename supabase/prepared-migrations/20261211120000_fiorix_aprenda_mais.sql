-- ============================================================================
-- ⚠️  MIGRATION PREPARADA — NÃO APLICAR EM PRODUÇÃO SEM APROVAÇÃO  ⚠️
-- ============================================================================
-- FIORIX — Módulo Aprenda Mais (Hub de Temas, Radar Normativo, Ciência & Vínculo Agenda)
-- Arquivo : 20261211120000_fiorix_aprenda_mais.sql
-- Status  : Preparada para validação no Neon de teste; aplicação em produção
--           somente na janela aprovada pelo MASTER (antes do deploy de código).
-- ============================================================================

-- 0. Enum Role: adiciona 'FINANCEIRO' se public."Role" existir.
--    Executado fora do bloco de políticas e sem referenciar 'FINANCEIRO'
--    em nenhum outro comando deste script (evita unsafe use of new enum value).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'Role' AND t.typtype = 'e'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_enum e
      JOIN pg_type t ON t.oid = e.enumtypid
      JOIN pg_namespace n ON n.oid = t.typnamespace
      WHERE n.nspname = 'public' AND t.typname = 'Role' AND e.enumlabel = 'FINANCEIRO'
    ) THEN
      ALTER TYPE public."Role" ADD VALUE 'FINANCEIRO';
    END IF;
  END IF;
END
$$;

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. TABELAS PRINCIPAIS (13 tabelas fiorix_aprenda_mais_*)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.fiorix_aprenda_mais_temas (
  id               TEXT NOT NULL PRIMARY KEY,
  tenant_id        TEXT NOT NULL REFERENCES public."Tenant"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  slug             TEXT NOT NULL,
  titulo           TEXT NOT NULL,
  resumo           TEXT NOT NULL,
  categoria        TEXT NOT NULL,
  impacto          TEXT NOT NULL,
  departamento_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  data_efeito      DATE,
  status           TEXT NOT NULL DEFAULT 'RASCUNHO',
  versao           INTEGER NOT NULL DEFAULT 1,
  hash_conteudo    TEXT NOT NULL,
  exige_ciencia    BOOLEAN NOT NULL DEFAULT true,
  curador_id       TEXT NOT NULL REFERENCES public."User"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ferramentas      TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  destaques        TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  publicado_em     TIMESTAMP(3),
  publicado_por_id TEXT REFERENCES public."User"(id) ON DELETE SET NULL ON UPDATE CASCADE,
  revisado_por_id  TEXT REFERENCES public."User"(id) ON DELETE SET NULL ON UPDATE CASCADE,
  revisado_em      TIMESTAMP(3),
  revisao_hash     TEXT,
  ultimo_editor_id TEXT REFERENCES public."User"(id) ON DELETE SET NULL ON UPDATE CASCADE,
  arquivado_em     TIMESTAMP(3),
  criado_em        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS fiorix_aprenda_mais_temas_tenant_id_slug_key
  ON public.fiorix_aprenda_mais_temas (tenant_id, slug);
CREATE INDEX IF NOT EXISTS fiorix_aprenda_mais_temas_tenant_id_status_idx
  ON public.fiorix_aprenda_mais_temas (tenant_id, status);

CREATE TABLE IF NOT EXISTS public.fiorix_aprenda_mais_modulos (
  id          TEXT NOT NULL PRIMARY KEY,
  tema_id     TEXT NOT NULL REFERENCES public.fiorix_aprenda_mais_temas(id) ON DELETE CASCADE ON UPDATE CASCADE,
  ordem       INTEGER NOT NULL,
  chave       TEXT NOT NULL,
  titulo      TEXT NOT NULL,
  conteudo_md TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS fiorix_aprenda_mais_modulos_tema_id_chave_key
  ON public.fiorix_aprenda_mais_modulos (tema_id, chave);
CREATE INDEX IF NOT EXISTS fiorix_aprenda_mais_modulos_tema_id_ordem_idx
  ON public.fiorix_aprenda_mais_modulos (tema_id, ordem);

CREATE TABLE IF NOT EXISTS public.fiorix_aprenda_mais_faqs (
  id             TEXT NOT NULL PRIMARY KEY,
  tema_id        TEXT NOT NULL REFERENCES public.fiorix_aprenda_mais_temas(id) ON DELETE CASCADE ON UPDATE CASCADE,
  slug           TEXT NOT NULL,
  pergunta       TEXT NOT NULL,
  palavras_chave TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  resumo_pratico TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  norma_ids      TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  exemplo_tipo   TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS fiorix_aprenda_mais_faqs_tema_id_slug_key
  ON public.fiorix_aprenda_mais_faqs (tema_id, slug);
CREATE INDEX IF NOT EXISTS fiorix_aprenda_mais_faqs_tema_id_idx
  ON public.fiorix_aprenda_mais_faqs (tema_id);

CREATE TABLE IF NOT EXISTS public.fiorix_aprenda_mais_normas (
  id              TEXT NOT NULL PRIMARY KEY,
  tipo            TEXT NOT NULL,
  numero          TEXT NOT NULL,
  ano             INTEGER NOT NULL,
  orgao           TEXT NOT NULL,
  esfera          TEXT NOT NULL,
  titulo          TEXT NOT NULL,
  ementa          TEXT NOT NULL,
  data_publicacao DATE,
  fonte_url       TEXT NOT NULL,
  hash_conteudo   TEXT NOT NULL,
  texto_integral  TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'A_VALIDAR',
  coletado_em     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  validado_por_id TEXT REFERENCES public."User"(id) ON DELETE SET NULL ON UPDATE CASCADE,
  validado_em     TIMESTAMP(3)
);

CREATE UNIQUE INDEX IF NOT EXISTS fiorix_aprenda_mais_normas_tipo_numero_ano_orgao_key
  ON public.fiorix_aprenda_mais_normas (tipo, numero, ano, orgao);
CREATE INDEX IF NOT EXISTS fiorix_aprenda_mais_normas_status_idx
  ON public.fiorix_aprenda_mais_normas (status);

CREATE TABLE IF NOT EXISTS public.fiorix_aprenda_mais_dispositivos (
  id       TEXT NOT NULL PRIMARY KEY,
  norma_id TEXT NOT NULL REFERENCES public.fiorix_aprenda_mais_normas(id) ON DELETE CASCADE ON UPDATE CASCADE,
  rotulo   TEXT NOT NULL,
  ordem    INTEGER NOT NULL,
  texto    TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS fiorix_aprenda_mais_dispositivos_norma_id_ordem_idx
  ON public.fiorix_aprenda_mais_dispositivos (norma_id, ordem);

CREATE TABLE IF NOT EXISTS public.fiorix_aprenda_mais_norma_versoes (
  id                     TEXT NOT NULL PRIMARY KEY,
  norma_id               TEXT NOT NULL REFERENCES public.fiorix_aprenda_mais_normas(id) ON DELETE CASCADE ON UPDATE CASCADE,
  versao                 INTEGER NOT NULL,
  hash_conteudo          TEXT NOT NULL,
  coletado_em            TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  dispositivos_alterados TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  resumo_alteracao       TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS fiorix_aprenda_mais_norma_versoes_norma_id_versao_key
  ON public.fiorix_aprenda_mais_norma_versoes (norma_id, versao);

CREATE TABLE IF NOT EXISTS public.fiorix_aprenda_mais_tema_normas (
  tema_id       TEXT NOT NULL REFERENCES public.fiorix_aprenda_mais_temas(id) ON DELETE CASCADE ON UPDATE CASCADE,
  norma_id      TEXT NOT NULL REFERENCES public.fiorix_aprenda_mais_normas(id) ON DELETE CASCADE ON UPDATE CASCADE,
  modulos_chave TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  PRIMARY KEY (tema_id, norma_id)
);

CREATE TABLE IF NOT EXISTS public.fiorix_aprenda_mais_ciencias (
  id                TEXT NOT NULL PRIMARY KEY,
  tenant_id         TEXT NOT NULL REFERENCES public."Tenant"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  tema_id           TEXT NOT NULL REFERENCES public.fiorix_aprenda_mais_temas(id) ON DELETE CASCADE ON UPDATE CASCADE,
  tema_versao       INTEGER NOT NULL,
  usuario_id        TEXT NOT NULL REFERENCES public."User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  data_visualizacao TIMESTAMP(3),
  data_ciencia      TIMESTAMP(3),
  ip                TEXT,
  user_agent        TEXT,
  scroll_percent    INTEGER,
  tema_hash         TEXT NOT NULL,
  comprovante_hash  TEXT NOT NULL,
  qr_code_url       TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS fiorix_aprenda_mais_ciencias_comprovante_hash_key
  ON public.fiorix_aprenda_mais_ciencias (comprovante_hash);
CREATE UNIQUE INDEX IF NOT EXISTS fiorix_aprenda_mais_ciencias_tema_id_tema_versao_usuario_id_key
  ON public.fiorix_aprenda_mais_ciencias (tema_id, tema_versao, usuario_id);
CREATE INDEX IF NOT EXISTS fiorix_aprenda_mais_ciencias_tenant_id_tema_id_idx
  ON public.fiorix_aprenda_mais_ciencias (tenant_id, tema_id);
CREATE INDEX IF NOT EXISTS fiorix_aprenda_mais_ciencias_tenant_id_usuario_id_idx
  ON public.fiorix_aprenda_mais_ciencias (tenant_id, usuario_id);

CREATE TABLE IF NOT EXISTS public.fiorix_aprenda_mais_tax_rates (
  id                TEXT NOT NULL PRIMARY KEY,
  tributo           TEXT NOT NULL,
  aliquota_ppm      INTEGER NOT NULL,
  vigencia_inicio   DATE NOT NULL,
  vigencia_fim      DATE,
  split_obrigatorio BOOLEAN NOT NULL DEFAULT false,
  fonte_norma_id    TEXT REFERENCES public.fiorix_aprenda_mais_normas(id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS fiorix_aprenda_mais_tax_rates_tributo_vigencia_inicio_key
  ON public.fiorix_aprenda_mais_tax_rates (tributo, vigencia_inicio);

CREATE TABLE IF NOT EXISTS public.fiorix_aprenda_mais_tabela_emolumentos (
  id                   TEXT NOT NULL PRIMARY KEY,
  ano                  INTEGER NOT NULL,
  ato                  TEXT NOT NULL,
  faixa_min_cents      BIGINT NOT NULL DEFAULT 0,
  faixa_max_cents      BIGINT,
  oficial              BIGINT NOT NULL,
  estado               BIGINT NOT NULL,
  carteira_previdencia BIGINT NOT NULL,
  registro_civil       BIGINT NOT NULL,
  tribunal_justica     BIGINT NOT NULL,
  ministerio_publico   BIGINT NOT NULL,
  santa_casa           BIGINT NOT NULL,
  iss                  BIGINT NOT NULL,
  fonte_url            TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS fiorix_aprenda_mais_tabela_emolumentos_ano_ato_faixa_min_cents_key
  ON public.fiorix_aprenda_mais_tabela_emolumentos (ano, ato, faixa_min_cents);

CREATE TABLE IF NOT EXISTS public.fiorix_aprenda_mais_simulacoes (
  id         TEXT NOT NULL PRIMARY KEY,
  tenant_id  TEXT NOT NULL REFERENCES public."Tenant"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  user_id    TEXT NOT NULL REFERENCES public."User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  tema_id    TEXT NOT NULL REFERENCES public.fiorix_aprenda_mais_temas(id) ON DELETE CASCADE ON UPDATE CASCADE,
  ferramenta TEXT NOT NULL,
  inputs     JSONB NOT NULL,
  resultado  JSONB NOT NULL,
  criado_em  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS fiorix_aprenda_mais_simulacoes_tenant_id_criado_em_idx
  ON public.fiorix_aprenda_mais_simulacoes (tenant_id, criado_em);

CREATE TABLE IF NOT EXISTS public.fiorix_aprenda_mais_sync_logs (
  id            TEXT NOT NULL PRIMARY KEY,
  fonte         TEXT NOT NULL,
  iniciado_em   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finalizado_em TIMESTAMP(3),
  novas         INTEGER NOT NULL DEFAULT 0,
  alteradas     INTEGER NOT NULL DEFAULT 0,
  bloqueadas    INTEGER NOT NULL DEFAULT 0,
  erro          TEXT
);

CREATE INDEX IF NOT EXISTS fiorix_aprenda_mais_sync_logs_iniciado_em_idx
  ON public.fiorix_aprenda_mais_sync_logs (iniciado_em);

CREATE TABLE IF NOT EXISTS public.fiorix_aprenda_mais_agenda_vinculos (
  id                TEXT NOT NULL PRIMARY KEY,
  tenant_id         TEXT NOT NULL REFERENCES public."Tenant"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  tema_id           TEXT NOT NULL REFERENCES public.fiorix_aprenda_mais_temas(id) ON DELETE CASCADE ON UPDATE CASCADE,
  tema_versao       INTEGER NOT NULL,
  departamento_nome TEXT NOT NULL,
  agenda_event_id   TEXT,
  status            TEXT NOT NULL DEFAULT 'ATIVO',
  erro              TEXT,
  criado_em         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  atualizado_em     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS fiorix_aprenda_mais_agenda_vinculos_tema_id_tema_versao_departamento_nome_key
  ON public.fiorix_aprenda_mais_agenda_vinculos (tema_id, tema_versao, departamento_nome);
CREATE INDEX IF NOT EXISTS fiorix_aprenda_mais_agenda_vinculos_tenant_id_status_idx
  ON public.fiorix_aprenda_mais_agenda_vinculos (tenant_id, status);

-- ----------------------------------------------------------------------------
-- 2. ÍNDICES GIN FULL-TEXT (portuguese) em texto / conteudo_md / pergunta
-- ----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_fiorix_aprenda_mais_dispositivos_fts
  ON public.fiorix_aprenda_mais_dispositivos USING GIN (to_tsvector('portuguese', texto));

CREATE INDEX IF NOT EXISTS idx_fiorix_aprenda_mais_modulos_fts
  ON public.fiorix_aprenda_mais_modulos USING GIN (to_tsvector('portuguese', conteudo_md));

CREATE INDEX IF NOT EXISTS idx_fiorix_aprenda_mais_faqs_fts
  ON public.fiorix_aprenda_mais_faqs USING GIN (to_tsvector('portuguese', pergunta));

-- ----------------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY (sem FORCE: owner/Prisma continua operando)
-- ----------------------------------------------------------------------------

ALTER TABLE public.fiorix_aprenda_mais_temas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiorix_aprenda_mais_modulos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiorix_aprenda_mais_faqs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiorix_aprenda_mais_normas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiorix_aprenda_mais_dispositivos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiorix_aprenda_mais_norma_versoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiorix_aprenda_mais_tema_normas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiorix_aprenda_mais_ciencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiorix_aprenda_mais_tax_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiorix_aprenda_mais_tabela_emolumentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiorix_aprenda_mais_simulacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiorix_aprenda_mais_sync_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiorix_aprenda_mais_agenda_vinculos ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 4. POLÍTICAS RLS IDEMPOTENTES (protegidas por pg_roles para Neon/Supabase)
-- ----------------------------------------------------------------------------

DO $$
DECLARE
  v_table TEXT;
  v_tenant_tables TEXT[] := ARRAY[
    'fiorix_aprenda_mais_temas',
    'fiorix_aprenda_mais_ciencias',
    'fiorix_aprenda_mais_simulacoes',
    'fiorix_aprenda_mais_agenda_vinculos'
  ];
  v_child_tema_tables TEXT[] := ARRAY[
    'fiorix_aprenda_mais_modulos',
    'fiorix_aprenda_mais_faqs',
    'fiorix_aprenda_mais_tema_normas'
  ];
  v_global_read_tables TEXT[] := ARRAY[
    'fiorix_aprenda_mais_normas',
    'fiorix_aprenda_mais_dispositivos',
    'fiorix_aprenda_mais_norma_versoes',
    'fiorix_aprenda_mais_tax_rates',
    'fiorix_aprenda_mais_tabela_emolumentos'
  ];
  v_all_tables TEXT[] := ARRAY[
    'fiorix_aprenda_mais_temas',
    'fiorix_aprenda_mais_modulos',
    'fiorix_aprenda_mais_faqs',
    'fiorix_aprenda_mais_normas',
    'fiorix_aprenda_mais_dispositivos',
    'fiorix_aprenda_mais_norma_versoes',
    'fiorix_aprenda_mais_tema_normas',
    'fiorix_aprenda_mais_ciencias',
    'fiorix_aprenda_mais_tax_rates',
    'fiorix_aprenda_mais_tabela_emolumentos',
    'fiorix_aprenda_mais_simulacoes',
    'fiorix_aprenda_mais_sync_logs',
    'fiorix_aprenda_mais_agenda_vinculos'
  ];
  v_has_anon BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon');
  v_has_auth BOOLEAN := EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated');
  v_has_auth_fn BOOLEAN := EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'get_auth_tenant_id'
  );
  v_tenant_expr TEXT;
BEGIN
  FOREACH v_table IN ARRAY v_all_tables LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC', v_table);
    IF v_has_anon THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', v_table);
      IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = v_table AND policyname = v_table || '_deny_anon'
      ) THEN
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR ALL TO anon USING (false) WITH CHECK (false)',
          v_table || '_deny_anon',
          v_table
        );
      END IF;
    END IF;
    IF v_has_auth THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', v_table);
    END IF;
  END LOOP;

  IF NOT v_has_auth THEN
    RETURN;
  END IF;

  IF v_has_auth_fn THEN
    v_tenant_expr := 'COALESCE(NULLIF(current_setting(''app.current_tenant_id'', true), ''''), public.get_auth_tenant_id())';
  ELSE
    v_tenant_expr := 'NULLIF(current_setting(''app.current_tenant_id'', true), '''')';
  END IF;

  -- Tabelas com tenant_id direto: filtram por tenant para authenticated
  FOREACH v_table IN ARRAY v_tenant_tables LOOP
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', v_table);
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = v_table AND policyname = v_table || '_tenant_select'
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (tenant_id = %s)',
        v_table || '_tenant_select',
        v_table,
        v_tenant_expr
      );
    END IF;
  END LOOP;

  -- Tabelas filhas de temas: filtram pelo tenant do tema pai
  FOREACH v_table IN ARRAY v_child_tema_tables LOOP
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', v_table);
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = v_table AND policyname = v_table || '_tenant_select'
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.fiorix_aprenda_mais_temas t WHERE t.id = tema_id AND t.tenant_id = %s))',
        v_table || '_tenant_select',
        v_table,
        v_tenant_expr
      );
    END IF;
  END LOOP;

  -- Tabelas globais de conteúdo normativo/tributário: somente SELECT para authenticated
  FOREACH v_table IN ARRAY v_global_read_tables LOOP
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', v_table);
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = v_table AND policyname = v_table || '_auth_select'
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (true)',
        v_table || '_auth_select',
        v_table
      );
    END IF;
  END LOOP;

  -- Sync logs: negado a authenticated (somente backend/Prisma owner)
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'fiorix_aprenda_mais_sync_logs' AND policyname = 'fiorix_aprenda_mais_sync_logs_deny_auth'
  ) THEN
    CREATE POLICY fiorix_aprenda_mais_sync_logs_deny_auth
      ON public.fiorix_aprenda_mais_sync_logs
      FOR ALL
      TO authenticated
      USING (false)
      WITH CHECK (false);
  END IF;
END
$$;

COMMIT;
