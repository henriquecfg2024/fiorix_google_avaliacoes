import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/audit', () => ({
  recordAuditLog: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    $executeRawUnsafe: vi.fn().mockResolvedValue(1),
    $queryRawUnsafe: vi.fn().mockResolvedValue([]),
  },
}));

import {
  ASSIGNABLE_ROLES,
  ROLE_LABELS,
  getHomeRouteForRole,
  isAssignableRole,
} from '@/lib/permissions';
import { filterNavigationByRole } from '@/lib/navigation/permissions';
import { ALL_NAV_CATALOG_ITEMS, EDITABLE_ROLES } from '@/lib/nav-permissions/catalog';
import { isItemVisibleInLegacy } from '@/lib/nav-permissions/service';
import { evaluateRouteAccessFromAllowedIds } from '@/lib/nav-permissions/evaluator';
import { getStaticRolePermissions } from '@/lib/plans/plan-service';
import {
  canCurateAprendaMais,
  canPublishAprendaMais,
  canReadAllDepartments,
  canReadAprendaMais,
  canViewCienciaPanel,
  canWriteRadar,
} from '@/lib/aprenda-mais/access';
import {
  getAprendaMaisMode,
  isAprendaMaisAssistenteEnabled,
  isAprendaMaisEnabledForRole,
} from '@/lib/aprenda-mais/feature-flags';

