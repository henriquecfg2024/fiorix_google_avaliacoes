import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');
const MIGRATION_PATH = path.join(
  ROOT,
  'supabase',
  'prepared-migrations',
  '20261211120000_fiorix_aprenda_mais.sql'
);
const ROLLBACK_PATH = path.join(
  ROOT,
  'supabase',
  'prepared-migrations',
  '20261211120000_fiorix_aprenda_mais_rollback.sql'
);

const EXPECTED_TABLES = [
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
  'fiorix_aprenda_mais_agenda_vinculos',
] as const;

describe('Aprenda Mais — Migration & Rollback SQL', () => {
  const migrationSql = fs.readFileSync(MIGRATION_PATH, 'utf8');
  const rollbackSql = fs.readFileSync(ROLLBACK_PATH, 'utf8');

  it('é idempotente, cria todas as 13 tabelas com índices GIN portuguese e BigInt monetário', () => {
    for (const table of EXPECTED_TABLES) {
      expect(migrationSql).toContain(`CREATE TABLE IF NOT EXISTS public.${table}`);
    }
    expect(migrationSql).toContain("to_tsvector('portuguese', texto)");
    expect(migrationSql).toContain("to_tsvector('portuguese', conteudo_md)");
    expect(migrationSql).toContain("to_tsvector('portuguese', pergunta)");
    expect(migrationSql).toContain('CREATE INDEX IF NOT EXISTS');
    expect(migrationSql).toContain('CREATE UNIQUE INDEX IF NOT EXISTS');
    expect(migrationSql).toContain('oficial              BIGINT NOT NULL');
  });

  it('habilita RLS sem FORCE em todas as 13 tabelas e protege políticas com pg_roles/pg_policies', () => {
    for (const table of EXPECTED_TABLES) {
      expect(migrationSql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
    }
    expect(migrationSql.toUpperCase()).not.toContain('FORCE ROW LEVEL SECURITY');
    expect(migrationSql).toContain('FROM pg_roles');
    expect(migrationSql).toContain('FROM pg_policies');
    expect(migrationSql).toContain('TO anon USING (false) WITH CHECK (false)');
  });

  it('não referencia o novo valor de enum FINANCEIRO fora do bloco DO de ALTER TYPE', () => {
    const sqlSemComentarios = migrationSql.replace(/^\s*--.*$/gm, '');
    const matches = sqlSemComentarios.match(/'FINANCEIRO'/g) ?? [];
    expect(matches.length).toBe(2); // 1x no pg_enum check e 1x no ALTER TYPE ... ADD VALUE
    const bodyAfterBegin = sqlSemComentarios.split('BEGIN;')[1] ?? '';
    expect(bodyAfterBegin).not.toContain("'FINANCEIRO'");
  });

  it('rollback remove exclusivamente as 13 tabelas fiorix_aprenda_mais_* e documenta limitação do enum', () => {
    const dropMatches = [...rollbackSql.matchAll(/DROP TABLE IF EXISTS public\.([a-z0-9_]+);/gi)];
    expect(dropMatches.map((m) => m[1])).toHaveLength(EXPECTED_TABLES.length);
    for (const m of dropMatches) {
      expect(m[1].startsWith('fiorix_aprenda_mais_')).toBe(true);
    }
    expect(rollbackSql.toUpperCase()).not.toContain('DROP TYPE');
    expect(rollbackSql).toContain('FINANCEIRO');
  });
});
