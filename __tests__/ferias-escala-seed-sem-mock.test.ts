import { describe, it, expect, vi, beforeEach, type Mock } from 'vitest';
import { getEscalaAnual } from '@/lib/ferias/ferias-repository';
import { prisma } from '@/lib/prisma';

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/audit', () => ({ recordAuditLog: vi.fn() }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    $executeRawUnsafe: vi.fn().mockResolvedValue(1),
    $queryRawUnsafe: vi.fn(),
    user: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));

const tenantId = 'tenant-seed';
const ano = 2029;

function mockBancoSemEscala(opts: { falharLeituraEscala?: boolean } = {}) {
  (prisma.$queryRawUnsafe as unknown as Mock).mockImplementation(async (sql: string) => {
    if (sql.includes('fiorix_ferias_publicacao')) {
      return [{ ano, status: 'RASCUNHO', publicado_por: null, publicado_em: null, retirado_em: null }];
    }
    if (sql.includes('fiorix_ferias_escala')) {
      if (opts.falharLeituraEscala) throw new Error('falha simulada de leitura');
      return [];
    }
    return [];
  });
}

describe('Escala anual — inicialização sem dados inventados (Fase 0 / LGPD)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('inclui todos os colaboradores como PENDENTE, sem datas, com setor e cargo do cadastro', async () => {
    mockBancoSemEscala();
    (prisma.user.findMany as unknown as Mock).mockResolvedValue([
      { id: 'u1', name: 'Pessoa Um', email: 'um@cartorio.test', departamento: 'Registro', cargo: 'Escrevente' },
      { id: 'u2', name: 'Pessoa Dois', email: 'dois@cartorio.test', departamento: null, cargo: null },
      { id: 'u3', name: 'Pessoa Três', email: 'tres@cartorio.test', departamento: 'Financeiro', cargo: 'Analista' },
    ]);

    const res = await getEscalaAnual(tenantId, ano, 'rh-1', 'RH');

    expect(res.colaboradores).toHaveLength(3);
    for (const item of res.colaboradores) {
      expect(item.status).toBe('pendente');
      expect(item.p1Inicio).toBe('');
      expect(item.p1Fim).toBe('');
      expect(item.totalDias).toBe(0);
      expect(item.historico?.[0]?.motivo).toContain('aguardando programação pelo RH');
    }
    expect(res.colaboradores.find((c) => c.usuarioId === 'u1')).toMatchObject({ setor: 'Registro', cargo: 'Escrevente' });
    expect(res.colaboradores.find((c) => c.usuarioId === 'u2')).toMatchObject({ setor: 'Geral' });
    expect(res.colaboradores.some((c) => c.status === 'programado' || c.status === 'conflito')).toBe(false);

    // Persistência grava apenas registros pendentes, sem datas
    const inserts = vi.mocked(prisma.$executeRawUnsafe).mock.calls.filter((c) =>
      String(c[0]).includes('INSERT INTO public.fiorix_ferias_escala')
    );
    expect(inserts).toHaveLength(3);
    for (const call of inserts) {
      expect(call[19]).toBe('pendente'); // status
      expect(call[18]).toBe(0); // total_dias
      expect(call[9]).toBe(''); // p1_inicio
    }
  });

  it('não gera nem grava escala quando a leitura da tabela falha', async () => {
    mockBancoSemEscala({ falharLeituraEscala: true });
    (prisma.user.findMany as unknown as Mock).mockResolvedValue([
      { id: 'u1', name: 'Pessoa Um', email: 'um@cartorio.test', departamento: 'Registro', cargo: 'Escrevente' },
    ]);

    const res = await getEscalaAnual(tenantId, ano, 'rh-1', 'RH');

    expect(res.colaboradores).toEqual([]);
    const inserts = vi.mocked(prisma.$executeRawUnsafe).mock.calls.filter((c) =>
      String(c[0]).includes('INSERT INTO public.fiorix_ferias_escala')
    );
    expect(inserts).toHaveLength(0);
  });
});
