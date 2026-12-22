import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  type NormaRec = {
    id: string;
    tipo: string;
    numero: string;
    ano: number;
    orgao: string;
    esfera: string;
    titulo: string;
    ementa: string;
    dataPublicacao: Date | null;
    fonteUrl: string;
    hashConteudo: string;
    textoIntegral: string;
    status: string;
    coletadoEm: Date;
    validadoPorId: string | null;
    validadoEm: Date | null;
  };
  type DispRec = { id: string; normaId: string; rotulo: string; ordem: number; texto: string };
  type VersaoRec = {
    id: string;
    normaId: string;
    versao: number;
    hashConteudo: string;
    coletadoEm: Date;
    dispositivosAlterados: string[];
    resumoAlteracao: string | null;
  };
  type SyncLogRec = {
    id: string;
    fonte: string;
    iniciadoEm: Date;
    finalizadoEm: Date | null;
    novas: number;
    alteradas: number;
    bloqueadas: number;
    erro: string | null;
  };

  const db = {
    normas: [] as NormaRec[],
    dispositivos: [] as DispRec[],
    versoes: [] as VersaoRec[],
    syncLogs: [] as SyncLogRec[],
  };

  return {
    db,
    requireAuth: vi.fn(),
    recordAuditLog: vi.fn(),
  };
});

vi.mock('@/lib/auth-helpers', () => ({
  requireAuth: mocks.requireAuth,
}));
vi.mock('@/lib/audit', () => ({
  recordAuditLog: mocks.recordAuditLog,
}));

vi.mock('@/lib/prisma', () => {
  const tx = {
    aprendaMaisDispositivo: {
      deleteMany: vi.fn(async (args: { where: { normaId: string } }) => {
        mocks.db.dispositivos = mocks.db.dispositivos.filter((d) => d.normaId !== args.where.normaId);
        return { count: 1 };
      }),
      createMany: vi.fn(
        async (args: {
          data: Array<{ normaId: string; rotulo: string; ordem: number; texto: string }>;
        }) => {
          for (const d of args.data) {
            mocks.db.dispositivos.push({
              id: `disp-${mocks.db.dispositivos.length + 1}`,
              ...d,
            });
          }
          return { count: args.data.length };
        }
      ),
    },
    aprendaMaisNormaVersao: {
      create: vi.fn(
        async (args: {
          data: {
            normaId: string;
            versao: number;
            hashConteudo: string;
            coletadoEm: Date;
            dispositivosAlterados: string[];
            resumoAlteracao?: string | null;
          };
        }) => {
          const rec = {
            id: `ver-${mocks.db.versoes.length + 1}`,
            normaId: args.data.normaId,
            versao: args.data.versao,
            hashConteudo: args.data.hashConteudo,
            coletadoEm: args.data.coletadoEm,
            dispositivosAlterados: args.data.dispositivosAlterados,
            resumoAlteracao: args.data.resumoAlteracao ?? null,
          };
          mocks.db.versoes.push(rec);
          return rec;
        }
      ),
    },
    aprendaMaisNorma: {
      update: vi.fn(async (args: { where: { id: string }; data: Record<string, unknown> }) => {
        const item = mocks.db.normas.find((n) => n.id === args.where.id);
        if (!item) throw new Error('Norma não encontrada');
        Object.assign(item, args.data);
        return item;
      }),
    },
  };

  return {
    prisma: {
      ...tx,
      aprendaMaisNorma: {
        ...tx.aprendaMaisNorma,
        findUnique: vi.fn(
          async (args: {
            where: {
              tipo_numero_ano_orgao: { tipo: string; numero: string; ano: number; orgao: string };
            };
          }) => {
            const k = args.where.tipo_numero_ano_orgao;
            const found = mocks.db.normas.find(
              (n) =>
                n.tipo === k.tipo &&
                n.numero === k.numero &&
                n.ano === k.ano &&
                n.orgao === k.orgao
            );
            if (!found) return null;
            const disps = mocks.db.dispositivos
              .filter((d) => d.normaId === found.id)
              .sort((a, b) => a.ordem - b.ordem);
            const versoes = mocks.db.versoes
              .filter((v) => v.normaId === found.id)
              .sort((a, b) => b.versao - a.versao);
            return {
              ...found,
              dispositivos: disps,
              versoes,
              _count: { dispositivos: disps.length },
            };
          }
        ),
        create: vi.fn(async (args: { data: Record<string, unknown> }) => {
          const created = {
            id: `norma-${mocks.db.normas.length + 1}`,
            validadoPorId: null,
            validadoEm: null,
            ...(args.data as Omit<(typeof mocks.db.normas)[number], 'id' | 'validadoPorId' | 'validadoEm'>),
          };
          mocks.db.normas.push(created);
          return created;
        }),
      },
      aprendaMaisSyncLog: {
        findMany: vi.fn(async () => mocks.db.syncLogs),
        findFirst: vi.fn(
          async (args?: {
            where?: { bloqueadas?: number };
            orderBy?: { iniciadoEm?: 'asc' | 'desc' };
          }) => {
            const filtered = mocks.db.syncLogs.filter((l) =>
              args?.where?.bloqueadas !== undefined ? l.bloqueadas === args.where.bloqueadas : true
            );
            const sorted = [...filtered].sort((a, b) =>
              args?.orderBy?.iniciadoEm === 'asc'
                ? a.iniciadoEm.getTime() - b.iniciadoEm.getTime()
                : b.iniciadoEm.getTime() - a.iniciadoEm.getTime()
            );
            return sorted[0] ?? null;
          }
        ),
        deleteMany: vi.fn(
          async (args?: {
            where?: { bloqueadas?: { gt?: number }; iniciadoEm?: { lt?: Date } };
          }) => {
            const before = mocks.db.syncLogs.length;
            mocks.db.syncLogs = mocks.db.syncLogs.filter((l) => {
              const gtMatch =
                args?.where?.bloqueadas?.gt !== undefined
                  ? l.bloqueadas > args.where.bloqueadas.gt
                  : true;
              const ltMatch =
                args?.where?.iniciadoEm?.lt !== undefined
                  ? l.iniciadoEm.getTime() < args.where.iniciadoEm.lt.getTime()
                  : true;
              return !(gtMatch && ltMatch);
            });
            return { count: before - mocks.db.syncLogs.length };
          }
        ),
        create: vi.fn(async (args: { data: Omit<(typeof mocks.db.syncLogs)[number], 'id'> }) => {
          const rec = {
            id: `sync-${mocks.db.syncLogs.length + 1}`,
            ...args.data,
          };
          mocks.db.syncLogs.push(rec);
          return rec;
        }),
      },
      $transaction: vi.fn(async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx)),
    },
  };
});

