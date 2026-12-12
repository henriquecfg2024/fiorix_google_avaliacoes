import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  type TemaRow = {
    id: string;
    tenantId: string;
    slug: string;
    titulo: string;
    resumo: string;
    categoria: string;
    impacto: string;
    departamentoIds: string[];
    dataEfeito: Date | null;
    status: string;
    versao: number;
    exigeCiencia: boolean;
    ferramentas: string[];
    destaques: string[];
    publicadoEm: Date | null;
    atualizadoEm: Date;
    curador: { id: string; name: string };
    revisadoPor: { name: string } | null;
    publicadoPor: { name: string } | null;
    modulos: Array<{ updatedAt: Date }>;
    normas: Array<{ norma: { ultimaAlteracaoEm: Date | null; updatedAt: Date } }>;
    ciencias: Array<{ versao: number }>;
    agendaVinculos: Array<{
      id: string;
      tenantId: string;
      temaId: string;
      temaVersao: number;
      departamentoNome: string;
      agendaEventId: string | null;
      status: string;
      erro: string | null;
    }>;
  };

  type VinculoRow = {
    id: string;
    tenantId: string;
    temaId: string;
    temaVersao: number;
    departamentoNome: string;
    agendaEventId: string | null;
    status: string;
    erro: string | null;
  };

  type UserRow = {
    id: string;
    tenantId: string;
    email: string;
    role: string;
    departamento: string | null;
  };

  type TemaNormaRow = {
    normaId: string;
    tema: TemaRow;
  };

  const state = {
    temas: [] as TemaRow[],
    vinculos: [] as VinculoRow[],
    users: [] as UserRow[],
    temaNormas: [] as TemaNormaRow[],
    departamentos: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        nome: 'Financeiro',
        sigla: 'FIN',
        cor: '#10b981',
        ativo: true,
        ordem: 1,
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        nome: 'Atendimento',
        sigla: 'ATD',
        cor: '#3b82f6',
        ativo: true,
        ordem: 2,
      },
    ],
  };

  return {
    state,
    requireAuth: vi.fn(),
    recordAuditLog: vi.fn(),
    isNavPermissionsFeatureEnabled: vi.fn(() => true),
    isRouteAllowedForUser: vi.fn(async () => true),
    pushFindMany: vi.fn(async () => []),
  };
});

vi.mock('@/lib/auth-helpers', () => ({
  requireAuth: mocks.requireAuth,
}));

vi.mock('@/lib/audit', () => ({
  recordAuditLog: mocks.recordAuditLog,
}));

