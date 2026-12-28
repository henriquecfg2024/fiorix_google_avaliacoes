import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/lib/aprenda-mais/http', () => ({ canUserAccessAprendaMais: vi.fn().mockResolvedValue(false) }));
vi.mock('@/lib/nav-permissions/service', () => ({
  isRouteAllowedForUser: vi.fn().mockResolvedValue(true),
  getAllowedCatalogItemsForUser: vi.fn().mockResolvedValue({ allowedItemIds: [], items: [], enabled: false }),
}));
vi.mock('@/lib/infra-briefing/store', () => ({ loadInfraBriefingDashboard: vi.fn().mockResolvedValue(null) }));
vi.mock('@/lib/agenda/service', () => ({ getAgendaDashboardData: vi.fn().mockResolvedValue({ occurrences: [] }) }));
vi.mock('@/lib/agenda/prisma-store', () => ({ listPrismaNotificationsForUser: vi.fn().mockResolvedValue({ unread: [] }) }));
vi.mock('@/lib/fichas/protocolo-atraso-ativo', () => ({
  queryProtocolosEmAtrasoAtivo: vi.fn().mockResolvedValue({ total: 0, items: [] }),
}));

import { formatMapaRegistralStatus } from '@/lib/minha-mesa/formatters';
import { buildQuickShortcutsForPersona } from '@/lib/minha-mesa/service';
import { ALL_NAV_CATALOG_ITEMS } from '@/lib/nav-permissions/catalog';

describe('formatMapaRegistralStatus', () => {
  it('traduz status técnicos para rótulos legíveis em português', () => {
    expect(formatMapaRegistralStatus('MES_VIGENTE')).toBe('Mês vigente');
    expect(formatMapaRegistralStatus('CONCLUIDO')).toBe('Concluído');
    expect(formatMapaRegistralStatus('VALIDADO_ONR')).toBe('Validado ONR');
    expect(formatMapaRegistralStatus('ENVIADO_PARCIAL')).toBe('Enviado parcial');
    expect(formatMapaRegistralStatus('ENVIO_RETROATIVO')).toBe('Envio retroativo');
    expect(formatMapaRegistralStatus('AUSENCIA_DECLARADA')).toBe('Ausência declarada');
    expect(formatMapaRegistralStatus('ANTERIOR_EXIGENCIA')).toBe('Anterior à exigência');
    expect(formatMapaRegistralStatus('PENDENTE')).toBe('Pendente');
    expect(formatMapaRegistralStatus('EM_ABERTO')).toBe('Pendente');
  });

  it('trata vazio e faz fallback humanizado para valores desconhecidos', () => {
    expect(formatMapaRegistralStatus(null)).toBe('—');
    expect(formatMapaRegistralStatus('   ')).toBe('—');
    expect(formatMapaRegistralStatus('AGUARDANDO_ENVIO_MANUAL')).toBe('Aguardando envio manual');
  });
});

describe('buildQuickShortcutsForPersona — inclusão segura de Gestão Documental', () => {
  it('inclui gestao_documental nos atalhos quando permitido ao usuário', () => {
    const allowed = ALL_NAV_CATALOG_ITEMS.filter((i) =>
      ['qualificacao_registral_mesa', 'gestao_documental', 'prazos'].includes(i.id),
    );
    const shortcuts = buildQuickShortcutsForPersona('ADMIN_MASTER', allowed, 6);
    expect(shortcuts.map((s) => s.id)).toEqual([
      'qualificacao_registral_mesa',
      'gestao_documental',
      'prazos',
    ]);
  });

  it('nunca inclui gestao_documental quando não estiver em allowedItems', () => {
    const allowed = ALL_NAV_CATALOG_ITEMS.filter((i) =>
      ['qualificacao_registral_mesa', 'prazos'].includes(i.id),
    );
    const shortcuts = buildQuickShortcutsForPersona('COLABORADOR', allowed, 6);
    expect(shortcuts.some((s) => s.id === 'gestao_documental')).toBe(false);
    expect(shortcuts.map((s) => s.id)).toEqual(['qualificacao_registral_mesa', 'prazos']);
  });
});
