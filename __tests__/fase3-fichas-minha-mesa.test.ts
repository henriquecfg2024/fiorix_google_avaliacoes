import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    $queryRawUnsafe: vi.fn().mockResolvedValue([]),
    fiorixQualificacaoDossie: { groupBy: vi.fn().mockResolvedValue([]) },
    fiorixQualificacaoModeloNota: { count: vi.fn().mockResolvedValue(0) },
  },
}));
vi.mock('@/lib/aprenda-mais/http', () => ({ canUserAccessAprendaMais: vi.fn().mockResolvedValue(false) }));
vi.mock('@/lib/nav-permissions/service', () => ({
  isRouteAllowedForUser: vi.fn().mockResolvedValue(true),
  getAllowedCatalogItemsForUser: vi.fn().mockResolvedValue({ allowedItemIds: [], items: [], enabled: false }),
}));
vi.mock('@/lib/infra-briefing/store', () => ({ loadInfraBriefingDashboard: vi.fn().mockResolvedValue(null) }));
vi.mock('@/lib/agenda/service', () => ({ getAgendaDashboardData: vi.fn().mockResolvedValue({ occurrences: [] }) }));
vi.mock('@/lib/agenda/prisma-store', () => ({ listPrismaNotificationsForUser: vi.fn().mockResolvedValue({ unread: [] }) }));
vi.mock('@/lib/bi-dashboard', () => ({
  queryBiAtrasadosList: vi.fn().mockResolvedValue({ items: [], pagination: { totalItems: 0 } }),
}));
vi.mock('@/lib/fichas/protocolo-atraso-ativo', () => ({
  queryProtocolosEmAtrasoAtivo: vi.fn().mockResolvedValue({ total: 0, items: [] }),
}));
import {
  construirUrlFichaMatricula,
  construirUrlFichaProtocolo,
} from '@/lib/navigation/entity-links';
import { parseProtocoloNumber, extractLinkedMatriculasFromProtocoloSources } from '@/lib/fichas/protocolo-service';
import { evaluateProtocoloPrazo } from '@/lib/fichas/protocolo-prazo';
import { parseMatriculaNumber } from '@/lib/fichas/matricula-service';
import { evaluateRouteAccessFromAllowedIds } from '@/lib/nav-permissions/evaluator';
import { resolveNavigationBreadcrumb } from '@/lib/navigation/breadcrumbs';
import {
  sortAndSummarizePendencias,
  type UnifiedPendenciaItem,
} from '@/lib/pendencias/service';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildQuickShortcutsForPersona,
  loadMinhaMesaData,
  resolveMinhaMesaPersona,
} from '@/lib/minha-mesa/service';
import { ALL_NAV_CATALOG_ITEMS } from '@/lib/nav-permissions/catalog';
import { buildAutoDeadlineEvents } from '@/lib/agenda/auto-deadlines';

