import { describe, expect, it } from 'vitest';
import { navigationGroups } from '@/components/fiorix/navigation';
import {
  buildCatalogPromptSection,
  buildFallbackReplyFromCatalog,
  detectDirectEntityIntent,
  sanitizeReplyLinksByPermission,
} from '@/lib/agent/chat-navigation';
import { ALL_NAV_CATALOG_ITEMS, NAV_CATALOG_GROUPS } from '@/lib/nav-permissions/catalog';
import { resolveNavigationBreadcrumb } from '@/lib/navigation/breadcrumbs';
import {
  buildInstantEntityActions,
  parseGlobalSearchQuery,
  rankCatalogScreens,
} from '@/lib/navigation/global-search';

describe('Fase 2 — Catálogo Único de Navegação', () => {
  it('deriva navigationGroups diretamente de NAV_CATALOG_GROUPS sem vazar capacidades (#)', () => {
    for (const group of NAV_CATALOG_GROUPS) {
      if (group.id === 'inicial') continue;
      const menuGroup = navigationGroups[group.id as keyof typeof navigationGroups];
      expect(menuGroup, `grupo ${group.id} deve existir em navigationGroups`).toBeDefined();
      expect(menuGroup.label).toBe(group.label);
      expect(menuGroup.icon).toBeDefined();

      const expectedItems = group.items.filter(
        (i) => !i.isCapabilityOnly && !i.href.includes('#')
      );
      expect(menuGroup.items.map((i) => i.id)).toEqual(expectedItems.map((i) => i.id));
      expect(menuGroup.items.map((i) => i.label)).toEqual(expectedItems.map((i) => i.label));
      expect(menuGroup.items.map((i) => i.href)).toEqual(expectedItems.map((i) => i.href));
      for (const item of menuGroup.items) {
        expect(item.href.includes('#')).toBe(false);
        expect(item.icon).toBeDefined();
      }
    }
  });
});

describe('Fase 2 — Breadcrumbs Automáticos', () => {
  it('resolve rotas canônicas e subrotas dinâmicas', () => {
    expect(resolveNavigationBreadcrumb('/mapa-registral')).toMatchObject({
      groupLabel: 'GESTÃO DOCUMENTAL',
      itemLabel: 'MAPA REGISTRAL',
      itemHref: '/mapa-registral',
    });
    expect(resolveNavigationBreadcrumb('/cartorio-virtual/impressao')).toMatchObject({
      groupLabel: 'CERTIDÕES',
      itemLabel: 'Verificação do Escrevente',
      itemHref: '/cartorio-virtual/impressao',
    });
    expect(resolveNavigationBreadcrumb('/qualificacao-registral')).toMatchObject({
      groupLabel: 'QUALIFICAÇÃO REGISTRAL',
      itemLabel: 'Mesa de Qualificação',
      itemHref: '/qualificacao-registral',
    });
    expect(resolveNavigationBreadcrumb('/master/memorial-infraestrutura')).toMatchObject({
      groupLabel: 'SISTEMA & TECNOLOGIA',
      itemLabel: 'Memorial dos Servidores',
      itemHref: '/master/memorial-infraestrutura',
    });
    expect(resolveNavigationBreadcrumb('/aprenda-mais/reforma-tributaria-2027')).toMatchObject({
      groupLabel: 'APRENDA MAIS',
      itemLabel: 'Estudo do Tema',
    });
    expect(resolveNavigationBreadcrumb('/instrucoes-trabalho/uuid-1')).toMatchObject({
      groupLabel: 'MEU ESPAÇO',
      itemLabel: 'Detalhe da IT',
    });
    expect(resolveNavigationBreadcrumb('/configuracoes/usuarios')).toMatchObject({
      groupLabel: 'SISTEMA & TECNOLOGIA',
      itemLabel: 'Usuarios',
    });
    expect(resolveNavigationBreadcrumb('/sistema/pessoas')).toMatchObject({
      groupLabel: 'RECURSOS HUMANOS',
      itemLabel: 'Painel de RH',
    });
    expect(resolveNavigationBreadcrumb('/minha-conta')).toMatchObject({
      groupLabel: 'CONTA',
      itemLabel: 'Minha Conta',
    });
  });
});

