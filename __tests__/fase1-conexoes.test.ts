import { describe, expect, it } from 'vitest';
import {
  construirUrlPesquisaMatricula,
  construirUrlRastreioProtocolo,
  extrairDigitosEntidade,
  extrairMatriculaLv2DeNumeroLivro,
} from '@/lib/navigation/entity-links';
import {
  buildUpdatedSearchString,
  parseValidAno,
  parseValidMes,
  parseValidTab,
} from '@/lib/navigation/url-sync';
import { navigationGroups } from '@/components/fiorix/navigation';
import { ITEM_BY_ID, NAV_CATALOG_GROUPS } from '@/lib/nav-permissions/catalog';

describe('Fase 1 — Entity Links', () => {
  it('extrai apenas dígitos e monta URLs canônicas de protocolo e matrícula', () => {
    expect(extrairDigitosEntidade('Prot. 123.456')).toBe('123456');
    expect(extrairDigitosEntidade('')).toBe('');
    expect(extrairDigitosEntidade(null)).toBe('');

    expect(construirUrlRastreioProtocolo('644.354')).toBe('/trajetoria-titulo?p=644354');
    expect(construirUrlRastreioProtocolo('abc')).toBeNull();

    expect(construirUrlPesquisaMatricula('Mat. 247360')).toBe(
      '/gestao-documental/pesquisa?matricula=247360'
    );
    expect(construirUrlPesquisaMatricula(undefined)).toBeNull();
  });

  it('extrai matrícula somente quando o campo indica Livro 2 (LV2)', () => {
    expect(extrairMatriculaLv2DeNumeroLivro('247360')).toBe('247360');
    expect(extrairMatriculaLv2DeNumeroLivro('Mat. 161235')).toBe('161235');
    expect(extrairMatriculaLv2DeNumeroLivro('LV2 98765')).toBe('98765');
    expect(extrairMatriculaLv2DeNumeroLivro('Livro 2 nº 54321')).toBe('54321');

    expect(extrairMatriculaLv2DeNumeroLivro('Lv3 12345')).toBeNull();
    expect(extrairMatriculaLv2DeNumeroLivro('Livro 3 - 555')).toBeNull();
    expect(extrairMatriculaLv2DeNumeroLivro('Auxiliar 99')).toBeNull();
    expect(extrairMatriculaLv2DeNumeroLivro('Transcrição 100')).toBeNull();
    expect(extrairMatriculaLv2DeNumeroLivro('')).toBeNull();
  });
});

describe('Fase 1 — URL Sync Helpers', () => {
  it('valida abas, ano e mês com fallback seguro', () => {
    const abas = ['painel', 'exportacoes', 'relatorios'] as const;
    expect(parseValidTab('exportacoes', abas, 'painel')).toBe('exportacoes');
    expect(parseValidTab(['relatorios', 'painel'], abas, 'painel')).toBe('relatorios');
    expect(parseValidTab('invalida', abas, 'painel')).toBe('painel');

    expect(parseValidAno('2026', 2025)).toBe(2026);
    expect(parseValidAno('1990', 2025)).toBe(2025);
    expect(parseValidAno('20a6', 2025)).toBe(2025);

    expect(parseValidMes('12', 1)).toBe(12);
    expect(parseValidMes('0', 1)).toBe(1);
    expect(parseValidMes('13', 1)).toBe(1);
  });

  it('atualiza query string preservando chaves não citadas e removendo nulas/vazias', () => {
    expect(buildUpdatedSearchString('?ano=2026&foo=bar', { mes: 12, foo: null })).toBe(
      '?ano=2026&mes=12'
    );
    expect(buildUpdatedSearchString('?tab=overview', { tab: '' })).toBe('');
  });
});

describe('Fase 1 — Padronização de Rótulos, Badges e Minha Central', () => {
  it('mantém paridade de rótulos do Cartório Virtual entre navigation.ts e catalog.ts', () => {
    const cvGroupNav = navigationGroups.cartorioVirtual.items;
    const cvGroupCatalog = NAV_CATALOG_GROUPS.find((g) => g.id === 'cartorioVirtual')?.items ?? [];

    expect(cvGroupNav.map((i) => i.label)).toEqual([
      'Pedidos',
      'Verificação do Escrevente',
      'Andamentos',
      'Relatório do Seu Jeito',
    ]);
    expect(cvGroupCatalog.map((i) => i.label)).toEqual([
      'Pedidos',
      'Verificação do Escrevente',
      'Andamentos',
      'Relatório do Seu Jeito',
    ]);
  });

  it('remove números fixos obsoletos das descrições de Gestão de Prazos', () => {
    const operacionalText = navigationGroups.operacional.items
      .map((i) => i.description ?? '')
      .join(' | ');
    expect(operacionalText).not.toContain('5.192');
    expect(operacionalText).not.toContain('15.591');
    expect(operacionalText).not.toContain('733');
  });

  it('expõe Minha Central (/pessoas) e badgeKeys reais no menu', () => {
    expect(ITEM_BY_ID.get('minha_central')?.href).toBe('/pessoas');
    expect(navigationGroups.pessoas.items[0]?.id).toBe('minha_central');
    expect(navigationGroups.pessoas.items[0]?.href).toBe('/pessoas');

    const allNavItems = Object.values(navigationGroups).flatMap((g) => g.items) as Array<{
      id: string;
      badgeKey?: string;
    }>;
    const byId = new Map(allNavItems.map((i) => [i.id, i]));

    expect(byId.get('comunicados')?.badgeKey).toBe('comunicadosPendentes');
    expect(byId.get('minha_it')?.badgeKey).toBe('itsPendentes');
    expect(byId.get('holerites')?.badgeKey).toBe('holeritesPendentes');
    expect(byId.get('mensagens')?.badgeKey).toBe('mensagensNaoLidas');
    expect(byId.get('aprenda_mais_hub')?.badgeKey).toBe('aprendaMaisPendentes');
  });
});