describe('Fase 3 — Fichas de Protocolo e Matrícula', () => {
  it('valida números e constrói URLs canônicas de fichas', () => {
    expect(parseProtocoloNumber('Prot. 644.354')).toBe(644354);
    expect(parseProtocoloNumber('0')).toBeNull();
    expect(parseProtocoloNumber('999999999999')).toBeNull();
    expect(parseProtocoloNumber('abc')).toBeNull();
    expect(parseProtocoloNumber('%3Cnumero%3E')).toBeNull();
    expect(parseProtocoloNumber('<numero>')).toBeNull();
    expect(parseProtocoloNumber('abc123')).toBeNull();

    expect(parseMatriculaNumber('Mat. 247.360')).toBe(247360);
    expect(parseMatriculaNumber('0')).toBeNull();
    expect(parseMatriculaNumber('123456789')).toBeNull();
    expect(parseMatriculaNumber('%3Cnumero%3E')).toBeNull();
    expect(parseMatriculaNumber('<numero>')).toBeNull();

    expect(construirUrlFichaProtocolo('644.354')).toBe('/protocolo/644354');
    expect(construirUrlFichaProtocolo('abc')).toBeNull();
    expect(construirUrlFichaMatricula('Mat. 247360')).toBe('/matricula/247360');
    expect(construirUrlFichaMatricula(null)).toBeNull();
  });

  it('deduplica matrículas LV2 vinculadas a um protocolo', () => {
    const linked = extractLinkedMatriculasFromProtocoloSources({
      impressoes: [
        { numeroLivro: 'Mat. 247360' },
        { numeroLivro: 'Lv3 999' },
        { numeroLivro: '247360' },
      ],
      cartorioVirtual: [{ matriculas: ['161235', '247360'] }],
      reurb: [{ matricula: 50000, derivadas: [50001, 50002] }],
      mapaRegistral: [{ matricula: 12000 }],
    });
    expect(linked).toEqual(['12000', '50000', '161235', '247360']);
  });

  it('aplica RBAC em /protocolo/[n] e /matricula/[n] conforme allowedItemIds', () => {
    expect(
      evaluateRouteAccessFromAllowedIds({
        pathname: '/protocolo/644354',
        role: 'COLABORADOR',
        enabled: true,
        allowedItemIds: ['rastreio'],
      }).allowed
    ).toBe(true);

    expect(
      evaluateRouteAccessFromAllowedIds({
        pathname: '/protocolo/644354',
        role: 'COLABORADOR',
        enabled: true,
        allowedItemIds: ['comunicados'],
      }).allowed
    ).toBe(false);

    expect(
      evaluateRouteAccessFromAllowedIds({
        pathname: '/matricula/247360',
        role: 'USER',
        enabled: true,
        allowedItemIds: ['reurb_central'],
      }).allowed
    ).toBe(true);

    expect(
      evaluateRouteAccessFromAllowedIds({
        pathname: '/matricula/247360',
        role: 'COLABORADOR',
        enabled: true,
        allowedItemIds: ['ferias'],
      }).allowed
    ).toBe(false);
  });

  it('resolve breadcrumbs automáticos para /protocolo/[n] e /matricula/[n]', () => {
    expect(resolveNavigationBreadcrumb('/protocolo/644354')).toMatchObject({
      groupLabel: 'GESTÃO DE PRAZOS',
      itemLabel: 'Protocolo nº 644354',
    });
    expect(resolveNavigationBreadcrumb('/matricula/247360')).toMatchObject({
      groupLabel: 'GESTÃO DOCUMENTAL',
      itemLabel: 'Matrícula nº 247360',
    });
    expect(resolveNavigationBreadcrumb('/pendencias')).toMatchObject({
      groupLabel: 'CONTA',
      itemLabel: 'Central de Pendências',
    });
  });

  it('permite /pendencias como rota self-service mesmo para RH sem MEU ESPAÇO', () => {
    expect(
      evaluateRouteAccessFromAllowedIds({
        pathname: '/pendencias',
        role: 'RH',
        enabled: true,
        allowedItemIds: ['gestao_comunicados', 'rh_ferias', 'rh_holerites'],
      }).allowed
    ).toBe(true);
  });
});

