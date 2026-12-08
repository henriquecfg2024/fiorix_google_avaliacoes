import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockRequireAuth = vi.fn();
const mockIsSameOriginRequest = vi.fn();
const mockIsNavPermissionsFeatureEnabled = vi.fn();
const mockIsRouteAllowedForUser = vi.fn();
const mockGetAllowedNavItemsForUser = vi.fn();

vi.mock('@/lib/auth-helpers', () => ({
  requireAuth: (...args: unknown[]) => mockRequireAuth(...args),
}));

vi.mock('@/lib/documental/origin', () => ({
  isSameOriginRequest: (...args: unknown[]) => mockIsSameOriginRequest(...args),
}));

vi.mock('@/lib/nav-permissions/service', () => ({
  isNavPermissionsFeatureEnabled: () => mockIsNavPermissionsFeatureEnabled(),
  isRouteAllowedForUser: (...args: unknown[]) => mockIsRouteAllowedForUser(...args),
  getAllowedNavItemsForUser: (...args: unknown[]) => mockGetAllowedNavItemsForUser(...args),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {},
}));

import { navigationGroups } from '@/components/fiorix/navigation';
import {
  gerarBufferExcelMapaRegistral,
  sanitizeSpreadsheetCell,
} from '@/lib/mapa-registral/excel-export';
import {
  MapaRegistralAccessError,
  requireMapaRegistralAccess,
  requireMapaRegistralConfirmAccess,
  requireMapaRegistralEditAccess,
  requireMapaRegistralExportAccess,
} from '@/lib/mapa-registral/permissions';
import { avaliarElegibilidadeAusenciaAtos } from '@/lib/mapa-registral/service';
import { ITEM_BY_ID } from '@/lib/nav-permissions/catalog';

describe('Mapa Registral — Navegação, Permissões, Ausência de Atos e Excel Seguro', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsSameOriginRequest.mockReturnValue(true);
    mockIsNavPermissionsFeatureEnabled.mockReturnValue(true);
    mockIsRouteAllowedForUser.mockResolvedValue(true);
    mockGetAllowedNavItemsForUser.mockResolvedValue({ allowedItemIds: [] });
  });

  it('registra MAPA REGISTRAL (/mapa-registral) em GESTÃO DOCUMENTAL logo abaixo de REURB', () => {
    const items = navigationGroups.documental.items;
    const idxReurb = items.findIndex((i) => i.id === 'reurb_central');
    const idxMapa = items.findIndex((i) => i.id === 'mapa_registral_central');
    expect(idxReurb).toBeGreaterThanOrEqual(0);
    expect(idxMapa).toBe(idxReurb + 1);
    expect(items[idxMapa]?.href).toBe('/mapa-registral');

    expect(ITEM_BY_ID.get('mapa_registral_central')?.href).toBe('/mapa-registral');
    expect(ITEM_BY_ID.get('mapa_registral_exportar_json')).toBeDefined();
    expect(ITEM_BY_ID.get('mapa_registral_confirmar_envio')).toBeDefined();
  });

  it('mantém VISITANTE estritamente somente leitura e bloqueia requisições cross-origin', async () => {
    mockRequireAuth.mockResolvedValue({
      id: 'u-vis',
      tenantId: 'tenant-1',
      role: 'VISITANTE',
      name: 'Visitante',
      email: 'vis@test.local',
    });

    const ctx = await requireMapaRegistralAccess();
    expect(ctx.canView).toBe(true);
    expect(ctx.isReadOnly).toBe(true);
    expect(ctx.canEdit).toBe(false);
    expect(ctx.canExportJson).toBe(false);
    expect(ctx.canConfirmEnvio).toBe(false);

    const req = new NextRequest('https://fiorix.app/api/mapa-registral/auditar', {
      method: 'POST',
    });
    await expect(requireMapaRegistralEditAccess(req)).rejects.toBeInstanceOf(
      MapaRegistralAccessError,
    );
    await expect(requireMapaRegistralExportAccess(req)).rejects.toBeInstanceOf(
      MapaRegistralAccessError,
    );
    await expect(requireMapaRegistralConfirmAccess(req)).rejects.toBeInstanceOf(
      MapaRegistralAccessError,
    );

    mockRequireAuth.mockResolvedValue({
      id: 'u-master',
      tenantId: 'tenant-1',
      role: 'MASTER',
      name: 'Master',
      email: 'master@test.local',
    });
    const masterCtx = await requireMapaRegistralExportAccess(req);
    expect(masterCtx.canExportJson).toBe(true);
    expect(masterCtx.isReadOnly).toBe(false);

    mockIsSameOriginRequest.mockReturnValue(false);
    await expect(requireMapaRegistralExportAccess(req)).rejects.toBeInstanceOf(
      MapaRegistralAccessError,
    );
  });

  it('bloqueia Declaração de Ausência no mês vigente e quando houver itens não descartados', () => {
    const now = new Date('2026-12-08T15:00:00.000Z');

    // Mês vigente (Dez/2026) -> sempre bloqueada
    const resVigente = avaliarElegibilidadeAusenciaAtos({
      ano: 2026,
      mes: 12,
      itensAtivos: [{ status: 'DESCARTADO' }],
      now,
    });
    expect(resVigente.podeDeclarar).toBe(false);
    expect(resVigente.motivoBloqueio).toContain('mês vigente');

    // Mês encerrado (Nov/2026) com item ainda ativo -> bloqueada
    const resComAtivos = avaliarElegibilidadeAusenciaAtos({
      ano: 2026,
      mes: 11,
      itensAtivos: [{ status: 'DESCARTADO' }, { status: 'COM_PENDENCIA' }],
      now,
    });
    expect(resComAtivos.podeDeclarar).toBe(false);

    // Mês encerrado (Jun/2026) com 100% descartados -> elegível
    const resOk = avaliarElegibilidadeAusenciaAtos({
      ano: 2026,
      mes: 6,
      itensAtivos: [{ status: 'DESCARTADO' }],
      now,
    });
    expect(resOk.podeDeclarar).toBe(true);
    expect(resOk.motivoBloqueio).toBeNull();
  });

  it('sanitiza células Excel contra formula injection e gera workbook consolidado válido', () => {
    expect(sanitizeSpreadsheetCell('=SUM(A1:A5)')).toBe("'=SUM(A1:A5)");
    expect(sanitizeSpreadsheetCell('+1+1')).toBe("'+1+1");
    expect(sanitizeSpreadsheetCell('-100')).toBe("'-100");
    expect(sanitizeSpreadsheetCell('@cmd')).toBe("'@cmd");
    expect(sanitizeSpreadsheetCell(42)).toBe(42);

    const buf = gerarBufferExcelMapaRegistral({
      ano: 2026,
      mes: 3,
      cns: '124594',
      totais: {
        rurais: 8,
        urbanosFederais: 0,
        aptos: 3,
        comPendencias: 5,
        descartados: 1,
        lotesEnviados: 0,
        mesesEmAtraso: 7,
      },
      evolucaoMensal: [],
      exportacoes: [],
      itens: [],
    });
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.byteLength).toBeGreaterThan(100);
  });
});