vi.mock('@/lib/nav-permissions/service', () => ({
  isNavPermissionsFeatureEnabled: mocks.isNavPermissionsFeatureEnabled,
  isRouteAllowedForUser: mocks.isRouteAllowedForUser,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    $queryRaw: vi.fn(async () => mocks.state.departamentos),
    $queryRawUnsafe: vi.fn(async () => []),
    pushSubscription: { findMany: mocks.pushFindMany },
    user: {
      findMany: vi.fn(async (args?: { where?: { tenantId?: string; role?: { not?: string } } }) => {
        return mocks.state.users.filter((u) => {
          if (args?.where?.tenantId && u.tenantId !== args.where.tenantId) return false;
          if (args?.where?.role?.not && u.role === args.where.role.not) return false;
          return true;
        });
      }),
    },
    aprendaMaisTema: {
      findFirst: vi.fn(
        async (args: { where?: { id?: string; tenantId?: string; status?: string } }) => {
          return (
            mocks.state.temas.find(
              (t) =>
                (!args.where?.id || t.id === args.where.id) &&
                (!args.where?.tenantId || t.tenantId === args.where.tenantId) &&
                (!args.where?.status || t.status === args.where.status)
            ) ?? null
          );
        }
      ),
      findMany: vi.fn(
        async (args?: {
          where?: { tenantId?: string; status?: string | { in?: string[] } };
        }) => {
          return mocks.state.temas.filter((t) => {
            if (args?.where?.tenantId && t.tenantId !== args.where.tenantId) return false;
            const st = args?.where?.status;
            if (typeof st === 'string' && t.status !== st) return false;
            if (st && typeof st === 'object' && Array.isArray(st.in) && !st.in.includes(t.status)) {
              return false;
            }
            return true;
          });
        }
      ),
    },
    aprendaMaisAgendaVinculo: {
      findMany: vi.fn(
        async (args?: {
          where?: {
            tenantId?: string;
            temaId?: string;
            temaVersao?: number | { lt?: number };
            status?: string;
            agendaEventId?: { not: null };
          };
        }) => {
          return mocks.state.vinculos.filter((v) => {
            const w = args?.where;
            if (!w) return true;
            if (w.tenantId && v.tenantId !== w.tenantId) return false;
            if (w.temaId && v.temaId !== w.temaId) return false;
            if (typeof w.temaVersao === 'number' && v.temaVersao !== w.temaVersao) return false;
            if (
              typeof w.temaVersao === 'object' &&
              w.temaVersao?.lt !== undefined &&
              !(v.temaVersao < w.temaVersao.lt)
            ) {
              return false;
            }
            if (w.status && v.status !== w.status) return false;
            if (w.agendaEventId?.not === null && !v.agendaEventId) return false;
            return true;
          });
        }
      ),
      findUnique: vi.fn(
        async (args: {
          where: {
            temaId_temaVersao_departamentoNome: {
              temaId: string;
              temaVersao: number;
              departamentoNome: string;
            };
          };
        }) => {
          const k = args.where.temaId_temaVersao_departamentoNome;
          return (
            mocks.state.vinculos.find(
              (v) =>
                v.temaId === k.temaId &&
                v.temaVersao === k.temaVersao &&
                v.departamentoNome === k.departamentoNome
            ) ?? null
          );
        }
      ),
      upsert: vi.fn(
        async (args: {
          where: {
            temaId_temaVersao_departamentoNome: {
              temaId: string;
              temaVersao: number;
              departamentoNome: string;
            };
          };
          update: { agendaEventId?: string | null; status: string; erro?: string | null };
          create: {
            tenantId: string;
            temaId: string;
            temaVersao: number;
            departamentoNome: string;
            agendaEventId?: string | null;
            status: string;
            erro?: string | null;
          };
        }) => {
          const k = args.where.temaId_temaVersao_departamentoNome;
          const existing = mocks.state.vinculos.find(
            (v) =>
              v.temaId === k.temaId &&
              v.temaVersao === k.temaVersao &&
              v.departamentoNome === k.departamentoNome
          );
          if (existing) {
            existing.status = args.update.status;
            existing.erro = args.update.erro ?? null;
            if (args.update.agendaEventId !== undefined) {
              existing.agendaEventId = args.update.agendaEventId;
            }
            return existing;
          }
          const created = {
            id: `vinc-${mocks.state.vinculos.length + 1}`,
            tenantId: args.create.tenantId,
            temaId: args.create.temaId,
            temaVersao: args.create.temaVersao,
            departamentoNome: args.create.departamentoNome,
            agendaEventId: args.create.agendaEventId ?? null,
            status: args.create.status,
            erro: args.create.erro ?? null,
          };
          mocks.state.vinculos.push(created);
          return created;
        }
      ),
      update: vi.fn(async (args: { where: { id: string }; data: { status: string } }) => {
        const existing = mocks.state.vinculos.find((v) => v.id === args.where.id);
        if (!existing) throw new Error('Vinculo nao encontrado');
        existing.status = args.data.status;
        return existing;
      }),
    },
    aprendaMaisTemaNorma: {
      findMany: vi.fn(async (args?: { where?: { normaId?: string } }) => {
        return mocks.state.temaNormas
          .filter((l) => !args?.where?.normaId || l.normaId === args.where.normaId)
          .filter((l) => l.tema.status === 'PUBLICADO')
          .map((l) => ({
            ...l,
            tema: {
              ...l.tema,
              agendaVinculos: mocks.state.vinculos.filter(
                (v) => v.temaId === l.tema.id && v.status === 'ATIVO' && v.agendaEventId !== null
              ),
            },
          }));
      }),
    },
    aprendaMaisCiencia: {
      count: vi.fn(async () => 0),
    },
  },
}));

import { GET as getAgendaResumo } from '@/app/api/aprenda-mais/agenda-resumo/route';
import { processDueAgendaNotificationJobs, syncNotificationJobsForEvent } from '@/lib/agenda/notification-worker';
import { ensureTenantSandboxData, resetAgendaSandboxForTests } from '@/lib/agenda/sandbox-store';
import {
  createAgendaEvent,
  getAgendaDashboardData,
} from '@/lib/agenda/service';
import { localDateTimeToUtc } from '@/lib/agenda/timezone';
import {
  buildAgendaContextFromUser,
  buildPlainAgendaDescription,
  computeAgendaPriorityForTema,
  syncCienciaConfirmedToAgenda,
  syncNormaValidatedToAgenda,
  syncTemaArchivedToAgenda,
  syncTemaPublishedToAgenda,
} from '@/lib/aprenda-mais/agenda-link';

const TENANT = 'tenant-7ri';
const DEPT_FIN = '11111111-1111-4111-8111-111111111111';
const DEPT_ATD = '22222222-2222-4222-8222-222222222222';

function makeAdminUser() {
  return {
    id: 'u-admin',
    tenantId: TENANT,
    role: 'ADMIN',
    name: 'Admin Revisor',
    email: 'admin@7risp.com.br',
    departamento: 'TI',
  };
}