describe('Fase 2 — Busca Global (Ctrl+K)', () => {
  it('interpreta intenção explícita de protocolo, matrícula e número puro', () => {
    expect(parseGlobalSearchQuery('protocolo 644.354')).toMatchObject({
      digits: '644354',
      explicitIntent: 'protocolo',
      isPureDigits: false,
    });
    expect(parseGlobalSearchQuery('Mat. 247360')).toMatchObject({
      digits: '247360',
      explicitIntent: 'matricula',
      isPureDigits: false,
    });
    expect(parseGlobalSearchQuery('161235')).toMatchObject({
      digits: '161235',
      explicitIntent: null,
      isPureDigits: true,
    });
  });

  it('ranqueia telas ignorando acentos e usando keywords', () => {
    const itn = rankCatalogScreens(ALL_NAV_CATALOG_ITEMS, 'itn 003', 5);
    expect(itn[0]?.id).toBe('mapa_registral_central');

    const sql = rankCatalogScreens(ALL_NAV_CATALOG_ITEMS, 'sql', 5);
    expect(sql[0]?.id).toBe('performance_srvsql');

    const ferias = rankCatalogScreens(ALL_NAV_CATALOG_ITEMS, 'ferias', 5);
    expect(ferias.some((i) => i.id === 'ferias')).toBe(true);
  });

  it('cria ações rápidas de entidade respeitando estritamente allowedIds', () => {
    const parsed = parseGlobalSearchQuery('247360');

    const fullActions = buildInstantEntityActions(
      parsed,
      new Set(['rastreio', 'visualizador_documental', 'pesquisa_registral_documental'])
    );
    expect(fullActions.map((a) => a.kind)).toEqual([
      'protocolo',
      'matricula_ficha',
      'matricula_lv2',
      'matricula_pesquisa',
    ]);

    const onlyRastreio = buildInstantEntityActions(parsed, new Set(['rastreio']));
    expect(onlyRastreio.map((a) => a.kind)).toEqual(['protocolo']);

    const noAccess = buildInstantEntityActions(parsed, new Set(['comunicados']));
    expect(noAccess).toEqual([]);
  });
});

describe('Fase 2 — Chat IA com Catálogo Único e RBAC', () => {
  it('detecta intenção direta de protocolo/matrícula e bloqueia quando sem permissão', () => {
    const allowedProt = detectDirectEntityIntent('abrir protocolo 644354', new Set(['rastreio']));
    expect(allowedProt?.actionHref).toBe('/protocolo/644354');
    expect(allowedProt?.reply).toContain('/protocolo/644354');

    const deniedProt = detectDirectEntityIntent('abrir protocolo 644354', new Set(['comunicados']));
    expect(deniedProt?.actionHref).toBeUndefined();
    expect(deniedProt?.reply).not.toContain('/protocolo/');

    const allowedMat = detectDirectEntityIntent(
      'abrir matrícula 247360',
      new Set(['pesquisa_registral_documental', 'visualizador_documental'])
    );
    expect(allowedMat?.actionHref).toBe('/matricula/247360');
    expect(allowedMat?.reply).toContain('/matricula/247360');
    expect(allowedMat?.reply).toContain('/gestao-documental/pesquisa?matricula=247360');
    expect(allowedMat?.reply).toContain('/visualizador-documental?matricula=247360');

    const deniedMat = detectDirectEntityIntent('abrir matrícula 247360', new Set(['minha_it']));
    expect(deniedMat?.actionHref).toBeUndefined();
    expect(deniedMat?.reply).not.toContain('/matricula/');
    expect(deniedMat?.reply).not.toContain('/gestao-documental/pesquisa');
    expect(deniedMat?.reply).not.toContain('/visualizador-documental');
  });

  it('remove links Markdown não permitidos mantendo os permitidos', () => {
    const raw =
      'Veja [Minha IT](/minha-it), [Rastreio](/trajetoria-titulo?p=644354), [Avaliações](/avaliacoes) e [Tenants](/master/tenants).';
    const sanitized = sanitizeReplyLinksByPermission(raw, {
      role: 'COLABORADOR',
      enabled: true,
      allowedItemIds: ['minha_it', 'rastreio'],
    });
    expect(sanitized).toContain('[Minha IT](/minha-it)');
    expect(sanitized).toContain('[Rastreio](/trajetoria-titulo?p=644354)');
    expect(sanitized).not.toContain('(/avaliacoes)');
    expect(sanitized).not.toContain('(/master/tenants)');
    expect(sanitized).toContain('Avaliações');
    expect(sanitized).toContain('Tenants');
  });

  it('monta prompt e fallback apenas com itens permitidos ao usuário', () => {
    const restrictedItems = ALL_NAV_CATALOG_ITEMS.filter(
      (i) => i.id === 'minha_it' || i.id === 'holerites'
    );
    const promptSection = buildCatalogPromptSection(restrictedItems);
    expect(promptSection).toContain('/minha-it');
    expect(promptSection).toContain('/pessoas/holerites');
    expect(promptSection).not.toContain('/master/tenants');
    expect(promptSection).not.toContain('/avaliacoes');

    const fallback = buildFallbackReplyFromCatalog('quero ver avaliações google', restrictedItems);
    expect(fallback).not.toContain('/avaliacoes');
    expect(fallback).not.toContain('/master/tenants');
    expect(fallback).not.toContain('NOÇÕES BÁSICAS DO ATENDIMENTO');
  });
});