describe('Fase 3 — Central de Pendências e Minha Mesa', () => {
  it('ordena pendências por prioridade, atraso e prazo e soma categorias corretamente', () => {
    const sample: UnifiedPendenciaItem[] = [
      {
        id: '1',
        categoria: 'MENSAGEM',
        prioridade: 'NORMAL',
        titulo: 'Conversa',
        subtitulo: '1 não lida',
        href: '/mensagens',
        dueAt: null,
        isOverdue: false,
        requiresCiencia: false,
      },
      {
        id: '2',
        categoria: 'COMUNICADO',
        prioridade: 'URGENTE',
        titulo: 'Comunicado Urgente',
        subtitulo: 'Prazo hoje',
        href: '/pessoas/comunicados',
        dueAt: '2026-12-20T00:00:00.000Z',
        isOverdue: false,
        requiresCiencia: true,
      },
      {
        id: '3',
        categoria: 'IT',
        prioridade: 'ALTA',
        titulo: 'IT-001',
        subtitulo: 'Ciência pendente',
        href: '/instrucoes-trabalho/1',
        dueAt: '2026-12-10T00:00:00.000Z',
        isOverdue: true,
        requiresCiencia: true,
      },
      {
        id: '4',
        categoria: 'HOLERITE',
        prioridade: 'NORMAL',
        titulo: 'Holerite Dez/2026',
        subtitulo: 'Ciência',
        href: '/pessoas/holerites',
        dueAt: null,
        isOverdue: false,
        requiresCiencia: true,
      },
    ];

    const summary = sortAndSummarizePendencias(sample);
    expect(summary.items.map((i) => i.id)).toEqual(['2', '3', '1', '4']);
    expect(summary.counts).toMatchObject({
      total: 4,
      cienciasTotal: 3,
      comunicados: 1,
      its: 1,
      holerites: 1,
      mensagens: 1,
      urgentes: 1,
    });
  });

  it('resolve persona da Minha Mesa e restringe atalhos aos itens permitidos', () => {
    expect(resolveMinhaMesaPersona('MASTER')).toBe('ADMIN_MASTER');
    expect(resolveMinhaMesaPersona('ADMIN')).toBe('ADMIN_MASTER');
    expect(resolveMinhaMesaPersona('RH')).toBe('RH_FINANCEIRO');
    expect(resolveMinhaMesaPersona('FINANCEIRO')).toBe('RH_FINANCEIRO');
    expect(resolveMinhaMesaPersona('SUBSTITUTO')).toBe('GESTOR');
    expect(resolveMinhaMesaPersona('COLABORADOR')).toBe('COLABORADOR');

    const restricted = ALL_NAV_CATALOG_ITEMS.filter((i) =>
      ['minha_it', 'ferias', 'holerites'].includes(i.id)
    );
    const shortcuts = buildQuickShortcutsForPersona('ADMIN_MASTER', restricted, 6);
    expect(shortcuts.map((s) => s.id).sort()).toEqual(['ferias', 'holerites', 'minha_it']);

    const withQual = ALL_NAV_CATALOG_ITEMS.filter((i) =>
      ['qualificacao_registral_mesa', 'qualificacao_painel_oficial', 'prazos'].includes(i.id)
    );
    const qualShortcuts = buildQuickShortcutsForPersona('ADMIN_MASTER', withQual, 6);
    expect(qualShortcuts.map((s) => s.id)).toEqual([
      'qualificacao_registral_mesa',
      'prazos',
      'qualificacao_painel_oficial',
    ]);
  });

  it('respeita estritamente as permissões RBAC em todos os cards da tela INÍCIO', async () => {
    const allowedClayton = ALL_NAV_CATALOG_ITEMS.filter((i) =>
      ['qualificacao_registral_mesa', 'qualificacao_modelos_nota', 'qualificacao_base_ia'].includes(
        i.id,
      ),
    );
    const snap = await loadMinhaMesaData(
      {
        id: 'u-clayton',
        tenantId: 't1',
        name: 'Clayton Nobre',
        email: 'clayton@7risp.com.br',
        role: 'COLABORADOR',
      } as never,
      allowedClayton,
    );

    expect(snap.qualificacao?.canMesa).toBe(true);
    expect(snap.qualificacao?.canModelos).toBe(true);
    expect(snap.qualificacao?.canBaseIa).toBe(true);
    expect(snap.qualificacao?.canPainelOficial).toBe(false);
    expect(snap.qualificacao?.webriAguardandoPagamentoCount).toBe(0);
    expect(snap.canAgenda).toBe(false);
    expect(snap.rh).toBeNull();
    expect(snap.operacao).toBeNull();
    expect(snap.registral).toBeNull();
    expect(snap.infra).toBeNull();
    expect(snap.google).toBeNull();

    // Mesmo ADMIN sem permissões de RH/Agenda não recebe cards proibidos
    const adminSemRh = await loadMinhaMesaData(
      {
        id: 'u-admin',
        tenantId: 't1',
        name: 'Admin',
        email: 'admin@7risp.com.br',
        role: 'ADMIN',
      } as never,
      [],
    );
    expect(adminSemRh.rh).toBeNull();
    expect(adminSemRh.qualificacao).toBeNull();
    expect(adminSemRh.canAgenda).toBe(false);

    // Trava estática no componente cliente contra vazamento de cards/links
    const clientSource = readFileSync(
      join(process.cwd(), 'src/components/minha-mesa/MinhaMesaClient.tsx'),
      'utf8',
    );
    expect(clientSource).not.toContain('canPainelOficial || snapshot.qualificacao.canMesa');
    expect(clientSource).toContain('const AgendaWidget = snapshot.canAgenda ?');
  });
});