describe('RBAC — Perfil FINANCEIRO e Feature Flags do Aprenda Mais', () => {
  it('define rota inicial canônica /aprenda-mais e metadados de exibição para FINANCEIRO', () => {
    expect(getHomeRouteForRole('FINANCEIRO')).toBe('/aprenda-mais');
    expect(getHomeRouteForRole({ role: 'FINANCEIRO' })).toBe('/aprenda-mais');
    expect(ROLE_LABELS.FINANCEIRO).toBe('Financeiro');
    expect(ASSIGNABLE_ROLES).toContain('FINANCEIRO');
    expect(isAssignableRole('FINANCEIRO')).toBe(true);
    expect(isAssignableRole('MASTER')).toBe(false);
    expect(EDITABLE_ROLES.some((r) => r.role === 'FINANCEIRO')).toBe(true);
  });

  it('exibe no menu apenas Aprenda Mais (sem Curadoria), Mensagens e Meu Espaço pessoal', () => {
    const groups = filterNavigationByRole('FINANCEIRO');
    expect(Object.keys(groups)).toEqual(['comunicacaoInterna', 'aprendaMais', 'pessoas']);

    expect(groups.aprendaMais.items.map((i) => i.href)).toEqual(['/aprenda-mais']);
    expect(groups.comunicacaoInterna.items.map((i) => i.href)).toEqual(['/mensagens']);
    expect(groups.pessoas.items.map((i) => i.href)).toEqual([
      '/pessoas',
      '/pessoas/comunicados',
      '/minha-it',
      '/pessoas/ferias',
      '/pessoas/holerites',
    ]);

    expect(groups.operacional).toBeUndefined();
    expect(groups.gestao).toBeUndefined();
    expect(groups.documental).toBeUndefined();
    expect(groups.cartorioVirtual).toBeUndefined();
    expect(groups.qualificacaoRegistral).toBeUndefined();
    expect(groups.trabalho).toBeUndefined();
    expect(groups.sistema).toBeUndefined();
    expect(groups.master).toBeUndefined();
  });

  it('aplica menor privilégio nas rotas e redireciona rotas restritas para /aprenda-mais', () => {
    const allowedIds = ALL_NAV_CATALOG_ITEMS.filter((item) =>
      isItemVisibleInLegacy(item, 'FINANCEIRO')
    ).map((item) => item.id);

    expect(allowedIds).toContain('aprenda_mais_hub');
    expect(allowedIds).not.toContain('aprenda_mais_gestao');

    const allowedPaths = [
      '/aprenda-mais',
      '/aprenda-mais/reforma-tributaria-2027',
      '/aprenda-mais/radar',
      '/minha-conta',
      '/mensagens',
      '/pessoas',
      '/pessoas/comunicados',
      '/minha-it',
      '/pessoas/ferias',
      '/pessoas/holerites',
    ];
    for (const pathname of allowedPaths) {
      const decision = evaluateRouteAccessFromAllowedIds({
        pathname,
        role: 'FINANCEIRO',
        enabled: true,
        allowedItemIds: allowedIds,
      });
      expect(decision.allowed, `deveria permitir ${pathname}`).toBe(true);
    }

    const deniedPaths = [
      '/bi',
      '/bi/produtividade',
      '/master/tenants',
      '/administracao/its',
      '/gestao-documental',
      '/reurb',
      '/mapa-registral',
      '/cartorio-virtual',
      '/sistema/pessoas',
      '/configuracoes/usuarios',
      '/aprenda-mais/gestao',
    ];
    for (const pathname of deniedPaths) {
      const decision = evaluateRouteAccessFromAllowedIds({
        pathname,
        role: 'FINANCEIRO',
        enabled: true,
        allowedItemIds: allowedIds,
      });
      expect(decision.allowed, `deveria bloquear ${pathname}`).toBe(false);
      expect(decision.fallbackHref).toBe('/aprenda-mais');
    }
  });

  it('concede somente leitura no Radar e nega escrita de curadoria/normas na matriz de planos', () => {
    const hub = getStaticRolePermissions('FINANCEIRO', 'aprenda_mais.hub');
    expect(hub.has('view')).toBe(true);
    expect(hub.has('export')).toBe(true);
    expect(hub.has('create')).toBe(false);

    const gestao = getStaticRolePermissions('FINANCEIRO', 'aprenda_mais.gestao');
    expect(gestao.size).toBe(0);

    const radar = getStaticRolePermissions('FINANCEIRO', 'aprenda_mais.radar');
    expect(radar.has('view')).toBe(true);
    expect(radar.has('create')).toBe(false);
    expect(radar.has('edit')).toBe(false);
    expect(radar.has('approve')).toBe(false);

    expect(getStaticRolePermissions('FINANCEIRO', 'prazos.bi').size).toBe(0);
    expect(getStaticRolePermissions('FINANCEIRO', 'sistema.configuracoes').size).toBe(0);
    expect(getStaticRolePermissions('VISITANTE', 'aprenda_mais.hub').size).toBe(0);
    expect(getStaticRolePermissions('VISITANTE', 'aprenda_mais.radar').size).toBe(0);
  });

  it('respeita a matriz de acesso do Aprenda Mais e bloqueia VISITANTE', () => {
    expect(canReadAprendaMais('FINANCEIRO')).toBe(true);
    expect(canReadAllDepartments('FINANCEIRO')).toBe(false);
    expect(canCurateAprendaMais('FINANCEIRO')).toBe(false);
    expect(canPublishAprendaMais('FINANCEIRO')).toBe(false);
    expect(canViewCienciaPanel('FINANCEIRO')).toBe(false);
    expect(canWriteRadar('FINANCEIRO')).toBe(false);

    expect(canReadAprendaMais('SUBSTITUTO')).toBe(true);
    expect(canReadAllDepartments('SUBSTITUTO')).toBe(true);
    expect(canCurateAprendaMais('SUBSTITUTO')).toBe(true);
    expect(canPublishAprendaMais('SUBSTITUTO')).toBe(false);
    expect(canWriteRadar('SUBSTITUTO')).toBe(false);

    expect(canPublishAprendaMais('ADMIN')).toBe(true);
    expect(canWriteRadar('ADMIN')).toBe(false);
    expect(canWriteRadar('MASTER')).toBe(true);

    expect(canReadAprendaMais('VISITANTE')).toBe(false);
    expect(canWriteRadar('VISITANTE')).toBe(false);
  });

  it('controla os três modos de FEATURE_APRENDA_MAIS_ENABLED e o interruptor de IA', () => {
    // Em desenvolvimento/teste sem flag explícita → ALL e IA ligada
    expect(getAprendaMaisMode({ NODE_ENV: 'test' })).toBe('ALL');
    expect(isAprendaMaisAssistenteEnabled({ NODE_ENV: 'test' })).toBe(true);

    // Em produção sem flag explícita → OFF e IA desligada
    expect(getAprendaMaisMode({ NODE_ENV: 'production' })).toBe('OFF');
    expect(isAprendaMaisEnabledForRole('MASTER', { NODE_ENV: 'production' })).toBe(false);
    expect(isAprendaMaisAssistenteEnabled({ NODE_ENV: 'production' })).toBe(false);

    // Em produção com master → somente MASTER
    const masterEnv = { NODE_ENV: 'production', FEATURE_APRENDA_MAIS_ENABLED: 'master' };
    expect(getAprendaMaisMode(masterEnv)).toBe('MASTER_ONLY');
    expect(isAprendaMaisEnabledForRole('MASTER', masterEnv)).toBe(true);
    expect(isAprendaMaisEnabledForRole('FINANCEIRO', masterEnv)).toBe(false);
    expect(canReadAprendaMais('FINANCEIRO', masterEnv)).toBe(false);

    // Em produção com true → todos perfis de leitura
    const allEnv = { NODE_ENV: 'production', FEATURE_APRENDA_MAIS_ENABLED: 'true' };
    expect(getAprendaMaisMode(allEnv)).toBe('ALL');
    expect(canReadAprendaMais('FINANCEIRO', allEnv)).toBe(true);

    // Flag false força OFF mesmo fora de produção
    expect(getAprendaMaisMode({ NODE_ENV: 'development', FEATURE_APRENDA_MAIS_ENABLED: 'false' })).toBe('OFF');
    expect(
      isAprendaMaisAssistenteEnabled({
        NODE_ENV: 'development',
        FEATURE_APRENDA_MAIS_ASSISTENTE_ENABLED: 'false',
      })
    ).toBe(false);
    expect(
      isAprendaMaisAssistenteEnabled({
        NODE_ENV: 'production',
        FEATURE_APRENDA_MAIS_ASSISTENTE_ENABLED: 'true',
      })
    ).toBe(true);
  });

  it('mantém legado intacto para COLABORADOR/USER/RH enquanto bloqueia VISITANTE', () => {
    const hubItem = ALL_NAV_CATALOG_ITEMS.find((i) => i.id === 'aprenda_mais_hub')!;
    const gestaoItem = ALL_NAV_CATALOG_ITEMS.find((i) => i.id === 'aprenda_mais_gestao')!;

    expect(isItemVisibleInLegacy(hubItem, 'FINANCEIRO')).toBe(true);
    expect(isItemVisibleInLegacy(gestaoItem, 'FINANCEIRO')).toBe(false);
    expect(isItemVisibleInLegacy(hubItem, 'VISITANTE')).toBe(false);
    expect(isItemVisibleInLegacy(gestaoItem, 'MASTER')).toBe(true);
  });
});
