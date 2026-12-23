import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildFilaQueryParams,
  shouldShowPreQualFilterBar,
} from '@/lib/qualificacao-registral/fila-sort';

describe('Busca direta de protocolo na Mesa de Qualificação Registral (caso 653480)', () => {
  it('omite apenasAbertos=1 quando há searchProtocolo explícito', () => {
    const qs = buildFilaQueryParams({
      limit: 40,
      apenasAbertos: true,
      searchProtocolo: '653480',
    });
    expect(qs.get('limit')).toBe('40');
    expect(qs.get('searchProtocolo')).toBe('653480');
    expect(qs.has('apenasAbertos')).toBe(false);
  });

  it('mantém apenasAbertos=1 quando searchProtocolo está vazio', () => {
    const qs = buildFilaQueryParams({
      limit: 40,
      apenasAbertos: true,
      searchProtocolo: '   ',
    });
    expect(qs.get('limit')).toBe('40');
    expect(qs.get('apenasAbertos')).toBe('1');
    expect(qs.has('searchProtocolo')).toBe(false);
  });

  it('inclui cursorId somente quando for inteiro positivo', () => {
    const qs = buildFilaQueryParams({
      limit: 40,
      apenasAbertos: false,
      cursorId: 3400,
    });
    expect(qs.get('cursorId')).toBe('3400');
    expect(qs.has('apenasAbertos')).toBe(false);

    const qsZero = buildFilaQueryParams({
      limit: 40,
      apenasAbertos: false,
      cursorId: 0,
    });
    expect(qsZero.has('cursorId')).toBe(false);
  });

  it('mantém barra de pré-qualificação visível sempre que um filtro estiver ativo', () => {
    expect(shouldShowPreQualFilterBar(0, 'bloqueio')).toBe(true);
    expect(shouldShowPreQualFilterBar(0, 'todos')).toBe(false);
    expect(shouldShowPreQualFilterBar(3, 'todos')).toBe(true);
  });

  it('garante contrato de reset de filtros locais e uso dos helpers em MesaQualificacaoClient', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/qualificacao-registral/MesaQualificacaoClient.tsx'),
      'utf8',
    );
    expect(src).toContain('buildFilaQueryParams({');
    expect(src).toContain('shouldShowPreQualFilterBar(preQualStats.totalAnalisados, filtroPreQual)');
    expect(src).toContain('limparFiltrosLocaisFila');
    expect(src).toContain('Mostrar protocolo encontrado');
    expect(src).toMatch(
      /if \(term\) \{\s*setAbaOperacional\('todos'\);\s*setStatusFilter\('todos'\);\s*setFiltroPreQual\('todos'\);\s*setOcultarCertidoes\(false\);\s*\}/,
    );
  });
});