describe('Aprenda Mais ↔ Agenda Inteligente (SPEC §8B.8)', () => {
  const prevEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetAgendaSandboxForTests();
    process.env.FEATURE_AGENDA_INTELIGENTE_V1_ENABLED = 'true';
    process.env.FEATURE_APRENDA_MAIS_ENABLED = 'true';
    process.env.FEATURE_AGENDA_APRENDA_MAIS_LINK_ENABLED = 'true';
    process.env.FIORIX_AGENDA_SANDBOX_MODE = 'true';

    mocks.state.temas = [];
    mocks.state.vinculos = [];
    mocks.state.temaNormas = [];
    mocks.state.users = [
      { id: 'u-fin-1', tenantId: TENANT, email: 'fin1@7ri.com.br', role: 'FINANCEIRO', departamento: 'Financeiro' },
      { id: 'u-fin-2', tenantId: TENANT, email: 'fin2@7ri.com.br', role: 'FINANCEIRO', departamento: 'Financeiro' },
      { id: 'u-atd-1', tenantId: TENANT, email: 'atd1@7ri.com.br', role: 'COLABORADOR', departamento: 'Atendimento' },
      { id: 'u-vis-1', tenantId: TENANT, email: 'vis@7ri.com.br', role: 'VISITANTE', departamento: 'Financeiro' },
    ];
  });

  afterEach(() => {
    process.env = { ...prevEnv };
  });

  it('1. Publicação para 2 departamentos gera 2 eventos SETORIAL e TODOS gera 1 INSTITUCIONAL sem participantes', async () => {
    const admin = makeAdminUser();
    const ctx = buildAgendaContextFromUser(admin);
    const now = localDateTimeToUtc('2026-12-01', '09:00');

    mocks.state.temas.push(
      {
        id: 'tema-2depts',
        tenantId: TENANT,
        slug: 'tema-dois-depts',
        titulo: 'Nova Rotina Contábil e Atendimento',
        resumo: 'Resumo direto',
        categoria: 'FISCAL',
        impacto: 'MEDIO',
        departamentoIds: [DEPT_FIN, DEPT_ATD],
        dataEfeito: new Date('2026-12-20T00:00:00.000Z'),
        status: 'PUBLICADO',
        versao: 1,
        exigeCiencia: true,
        ferramentas: [],
        destaques: ['Item A', 'Item B'],
        publicadoEm: now,
        atualizadoEm: now,
        curador: { id: 'u-cur', name: 'Curador' },
        revisadoPor: { name: 'Revisor' },
        publicadoPor: { name: 'Admin' },
        modulos: [],
        normas: [],
        ciencias: [],
        agendaVinculos: [],
      },
      {
        id: 'tema-todos',
        tenantId: TENANT,
        slug: 'tema-todos',
        titulo: 'LGPD Geral 7º RI',
        resumo: 'Vale para todos',
        categoria: 'LGPD_SEGURANCA',
        impacto: 'BAIXO',
        departamentoIds: [],
        dataEfeito: new Date('2026-12-25T00:00:00.000Z'),
        status: 'PUBLICADO',
        versao: 1,
        exigeCiencia: false,
        ferramentas: [],
        destaques: [],
        publicadoEm: now,
        atualizadoEm: now,
        curador: { id: 'u-cur', name: 'Curador' },
        revisadoPor: { name: 'Revisor' },
        publicadoPor: { name: 'Admin' },
        modulos: [],
        normas: [],
        ciencias: [],
        agendaVinculos: [],
      }
    );

    const res1 = await syncTemaPublishedToAgenda({ ctx, temaId: 'tema-2depts', now });
    expect(res1.linkedCount).toBe(2);
    expect(res1.failedCount).toBe(0);

    const store = ensureTenantSandboxData({ tenantId: TENANT });
    const setorialEvents = store.events.filter((e) => e.visibility === 'SETORIAL');
    expect(setorialEvents).toHaveLength(2);
    expect(
      setorialEvents.every((e) =>
        e.participants.every(
          (p) => p.userId === admin.id && !p.userId.startsWith('u-fin') && !p.userId.startsWith('u-atd')
        )
      )
    ).toBe(true);

    const res2 = await syncTemaPublishedToAgenda({ ctx, temaId: 'tema-todos', now });
    expect(res2.linkedCount).toBe(1);
    const instEvents = store.events.filter((e) => e.visibility === 'INSTITUCIONAL');
    expect(instEvents).toHaveLength(1);
    expect(
      instEvents[0]?.participants.every((p) => p.userId === admin.id)
    ).toBe(true);
    expect(mocks.state.vinculos.every((v) => v.status === 'ATIVO')).toBe(true);
  });

  it('2. Reenvio/re-execução é idempotente e não duplica eventos nem jobs imediatos', async () => {
    const admin = makeAdminUser();
    const ctx = buildAgendaContextFromUser(admin);
    const now = localDateTimeToUtc('2026-12-01', '09:00');

    mocks.state.temas.push({
      id: 'tema-idem',
      tenantId: TENANT,
      slug: 'tema-idempotente',
      titulo: 'Reforma Tributária 2027',
      resumo: 'Adaptação NFS-e',
      categoria: 'FISCAL',
      impacto: 'ALTO',
      departamentoIds: [DEPT_FIN],
      dataEfeito: new Date('2027-01-01T00:00:00.000Z'),
      status: 'PUBLICADO',
      versao: 1,
      exigeCiencia: true,
      ferramentas: [],
      destaques: ['Sem split em jan/2027'],
      publicadoEm: now,
      atualizadoEm: now,
      curador: { id: 'u-cur', name: 'Curador' },
      revisadoPor: null,
      publicadoPor: null,
      modulos: [],
      normas: [],
      ciencias: [],
      agendaVinculos: [],
    });

    await syncTemaPublishedToAgenda({ ctx, temaId: 'tema-idem', now });
    const store = ensureTenantSandboxData({ tenantId: TENANT });
    const eventsAfterFirst = store.events.length;
    const jobsAfterFirst = store.jobs.length;

    await syncTemaPublishedToAgenda({ ctx, temaId: 'tema-idem', now });
    expect(store.events.length).toBe(eventsAfterFirst);
    expect(store.jobs.length).toBe(jobsAfterFirst);
  });

  it('3. Evento SETORIAL não aparece na agenda de outro departamento nem recebe job; detecta divergência de acento', async () => {
    const admin = makeAdminUser();
    const ctx = buildAgendaContextFromUser(admin);
    const now = localDateTimeToUtc('2026-12-01', '09:00');

    mocks.state.departamentos.push({
      id: '33333333-3333-4333-8333-333333333333',
      nome: 'Registro Imobiliário',
      sigla: 'REG',
      cor: '#6366f1',
      ativo: true,
      ordem: 3,
    });
    mocks.state.users.push({
      id: 'u-acento',
      tenantId: TENANT,
      email: 'acento@7ri.com.br',
      role: 'COLABORADOR',
      departamento: 'Registro Imobiliario', // sem acento intencional
    });

    mocks.state.temas.push({
      id: 'tema-fin',
      tenantId: TENANT,
      slug: 'tema-so-fin',
      titulo: 'Tema Exclusivo Financeiro',
      resumo: 'Interno',
      categoria: 'FISCAL',
      impacto: 'ALTO',
      departamentoIds: [DEPT_FIN, '33333333-3333-4333-8333-333333333333'],
      dataEfeito: new Date('2026-12-10T00:00:00.000Z'),
      status: 'PUBLICADO',
      versao: 1,
      exigeCiencia: true,
      ferramentas: [],
      destaques: [],
      publicadoEm: now,
      atualizadoEm: now,
      curador: { id: 'u-cur', name: 'Curador' },
      revisadoPor: null,
      publicadoPor: null,
      modulos: [],
      normas: [],
      ciencias: [],
      agendaVinculos: [],
    });

    const syncRes = await syncTemaPublishedToAgenda({ ctx, temaId: 'tema-fin', now });
    expect(syncRes.accentMismatchUsers).toHaveLength(1);
    expect(syncRes.accentMismatchUsers[0]?.userId).toBe('u-acento');

    const store = ensureTenantSandboxData({ tenantId: TENANT });
    expect(store.jobs.some((j) => j.recipientUserId === 'u-atd-1')).toBe(false);
    expect(store.jobs.some((j) => j.recipientUserId === 'u-vis-1')).toBe(false);
    expect(store.jobs.some((j) => j.recipientUserId === 'u-fin-1')).toBe(true);

    const atdCtx = buildAgendaContextFromUser({
      id: 'u-atd-1',
      tenantId: TENANT,
      role: 'COLABORADOR',
      name: 'Atendente',
      email: 'atd1@7ri.com.br',
      departamento: 'Atendimento',
    });
    const atdView = await getAgendaDashboardData(
      atdCtx,
      { windowStartDate: '2026-12-01', windowEndDate: '2026-12-31' },
      now
    );
    expect(atdView.occurrences.some((o) => o.title.includes('Tema Exclusivo Financeiro'))).toBe(false);

    const finCtx = buildAgendaContextFromUser({
      id: 'u-fin-1',
      tenantId: TENANT,
      role: 'FINANCEIRO',
      name: 'Financeiro',
      email: 'fin1@7ri.com.br',
      departamento: 'Financeiro',
    });
    const finView = await getAgendaDashboardData(
      finCtx,
      { windowStartDate: '2026-12-01', windowEndDate: '2026-12-31' },
      now
    );
    expect(finView.occurrences.some((o) => o.title.includes('Tema Exclusivo Financeiro'))).toBe(true);
  });

  it('4. Mapeia prioridades BAIXO->BAIXA, MEDIO->NORMAL, ALTO>7d->ALTA e ALTO<=7d->CRITICA', () => {
    const now = localDateTimeToUtc('2026-12-01', '09:00');
    expect(computeAgendaPriorityForTema('BAIXO', '2026-12-03', now)).toBe('BAIXA');
    expect(computeAgendaPriorityForTema('MEDIO', '2026-12-03', now)).toBe('NORMAL');
    expect(computeAgendaPriorityForTema('ALTO', '2026-12-20', now)).toBe('ALTA');
    expect(computeAgendaPriorityForTema('ALTO', '2026-12-08', now)).toBe('CRITICA');
    expect(computeAgendaPriorityForTema('ALTO', '2026-12-01', now)).toBe('CRITICA');
  });

  it('5 & 6. Vigência distante (120 dias) gera POPUP imediato, zero EMAIL/PUSH, e rematerializa lembretes no horizonte', async () => {
    const admin = makeAdminUser();
    const ctx = buildAgendaContextFromUser(admin);
    const now = localDateTimeToUtc('2026-09-01', '09:00'); // 121 dias antes de 2026-12-31

    mocks.state.temas.push({
      id: 'tema-distante',
      tenantId: TENANT,
      slug: 'tema-distante',
      titulo: 'Mudança em 120 dias',
      resumo: 'Planejamento longo',
      categoria: 'FISCAL',
      impacto: 'ALTO',
      departamentoIds: [DEPT_FIN],
      dataEfeito: new Date('2026-12-31T00:00:00.000Z'),
      status: 'PUBLICADO',
      versao: 1,
      exigeCiencia: true,
      ferramentas: [],
      destaques: [],
      publicadoEm: now,
      atualizadoEm: now,
      curador: { id: 'u-cur', name: 'Curador' },
      revisadoPor: null,
      publicadoPor: null,
      modulos: [],
      normas: [],
      ciencias: [],
      agendaVinculos: [],
    });

    await syncTemaPublishedToAgenda({ ctx, temaId: 'tema-distante', now });
    const store = ensureTenantSandboxData({ tenantId: TENANT });

    // Aviso imediato criado na hora
    const immediateJobs = store.jobs.filter((j) => j.idempotencyKey.includes('::IMMEDIATE::'));
    expect(immediateJobs.length).toBe(2); // u-fin-1 e u-fin-2
    expect(store.emailOutbox).toHaveLength(0);
    expect(store.jobs.every((j) => j.channel === 'POPUP')).toBe(true);

    // Avança para 10 dias antes da vigência (dentro do horizonte de 95d)
    const futureWorkerNow = localDateTimeToUtc('2026-12-21', '09:00');
    await processDueAgendaNotificationJobs({ tenantId: TENANT, now: futureWorkerNow });

    const scheduled7dOr1d = store.jobs.filter(
      (j) => !j.idempotencyKey.includes('::IMMEDIATE::') && j.channel === 'POPUP'
    );
    expect(scheduled7dOr1d.length).toBeGreaterThanOrEqual(4); // 2 usuarios x (7d + 1d)
  });

  it('7. Confirmar ciência marca READ e desativa lembretes somente daquele usuário', async () => {
    const admin = makeAdminUser();
    const ctx = buildAgendaContextFromUser(admin);
    const now = localDateTimeToUtc('2026-12-01', '09:00');

    mocks.state.temas.push({
      id: 'tema-ciencia',
      tenantId: TENANT,
      slug: 'tema-ciencia',
      titulo: 'Manual Financeiro',
      resumo: 'Leia com atenção',
      categoria: 'FISCAL',
      impacto: 'ALTO',
      departamentoIds: [DEPT_FIN],
      dataEfeito: new Date('2026-12-20T00:00:00.000Z'),
      status: 'PUBLICADO',
      versao: 1,
      exigeCiencia: true,
      ferramentas: [],
      destaques: [],
      publicadoEm: now,
      atualizadoEm: now,
      curador: { id: 'u-cur', name: 'Curador' },
      revisadoPor: null,
      publicadoPor: null,
      modulos: [],
      normas: [],
      ciencias: [],
      agendaVinculos: [],
    });

    await syncTemaPublishedToAgenda({ ctx, temaId: 'tema-ciencia', now });

    const cRes = await syncCienciaConfirmedToAgenda({
      tenantId: TENANT,
      temaId: 'tema-ciencia',
      temaVersao: 1,
      userId: 'u-fin-1',
      now,
    });
    expect(cRes.jobsMarkedRead).toBeGreaterThan(0);

    const store = ensureTenantSandboxData({ tenantId: TENANT });
    const u1Jobs = store.jobs.filter((j) => j.recipientUserId === 'u-fin-1');
    const u2Jobs = store.jobs.filter((j) => j.recipientUserId === 'u-fin-2');
    expect(u1Jobs.every((j) => j.status === 'LIDO')).toBe(true);
    expect(
      u2Jobs.some((j) => j.status === 'PENDENTE' || j.status === 'DISPONIVEL')
    ).toBe(true);

    const ev = store.events[0]!;
    const u1Rem = ev.reminders.filter((r) => r.userId === 'u-fin-1');
    const u2Rem = ev.reminders.filter((r) => r.userId === 'u-fin-2');
    expect(u1Rem.every((r) => !r.isActive)).toBe(true);
    expect(u2Rem.every((r) => r.isActive)).toBe(true);
  });

  it('8. Nova versão torna v1 OBSOLETO/cancelada e arquivar cancela eventos ATIVO', async () => {
    const admin = makeAdminUser();
    const ctx = buildAgendaContextFromUser(admin);
    const now = localDateTimeToUtc('2026-12-01', '09:00');

    const tema = {
      id: 'tema-v',
      tenantId: TENANT,
      slug: 'tema-versionado',
      titulo: 'Regra de Custas',
      resumo: 'Versão 1',
      categoria: 'NORMATIVO_CNJ_CGJ',
      impacto: 'MEDIO',
      departamentoIds: [DEPT_FIN],
      dataEfeito: new Date('2026-12-20T00:00:00.000Z'),
      status: 'PUBLICADO',
      versao: 1,
      exigeCiencia: true,
      ferramentas: [],
      destaques: [],
      publicadoEm: now,
      atualizadoEm: now,
      curador: { id: 'u-cur', name: 'Curador' },
      revisadoPor: null,
      publicadoPor: null,
      modulos: [],
      normas: [],
      ciencias: [],
      agendaVinculos: [],
    };
    mocks.state.temas.push(tema);
    await syncTemaPublishedToAgenda({ ctx, temaId: 'tema-v', now });

    // Avança para v2
    tema.versao = 2;
    await syncTemaPublishedToAgenda({ ctx, temaId: 'tema-v', now });

    const v1Link = mocks.state.vinculos.find((v) => v.temaId === 'tema-v' && v.temaVersao === 1);
    const v2Link = mocks.state.vinculos.find((v) => v.temaId === 'tema-v' && v.temaVersao === 2);
    expect(v1Link?.status).toBe('OBSOLETO');
    expect(v2Link?.status).toBe('ATIVO');

    const store = ensureTenantSandboxData({ tenantId: TENANT });
    const ev1 = store.events.find((e) => e.id === v1Link?.agendaEventId);
    expect(ev1?.title).toContain('(substituída pela v2)');
    expect(ev1?.status).toBe('CANCELADO');

    // Arquiva tema
    const archRes = await syncTemaArchivedToAgenda({ ctx, temaId: 'tema-v', now });
    expect(archRes.cancelledCount).toBe(1);
    expect(v2Link?.status).toBe('OBSOLETO');
    const ev2 = store.events.find((e) => e.id === v2Link?.agendaEventId);
    expect(ev2?.status).toBe('CANCELADO');
  });

  it('9. Falha na agenda não impede retorno seguro e grava FALHA + auditoria para reenvio', async () => {
    const colaboradorCtx = buildAgendaContextFromUser({
      id: 'u-col',
      tenantId: TENANT,
      role: 'COLABORADOR', // sem permissao SETORIAL na agenda -> gera erro controlado no target
      name: 'Colab',
      email: 'col@7ri.com.br',
      departamento: 'Financeiro',
    });
    // Concede canCreateInstitucional false & canAssignOrCreateSetorial false via buildAgendaContextFromUser
    const now = localDateTimeToUtc('2026-12-01', '09:00');
    mocks.state.temas.push({
      id: 'tema-falha',
      tenantId: TENANT,
      slug: 'tema-falha',
      titulo: 'Teste Falha Agenda',
      resumo: 'Não bloqueia',
      categoria: 'FISCAL',
      impacto: 'MEDIO',
      departamentoIds: [DEPT_FIN],
      dataEfeito: new Date('2026-12-20T00:00:00.000Z'),
      status: 'PUBLICADO',
      versao: 1,
      exigeCiencia: true,
      ferramentas: [],
      destaques: [],
      publicadoEm: now,
      atualizadoEm: now,
      curador: { id: 'u-cur', name: 'Curador' },
      revisadoPor: null,
      publicadoPor: null,
      modulos: [],
      normas: [],
      ciencias: [],
      agendaVinculos: [],
    });

    const res = await syncTemaPublishedToAgenda({
      ctx: colaboradorCtx,
      temaId: 'tema-falha',
      now,
    });
    expect(res.skipped).toBe(false);
    expect(res.failedCount).toBe(1);
    expect(mocks.state.vinculos[0]?.status).toBe('FALHA');
    expect(mocks.state.vinculos[0]?.erro).toBeTruthy();
    expect(mocks.recordAuditLog).toHaveBeenCalledTimes(1);
  });

  it('10. Com a flag desligada, nada é criado na agenda', async () => {
    process.env.FEATURE_AGENDA_APRENDA_MAIS_LINK_ENABLED = 'false';
    const ctx = buildAgendaContextFromUser(makeAdminUser());
    const now = localDateTimeToUtc('2026-12-01', '09:00');
    mocks.state.temas.push({
      id: 'tema-off',
      tenantId: TENANT,
      slug: 'tema-off',
      titulo: 'Flag Off',
      resumo: 'Nada na agenda',
      categoria: 'FISCAL',
      impacto: 'BAIXO',
      departamentoIds: [DEPT_FIN],
      dataEfeito: new Date('2026-12-20T00:00:00.000Z'),
      status: 'PUBLICADO',
      versao: 1,
      exigeCiencia: false,
      ferramentas: [],
      destaques: [],
      publicadoEm: now,
      atualizadoEm: now,
      curador: { id: 'u-cur', name: 'Curador' },
      revisadoPor: null,
      publicadoPor: null,
      modulos: [],
      normas: [],
      ciencias: [],
      agendaVinculos: [],
    });

    const res = await syncTemaPublishedToAgenda({ ctx, temaId: 'tema-off', now });
    expect(res.skipped).toBe(true);
    expect(res.linkedCount).toBe(0);
    const store = ensureTenantSandboxData({ tenantId: TENANT });
    expect(store.events).toHaveLength(0);
  });

  it('11. description remove HTML e inclui apenas link relativo /aprenda-mais/<slug>', () => {
    const desc = buildPlainAgendaDescription({
      slug: 'reforma-tributaria-2027',
      resumo: '<p>Texto com <strong>HTML</strong> <script>alert(1)</script></p>',
      destaques: ['<b>Sem split</b> em jan/2027'],
      departamentoNomes: ['Financeiro'],
    });
    expect(desc).not.toMatch(/<[^>]+>/);
    expect(desc).not.toMatch(/https?:\/\//i);
    expect(desc).toContain('/aprenda-mais/reforma-tributaria-2027');
  });

  it('12. GET /api/aprenda-mais/agenda-resumo exige sessão (401) e filtra pelo departamento do usuário', async () => {
    mocks.requireAuth.mockRejectedValueOnce(new Error('Não autorizado: sem sessão'));
    const r401 = await getAgendaResumo(
      new NextRequest('http://localhost/api/aprenda-mais/agenda-resumo')
    );
    expect(r401.status).toBe(401);

    const now = new Date('2026-12-01T10:00:00.000Z');
    mocks.state.temas.push({
      id: 'tema-api-fin',
      tenantId: TENANT,
      slug: 'reforma-fin',
      titulo: 'Tema Só Financeiro',
      resumo: 'Resumo',
      categoria: 'FISCAL',
      impacto: 'ALTO',
      departamentoIds: [DEPT_FIN],
      dataEfeito: new Date('2027-01-01T00:00:00.000Z'),
      status: 'PUBLICADO',
      versao: 1,
      exigeCiencia: true,
      ferramentas: [],
      destaques: [],
      publicadoEm: now,
      atualizadoEm: now,
      curador: { id: 'u-cur', name: 'Curador' },
      revisadoPor: { name: 'Revisor' },
      publicadoPor: { name: 'Admin' },
      modulos: [],
      normas: [],
      ciencias: [],
      agendaVinculos: [],
    });

    // Usuário de Atendimento não vê tema do Financeiro
    mocks.requireAuth.mockResolvedValueOnce({
      id: 'u-atd-1',
      tenantId: TENANT,
      role: 'COLABORADOR',
      departamento: 'Atendimento',
      email: 'atd1@7ri.com.br',
      name: 'Atd 1',
    });
    const resAtd = await getAgendaResumo(
      new NextRequest('http://localhost/api/aprenda-mais/agenda-resumo')
    );
    expect(resAtd.status).toBe(200);
    const jsonAtd = await resAtd.json();
    expect(jsonAtd.enabled).toBe(true);
    expect(jsonAtd.pendingCount).toBe(0);
    expect(jsonAtd.items).toHaveLength(0);

    // Usuário do Financeiro vê tema pendente
    mocks.requireAuth.mockResolvedValueOnce({
      id: 'u-fin-1',
      tenantId: TENANT,
      role: 'FINANCEIRO',
      departamento: 'Financeiro',
      email: 'fin1@7ri.com.br',
      name: 'Fin 1',
    });
    const resFin = await getAgendaResumo(
      new NextRequest('http://localhost/api/aprenda-mais/agenda-resumo')
    );
    expect(resFin.status).toBe(200);
    const jsonFin = await resFin.json();
    expect(jsonFin.pendingCount).toBe(1);
    expect(jsonFin.items[0]?.slug).toBe('reforma-fin');
  });

  it('13. Extensão do sync aceita isMandatory SETORIAL/INSTITUCIONAL para não participante e ignora INDIVIDUAL', async () => {
    const admin = makeAdminUser();
    const ctx = buildAgendaContextFromUser(admin);
    const store = ensureTenantSandboxData({ tenantId: TENANT });
    const now = localDateTimeToUtc('2026-12-01', '09:00');

    // Evento SETORIAL com reminder mandatory para u-fin-1 fora de participants
    const setorialCreated = await createAgendaEvent(
      ctx,
      {
        title: 'Setorial',
        localStartDate: '2026-12-01',
        localStartTime: '12:00',
        localEndDate: '2026-12-01',
        localEndTime: '13:00',
        visibility: 'SETORIAL',
        department: 'Financeiro',
        reminders: [],
      },
      now
    );
    const setorialEvent = store.events.find((e) => e.id === setorialCreated.event.id)!;
    setorialEvent.reminders.push({
      id: 'rem-m-1',
      userId: 'u-fin-1',
      channel: 'POPUP',
      offsetMinutes: 30,
      isMandatory: true,
      isActive: true,
    });
    syncNotificationJobsForEvent({ store, event: setorialEvent, now });
    expect(
      store.jobs.some((j) => j.eventId === setorialEvent.id && j.recipientUserId === 'u-fin-1')
    ).toBe(true);

    // Evento INDIVIDUAL com isMandatory para terceiro -> continua ignorado!
    const individualCreated = await createAgendaEvent(
      ctx,
      {
        title: 'Individual',
        localStartDate: '2026-12-01',
        localStartTime: '14:00',
        localEndDate: '2026-12-01',
        localEndTime: '15:00',
        visibility: 'INDIVIDUAL',
        reminders: [],
      },
      now
    );
    const individualEvent = store.events.find((e) => e.id === individualCreated.event.id)!;
    individualEvent.reminders.push({
      id: 'rem-m-2',
      userId: 'u-fin-1',
      channel: 'POPUP',
      offsetMinutes: 30,
      isMandatory: true,
      isActive: true,
    });
    syncNotificationJobsForEvent({ store, event: individualEvent, now });
    expect(
      store.jobs.some((j) => j.eventId === individualEvent.id && j.recipientUserId === 'u-fin-1')
    ).toBe(false);
  });

  it('14. syncNormaValidatedToAgenda anexa alerta imediato ao evento existente sem criar novo evento', async () => {
    const admin = makeAdminUser();
    const ctx = buildAgendaContextFromUser(admin);
    const now = localDateTimeToUtc('2026-12-01', '09:00');

    const tema = {
      id: 'tema-norma',
      tenantId: TENANT,
      slug: 'reforma-norma',
      titulo: 'Reforma Tributária',
      resumo: 'Resumo',
      categoria: 'FISCAL',
      impacto: 'ALTO',
      departamentoIds: [DEPT_FIN],
      dataEfeito: new Date('2027-01-01T00:00:00.000Z'),
      status: 'PUBLICADO',
      versao: 1,
      exigeCiencia: true,
      ferramentas: [],
      destaques: [],
      publicadoEm: now,
      atualizadoEm: now,
      curador: { id: 'u-cur', name: 'Curador' },
      revisadoPor: null,
      publicadoPor: null,
      modulos: [],
      normas: [],
      ciencias: [],
      agendaVinculos: [],
    };
    mocks.state.temas.push(tema);
    mocks.state.temaNormas.push({ normaId: 'norma-lc-214', tema });

    await syncTemaPublishedToAgenda({ ctx, temaId: 'tema-norma', now });
    const store = ensureTenantSandboxData({ tenantId: TENANT });
    const countEventsBefore = store.events.length;
    const countJobsBefore = store.jobs.length;

    const attachRes = await syncNormaValidatedToAgenda({
      ctx,
      normaId: 'norma-lc-214',
      hashConteudo: 'abcdef1234567890',
      now,
    });
    expect(attachRes.attachedCount).toBe(1);
    expect(store.events.length).toBe(countEventsBefore);
    expect(store.jobs.length).toBeGreaterThan(countJobsBefore);
    expect(
      store.jobs.some((j) =>
        j.idempotencyKey.includes('::IMMEDIATE::NORMA_UPDATE_norma-lc-214_')
      )
    ).toBe(true);

    // Garante também que criar evento extra direto funciona sem interferir
    const extra = await createAgendaEvent(ctx, {
      title: 'Extra',
      localStartDate: '2026-12-15',
      visibility: 'INDIVIDUAL',
    }, now);
    expect(extra.event.id).toBeTruthy();
  });
});
