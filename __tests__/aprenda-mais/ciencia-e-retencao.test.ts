import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockPrisma = vi.hoisted(() => ({
  aprendaMaisTema: { findFirst: vi.fn(), findMany: vi.fn() },
  aprendaMaisCiencia: {
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    count: vi.fn(),
    deleteMany: vi.fn(),
  },
  aprendaMaisSimulacao: { count: vi.fn(), deleteMany: vi.fn() },
  aprendaMaisAgendaVinculo: { count: vi.fn(), deleteMany: vi.fn() },
  aprendaMaisSyncLog: { count: vi.fn(), deleteMany: vi.fn() },
  $queryRaw: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({ prisma: mockPrisma }));

import { recordTemaViewOrCiencia } from '@/lib/aprenda-mais/ciencia';
import { generateComprovanteCienciaPdfBuffer } from '@/lib/aprenda-mais/comprovante-pdf';
import {
  answerFromDeterministicFaq,
  maskPiiFromQuestion,
} from '@/lib/aprenda-mais/faq-engine';
import {
  computeRetentionCutoffs,
  executeRetentionPurge,
  previewRetentionPurge,
} from '@/lib/aprenda-mais/retencao';

describe('Aprenda Mais — Ciência, PDF, FAQ Determinístico e Retenção LGPD', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('gera hash determinístico ao confirmar ciência e mantém idempotência por versão', async () => {
    mockPrisma.aprendaMaisTema.findFirst.mockResolvedValue({
      id: 'tema-1',
      tenantId: 'tenant-7ri',
      versao: 1,
      hashConteudo: 'hash-tema-v1',
      status: 'PUBLICADO',
    });
    mockPrisma.aprendaMaisCiencia.findUnique.mockResolvedValueOnce(null);
    mockPrisma.aprendaMaisCiencia.create.mockImplementationOnce(async ({ data }) => ({
      id: 'cie-1',
      ...data,
    }));

    const first = await recordTemaViewOrCiencia({
      tenantId: 'tenant-7ri',
      userId: 'user-1',
      temaId: 'tema-1',
      action: 'CONFIRM',
      ip: '10.0.0.5',
      userAgent: 'Vitest',
    });

    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.alreadyConfirmed).toBe(false);
      expect(first.ciencia.comprovanteHash).toMatch(/^[a-f0-9]{64}$/);
      expect(first.ciencia.qrCodeUrl).toContain(first.ciencia.comprovanteHash);
    }

    mockPrisma.aprendaMaisCiencia.findUnique.mockResolvedValueOnce({
      id: 'cie-1',
      dataCiencia: new Date('2026-12-11T15:00:00Z'),
      dataVisualizacao: new Date('2026-12-11T14:55:00Z'),
      scrollPercent: 100,
      comprovanteHash: 'existing-hash',
    });
    mockPrisma.aprendaMaisCiencia.update.mockImplementationOnce(async ({ data }) => ({
      id: 'cie-1',
      ...data,
      comprovanteHash: 'existing-hash',
    }));

    const second = await recordTemaViewOrCiencia({
      tenantId: 'tenant-7ri',
      userId: 'user-1',
      temaId: 'tema-1',
      action: 'CONFIRM',
      ip: '10.0.0.5',
      userAgent: 'Vitest',
    });

    expect(second.ok).toBe(true);
    if (second.ok) {
      expect(second.alreadyConfirmed).toBe(true);
    }
  });

  it('gera buffer PDF válido de comprovante de ciência com QR', async () => {
    const pdf = await generateComprovanteCienciaPdfBuffer({
      tenantNome: '7º Oficial de Registro de Imóveis',
      temaTitulo: 'Reforma Tributária — Jan/2027',
      temaSlug: 'reforma-tributaria-jan-2027',
      temaVersao: 1,
      temaHash: 'a'.repeat(64),
      colaboradorNome: 'Maria Financeiro',
      colaboradorEmail: 'maria@7ri.local',
      departamento: 'Financeiro',
      dataCienciaIso: '2026-12-11T15:00:00.000Z',
      comprovanteHash: 'b'.repeat(64),
      qrCodeUrl: `https://fiorix.app/verifica/${'b'.repeat(64)}`,
    });

    expect(pdf.byteLength).toBeGreaterThan(1000);
    expect(Buffer.from(pdf.slice(0, 5)).toString('ascii')).toBe('%PDF-');
  });

  it('mascara CPF/CNPJ/protocolo e descarta citações fora do catálogo do banco', () => {
    const masked = maskPiiFromQuestion(
      'CPF 123.456.789-00 e CNPJ 12.345.678/0001-99 no protocolo nº 652133 sobre tabela 11/12/2026'
    );
    expect(masked.masked).toBe(true);
    expect(masked.maskedText).not.toContain('123.456.789-00');
    expect(masked.maskedText).not.toContain('12.345.678/0001-99');
    expect(masked.maskedText).not.toContain('652133');

    const res = answerFromDeterministicFaq({
      pergunta: 'Como funciona a tabela de 11/12/2026 sem Municipio no ISS?',
      faqs: [
        {
          id: 'faq-1',
          slug: 'tabela-11-12',
          pergunta: 'Tabela 11/12/2026 exclui Município',
          palavrasChave: ['11/12/2026', 'municipio', 'tabela'],
          resumoPratico: ['IBS e CBS incidem sobre todas as colunas exceto Município.'],
          normaIds: ['norma-real', 'norma-inventada'],
          exemploTipo: 'TABELA_11_12_2026',
        },
      ],
      normasDisponiveis: [
        {
          id: 'norma-real',
          titulo: 'Lei Estadual SP 11.331/2002',
          fonteUrl: 'https://www.al.sp.gov.br/repositorio/legislacao/lei/2002/lei-11331-26.12.2002.html',
          status: 'VALIDADO',
        },
      ],
    });

    expect(res.encontrouBase).toBe(true);
    expect(res.baseLegal.map((b) => b.normaId)).toEqual(['norma-real']);
    expect(res.exemploNumerico.length).toBeGreaterThan(0);
  });

  it('calcula cutoffs de retenção LGPD (5 anos e 12 meses) e filtra por tenantId no expurgo', async () => {
    const ref = new Date('2027-01-01T00:00:00.000Z');
    const cutoffs = computeRetentionCutoffs(ref);
    expect(cutoffs.dozeMesesCutoff.toISOString()).toBe('2026-01-01T00:00:00.000Z');
    expect(cutoffs.cincoAnosCutoff.getUTCFullYear()).toBe(2022);

    mockPrisma.aprendaMaisSimulacao.count.mockResolvedValueOnce(2);
    mockPrisma.aprendaMaisCiencia.count.mockResolvedValueOnce(1);
    mockPrisma.aprendaMaisAgendaVinculo.count.mockResolvedValueOnce(0);
    mockPrisma.aprendaMaisSyncLog.count.mockResolvedValueOnce(4);

    const preview = await previewRetentionPurge('tenant-a', ref);
    expect(preview.simulacoesExpiradas).toBe(2);
    expect(preview.cienciasExpiradas).toBe(1);

    mockPrisma.aprendaMaisSimulacao.deleteMany.mockResolvedValueOnce({ count: 2 });
    mockPrisma.aprendaMaisCiencia.deleteMany.mockResolvedValueOnce({ count: 1 });
    mockPrisma.aprendaMaisAgendaVinculo.deleteMany.mockResolvedValueOnce({ count: 0 });

    const purged = await executeRetentionPurge('tenant-a', false, ref);
    expect(purged).toEqual({
      simulacoesRemovidas: 2,
      cienciasRemovidas: 1,
      vinculosRemovidos: 0,
      syncLogsRemovidos: 0,
    });
    expect(mockPrisma.aprendaMaisCiencia.deleteMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tenantId: 'tenant-a' }),
      })
    );
  });

  it('trata corrida concorrente P2002 na criação simultânea de registro VIEW sem retornar erro 500', async () => {
    mockPrisma.aprendaMaisTema.findFirst.mockResolvedValue({
      id: 'tema-1',
      tenantId: 'tenant-7ri',
      versao: 1,
      hashConteudo: 'hash-tema-v1',
      status: 'PUBLICADO',
    });
    mockPrisma.aprendaMaisCiencia.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: 'cie-race',
        dataCiencia: null,
        dataVisualizacao: new Date('2026-12-11T15:00:00Z'),
        scrollPercent: 20,
        comprovanteHash: 'race-hash',
      });
    mockPrisma.aprendaMaisCiencia.create.mockRejectedValueOnce({ code: 'P2002' });
    mockPrisma.aprendaMaisCiencia.update.mockResolvedValueOnce({
      id: 'cie-race',
      dataCiencia: null,
      dataVisualizacao: new Date('2026-12-11T15:00:00Z'),
      scrollPercent: 20,
      comprovanteHash: 'race-hash',
    });

    const raceRes = await recordTemaViewOrCiencia({
      tenantId: 'tenant-7ri',
      userId: 'user-1',
      temaId: 'tema-1',
      action: 'VIEW',
      scrollPercent: 20,
      ip: '10.0.0.5',
      userAgent: 'Vitest',
    });

    expect(raceRes.ok).toBe(true);
    if (raceRes.ok) {
      expect(raceRes.ciencia.id).toBe('cie-race');
    }
  });
});
