import { describe, expect, it } from 'vitest';
import {
  CAUSAS_CONFIG,
  FAMILIAS_RETORNO_OFICIAIS,
  formatFamiliaRetornoLabel,
} from '@/lib/qualidade/retornos-taxonomia';
import {
  getVisibleInfraHubTabs,
  resolveInfraHubTargetHref,
} from '@/lib/infra-hub/navigation';
import { evaluateRouteAccessFromAllowedIds } from '@/lib/nav-permissions/evaluator';
import { resolveNavigationBreadcrumb } from '@/lib/navigation/breadcrumbs';
import {
  getVisibleConfigSectionIds,
  parseConfigSection,
} from '@/lib/configuracoes/sections';

describe('Fase 4A — Taxonomia compartilhada de Qualidade & Retornos', () => {
  it('normaliza códigos e variações legadas para os rótulos oficiais', () => {
    expect(formatFamiliaRetornoLabel(292)).toBe('Tela Recepção');
    expect(formatFamiliaRetornoLabel('Tela de recepção')).toBe('Tela Recepção');
    expect(formatFamiliaRetornoLabel('RECEPCAO')).toBe('Tela Recepção');

    expect(formatFamiliaRetornoLabel(293)).toBe('Indicador Real');
    expect(formatFamiliaRetornoLabel('Real')).toBe('Indicador Real');

    expect(formatFamiliaRetornoLabel(294)).toBe('Indicador Pessoal');
    expect(formatFamiliaRetornoLabel('PESSOAL')).toBe('Indicador Pessoal');

    expect(formatFamiliaRetornoLabel(null)).toBe('Não classificado');
    expect(FAMILIAS_RETORNO_OFICIAIS.RECEPCAO.codigo).toBe(292);
    expect(CAUSAS_CONFIG.length).toBeGreaterThan(0);
  });
});

describe('Fase 4A — Central de Infraestrutura (/sistema/infraestrutura)', () => {
  it('exibe todas as 4 abas (incluindo Memorial) apenas para MASTER', () => {
    const masterTabs = getVisibleInfraHubTabs({
      role: 'MASTER',
      allowedItemIds: [],
      enabled: true,
    });
    expect(masterTabs.map((t) => t.id)).toEqual([
      'briefing',
      'operacoes',
      'srvsql',
      'memorial',
    ]);
    expect(
      resolveInfraHubTargetHref({
        requestedTab: 'memorial',
        role: 'MASTER',
        allowedItemIds: [],
        enabled: true,
      })
    ).toBe('/master/memorial-infraestrutura');
  });

  it('nunca expõe Memorial para ADMIN e preserva redirect de alerts', () => {
    const adminTabs = getVisibleInfraHubTabs({
      role: 'ADMIN',
      allowedItemIds: ['briefing_matinal', 'central_operacoes', 'performance_srvsql'],
      enabled: true,
    });
    expect(adminTabs.map((t) => t.id)).toEqual([
      'briefing',
      'operacoes',
      'srvsql',
    ]);
    expect(
      resolveInfraHubTargetHref({
        requestedTab: 'memorial',
        role: 'ADMIN',
        allowedItemIds: [
          'briefing_matinal',
          'central_operacoes',
          'performance_srvsql',
          'memorial_infraestrutura_7ri',
        ],
        enabled: true,
      })
    ).toBe('/sistema/briefing-matinal');
    expect(
      resolveInfraHubTargetHref({
        requestedTab: 'alerts',
        role: 'ADMIN',
        allowedItemIds: ['briefing_matinal', 'central_operacoes'],
        enabled: true,
      })
    ).toBe('/sistema/operacoes?tab=alerts');
  });

  it('restringe SUBSTITUTO/VISITANTE a briefing e srvsql (sem operacoes nem memorial)', () => {
    const tabs = getVisibleInfraHubTabs({
      role: 'SUBSTITUTO',
      allowedItemIds: ['briefing_matinal', 'performance_srvsql', 'central_operacoes'],
      enabled: true,
    });
    expect(tabs.map((t) => t.id)).toEqual(['briefing', 'srvsql']);
    expect(
      resolveInfraHubTargetHref({
        requestedTab: 'operacoes',
        role: 'VISITANTE',
        allowedItemIds: ['briefing_matinal', 'performance_srvsql'],
        enabled: true,
      })
    ).toBe('/sistema/briefing-matinal');
  });

  it('retorna lista vazia e null para perfis sem acesso à infraestrutura', () => {
    expect(
      getVisibleInfraHubTabs({
        role: 'COLABORADOR',
        allowedItemIds: ['comunicados'],
        enabled: true,
      })
    ).toEqual([]);
    expect(
      resolveInfraHubTargetHref({
        requestedTab: 'briefing',
        role: 'RH',
        allowedItemIds: ['gestao_comunicados'],
        enabled: true,
      })
    ).toBeNull();
  });

  it('aplica RBAC e breadcrumb para /sistema/infraestrutura', () => {
    expect(
      evaluateRouteAccessFromAllowedIds({
        pathname: '/sistema/infraestrutura',
        role: 'ADMIN',
        enabled: true,
        allowedItemIds: ['briefing_matinal'],
      }).allowed
    ).toBe(true);
    expect(
      evaluateRouteAccessFromAllowedIds({
        pathname: '/sistema/infraestrutura',
        role: 'COLABORADOR',
        enabled: true,
        allowedItemIds: ['comunicados'],
      }).allowed
    ).toBe(false);
    expect(resolveNavigationBreadcrumb('/sistema/infraestrutura')).toMatchObject({
      groupLabel: 'SISTEMA & TECNOLOGIA',
      itemLabel: 'Central de Infraestrutura',
    });
  });
});

describe('Fase 4A — Seções de Configurações', () => {
  it('faz parse seguro do parâmetro ?secao=', () => {
    expect(parseConfigSection('organizacao')).toBe('organizacao');
    expect(parseConfigSection(['integracoes', 'acervo'])).toBe('integracoes');
    expect(parseConfigSection('invalida')).toBe('todas');
    expect(parseConfigSection(undefined)).toBe('todas');
  });

  it('calcula seções visíveis corretamente por perfil', () => {
    expect(getVisibleConfigSectionIds({ role: 'MASTER' })).toEqual([
      'organizacao',
      'acesso',
      'integracoes',
      'acervo',
    ]);
    expect(getVisibleConfigSectionIds({ role: 'ADMIN' })).toEqual([
      'organizacao',
      'acesso',
      'integracoes',
      'acervo',
    ]);
    expect(getVisibleConfigSectionIds({ role: 'RH' })).toEqual([
      'organizacao',
      'acesso',
      'integracoes',
    ]);
    expect(getVisibleConfigSectionIds({ role: 'USER' })).toEqual(['acesso']);
  });
});
