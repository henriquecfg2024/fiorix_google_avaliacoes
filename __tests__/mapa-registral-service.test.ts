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
  prisma: {
    mapaRegistralExportacao: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
    },
    mapaRegistralCompetencia: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    mapaRegistralItem: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
    mapaRegistralCadastroImovel: {
      upsert: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

import { navigationGroups } from '@/components/fiorix/navigation';
import {
  isCompetenciaRegularizadaStatus,
  resolverStatusCompetencia,
} from '@/lib/mapa-registral/connector-audit';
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
  requireMapaRegistralMasterAccess,
} from '@/lib/mapa-registral/permissions';
import {
  alterarRetificacaoCompetenciaMapaRegistral,
  atualizarItemMapaRegistral,
  avaliarElegibilidadeAusenciaAtos,
  confirmarEnvioExportacaoMapaRegistral,
  excluirExportacaoNaoEnviadaMapaRegistral,
  gerarExportacaoMapaRegistral,
} from '@/lib/mapa-registral/service';
import { prisma } from '@/lib/prisma';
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

  it('marca lotes anteriores como SUBSTITUIDO ao confirmar envio, bloqueia exclusão de enviado e permite exclusão MASTER só de não enviados', async () => {
    const prismaMock = prisma as unknown as {
      mapaRegistralExportacao: {
        findFirst: ReturnType<typeof vi.fn>;
        update: ReturnType<typeof vi.fn>;
        updateMany: ReturnType<typeof vi.fn>;
        delete: ReturnType<typeof vi.fn>;
      };
      mapaRegistralCompetencia: {
        findFirst: ReturnType<typeof vi.fn>;
      };
    };

    const req = new NextRequest('https://fiorix.app/api/mapa-registral/exportacoes/exp-1', {
      method: 'DELETE',
    });

    // Não-MASTER não passa no guard MASTER
    mockRequireAuth.mockResolvedValue({
      id: 'u-admin',
      tenantId: 'tenant-1',
      role: 'ADMIN',
      name: 'Admin',
      email: 'admin@test.local',
    });
    await expect(requireMapaRegistralMasterAccess(req)).rejects.toBeInstanceOf(
      MapaRegistralAccessError,
    );

    const masterCtx = {
      user: {
        id: 'u-master',
        tenantId: 'tenant-1',
        role: 'MASTER' as const,
        name: 'Master',
        email: 'master@test.local',
      },
      canView: true,
      canEdit: true,
      canExportJson: true,
      canConfirmEnvio: true,
      isReadOnly: false,
      isMaster: true,
    };

    // 1. Confirmação de envio oficial marca anteriores pendentes da mesma competência+escopo como SUBSTITUIDO
    const gerado = new Date('2026-12-08T20:41:19.000Z');
    prismaMock.mapaRegistralExportacao.findFirst.mockResolvedValueOnce({
      id: 'exp-new',
      tenantId: 'tenant-1',
      competenciaId: 'comp-1',
      escopo: 'RURAL',
      modoGeracao: 'OFICIAL',
      statusEnvio: 'PENDENTE',
      enviadoEm: null,
      geradoEm: gerado,
      protocoloOnr: null,
      observacaoEnvio: null,
      competencia: { ano: 2026, mes: 3 },
    });
    prismaMock.mapaRegistralExportacao.update.mockResolvedValueOnce({
      id: 'exp-new',
      tenantId: 'tenant-1',
      competenciaId: 'comp-1',
      escopo: 'RURAL',
      modoGeracao: 'OFICIAL',
      versaoSchema: '1.3.0',
      nomeArquivoJson: 'itn003_2026_03_rurais.json',
      qtdImoveis: 4,
      qtdDescartadosNaCompetencia: 3,
      sha256: 'bc88b3c491',
      validadoOnr: true,
      errosOnrCount: 0,
      errosOnrJson: [],
      itensResumoJson: [],
      descartadosResumoJson: [],
      geradoPorNome: 'Master',
      geradoEm: gerado,
      statusEnvio: 'ENVIADO',
      substituidoPorId: null,
      substituidoEm: null,
      enviadoEm: new Date('2026-12-08T20:58:24.000Z'),
      protocoloOnr: '#029c717f',
      observacaoEnvio: null,
      comprovanteEnvioNome: null,
      comprovanteEnvioMime: null,
      confirmadoPorNome: 'Master',
      competencia: { ano: 2026, mes: 3 },
    });
    prismaMock.mapaRegistralExportacao.updateMany.mockResolvedValueOnce({ count: 3 });
    prismaMock.mapaRegistralCompetencia.findFirst.mockResolvedValueOnce(null);

    const conf = await confirmarEnvioExportacaoMapaRegistral({
      ctx: masterCtx,
      exportacaoId: 'exp-new',
      protocoloOnr: '#029c717f',
    });
    expect(conf.ok).toBe(true);
    expect(conf.substituidosCount).toBe(3);
    expect(prismaMock.mapaRegistralExportacao.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'tenant-1',
          competenciaId: 'comp-1',
          escopo: 'RURAL',
          enviadoEm: null,
        }),
        data: expect.objectContaining({
          statusEnvio: 'SUBSTITUIDO',
          substituidoPorId: 'exp-new',
        }),
      }),
    );

    // 2. Bloqueia confirmação em lote já marcado como SUBSTITUIDO
    prismaMock.mapaRegistralExportacao.findFirst.mockResolvedValueOnce({
      id: 'exp-old',
      tenantId: 'tenant-1',
      competenciaId: 'comp-1',
      escopo: 'RURAL',
      modoGeracao: 'OFICIAL',
      statusEnvio: 'SUBSTITUIDO',
      enviadoEm: null,
    });
    const blockedConf = await confirmarEnvioExportacaoMapaRegistral({
      ctx: masterCtx,
      exportacaoId: 'exp-old',
      protocoloOnr: '#999',
    });
    expect(blockedConf.ok).toBe(false);
    expect(blockedConf.statusHttp).toBe(422);

    // 3. Nunca permite excluir lote já ENVIADO, mesmo sendo MASTER
    prismaMock.mapaRegistralExportacao.findFirst.mockResolvedValueOnce({
      id: 'exp-new',
      competenciaId: 'comp-1',
      nomeArquivoJson: 'itn003_2026_03_rurais.json',
      escopo: 'RURAL',
      modoGeracao: 'OFICIAL',
      statusEnvio: 'ENVIADO',
      enviadoEm: new Date('2026-12-08T20:58:24.000Z'),
    });
    const blockedDel = await excluirExportacaoNaoEnviadaMapaRegistral({
      ctx: masterCtx,
      exportacaoId: 'exp-new',
    });
    expect(blockedDel.ok).toBe(false);
    expect(blockedDel.statusHttp).toBe(422);
    expect(prismaMock.mapaRegistralExportacao.delete).not.toHaveBeenCalled();

    // 4. MASTER consegue descartar lote não enviado (Aguardando upload / Rascunho)
    prismaMock.mapaRegistralExportacao.findFirst.mockResolvedValueOnce({
      id: 'exp-draft',
      competenciaId: 'comp-1',
      nomeArquivoJson: 'itn003_2026_03_rurais_RASCUNHO_REVISAO.json',
      escopo: 'RURAL',
      modoGeracao: 'RASCUNHO_REVISAO',
      statusEnvio: 'PENDENTE',
      enviadoEm: null,
    });
    prismaMock.mapaRegistralCompetencia.findFirst.mockResolvedValueOnce(null);
    const okDel = await excluirExportacaoNaoEnviadaMapaRegistral({
      ctx: masterCtx,
      exportacaoId: 'exp-draft',
    });
    expect(okDel.ok).toBe(true);
    expect(okDel.statusHttp).toBe(200);
    expect(prismaMock.mapaRegistralExportacao.delete).toHaveBeenCalledWith({
      where: { id: 'exp-draft' },
    });
  });

  it('resolve status ENVIADO / ENVIO_RETROATIVO vs ENVIADO_PARCIAL por escopo com atos ativos e ignora lotes SUBSTITUIDO', () => {
    const prazoMar = new Date('2026-04-30T00:00:00.000Z');

    // 1) 7 rurais, 0 urbanos, 0 pendências + lote RURAL oficial enviado após prazo (e 3 antigos SUBSTITUIDO) -> ENVIO_RETROATIVO
    const stRetro = resolverStatusCompetencia({
      ano: 2026,
      mes: 3,
      qtdAtivos: 7,
      qtdRurais: 7,
      qtdUrbanosFederais: 0,
      qtdAptos: 7,
      qtdComPendencia: 0,
      prazoLegal: prazoMar,
      ausenciaDeclaradaEm: null,
      exportacoes: [
        {
          escopo: 'RURAL',
          modoGeracao: 'OFICIAL',
          enviadoEm: new Date('2026-12-08T20:58:24.000Z'),
          statusEnvio: 'ENVIADO',
          qtdImoveis: 7,
        },
        {
          escopo: 'RURAL',
          modoGeracao: 'OFICIAL',
          enviadoEm: null,
          statusEnvio: 'SUBSTITUIDO',
          qtdImoveis: 7,
        },
      ],
    });
    expect(stRetro).toBe('ENVIO_RETROATIVO');
    expect(isCompetenciaRegularizadaStatus(stRetro)).toBe(true);

    // 2) Mesmo cenário enviado dentro do prazo legal -> CONCLUIDO ("Enviado")
    const stNoPrazo = resolverStatusCompetencia({
      ano: 2026,
      mes: 3,
      qtdAtivos: 7,
      qtdRurais: 7,
      qtdUrbanosFederais: 0,
      qtdAptos: 7,
      qtdComPendencia: 0,
      prazoLegal: prazoMar,
      ausenciaDeclaradaEm: null,
      exportacoes: [
        {
          escopo: 'RURAL',
          modoGeracao: 'OFICIAL',
          enviadoEm: new Date('2026-04-30T18:00:00.000Z'),
          statusEnvio: 'ENVIADO',
          qtdImoveis: 7,
        },
      ],
    });
    expect(stNoPrazo).toBe('CONCLUIDO');
    expect(isCompetenciaRegularizadaStatus(stNoPrazo)).toBe(true);

    // 3) Ambos os escopos têm atos ativos (rurais=5, urbanos=2), mas apenas RURAL foi enviado -> ENVIADO_PARCIAL
    const stParcialEscopo = resolverStatusCompetencia({
      ano: 2026,
      mes: 4,
      qtdAtivos: 7,
      qtdRurais: 5,
      qtdUrbanosFederais: 2,
      qtdAptos: 7,
      qtdComPendencia: 0,
      prazoLegal: new Date('2026-05-31T00:00:00.000Z'),
      ausenciaDeclaradaEm: null,
      exportacoes: [
        {
          escopo: 'RURAL',
          modoGeracao: 'OFICIAL',
          enviadoEm: new Date('2026-05-15T12:00:00.000Z'),
          statusEnvio: 'ENVIADO',
          qtdImoveis: 5,
        },
      ],
    });
    expect(stParcialEscopo).toBe('ENVIADO_PARCIAL');
    expect(isCompetenciaRegularizadaStatus(stParcialEscopo)).toBe(false);

    // 4) Apenas subconjunto "Somente Aptos" enviado restando itens ativos pendentes -> ENVIADO_PARCIAL
    const stParcialAptos = resolverStatusCompetencia({
      ano: 2026,
      mes: 5,
      qtdAtivos: 7,
      qtdRurais: 7,
      qtdUrbanosFederais: 0,
      qtdAptos: 5,
      qtdComPendencia: 2,
      prazoLegal: new Date('2026-06-30T00:00:00.000Z'),
      ausenciaDeclaradaEm: null,
      exportacoes: [
        {
          escopo: 'RURAL',
          modoGeracao: 'OFICIAL',
          enviadoEm: new Date('2026-06-15T12:00:00.000Z'),
          statusEnvio: 'ENVIADO',
          qtdImoveis: 5,
        },
      ],
    });
    expect(stParcialAptos).toBe('ENVIADO_PARCIAL');
  });

  it('bloqueia geração, edição e reabertura não-MASTER quando competência/escopo já enviado ao ONR e permite reabertura/fechamento MASTER', async () => {
    const prismaMock = prisma as unknown as {
      mapaRegistralCompetencia: {
        findUnique: ReturnType<typeof vi.fn>;
        update: ReturnType<typeof vi.fn>;
      };
      mapaRegistralItem: {
        findFirst: ReturnType<typeof vi.fn>;
      };
    };

    const masterCtx = {
      user: {
        id: 'u-master',
        tenantId: 'tenant-1',
        role: 'MASTER' as const,
        name: 'Master',
        email: 'master@test.local',
      },
      canView: true,
      canEdit: true,
      canExportJson: true,
      canConfirmEnvio: true,
      isReadOnly: false,
      isMaster: true,
    };

    const compFechadaMock = {
      id: 'comp-mar',
      tenantId: 'tenant-1',
      ano: 2026,
      mes: 3,
      cns: '124594',
      status: 'ENVIO_RETROATIVO',
      prazoLegal: new Date('2026-04-30T00:00:00.000Z'),
      ultimaAuditoriaEm: null,
      qtdRurais: 7,
      qtdUrbanosFederais: 0,
      qtdAptos: 7,
      qtdComPendencia: 0,
      qtdDescartados: 14,
      ausenciaDeclaradaEm: null,
      ausenciaDeclaradaPorNome: null,
      ausenciaProtocoloOnr: null,
      ausenciaJustificativa: null,
      retificacaoAbertaEm: null,
      retificacaoAbertaPorUserId: null,
      retificacaoAbertaPorNome: null,
      retificacaoMotivo: null,
      exportacoes: [
        {
          escopo: 'RURAL',
          modoGeracao: 'OFICIAL',
          enviadoEm: new Date('2026-12-08T20:58:24.000Z'),
          statusEnvio: 'ENVIADO',
          qtdImoveis: 7,
          protocoloOnr: '#029c717f',
        },
      ],
    };

    // 1. Bloqueia gerar JSON de escopo já enviado (423)
    prismaMock.mapaRegistralCompetencia.findUnique.mockResolvedValueOnce(compFechadaMock);
    const genBlocked = await gerarExportacaoMapaRegistral({
      ctx: masterCtx,
      ano: 2026,
      mes: 3,
      escopo: 'RURAL',
    });
    expect(genBlocked.ok).toBe(false);
    expect(genBlocked.statusHttp).toBe(423);
    expect(genBlocked.error).toContain('#029c717f');

    // 2. Bloqueia editar item em competência fechada (423)
    prismaMock.mapaRegistralItem.findFirst.mockResolvedValueOnce({
      id: 'item-1',
      natureza: 'RURAL',
      competencia: { ano: 2026, mes: 3, cns: '124594', retificacaoAbertaEm: null },
    });
    prismaMock.mapaRegistralCompetencia.findUnique.mockResolvedValueOnce(compFechadaMock);
    const editBlocked = await atualizarItemMapaRegistral({
      ctx: masterCtx,
      itemId: 'item-1',
      patch: { acao: 'DESCARTAR', motivoDescarte: 'Tentativa indevida em mês fechado' },
    });
    expect(editBlocked.ok).toBe(false);
    expect(editBlocked.statusHttp).toBe(423);

    // 3. Reabertura exige MASTER (403) e motivo >= 10 chars (400)
    const nonMasterRes = await alterarRetificacaoCompetenciaMapaRegistral({
      ctx: { ...masterCtx, isMaster: false },
      ano: 2026,
      mes: 3,
      acao: 'REABRIR',
      motivo: 'Motivo válido suficiente',
    });
    expect(nonMasterRes.statusHttp).toBe(403);

    prismaMock.mapaRegistralCompetencia.findUnique.mockResolvedValueOnce(compFechadaMock);
    const shortMotivoRes = await alterarRetificacaoCompetenciaMapaRegistral({
      ctx: masterCtx,
      ano: 2026,
      mes: 3,
      acao: 'REABRIR',
      motivo: 'curto',
    });
    expect(shortMotivoRes.statusHttp).toBe(400);

    // 4. MASTER reabre e encerra retificação com sucesso
    prismaMock.mapaRegistralCompetencia.findUnique.mockResolvedValueOnce(compFechadaMock);
    prismaMock.mapaRegistralCompetencia.update.mockResolvedValueOnce({
      ...compFechadaMock,
      retificacaoAbertaEm: new Date('2026-12-08T21:30:00.000Z'),
      retificacaoAbertaPorNome: 'Master',
      retificacaoMotivo: 'Retificação solicitada pela Corregedoria',
    });
    const reopenOk = await alterarRetificacaoCompetenciaMapaRegistral({
      ctx: masterCtx,
      ano: 2026,
      mes: 3,
      acao: 'REABRIR',
      motivo: 'Retificação solicitada pela Corregedoria',
    });
    expect(reopenOk.ok).toBe(true);
    expect(reopenOk.competencia?.emRetificacao).toBe(true);
    expect(reopenOk.competencia?.fechada).toBe(false);

    prismaMock.mapaRegistralCompetencia.findUnique.mockResolvedValueOnce(compFechadaMock);
    prismaMock.mapaRegistralCompetencia.update.mockResolvedValueOnce({
      ...compFechadaMock,
      retificacaoAbertaEm: null,
      retificacaoAbertaPorNome: null,
      retificacaoMotivo: null,
    });
    const closeOk = await alterarRetificacaoCompetenciaMapaRegistral({
      ctx: masterCtx,
      ano: 2026,
      mes: 3,
      acao: 'FECHAR',
    });
    expect(closeOk.ok).toBe(true);
    expect(closeOk.competencia?.emRetificacao).toBe(false);
    expect(closeOk.competencia?.fechada).toBe(true);
  });

  it('propaga CAR por mesmo SICAR-SP ou mesmo cod_sncr e jamais altera competência encerrada (03/2026)', async () => {
    const prismaMock = prisma as unknown as {
      mapaRegistralItem: {
        findFirst: ReturnType<typeof vi.fn>;
        findMany: ReturnType<typeof vi.fn>;
        update: ReturnType<typeof vi.fn>;
      };
      mapaRegistralCompetencia: { findUnique: ReturnType<typeof vi.fn> };
      mapaRegistralCadastroImovel: { upsert: ReturnType<typeof vi.fn> };
    };

    const masterCtx = {
      user: {
        id: 'u-master',
        tenantId: 'tenant-1',
        role: 'MASTER',
        name: 'Master',
        email: 'master@test.local',
      },
      canView: true,
      canEdit: true,
      canExportJson: true,
      canConfirmEnvio: true,
      isReadOnly: false,
      isMaster: true,
    };

    const carJacu = 'SP-3550308-C135C799B7F3480EBC471AA5146E9B92';
    prismaMock.mapaRegistralItem.findFirst.mockResolvedValueOnce({
      id: 'item-123039-abr',
      competenciaId: 'comp-2026-04',
      matricula: 123039,
      cnm: '124594.2.0123039-10',
      natureza: 'RURAL',
      sicarEstadualDetectado: null,
      sinalizacaoIptu: false,
      motivoDescarte: null,
      categoriaExclusao: null,
      cnmCalculadoAutomaticamente: true,
      payloadJson: {
        tipo_imovel: 2,
        contexto_rural: 1,
        decisao_jud: false,
        motivo_envio: 1,
        tipo_matricula_transcricao: 1,
        numero_matricula: '123039',
        data_matricula: '10/01/2015',
        cnm: '124594.2.0123039-10',
        cod_sncr: '638.358.011.487-1',
        cib: null,
        car: null,
        tipo_ato: 1,
        numero_ato: '10',
        ato: 5,
        alteracao_imovel: 4,
        data_ato: '15/04/2026',
        dados_imovel: [{ logradouro: 'Av. Jacu Pêssego', cod_ibge_municipio: 3550308, uf: 35 }],
      },
      competencia: { ano: 2026, mes: 4, cns: '124594', retificacaoAbertaEm: null },
    });
    // Competência 04/2026 aberta
    prismaMock.mapaRegistralCompetencia.findUnique.mockResolvedValueOnce({
      id: 'comp-2026-04',
      status: 'EM_ATRASO',
      retificacaoAbertaEm: null,
      exportacoes: [],
    });
    prismaMock.mapaRegistralItem.update.mockResolvedValue({
      id: 'item-123039-abr',
      competenciaId: 'comp-2026-04',
      recordKey: 'rk-123039',
      matricula: 123039,
      cnm: '124594.2.0123039-10',
      cnmCalculadoAutomaticamente: true,
      natureza: 'RURAL',
      atoTipo: 'R.10',
      tipoAto: 1,
      numeroAto: '10',
      dataAto: new Date('2026-04-15'),
      protocoloPrenotacao: null,
      dataProtocoloPrenotacao: null,
      decisaoJud: false,
      sinalizacaoIptu: false,
      sicarEstadualDetectado: null,
      entidadeFederalDetectada: null,
      status: 'APTO',
      motivoDescarte: null,
      categoriaExclusao: null,
      trechoOcr: null,
      payloadJson: { car: carJacu },
      errosValidacaoJson: [],
      qtdErrosOnr: 0,
      carMatchScore: 100,
      carMatchFonte: 'MEMORIA',
      carSuggestionsJson: [],
      geoMetadataJson: null,
      revisadoPorNome: 'Master',
      revisadoEm: new Date(),
    });
    prismaMock.mapaRegistralCadastroImovel.upsert.mockResolvedValue({
      id: 'mem-1',
      matricula: 123039,
      naturezaConfirmada: 'RURAL',
      carFederal: carJacu,
      codIbgeMunicipio: 3550308,
      uf: 35,
      updatedAt: new Date(),
    });
    // Irmão 1: 261602 em 05/2026 (aberta, mesmo cod_sncr) -> deve propagar
    // Irmão 2: 201742 em 03/2026 (ENVIO_RETROATIVO fechada) -> NÃO deve propagar
    prismaMock.mapaRegistralItem.findMany
      .mockResolvedValueOnce([
        {
          id: 'item-261602-mai',
          competenciaId: 'comp-2026-05',
          matricula: 261602,
          cnm: '124594.2.0261602-10',
          natureza: 'RURAL',
          sicarEstadualDetectado: null,
          payloadJson: {
            tipo_imovel: 2,
            contexto_rural: 1,
            decisao_jud: false,
            motivo_envio: 1,
            tipo_matricula_transcricao: 1,
            numero_matricula: '261602',
            cnm: '124594.2.0261602-10',
            cod_sncr: '638.358.011.487-1',
            cib: null,
            car: null,
            tipo_ato: 1,
            numero_ato: '01',
            ato: 1,
            data_ato: '10/05/2026',
            dados_imovel: [{ logradouro: 'Av. Jacu Pêssego', cod_ibge_municipio: 3550308, uf: 35 }],
          },
          competencia: {
            cns: '124594',
            status: 'EM_ATRASO',
            retificacaoAbertaEm: null,
            exportacoes: [],
          },
        },
        {
          id: 'item-201742-mar',
          competenciaId: 'comp-2026-03',
          matricula: 201742,
          cnm: '124594.2.0201742-10',
          natureza: 'RURAL',
          sicarEstadualDetectado: null,
          payloadJson: { cod_sncr: '638.358.011.487-1' },
          competencia: {
            cns: '124594',
            status: 'ENVIO_RETROATIVO',
            retificacaoAbertaEm: null,
            exportacoes: [{ id: 'exp-03' }],
          },
        },
      ])
      .mockResolvedValue([]);

    prismaMock.mapaRegistralCompetencia.findUnique.mockResolvedValue({
      id: 'comp-2026-04',
      ano: 2026,
      mes: 4,
      prazoLegal: new Date('2026-05-15'),
      ausenciaDeclaradaEm: null,
      exportacoes: [],
    });

    const res = await atualizarItemMapaRegistral({
      ctx: masterCtx,
      itemId: 'item-123039-abr',
      patch: {
        acao: 'SALVAR',
        salvarMemoria: true,
        aplicarMesmoSicar: true,
        payloadJson: { car: carJacu },
      },
    });

    expect(res.ok).toBe(true);
    expect(res.loteSicarAtualizados).toBe(1);
    const updateCalls = prismaMock.mapaRegistralItem.update.mock.calls.map(
      (c) => (c[0] as { where: { id: string } }).where.id,
    );
    expect(updateCalls).toContain('item-261602-mai');
    expect(updateCalls).not.toContain('item-201742-mar');
  });
});
