import { describe, expect, it, vi } from 'vitest';
import {
  CANONICAL_MODULES,
  CANONICAL_MODULES_LIST,
} from '@/lib/plans/modules-catalog';
import { getStaticRolePermissions } from '@/lib/plans/plan-service';
import {
  evaluateOmegaEquivalence,
  getCategoryCounts,
} from '@/lib/plans/observation-mode';
import { runLegacyViewEquivalence } from '@/lib/access/granular/legacy-equivalence';

vi.mock('@/lib/prisma', () => ({
  prisma: {},
}));

const FASE_H_MODULE_IDS = [
  'cartorio_virtual.gestao',
  'documental.gestao',
  'reurb.central',
  'mapa_registral.central',
] as const;

describe('Fase H — Fechamento 100% Canônico do RBAC FIORIX', () => {
  it('1. registra os 4 módulos finais sob CERTIDOES e GESTAO_DOCUMENTAL no tier OMEGA', () => {
    expect(CANONICAL_MODULES['cartorio_virtual.gestao']?.category).toBe('CERTIDOES');
    expect(CANONICAL_MODULES['cartorio_virtual.gestao']?.defaultPlanTier).toBe('OMEGA');

    for (const id of ['documental.gestao', 'reurb.central', 'mapa_registral.central']) {
      const mod = CANONICAL_MODULES[id];
      expect(mod, `Módulo ${id} deve existir`).toBeDefined();
      expect(mod.category).toBe('GESTAO_DOCUMENTAL');
      expect(mod.defaultPlanTier).toBe('OMEGA');
    }
  });

  it('2. não duplica nenhuma rota em mod.routes entre módulos diferentes', () => {
    const ownerByRoute = new Map<string, string>();
    const duplicates: Array<{ route: string; first: string; second: string }> = [];

    for (const mod of CANONICAL_MODULES_LIST) {
      for (const route of mod.routes) {
        const existing = ownerByRoute.get(route);
        if (existing && existing !== mod.id) {
          duplicates.push({ route, first: existing, second: mod.id });
        } else {
          ownerByRoute.set(route, mod.id);
        }
      }
    }

    expect(duplicates).toEqual([]);
  });

  it('3. aplica matriz estática de menor privilégio para Certidões, Documental e ONR', () => {
    for (const readOnlyRole of ['VISITANTE', 'CONSULTA']) {
      for (const id of FASE_H_MODULE_IDS) {
        expect(Array.from(getStaticRolePermissions(readOnlyRole, id))).toEqual(['view']);
      }
    }

    for (const blockedRole of ['RH', 'FINANCEIRO', 'PAPEL_INEXISTENTE']) {
      for (const id of FASE_H_MODULE_IDS) {
        expect(getStaticRolePermissions(blockedRole, id).size).toBe(0);
      }
    }

    expect(Array.from(getStaticRolePermissions('MASTER', 'mapa_registral.central')).sort()).toEqual([
      'admin',
      'approve',
      'create',
      'delete',
      'edit',
      'export',
      'view',
    ]);

    for (const leadRole of ['ADMIN', 'SUBSTITUTO', 'GESTOR']) {
      expect(Array.from(getStaticRolePermissions(leadRole, 'mapa_registral.central')).sort()).toEqual([
        'approve',
        'create',
        'edit',
        'export',
        'view',
      ]);
      expect(getStaticRolePermissions(leadRole, 'mapa_registral.central').has('delete')).toBe(false);
      expect(getStaticRolePermissions(leadRole, 'mapa_registral.central').has('admin')).toBe(false);
    }

    for (const opRole of ['USER', 'COLABORADOR']) {
      for (const id of FASE_H_MODULE_IDS) {
        expect(Array.from(getStaticRolePermissions(opRole, id)).sort()).toEqual([
          'create',
          'edit',
          'export',
          'view',
        ]);
      }
    }
  });

  it('4. mantém equivalência OMEGA 100% com CERTIDOES (1) e GESTAO_DOCUMENTAL (3)', () => {
    const matrix = evaluateOmegaEquivalence();
    expect(matrix.isOmegaFullyEquivalent).toBe(true);
    expect(matrix.omegaParityPercentage).toBe(100);
    expect(matrix.omegaModulesCount).toBe(matrix.totalModules);

    const counts = getCategoryCounts();
    expect(counts.find((c) => c.category === 'CERTIDOES')?.count).toBe(1);
    expect(counts.find((c) => c.category === 'GESTAO_DOCUMENTAL')?.count).toBe(3);
  });

  it('5. runLegacyViewEquivalence fecha com zero divergências para todos os papéis operacionais e SUPPORT_MODE_REQUIRED para MASTER', () => {
    const operationalRoles = ['ADMIN', 'SUBSTITUTO', 'GESTOR', 'USER', 'COLABORADOR', 'VISITANTE', 'CONSULTA', 'RH', 'FINANCEIRO'] as const;
    const allRoutes = CANONICAL_MODULES_LIST.map((m) => m.route);
    const report = runLegacyViewEquivalence({
      roles: ['MASTER', ...operationalRoles],
      visibleHrefs: (role) => (role === 'RH' || role === 'FINANCEIRO' ? ['/dashboard', '/pessoas/comunicados'] : allRoutes),
      tenantId: 'cms3xd0wm00002pw9j2k0ahan',
      departmentId: 'dep-registro',
    });

    for (const role of operationalRoles) {
      expect(report.byRole[role]?.divergences, `Papel ${role} não deve ter divergências`).toEqual([]);
    }
    for (const div of report.byRole.MASTER?.divergences ?? []) {
      expect(div.granularReason).toBe('SUPPORT_MODE_REQUIRED');
    }
    expect(report.modulesWithoutLegacySignal).toEqual([]);
  });
});
