-- ============================================================================
-- Bootstrap exclusivo do ambiente Neon de teste.
-- NÃO aplicar em produção/Supabase (onde public.fiorix_departamentos já existe).
-- ============================================================================

ALTER TYPE public."Role" ADD VALUE IF NOT EXISTS 'MASTER';
ALTER TYPE public."Role" ADD VALUE IF NOT EXISTS 'ADMIN';
ALTER TYPE public."Role" ADD VALUE IF NOT EXISTS 'SUBSTITUTO';
ALTER TYPE public."Role" ADD VALUE IF NOT EXISTS 'USER';
ALTER TYPE public."Role" ADD VALUE IF NOT EXISTS 'RH';
ALTER TYPE public."Role" ADD VALUE IF NOT EXISTS 'COLABORADOR';
ALTER TYPE public."Role" ADD VALUE IF NOT EXISTS 'VISITANTE';
ALTER TYPE public."Role" ADD VALUE IF NOT EXISTS 'FINANCEIRO';

BEGIN;

CREATE TABLE IF NOT EXISTS public.fiorix_departamentos (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id           TEXT NOT NULL,
  nome                TEXT NOT NULL,
  sigla               TEXT,
  cor                 TEXT DEFAULT '#6366f1',
  ativo               BOOLEAN DEFAULT TRUE,
  ordem               INT DEFAULT 0,
  criado_por_nome     TEXT,
  atualizado_por_nome TEXT,
  created_at          TIMESTAMPTZ DEFAULT NOW(),
  updated_at          TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(tenant_id, nome)
);

CREATE INDEX IF NOT EXISTS idx_departamentos_tenant
  ON public.fiorix_departamentos(tenant_id);

ALTER TABLE public."User"
  ADD COLUMN IF NOT EXISTS "totpRequired" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.fiorix_nav_role_rules (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  TEXT NOT NULL,
  role       TEXT NOT NULL,
  item_id    TEXT NOT NULL,
  visible    BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT NOT NULL,
  UNIQUE(tenant_id, role, item_id)
);

CREATE TABLE IF NOT EXISTS public.fiorix_nav_user_rules (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id  TEXT NOT NULL,
  user_id    TEXT NOT NULL REFERENCES public."User"(id) ON DELETE CASCADE,
  item_id    TEXT NOT NULL,
  override   TEXT NOT NULL CHECK (override IN ('ALLOW', 'DENY')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by TEXT NOT NULL,
  UNIQUE(tenant_id, user_id, item_id)
);

INSERT INTO public.fiorix_departamentos (tenant_id, nome, sigla, cor, ordem, criado_por_nome)
SELECT t.id, d.nome, d.sigla, d.cor, d.ordem, 'Bootstrap Neon Aprenda Mais'
FROM public."Tenant" t
CROSS JOIN (
  VALUES
    ('Atendimento', 'ATD', '#3b82f6', 1),
    ('Registro', 'REG', '#10b981', 2),
    ('Financeiro', 'FIN', '#f59e0b', 3),
    ('RH', 'RH', '#8b5cf6', 4),
    ('Administração', 'ADM', '#ef4444', 5),
    ('TI', 'TI', '#06b6d4', 6)
) AS d(nome, sigla, cor, ordem)
ON CONFLICT (tenant_id, nome) DO NOTHING;

CREATE SCHEMA IF NOT EXISTS auth;
CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT NULL::uuid;
$$;

CREATE OR REPLACE FUNCTION public.get_auth_tenant_id()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT NULL::text;
$$;

COMMIT;
