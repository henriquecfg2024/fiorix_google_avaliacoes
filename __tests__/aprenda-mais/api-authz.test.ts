import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockRequireAuth = vi.hoisted(() => vi.fn());
const mockRecordAuditLog = vi.hoisted(() => vi.fn());
const mockPrisma = vi.hoisted(() => ({
  aprendaMaisTema: { findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  aprendaMaisNorma: { findMany: vi.fn(), findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn() },
  aprendaMaisDispositivo: { deleteMany: vi.fn(), createMany: vi.fn() },
  $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
    cb({
      aprendaMaisDispositivo: { deleteMany: vi.fn(), createMany: vi.fn() },
    })
  ),
  aprendaMaisTaxRate: { findMany: vi.fn() },
  aprendaMaisCiencia: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), count: vi.fn() },
  aprendaMaisSimulacao: { count: vi.fn(), deleteMany: vi.fn(), findMany: vi.fn(), create: vi.fn() },
  aprendaMaisAgendaVinculo: { count: vi.fn(), deleteMany: vi.fn() },
  aprendaMaisSyncLog: { count: vi.fn(), deleteMany: vi.fn() },
  $queryRaw: vi.fn(),
  $queryRawUnsafe: vi.fn<
    (sql: string) => Promise<Array<{ item_id: string; override?: string; visible?: boolean }>>
  >(async () => []),
}));

vi.mock('@/lib/auth-helpers', () => ({
  requireAuth: mockRequireAuth,
}));
vi.mock('@/lib/audit', () => ({
  recordAuditLog: mockRecordAuditLog,
}));
vi.mock('@/lib/prisma', () => ({
  prisma: mockPrisma,
}));

import { GET as getTemas, POST as postTemas, PATCH as patchTemas } from '@/app/api/aprenda-mais/temas/route';
import { POST as postNormas, PUT as putNormas } from '@/app/api/aprenda-mais/normas/route';
import { POST as postAssistente } from '@/app/api/aprenda-mais/assistente/route';
import { GET as getRetencao } from '@/app/api/aprenda-mais/retencao/route';
import { POST as postCiencia } from '@/app/api/aprenda-mais/ciencia/route';

