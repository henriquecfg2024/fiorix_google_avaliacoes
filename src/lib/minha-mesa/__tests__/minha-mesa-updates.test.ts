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

import fs from 'node:fs';
import path from 'node:path';
import { formatConnectorVersionTag } from '@/lib/infra-briefing/engine';
import { formatMapaRegistralStatus } from '@/lib/minha-mesa/formatters';
import {
  alinharVersaoConnectorEmHighlights,
  buildQuickShortcutsForPersona,
  consolidarContadoresQualificacaoMinhaMesa,
} from '@/lib/minha-mesa/service';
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

describe('consolidarContadoresQualificacaoMinhaMesa — alinhamento às regras da Mesa', () => {
  it('unifica Exigências (sem Pré-Apto/Bloqueio) e exclui AGUARDANDO_QUALIFICACAO de em conferência', () => {
    const res = consolidarContadoresQualificacaoMinhaMesa({
      vereditosRows: [
        { veredito: 'APTO_PARA_REVISAO', cnt: 68 },
        { veredito: 'EXIGENCIAS_DETECTADAS', cnt: 140 },
        { veredito: 'PENDENTE_CONFERENCIA_VISUAL', cnt: 91 },
        { veredito: 'BLOQUEIO_PRIORIDADE_OU_ONUS', cnt: 62 },
      ],
      dossiesRows: [
        { statusCanonico: 'HOMOLOGADO_PARA_WEBRI', count: 2 },
        { statusCanonico: 'DEVOLVIDO_NOTA', count: 2 },
        { statusCanonico: 'EM_QUALIFICACAO', count: 2 },
        { statusCanonico: 'AGUARDANDO_QUALIFICACAO', count: 4 }, // estornados/devolvidos à fila
      ],
    });

    expect(res.aptosCount).toBe(68);
    expect(res.exigenciasCount).toBe(293); // 140 + 91 + 62
    expect(res.totalPreAnalisados).toBe(361);
    expect(res.dossiesAprovadosCount).toBe(2);
    expect(res.dossiesDevolvidosCount).toBe(2);
    expect(res.dossiesEmAnaliseCount).toBe(2); // exclui os 4 estornados/aguardando
    expect(res.dossiesTotalAtivosCount).toBe(6);

    const uiSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/minha-mesa/MinhaMesaClient.tsx'),
      'utf8',
    );
    expect(uiSrc).not.toContain('Pré-Apto:');
    expect(uiSrc).not.toContain('Bloq.:');
    expect(uiSrc).toContain('Aptos: {snapshot.qualificacao.aptosCount}');
    expect(uiSrc).toContain('Exigências: {snapshot.qualificacao.exigenciasCount}');
    expect(uiSrc).toContain('Conferidos: {snapshot.qualificacao.dossiesAprovadosCount}');
  });
});

describe('formatConnectorVersionTag e alinharVersaoConnectorEmHighlights', () => {
  it('normaliza a tag de versão do Connector com prefixo v único', () => {
    expect(formatConnectorVersionTag('2.6.61')).toBe('v2.6.61');
    expect(formatConnectorVersionTag('v2.6.61')).toBe('v2.6.61');
    expect(formatConnectorVersionTag('V2.6.61')).toBe('v2.6.61');
    expect(formatConnectorVersionTag('  ')).toBeNull();
    expect(formatConnectorVersionTag(null)).toBeNull();
  });

  it('alinha versão antiga no destaque do SRVFILES preservando os demais itens', () => {
    const original = [
      'SRVSQL com PLE saudável em 11.542s e zero pressão de memória.',
      'Pacote de 11 índices IX_Perf_* ativo no WEBRI (54.607 seeks acumulados).',
      'SRVFILES (10.0.0.40) com Connector v2.6.58 estável e discos com folga.',
    ];

    expect(alinharVersaoConnectorEmHighlights(original, 'v2.6.61')).toEqual([
      original[0],
      original[1],
      'SRVFILES (10.0.0.40) com Connector v2.6.61 estável e discos com folga.',
    ]);
    expect(alinharVersaoConnectorEmHighlights(original, '2.6.61')).toEqual([
      original[0],
      original[1],
      'SRVFILES (10.0.0.40) com Connector v2.6.61 estável e discos com folga.',
    ]);
  });

  it('mantém os destaques intactos quando connectorVersion for nulo ou vazio', () => {
    const original = ['SRVFILES (10.0.0.40) com Connector v2.6.58 estável e discos com folga.'];
    expect(alinharVersaoConnectorEmHighlights(original, null)).toEqual(original);
    expect(alinharVersaoConnectorEmHighlights(original, '   ')).toEqual(original);
  });
});
