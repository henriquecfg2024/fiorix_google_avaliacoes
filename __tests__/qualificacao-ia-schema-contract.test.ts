import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const FIORIX_ROOT = process.cwd();
const CONNECTOR_DIAG_PATH = path.resolve(
  FIORIX_ROOT,
  '../fiorix-connector/sql/diagnostico_siplania_robo_readonly.sql'
);
const SCHEMA_PATH = path.join(
  FIORIX_ROOT,
  'docs/qualificacao-registral/SCHEMA_FIORIX_IA_PGVECTOR.sql'
);
const GUIDE_PATH = path.join(
  FIORIX_ROOT,
  'docs/qualificacao-registral/ARQUITETURA_FASE1_QUALIFICACAO.md'
);

function stripSqlComments(sql: string): string {
  return sql
    .split(/\r?\n/)
    .map((line) => line.replace(/--.*$/, ''))
    .join('\n');
}

describe('Fase 1 — Contrato SQL de Diagnóstico SiplanIA e Schema fiorix_ia (pgvector)', () => {
  it('diagnostico_siplania_robo_readonly.sql é estritamente somente leitura e seguro', () => {
    if (!fs.existsSync(CONNECTOR_DIAG_PATH)) {
      // Clone isolado (ex.: CI da Vercel / GitHub Actions sem repositório irmão fiorix-connector)
      return;
    }
    const raw = fs.readFileSync(CONNECTOR_DIAG_PATH, 'utf8');
    const activeSql = stripSqlComments(raw);

    expect(activeSql).toContain('SET SESSION CHARACTERISTICS AS TRANSACTION READ ONLY;');
    expect(activeSql).toContain("SET statement_timeout = '10000ms';");
    expect(activeSql).toContain("SET lock_timeout = '2000ms';");

    // Nenhuma instrução de escrita ou DDL ativa fora de comentários
    expect(activeSql).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|GRANT|REVOKE)\b/i);
  });

  it('SCHEMA_FIORIX_IA_PGVECTOR.sql contém extensões, 8 estados canônicos, WORM, gate nominal e busca RRF', () => {
    const sql = fs.readFileSync(SCHEMA_PATH, 'utf8');

    expect(sql).toContain('CREATE EXTENSION IF NOT EXISTS vector;');
    expect(sql).toContain('ia_norma_dispositivo_chunk');
    expect(sql).toContain('ia_matricula_gemeo');
    expect(sql).toContain('ia_matricula_onus_edge');
    expect(sql).toContain('ia_siplania_sync_cursor');
    expect(sql).toContain('ia_dossie_anotacao_worm');
    expect(sql).toContain('trg_bloquear_mutacao_anotacao_worm');
    expect(sql).toContain('trg_marcar_modelos_revisao_ao_revogar_norma');
    expect(sql).toContain('ia_buscar_normas_hibrida');

    // Todos os 8 estados canônicos da máquina de estados
    for (const status of [
      'AGUARDANDO_QUALIFICACAO',
      'EM_QUALIFICACAO',
      'PENDENTE_CONFERENCIA_VISUAL',
      'APTO_AGUARDANDO_GATE',
      'HOMOLOGADO_PARA_WEBRI',
      'ASSENTADO_CONFIRMADO_WEBRI',
      'DEVOLVIDO_NOTA_EXIGENCIAS',
      'CANCELADO_OU_EXPIRADO_WEBRI',
    ]) {
      expect(sql).toContain(`'${status}'`);
    }

    // Trava de competência registral no gate
    for (const papel of ['OFICIAL', 'OFICIAL_SUBSTITUTO', 'ESCREVENTE_AUTORIZADO']) {
      expect(sql).toContain(`'${papel}'`);
    }
  });

  it('artefatos não contêm termos incorretos ou estados legados de escrita direta em .KEN', () => {
    const files = [
      ...(fs.existsSync(CONNECTOR_DIAG_PATH) ? [CONNECTOR_DIAG_PATH] : []),
      SCHEMA_PATH,
      GUIDE_PATH,
    ];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(/\bFUNARPOM\b/i);
      expect(content).not.toContain('APROVADO_PARA_INSERCAO_KEN');
      expect(content).not.toContain('CONCLUIDO_KEN');
      expect(content).not.toMatch(/password\s*=\s*['"][^'"]+['"]/i);
    }
  });
});