function jsonReq(url: string, method: string, body?: unknown) {
  return new NextRequest(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe('Aprenda Mais — AuthZ & Segurança das APIs', () => {
  const originalFlag = process.env.FEATURE_APRENDA_MAIS_ENABLED;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FEATURE_APRENDA_MAIS_ENABLED = 'true';
    mockPrisma.$queryRawUnsafe.mockResolvedValue([]);
    mockPrisma.$queryRaw.mockResolvedValue([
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
        nome: 'TI',
        sigla: 'TI',
        cor: '#3b82f6',
        ativo: true,
        ordem: 2,
      },
    ]);
    mockPrisma.aprendaMaisTema.findMany.mockResolvedValue([]);
    mockPrisma.aprendaMaisTaxRate.findMany.mockResolvedValue([]);
  });

  afterEach(() => {
    if (originalFlag === undefined) delete process.env.FEATURE_APRENDA_MAIS_ENABLED;
    else process.env.FEATURE_APRENDA_MAIS_ENABLED = originalFlag;
  });

  it('rejeita não autenticado (401), VISITANTE (403) e feature flag OFF (404)', async () => {
    mockRequireAuth.mockRejectedValueOnce(new Error('Não autorizado: Usuário não autenticado.'));
    const r401 = await getTemas(new NextRequest('http://localhost/api/aprenda-mais/temas'));
    expect(r401.status).toBe(401);

    mockRequireAuth.mockResolvedValueOnce({
      id: 'u-vis',
      role: 'VISITANTE',
      tenantId: 't-1',
    });
    const r403 = await getTemas(new NextRequest('http://localhost/api/aprenda-mais/temas'));
    expect(r403.status).toBe(403);

    process.env.FEATURE_APRENDA_MAIS_ENABLED = 'false';
    mockRequireAuth.mockResolvedValueOnce({
      id: 'u-fin',
      role: 'FINANCEIRO',
      tenantId: 't-1',
      departamento: 'Financeiro',
    });
    const r404 = await getTemas(new NextRequest('http://localhost/api/aprenda-mais/temas'));
    expect(r404.status).toBe(404);

    process.env.FEATURE_APRENDA_MAIS_ENABLED = 'master';
    mockRequireAuth.mockResolvedValueOnce({
      id: 'u-fin',
      role: 'FINANCEIRO',
      tenantId: 't-1',
      departamento: 'Financeiro',
    });
    const rMasterBlocked = await getTemas(new NextRequest('http://localhost/api/aprenda-mais/temas'));
    expect(rMasterBlocked.status).toBe(404);

    mockRequireAuth.mockResolvedValueOnce({
      id: 'u-master',
      role: 'MASTER',
      tenantId: 't-1',
      departamento: 'Administração',
    });
    const rMasterOk = await getTemas(new NextRequest('http://localhost/api/aprenda-mais/temas'));
    expect(rMasterOk.status).toBe(200);
  });

  it('oculta temas em RASCUNHO ou EM_REVISAO para leitores comuns (403)', async () => {
    mockRequireAuth.mockResolvedValueOnce({
      id: 'u-fin',
      role: 'FINANCEIRO',
      tenantId: 't-1',
      departamento: 'Financeiro',
    });
    mockPrisma.aprendaMaisTema.findUnique.mockResolvedValueOnce({
      id: 'tema-draft',
      tenantId: 't-1',
      slug: 'rascunho-teste',
      titulo: 'Tema em Rascunho',
      resumo: 'Em revisão interna',
      categoria: 'FISCAL',
      impacto: 'MEDIO',
      departamentoIds: [],
      dataEfeito: null,
      status: 'EM_REVISAO',
      versao: 1,
      hashConteudo: 'hash-1',
      exigeCiencia: true,
      curadorId: 'u-admin',
      ferramentas: [],
      destaques: [],
      publicadoEm: null,
      curador: { id: 'u-admin', name: 'Curador' },
      revisadoPor: null,
      revisadoEm: null,
      publicadoPor: null,
      modulos: [],
      faqs: [],
      normas: [],
      ciencias: [],
      agendaVinculos: [],
    });

    const draftRes = await getTemas(
      new NextRequest('http://localhost/api/aprenda-mais/temas?slug=rascunho-teste')
    );
    expect(draftRes.status).toBe(403);
  });

  it('bloqueia escrita de curadoria para FINANCEIRO e bloqueia PUBLISH para SUBSTITUTO', async () => {
    mockRequireAuth.mockResolvedValueOnce({
      id: 'u-fin',
      role: 'FINANCEIRO',
      tenantId: 't-1',
      departamento: 'Financeiro',
    });
    const postFin = await postTemas(jsonReq('http://localhost/api/aprenda-mais/temas', 'POST', {}));
    expect(postFin.status).toBe(403);

    mockRequireAuth.mockResolvedValueOnce({
      id: 'u-sub',
      role: 'SUBSTITUTO',
      tenantId: 't-1',
      departamento: 'Financeiro',
    });
    mockPrisma.aprendaMaisTema.findFirst.mockResolvedValueOnce({
      id: 'tema-1',
      tenantId: 't-1',
      status: 'EM_REVISAO',
      curadorId: 'u-admin',
      hashConteudo: 'h1',
      revisadoPorId: 'u-master',
      revisaoHash: 'h1',
    });
    const patchSub = await patchTemas(
      jsonReq('http://localhost/api/aprenda-mais/temas', 'PATCH', {
        action: 'PUBLISH',
        temaId: 'tema-1',
      })
    );
    expect(patchSub.status).toBe(403);
  });

  it('restringe cadastro de normas no Radar e retenção LGPD exclusivamente ao perfil MASTER', async () => {
    mockRequireAuth.mockResolvedValueOnce({
      id: 'u-admin',
      role: 'ADMIN',
      tenantId: 't-1',
    });
    const normAdmin = await postNormas(jsonReq('http://localhost/api/aprenda-mais/normas', 'POST', {}));
    expect(normAdmin.status).toBe(403);

    mockRequireAuth.mockResolvedValueOnce({
      id: 'u-admin',
      role: 'ADMIN',
      tenantId: 't-1',
    });
    const retAdmin = await getRetencao();
    expect(retAdmin.status).toBe(403);
  });

  it('bloqueia ciência de FINANCEIRO em tema de outro departamento', async () => {
    mockRequireAuth.mockResolvedValueOnce({
      id: 'u-fin',
      role: 'FINANCEIRO',
      tenantId: 't-1',
      departamento: 'Financeiro',
    });
    mockPrisma.aprendaMaisTema.findFirst.mockResolvedValueOnce({
      id: 'tema-ti',
      titulo: 'Tema TI',
      versao: 1,
      departamentoIds: ['22222222-2222-4222-8222-222222222222'],
    });

    const res = await postCiencia(
      jsonReq('http://localhost/api/aprenda-mais/ciencia', 'POST', {
        temaId: 'tema-ti',
        action: 'CONFIRM',
      })
    );
    expect(res.status).toBe(403);
  });

  it('aplica rate limit de 10 req/min no tira-dúvidas e não grava prompt bruto em auditoria', async () => {
    const user = {
      id: 'u-rate-test',
      role: 'FINANCEIRO',
      tenantId: 't-1',
      departamento: 'Financeiro',
    };

    for (let i = 0; i < 10; i++) {
      mockRequireAuth.mockResolvedValueOnce(user);
      const okRes = await postAssistente(
        jsonReq('http://localhost/api/aprenda-mais/assistente', 'POST', {
          pergunta: 'CPF 123.456.789-00 split payment 2027?',
        })
      );
      expect(okRes.status).toBe(200);
    }

    // Garante que nenhuma chamada de auditoria recebeu o CPF ou texto bruto da pergunta
    const firstAuditCall = mockRecordAuditLog.mock.calls[0]?.[0];
    expect(JSON.stringify(firstAuditCall)).not.toContain('123.456.789-00');
    expect(JSON.stringify(firstAuditCall)).not.toContain('split payment');

    mockRequireAuth.mockResolvedValueOnce(user);
    const blockedRes = await postAssistente(
      jsonReq('http://localhost/api/aprenda-mais/assistente', 'POST', {
        pergunta: 'Mais uma pergunta',
      })
    );
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.headers.get('Retry-After')).toBeTruthy();
  });

  it('permite leitura do hub a VISITANTE com permissão concedida e bloqueia quando revogada (DENY)', async () => {
    // 1) VISITANTE com ALLOW em aprende_mais_hub acessa GET /temas (200), mas não pode curar/editar Radar (403)
    mockPrisma.$queryRawUnsafe.mockImplementation(async (sql: string) => {
      if (sql.includes('fiorix_nav_user_rules')) {
        return [{ item_id: 'aprenda_mais_hub', override: 'ALLOW' }];
      }
      return [];
    });

    const visitanteComPermissao = {
      id: 'u-vis-allow',
      role: 'VISITANTE',
      tenantId: 't-1',
    };
    mockRequireAuth.mockResolvedValueOnce(visitanteComPermissao);
    const getOk = await getTemas(new NextRequest('http://localhost/api/aprenda-mais/temas'));
    expect(getOk.status).toBe(200);

    mockRequireAuth.mockResolvedValueOnce(visitanteComPermissao);
    const postCuradoriaDenied = await postTemas(
      jsonReq('http://localhost/api/aprenda-mais/temas', 'POST', { titulo: 'X' })
    );
    expect(postCuradoriaDenied.status).toBe(403);

    mockRequireAuth.mockResolvedValueOnce(visitanteComPermissao);
    const postRadarDenied = await postNormas(
      jsonReq('http://localhost/api/aprenda-mais/normas', 'POST', { titulo: 'N' })
    );
    expect(postRadarDenied.status).toBe(403);

    // 2) FINANCEIRO com DENY em aprende_mais_hub perde acesso ao GET /temas (403)
    mockPrisma.$queryRawUnsafe.mockImplementation(async (sql: string) => {
      if (sql.includes('fiorix_nav_user_rules')) {
        return [{ item_id: 'aprenda_mais_hub', override: 'DENY' }];
      }
      return [];
    });
    mockRequireAuth.mockResolvedValueOnce({
      id: 'u-fin-deny',
      role: 'FINANCEIRO',
      tenantId: 't-1',
      departamento: 'Financeiro',
    });
    const finDenied = await getTemas(new NextRequest('http://localhost/api/aprenda-mais/temas'));
    expect(finDenied.status).toBe(403);

    // 3) SUBSTITUTO com DENY em aprende_mais_gestao mantém leitura do hub (200), mas perde curadoria (403)
    mockPrisma.$queryRawUnsafe.mockImplementation(async (sql: string) => {
      if (sql.includes('fiorix_nav_user_rules')) {
        return [{ item_id: 'aprenda_mais_gestao', override: 'DENY' }];
      }
      return [];
    });
    mockRequireAuth.mockResolvedValueOnce({
      id: 'u-sub-deny',
      role: 'SUBSTITUTO',
      tenantId: 't-1',
    });
    const subDenied = await postTemas(
      jsonReq('http://localhost/api/aprenda-mais/temas', 'POST', { titulo: 'X' })
    );
    expect(subDenied.status).toBe(403);
  });

  it('permite cadastro manual de Comunicado ANOREG/SP por MASTER e retorna detalhe claro para domínio fora da allowlist', async () => {
    const masterUser = {
      id: 'u-master',
      role: 'MASTER',
      tenantId: 't-1',
    };
    const anoregUrl =
      'https://www.anoregsp.org.br/__inc/Newsletter.Visualizar.php?6939-123a5ef239190a8b118f053f0bb82349-cmkuc3A3QDdyaXNwLmNvbS5icg==';

    mockPrisma.aprendaMaisNorma.upsert.mockResolvedValueOnce({
      id: 'norma-anoreg-004',
      tipo: 'COMUNICADO_ANOREG',
      numero: '004',
      ano: 2026,
      orgao: 'ANOREG/SP',
      titulo: 'Início da cobrança da Contribuição Social sobre Bens e Serviços (CBS)',
      status: 'A_VALIDAR',
      fonteUrl: anoregUrl,
    });

    mockRequireAuth.mockResolvedValueOnce(masterUser);
    const okRes = await postNormas(
      jsonReq('http://localhost/api/aprenda-mais/normas', 'POST', {
        tipo: 'COMUNICADO_ANOREG',
        numero: '004',
        ano: 2026,
        orgao: 'ANOREG/SP',
        esfera: 'ESTADUAL',
        titulo: 'Início da cobrança da Contribuição Social sobre Bens e Serviços (CBS)',
        ementa:
          'Adiamento para 1º de março de 2027 do início da cobrança da CBS e novas alíquotas do IBS.',
        dataPublicacao: '2026-12-21',
        fonteUrl: anoregUrl,
        textoIntegral: 'Comunicado ANOREG/SP 004/2026 — Decisão STF ADIs 8.053 e 8.071.',
      })
    );
    expect(okRes.status).toBe(201);
    const okJson = await okRes.json();
    expect(okJson.success).toBe(true);
    expect(okJson.norma.fonteUrl).toBe(anoregUrl);

    mockRequireAuth.mockResolvedValueOnce(masterUser);
    const badRes = await postNormas(
      jsonReq('http://localhost/api/aprenda-mais/normas', 'POST', {
        tipo: 'OUTRO',
        numero: '004',
        ano: 2026,
        orgao: 'ANOREG',
        esfera: 'MUNICIPAL',
        titulo: 'Comunicado teste inválido',
        ementa: 'Ementa válida para testar retorno detalhado de domínio.',
        fonteUrl: 'https://site-nao-autorizado.example.com/norma',
      })
    );
    expect(badRes.status).toBe(400);
    const badJson = await badRes.json();
    expect(badJson.error).toContain('URL oficial');
    expect(badJson.error).toContain('site-nao-autorizado.example.com');
  });

  it('restringe PUT /api/aprenda-mais/normas ao MASTER e permite editar publicação existente', async () => {
    mockRequireAuth.mockResolvedValueOnce({
      id: 'u-admin',
      role: 'ADMIN',
      tenantId: 't-1',
    });
    const denied = await putNormas(jsonReq('http://localhost/api/aprenda-mais/normas', 'PUT', {}));
    expect(denied.status).toBe(403);

    const anoregUrl =
      'https://www.anoregsp.org.br/__inc/Newsletter.Visualizar.php?6939-123a5ef239190a8b118f053f0bb82349-cmkuc3A3QDdyaXNwLmNvbS5icg==';

    mockPrisma.aprendaMaisNorma.findUnique.mockResolvedValueOnce({
      id: 'norma-anoreg-004',
      tipo: 'OUTRO',
      numero: '004',
      ano: 2026,
      orgao: 'ANOREG',
      esfera: 'MUNICIPAL',
      titulo: 'Início da cobrança CBS',
      ementa: 'Ementa antiga curta de teste.',
      textoIntegral: '',
      status: 'REVOGADO',
    });
    mockPrisma.aprendaMaisNorma.update.mockResolvedValueOnce({
      id: 'norma-anoreg-004',
      tipo: 'COMUNICADO_ANOREG',
      numero: '004',
      ano: 2026,
      orgao: 'ANOREG/SP',
      esfera: 'ESTADUAL',
      titulo: 'Comunicado ANOREG/SP nº 004/2026 — Adiamento CBS/IBS',
      status: 'A_VALIDAR',
      fonteUrl: anoregUrl,
      hashConteudo: 'hash-novo',
    });

    mockRequireAuth.mockResolvedValueOnce({
      id: 'u-master',
      role: 'MASTER',
      tenantId: 't-1',
    });
    const okRes = await putNormas(
      jsonReq('http://localhost/api/aprenda-mais/normas', 'PUT', {
        id: 'norma-anoreg-004',
        tipo: 'COMUNICADO_ANOREG',
        numero: '004',
        ano: 2026,
        orgao: 'ANOREG/SP',
        esfera: 'ESTADUAL',
        titulo: 'Comunicado ANOREG/SP nº 004/2026 — Adiamento CBS/IBS',
        ementa: 'Adiamento para 1º de março de 2027 do início da cobrança da CBS e IBS.',
        dataPublicacao: '2026-12-21',
        fonteUrl: anoregUrl,
        status: 'A_VALIDAR',
        textoIntegral: 'Art. 1º Texto completo do comunicado para indexação.',
      })
    );
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.success).toBe(true);
    expect(okJson.norma.esfera).toBe('ESTADUAL');
    expect(okJson.norma.tipo).toBe('COMUNICADO_ANOREG');

    mockRequireAuth.mockResolvedValueOnce({
      id: 'u-master',
      role: 'MASTER',
      tenantId: 't-1',
    });
    const badRes = await putNormas(
      jsonReq('http://localhost/api/aprenda-mais/normas', 'PUT', {
        id: 'norma-anoreg-004',
        tipo: 'COMUNICADO_ANOREG',
        numero: '004',
        ano: 2026,
        orgao: 'ANOREG/SP',
        esfera: 'ESTADUAL',
        titulo: 'Título válido',
        ementa: 'Ementa válida para testar erro de domínio.',
        fonteUrl: 'https://dominio-invalido.example.org/x',
      })
    );
    expect(badRes.status).toBe(400);
    const badJson = await badRes.json();
    expect(badJson.error).toContain('dominio-invalido.example.org');
  });
});
