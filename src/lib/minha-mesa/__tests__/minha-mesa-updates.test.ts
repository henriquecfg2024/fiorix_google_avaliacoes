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
  avaliarVisibilidadeNovosCardsMinhaMesa,
  buildQuickShortcutsForPersona,
  consolidarContadoresQualificacaoMinhaMesa,
} from '@/lib/minha-mesa/service';
import {
  normalizarItensSnapshotFilaConferencia,
  reconciliarDisponiveisConferenciaSnapshot,
} from '@/lib/qualificacao-registral/fila-snapshot-server';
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
  it('exibe somente o total disponível para conferência (sem juízo de valor) e exclui AGUARDANDO_QUALIFICACAO de em conferência', () => {
    const res = consolidarContadoresQualificacaoMinhaMesa({
      disponiveisConferenciaCount: 95,
      dossiesRows: [
        { statusCanonico: 'HOMOLOGADO_PARA_WEBRI', count: 2 },
        { statusCanonico: 'DEVOLVIDO_NOTA', count: 2 },
        { statusCanonico: 'EM_QUALIFICACAO', count: 2 },
        { statusCanonico: 'AGUARDANDO_QUALIFICACAO', count: 4 }, // estornados/devolvidos à fila
      ],
    });

    expect(res.disponiveisConferenciaCount).toBe(95);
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
    expect(uiSrc).not.toContain('Aptos:');
    expect(uiSrc).not.toContain('Exigências:');
    expect(uiSrc).not.toContain('análises IA ativas na fila');
    expect(uiSrc).not.toContain('Mesa de Qualificação');
    expect(uiSrc).toContain('Assistente Registral');
    expect(uiSrc).toContain('snapshot.qualificacao.disponiveisConferenciaCount');
    expect(uiSrc).toContain('disponíveis para conferência');
    expect(uiSrc).toContain('Conferidos: {snapshot.qualificacao.dossiesAprovadosCount}');
  });
});

describe('fila-snapshot-server — normalização e reconciliação da fila aberta', () => {
  it('deduplica itens por recepcaoProcessoId e por protocolo quando id <= 0', () => {
    const itens = normalizarItensSnapshotFilaConferencia([
      { id: 101, numeroProtocoloExterno: '654.835' },
      { id: 101, numeroProtocoloExterno: '654835' },
      { id: 0, protocoloLocal: 654834 },
      { id: 0, numeroProtocoloExterno: '654834' },
      { id: 102, numeroProtocoloExterno: '654833' },
    ]);

    expect(itens).toEqual([
      { recepcaoProcessoId: 101, protocolo: '654835' },
      { recepcaoProcessoId: 0, protocolo: '654834' },
      { recepcaoProcessoId: 102, protocolo: '654833' },
    ]);
  });

  it('subtrai dossiês finalizados pós-snapshot (por id ou protocolo) e saídas do WebRI preservando os abertos', () => {
    const itens = [
      { recepcaoProcessoId: 1, protocolo: '654835' },
      { recepcaoProcessoId: 2, protocolo: '654834' },
      { recepcaoProcessoId: 3, protocolo: '654833' },
      { recepcaoProcessoId: 4, protocolo: '654832' },
    ];

    const restantes = reconciliarDisponiveisConferenciaSnapshot({
      itens,
      dossiesFinalizadosRecepcaoIds: new Set([1]),
      dossiesFinalizadosProtocolos: new Set(['654834']),
      protocolosForaFilaWebri: new Set(['654833']),
    });

    expect(restantes).toBe(1);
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

describe('avaliarVisibilidadeNovosCardsMinhaMesa — RBAC dos novos cards na tela Início', () => {
  it('libera Integrações e Ativação de Acesso para MASTER/ADMIN quando possuem permissão', () => {
    const allowed = new Set(['configuracoes', 'rh_ativacao_acesso']);
    expect(avaliarVisibilidadeNovosCardsMinhaMesa({ role: 'MASTER', allowedIds: allowed })).toEqual({
      canIntegracoes: true,
      canRhAtivacaoAcesso: true,
    });
    expect(avaliarVisibilidadeNovosCardsMinhaMesa({ role: 'admin', allowedIds: allowed })).toEqual({
      canIntegracoes: true,
      canRhAtivacaoAcesso: true,
    });
  });

  it('oculta Integrações se ADMIN não tiver permissão configuracoes', () => {
    expect(
      avaliarVisibilidadeNovosCardsMinhaMesa({
        role: 'ADMIN',
        allowedIds: new Set(['rh_ativacao_acesso']),
      }),
    ).toEqual({
      canIntegracoes: false,
      canRhAtivacaoAcesso: true,
    });
  });

  it('libera Ativação de Acesso para RH com permissão, mas nunca Integrações', () => {
    expect(
      avaliarVisibilidadeNovosCardsMinhaMesa({
        role: 'RH',
        allowedIds: new Set(['configuracoes', 'rh_ativacao_acesso']),
      }),
    ).toEqual({
      canIntegracoes: false,
      canRhAtivacaoAcesso: true,
    });
    expect(
      avaliarVisibilidadeNovosCardsMinhaMesa({
        role: 'RH',
        allowedIds: new Set(['gestao_comunicados']),
      }),
    ).toEqual({
      canIntegracoes: false,
      canRhAtivacaoAcesso: false,
    });
  });

  it('bloqueia ambos os cards para perfis operacionais/visitante mesmo se IDs estiverem presentes', () => {
    const allIds = new Set(['configuracoes', 'rh_ativacao_acesso']);
    for (const role of ['COLABORADOR', 'USER', 'SUBSTITUTO', 'VISITANTE', 'FINANCEIRO']) {
      expect(avaliarVisibilidadeNovosCardsMinhaMesa({ role, allowedIds: allIds })).toEqual({
        canIntegracoes: false,
        canRhAtivacaoAcesso: false,
      });
    }
  });

  it('garante links e rótulos corretos dos novos cards em MinhaMesaClient.tsx', () => {
    const uiSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/components/minha-mesa/MinhaMesaClient.tsx'),
      'utf8',
    );
    expect(uiSrc).toContain('Integrações da Serventia');
    expect(uiSrc).toContain('/sistema/pessoas/ativacao-acesso');
    expect(uiSrc).toContain('/configuracoes/parametros');
    expect(uiSrc).not.toContain('Nº Protocolo...');
    expect(uiSrc).not.toContain('Nº Matrícula...');
    expect(uiSrc).not.toContain('Busca Global');
  });
});