describe('Fase 3 — Agenda como Hub de Prazos Automáticos', () => {
  it('gera eventos read-only com isAutoGenerated e targetHref para as 5 origens', () => {
    const events = buildAutoDeadlineEvents(
      {
        feriasProprias: [
          {
            id: 'f1',
            dataInicioPrevista: new Date('2027-01-10T00:00:00.000Z'),
            dataFimPrevista: new Date('2027-01-29T00:00:00.000Z'),
            dias: 20,
          },
        ],
        feriasEquipe: [],
        comunicados: [
          {
            id: 'c1',
            titulo: 'Aviso Urgente',
            prioridade: 'URGENTE',
            dataExpiracao: new Date('2026-12-22T00:00:00.000Z'),
          },
        ],
        its: [
          {
            id: 'it-1',
            codigo: 'IT-04',
            titulo: 'Qualificação',
            vigencia: new Date('2027-01-15T00:00:00.000Z'),
          },
        ],
        mapaCompetencias: [
          {
            id: 'm1',
            ano: 2026,
            mes: 12,
            prazoLegal: new Date('2027-01-10T00:00:00.000Z'),
            status: 'AGUARDANDO_ENVIO',
            qtdComPendencia: 2,
          },
        ],
        aprendaMaisTemas: [
          {
            id: 'am1',
            slug: 'reforma-tributaria-2027',
            titulo: 'Reforma Tributária',
            impacto: 'ALTO',
            dataEfeito: new Date('2027-01-01T00:00:00.000Z'),
          },
        ],
      },
      {
        user: {
          id: 'u1',
          tenantId: 't1',
          name: 'Henrique',
          email: 'h@7risp.com.br',
          role: 'ADMIN',
          departamento: 'TI',
        } as never,
        roleUpper: 'ADMIN',
      },
      new Date('2026-12-19T12:00:00.000Z')
    );

    expect(events).toHaveLength(5);
    expect(events.every((e) => e.isAutoGenerated === true)).toBe(true);
    expect(events.map((e) => e.autoSource)).toEqual([
      'FERIAS',
      'COMUNICADO',
      'IT',
      'MAPA_REGISTRAL',
      'APRENDA_MAIS',
    ]);
    expect(events.find((e) => e.autoSource === 'MAPA_REGISTRAL')?.targetHref).toBe(
      '/mapa-registral?ano=2026&mes=12'
    );
    expect(events.find((e) => e.autoSource === 'APRENDA_MAIS')?.targetHref).toBe(
      '/aprenda-mais/reforma-tributaria-2027'
    );
    expect(events.find((e) => e.autoSource === 'IT')?.targetHref).toBe(
      '/instrucoes-trabalho/it-1'
    );
  });

  it('não marca protocolos concluídos (REGISTRADO / Setor 11 / FINALIZADO / saída) como atraso ativo', () => {
    // 1. Caso real 640861: REGISTRADO + Setor 11 + dtRetirada + BI histórico 17d
    expect(
      evaluateProtocoloPrazo({
        trajetoria: {
          desfecho: 'REGISTRADO',
          status: 'REGISTRADO',
          ultimoSetorNum: 11,
          dtRetirada: '2026-08-25T00:00:00.000Z',
        },
        metas: null,
        bi: {
          isRegistrado: true,
          isDevolucao: false,
          diasAtraso: 17,
        },
        tarefas: [],
      })
    ).toEqual({
      isConcluido: true,
      motivoConclusao: 'REGISTRADO_SETOR_11',
      emAtrasoAtivo: false,
      atrasoAtivoDias: 0,
      atrasoHistoricoDias: 17,
      badgeLabel: 'Concluído (Setor 11) · Sem atraso',
    });

    // 2. FINALIZADO em metas com atrasoDias histórico 33
    expect(
      evaluateProtocoloPrazo({
        metas: { status: 'FINALIZADO', atrasoDias: 33 },
      })
    ).toEqual({
      isConcluido: true,
      motivoConclusao: 'FINALIZADO',
      emAtrasoAtivo: false,
      atrasoAtivoDias: 0,
      atrasoHistoricoDias: 33,
      badgeLabel: 'Finalizado · Sem atraso',
    });

    // 3. EM ANDAMENTO em metas, mas com saída/retirada ou produtividade em Setor 11
    expect(
      evaluateProtocoloPrazo({
        metas: { status: 'EM ANDAMENTO', atrasoDias: 14 },
        hasProdutividadeSaida: true,
      })
    ).toMatchObject({
      isConcluido: true,
      motivoConclusao: 'SETOR_11',
      emAtrasoAtivo: false,
      atrasoAtivoDias: 0,
      atrasoHistoricoDias: 14,
    });

    // 4. Genuinamente EM ANDAMENTO no Setor 5 com 15d de atraso
    expect(
      evaluateProtocoloPrazo({
        trajetoria: {
          desfecho: 'EM_ANALISE',
          status: 'EM ANDAMENTO',
          ultimoSetorNum: 5,
        },
        metas: { status: 'EM ANDAMENTO', atrasoDias: 15 },
      })
    ).toEqual({
      isConcluido: false,
      motivoConclusao: null,
      emAtrasoAtivo: true,
      atrasoAtivoDias: 15,
      atrasoHistoricoDias: null,
      badgeLabel: '15d de atraso',
    });

    // 5. EM ANDAMENTO no prazo
    expect(
      evaluateProtocoloPrazo({
        metas: { status: 'EM ANDAMENTO', atrasoDias: 0 },
      })
    ).toEqual({
      isConcluido: false,
      motivoConclusao: null,
      emAtrasoAtivo: false,
      atrasoAtivoDias: 0,
      atrasoHistoricoDias: null,
      badgeLabel: 'Sem atraso registrado',
    });
  });
});