import { GET as getCronSync } from '@/app/api/cron/aprenda-mais-sync/route';
import { DELETE as deleteSyncLogs, POST as postSync } from '@/app/api/aprenda-mais/sync/route';
import {
  RADAR_MANUAL_QUEUE_REFERENCES,
  RADAR_MAX_BYTES,
  RADAR_OFFICIAL_SOURCES,
  detectAndDecodeBytes,
  htmlToCleanPlainText,
  isPrivateOrReservedIp,
  parseDispositivosFromText,
  runNormativeRadarSync,
  safeFetchOfficialDocument,
  upsertIngestedNorma,
  validateRadarUrl,
  type RadarNetworkDeps,
} from '@/lib/aprenda-mais/normativeRadar';
import { isAllowedOfficialHttpsUrl } from '@/lib/aprenda-mais/schemas';

function publicDns() {
  return async () => [{ address: '200.181.104.240', family: 4 }];
}

describe('Aprenda Mais — Radar Normativo anti-SSRF, Parser e Versionamento', () => {
  const prevEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.FEATURE_APRENDA_MAIS_ENABLED = 'true';
    mocks.db.normas = [];
    mocks.db.dispositivos = [];
    mocks.db.versoes = [];
    mocks.db.syncLogs = [];
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    process.env = { ...prevEnv };
  });

  it('valida allowlist HTTPS estrita e rejeita esquema, credenciais, porta e domínio não oficial', async () => {
    const ok = await validateRadarUrl(
      'https://www.planalto.gov.br/ccivil_03/constituicao/emendas/emc/emc132.htm',
      { dnsLookup: publicDns() }
    );
    expect(ok.hostname).toBe('www.planalto.gov.br');

    await expect(
      validateRadarUrl('http://www.planalto.gov.br/lei.htm', { dnsLookup: publicDns() })
    ).rejects.toThrow(/HTTPS/i);

    await expect(
      validateRadarUrl('https://user:pass@www.planalto.gov.br/lei.htm', { dnsLookup: publicDns() })
    ).rejects.toThrow(/Credenciais/i);

    await expect(
      validateRadarUrl('https://www.planalto.gov.br:8443/lei.htm', { dnsLookup: publicDns() })
    ).rejects.toThrow(/Porta/i);

    await expect(
      validateRadarUrl('https://www.planalto.gov.br.attacker.com/lei.htm', { dnsLookup: publicDns() })
    ).rejects.toThrow(/allowlist/i);
  });

  it('aceita URL real da ANOREG/SP e domínios cartorários/STF mantendo proteção contra spoof e HTTP', async () => {
    const anoregUrl =
      'https://www.anoregsp.org.br/__inc/Newsletter.Visualizar.php?6939-123a5ef239190a8b118f053f0bb82349-cmkuc3A3QDdyaXNwLmNvbS5icg==';
    expect(isAllowedOfficialHttpsUrl(anoregUrl)).toBe(true);
    expect(isAllowedOfficialHttpsUrl('https://www.arisp.com.br/comunicados')).toBe(true);
    expect(isAllowedOfficialHttpsUrl('https://www.onr.org.br/itn')).toBe(true);
    expect(isAllowedOfficialHttpsUrl('https://www.stf.jus.br/noticias')).toBe(true);

    const validated = await validateRadarUrl(anoregUrl, { dnsLookup: publicDns() });
    expect(validated.hostname).toBe('www.anoregsp.org.br');

    expect(isAllowedOfficialHttpsUrl('http://www.anoregsp.org.br/newsletter')).toBe(false);
    expect(isAllowedOfficialHttpsUrl('https://www.anoregsp.org.br.attacker.com/newsletter')).toBe(
      false
    );
    await expect(
      validateRadarUrl('http://www.anoregsp.org.br/__inc/Newsletter.Visualizar.php', {
        dnsLookup: publicDns(),
      })
    ).rejects.toThrow(/HTTPS/i);
    await expect(
      validateRadarUrl('https://www.anoregsp.org.br.attacker.com/x', { dnsLookup: publicDns() })
    ).rejects.toThrow(/allowlist/i);
  });

  it('bloqueia todos os IPs privados/loopback/link-local/CGNAT e resolução DNS maliciosa', async () => {
    const blockedIps = [
      '127.0.0.1',
      '10.0.0.25',
      '172.16.10.5',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      'fc00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:7f00:1',
    ];
    for (const ip of blockedIps) {
      expect(isPrivateOrReservedIp(ip), `deveria bloquear ${ip}`).toBe(true);
    }
    expect(isPrivateOrReservedIp('200.181.104.240')).toBe(false);

    await expect(
      validateRadarUrl('https://www.planalto.gov.br/emc132.htm', {
        dnsLookup: async () => [{ address: '169.254.169.254', family: 4 }],
      })
    ).rejects.toThrow(/IP privado\/reservado/i);
  });

  it('bloqueia redirect para domínio externo ou IP privado sem fazer fetch do destino', async () => {
    const fetchCalls: string[] = [];
    const deps: RadarNetworkDeps = {
      dnsLookup: publicDns(),
      nowMs: () => Date.now(),
      sleep: async () => {},
      robotsCache: new Map([['https://www.planalto.gov.br', []]]),
      fetchImpl: async (url) => {
        fetchCalls.push(url);
        return new Response(null, {
          status: 302,
          headers: { Location: 'https://evil-outside.example.com/steal' },
        });
      },
    };

    const res = await safeFetchOfficialDocument(
      'https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm',
      deps
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.blocked).toBe(true);
      expect(res.reason).toMatch(/allowlist/i);
    }
    expect(fetchCalls).toEqual(['https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm']);
  });

  it('respeita robots.txt, bloqueio/CAPTCHA e limite de 5 MB sem tentar contornar', async () => {
    const baseDeps: Omit<RadarNetworkDeps, 'fetchImpl'> = {
      dnsLookup: publicDns(),
      nowMs: () => Date.now(),
      sleep: async () => {},
      hostThrottleMap: new Map(),
    };

    // robots.txt com Disallow
    const robotsRes = await safeFetchOfficialDocument('https://www.gov.br/nfse/privado', {
      ...baseDeps,
      robotsCache: new Map(),
      fetchImpl: async (url) => {
        if (url.endsWith('/robots.txt')) {
          return new Response('User-agent: *\nDisallow: /nfse/privado\n', { status: 200 });
        }
        throw new Error('Não deveria buscar a URL proibida por robots.txt');
      },
    });
    expect(robotsRes.ok).toBe(false);
    if (!robotsRes.ok) expect(robotsRes.reason).toMatch(/robots\.txt/i);

    // Resposta com desafio anti-bot Turnstile -> blocked: true
    const captchaRes = await safeFetchOfficialDocument('https://www.gov.br/nfse', {
      ...baseDeps,
      robotsCache: new Map([['https://www.gov.br', []]]),
      fetchImpl: async () =>
        new Response('<html><body><div class="cf-turnstile">Verify you are human</div></body></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        }),
    });
    expect(captchaRes.ok).toBe(false);
    if (!captchaRes.ok) expect(captchaRes.blocked).toBe(true);

    // Content-Length > 5 MB -> rejeitado
    const tooLargeRes = await safeFetchOfficialDocument('https://www.gov.br/nfse', {
      ...baseDeps,
      robotsCache: new Map([['https://www.gov.br', []]]),
      fetchImpl: async () =>
        new Response('ok', {
          status: 200,
          headers: { 'Content-Length': String(RADAR_MAX_BYTES + 1024) },
        }),
    });
    expect(tooLargeRes.ok).toBe(false);
    if (!tooLargeRes.ok) expect(tooLargeRes.reason).toMatch(/limite de 5 MB/i);
  });

  it('decodifica HTML windows-1252, remove scripts/estilos e extrai dispositivos em ordem', () => {
    const htmlStr =
      '<html><head><meta http-equiv="Content-Type" content="text/html; charset=iso-8859-1">' +
      '<style>.x{color:red}</style></head><body><script>alert(1)</script>' +
      '<p>Emenda Constitucional nº 132 — tributação e transição.</p>' +
      '<p>Art. 1º A Constituição Federal passa a vigorar com alterações no sistema tributário.</p>' +
      '<p>§ 1º Aplicam-se as alíquotas de referência conforme resolução do Senado.</p>' +
      '<p>Art. 2º Esta Emenda entra em vigor na data de sua publicação.</p>' +
      '</body></html>';

    // Simula bytes latin1/windows-1252 reais (0xba = º, 0xe7 = ç, 0xe3 = ã, 0xf5 = õ)
    const latinBytes = Uint8Array.from([...htmlStr].map((ch) => ch.charCodeAt(0) & 0xff));
    const decoded = detectAndDecodeBytes(latinBytes, 'text/html');
    expect(decoded.charset).toBe('windows-1252');
    expect(decoded.text).toContain('tributação');

    const plain = htmlToCleanPlainText(decoded.text);
    expect(plain).not.toContain('alert(1)');
    expect(plain).not.toContain('.x{color:red}');

    const disps = parseDispositivosFromText(plain);
    expect(disps.map((d) => d.rotulo)).toEqual([
      'Preâmbulo / Ementa',
      'Art. 1º',
      'Art. 1º, § 1º',
      'Art. 2º',
    ]);

    const alespDisps = parseDispositivosFromText(
      'Artigo 1° Os emolumentos serão cobrados conforme tabela.\nArtigo 2° Disposições finais.'
    );
    expect(alespDisps.map((d) => d.rotulo)).toEqual(['Art. 1°', 'Art. 2°']);
  });

  it('gera AprendaMaisNormaVersao apenas quando o hash muda (idempotente com texto igual)', async () => {
    const src = RADAR_OFFICIAL_SOURCES[0]!;
    const textV1 = 'Art. 1º Texto inicial.\nArt. 2º Vigência imediata.';
    const dispsV1 = parseDispositivosFromText(textV1);

    const r1 = await upsertIngestedNorma({ source: src, plainText: textV1, dispositivos: dispsV1 });
    expect(r1.action).toBe('NOVA');
    expect(r1.versao).toBe(1);
    expect(mocks.db.versoes).toHaveLength(1);

    // Execução repetida com mesmo texto -> INALTRADA, nenhuma versão nova
    const r2 = await upsertIngestedNorma({ source: src, plainText: textV1, dispositivos: dispsV1 });
    expect(r2.action).toBe('INALTRADA');
    expect(mocks.db.versoes).toHaveLength(1);

    // Texto alterado em Art. 2º -> v2 criada com diff e status volta para A_VALIDAR
    mocks.db.normas[0]!.status = 'VALIDADO';
    const textV2 = 'Art. 1º Texto inicial.\nArt. 2º Vigência alterada para 2027.\nArt. 3º Dispositivo novo.';
    const dispsV2 = parseDispositivosFromText(textV2);
    const r3 = await upsertIngestedNorma({ source: src, plainText: textV2, dispositivos: dispsV2 });
    expect(r3.action).toBe('ALTERADA');
    expect(r3.versao).toBe(2);
    expect(mocks.db.versoes).toHaveLength(2);
    expect(mocks.db.versoes[1]?.dispositivosAlterados).toEqual(
      expect.arrayContaining(['Art. 2º', 'Art. 3º'])
    );
    expect(mocks.db.normas[0]?.status).toBe('A_VALIDAR');
  });

  it('restringe POST /api/aprenda-mais/sync ao MASTER e protege cron /api/cron/aprenda-mais-sync', async () => {
    mocks.requireAuth.mockResolvedValueOnce({
      id: 'u-adm',
      tenantId: 't-1',
      role: 'ADMIN',
      name: 'Admin',
      email: 'adm@7ri.local',
    });
    const res403 = await postSync(
      new NextRequest('http://localhost/api/aprenda-mais/sync', { method: 'POST' })
    );
    expect(res403.status).toBe(403);

    vi.stubEnv('NODE_ENV', 'production');
    process.env.CRON_SECRET = 'cron-secret-seguro-testes';
    const cron401 = await getCronSync(
      new NextRequest('http://localhost/api/cron/aprenda-mais-sync')
    );
    expect(cron401.status).toBe(401);
  });

  it('faz fallback seguro entre URLs oficiais da allowlist em erro de rede, mas interrompe em bloqueio/CAPTCHA', async () => {
    const ec132 = RADAR_OFFICIAL_SOURCES.find((s) => s.key === 'EC_132_2023')!;
    expect(ec132.fonteUrl).toContain('www2.camara.leg.br');
    expect(ec132.fallbackUrls?.length).toBeGreaterThan(0);

    // 1) Erro de rede na primária -> cai para fallback oficial e conclui com 0 erros
    const calledUrlsFallback: string[] = [];
    const fallbackReport = await runNormativeRadarSync({
      sourceKeys: ['EC_132_2023'],
      dryRun: true,
      deps: {
        dnsLookup: publicDns(),
        nowMs: () => Date.now(),
        sleep: async () => {},
        robotsCache: new Map([
          ['https://www2.camara.leg.br', []],
          ['https://www.planalto.gov.br', []],
        ]),
        fetchImpl: async (url) => {
          calledUrlsFallback.push(url);
          if (url === ec132.fonteUrl) {
            throw new TypeError('fetch failed');
          }
          return new Response(
            '<html><body><p>Art. 1º Emenda Constitucional nº 132/2023 altera o Sistema Tributário Nacional com transição de alíquotas de IBS e CBS.</p></body></html>',
            { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        },
      },
    });
    expect(calledUrlsFallback).toEqual([ec132.fonteUrl, ec132.fallbackUrls![0]]);
    expect(fallbackReport.bloqueadas).toBe(0);
    expect(fallbackReport.erros).toBe(0);
    expect(fallbackReport.items[0]?.fonteUrl).toBe(ec132.fallbackUrls![0]);

    // 2) Bloqueio/CAPTCHA (HTTP 403) na primária -> NÃO tenta fallback
    const calledUrlsBlocked: string[] = [];
    const blockedReport = await runNormativeRadarSync({
      sourceKeys: ['EC_132_2023'],
      dryRun: true,
      deps: {
        dnsLookup: publicDns(),
        nowMs: () => Date.now(),
        sleep: async () => {},
        robotsCache: new Map([
          ['https://www2.camara.leg.br', []],
          ['https://www.planalto.gov.br', []],
        ]),
        fetchImpl: async (url) => {
          calledUrlsBlocked.push(url);
          return new Response('Forbidden', { status: 403 });
        },
      },
    });
    expect(calledUrlsBlocked).toEqual([ec132.fonteUrl]);
    expect(blockedReport.bloqueadas).toBe(1);
    expect(blockedReport.erros).toBe(0);
  });

  it('restringe DELETE /api/aprenda-mais/sync ao MASTER e remove apenas logs antigos de erro ja resolvidos', async () => {
    mocks.db.syncLogs = [
      {
        id: 'old-err-1',
        fonte: 'EC_132_2023,LC_214_2025',
        iniciadoEm: new Date('2026-12-12T15:48:56.000Z'),
        finalizadoEm: new Date('2026-12-12T15:49:10.000Z'),
        novas: 2,
        alteradas: 0,
        bloqueadas: 2,
        erro: 'Timeout antigo',
      },
      {
        id: 'old-err-2',
        fonte: 'EC_132_2023,LC_214_2025',
        iniciadoEm: new Date('2026-12-22T13:03:36.000Z'),
        finalizadoEm: new Date('2026-12-22T13:03:45.000Z'),
        novas: 0,
        alteradas: 0,
        bloqueadas: 2,
        erro: 'fetch failed',
      },
    ];

    // 1) ADMIN recebe 403
    mocks.requireAuth.mockResolvedValueOnce({
      id: 'u-adm',
      tenantId: 't-1',
      role: 'ADMIN',
      name: 'Admin',
      email: 'adm@7ri.local',
    });
    const res403 = await deleteSyncLogs(
      new NextRequest('http://localhost/api/aprenda-mais/sync', { method: 'DELETE' })
    );
    expect(res403.status).toBe(403);
    expect(mocks.db.syncLogs).toHaveLength(2);

    // 2) MASTER sem nenhuma execução saudável recebe 400 e preserva os registros
    mocks.requireAuth.mockResolvedValueOnce({
      id: 'u-master',
      tenantId: 't-1',
      role: 'MASTER',
      name: 'Master',
      email: 'master@7ri.local',
    });
    const res400 = await deleteSyncLogs(
      new NextRequest('http://localhost/api/aprenda-mais/sync', { method: 'DELETE' })
    );
    expect(res400.status).toBe(400);
    expect(mocks.db.syncLogs).toHaveLength(2);

    // 3) Com execução saudável e um erro mais novo hipotético -> remove apenas erros anteriores à saudável
    mocks.db.syncLogs.push(
      {
        id: 'healthy-1',
        fonte: 'EC_132_2023,LC_214_2025,LEI_SP_11331_2002,PORTAL_NFSE_GOVBR',
        iniciadoEm: new Date('2026-12-22T13:25:14.000Z'),
        finalizadoEm: new Date('2026-12-22T13:25:20.000Z'),
        novas: 2,
        alteradas: 0,
        bloqueadas: 0,
        erro: null,
      },
      {
        id: 'newer-err-1',
        fonte: 'EC_132_2023',
        iniciadoEm: new Date('2026-12-22T14:00:00.000Z'),
        finalizadoEm: new Date('2026-12-22T14:00:05.000Z'),
        novas: 0,
        alteradas: 0,
        bloqueadas: 1,
        erro: 'Erro futuro ativo',
      }
    );

    mocks.requireAuth.mockResolvedValueOnce({
      id: 'u-master',
      tenantId: 't-1',
      role: 'MASTER',
      name: 'Master',
      email: 'master@7ri.local',
    });
    const res200 = await deleteSyncLogs(
      new NextRequest('http://localhost/api/aprenda-mais/sync', { method: 'DELETE' })
    );
    expect(res200.status).toBe(200);
    const json = (await res200.json()) as {
      success: boolean;
      removedCount: number;
      latestHealthyAt: string;
    };
    expect(json.success).toBe(true);
    expect(json.removedCount).toBe(2);
    expect(json.latestHealthyAt).toBe('2026-12-22T13:25:14.000Z');
    expect(mocks.db.syncLogs.map((l) => l.id)).toEqual(['healthy-1', 'newer-err-1']);
    expect(mocks.recordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        modulo: 'APRENDA_MAIS',
        acao: 'EXCLUSAO',
        detalhes: {
          removedCount: 2,
          latestHealthyAt: '2026-12-22T13:25:14.000Z',
        },
      })
    );
  });

  it('mantem RADAR_MANUAL_QUEUE_REFERENCES sem jargoes tecnicos e com pre-preenchimento valido', () => {
    expect(RADAR_MANUAL_QUEUE_REFERENCES.length).toBeGreaterThanOrEqual(5);
    for (const item of RADAR_MANUAL_QUEUE_REFERENCES) {
      expect(item.referencia.length).toBeGreaterThan(5);
      expect(item.orgao.length).toBeGreaterThan(2);
      expect(item.motivo).not.toMatch(/allowlist|A_VALIDAR/i);
      expect(item.tipoSugerido).toBeTruthy();
      expect(['FEDERAL', 'ESTADUAL', 'MUNICIPAL', 'CORREGEDORIA', 'CNJ']).toContain(
        item.esferaSugerida
      );
    }
  });
});
