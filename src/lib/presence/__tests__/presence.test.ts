import { describe, expect, it, vi } from 'vitest';

const mockRequireRole = vi.fn();
const mockListOnline = vi.fn();

vi.mock('@/lib/auth-helpers', () => ({
  requireRole: (...args: unknown[]) => mockRequireRole(...args),
}));

vi.mock('@/lib/presence/presence-service', () => ({
  listOnlineUsersForMaster: (...args: unknown[]) => mockListOnline(...args),
}));

import {
  formatOnlineDuration,
  formatPresencePathLabel,
  sanitizePresencePath,
} from '@/lib/presence/formatters';
import { GET } from '@/app/api/master/usuarios-online/route';

describe('formatters de presença', () => {
  it('formata tempo online corretamente', () => {
    expect(formatOnlineDuration(0)).toBe('agora');
    expect(formatOnlineDuration(4)).toBe('agora');
    expect(formatOnlineDuration(42)).toBe('42s');
    expect(formatOnlineDuration(65)).toBe('1min 5s');
    expect(formatOnlineDuration(900)).toBe('15min');
    expect(formatOnlineDuration(3600)).toBe('1h');
    expect(formatOnlineDuration(5040)).toBe('1h 24min');
  });

  it('sanitiza currentPath removendo query/hash e rejeitando URLs externas', () => {
    expect(sanitizePresencePath('/matricula/42212?tab=ocr#topo')).toBe('/matricula/42212');
    expect(sanitizePresencePath('https://evil.example/x')).toBeNull();
    expect(sanitizePresencePath('//evil.example/x')).toBeNull();
    expect(sanitizePresencePath('')).toBeNull();
    expect(sanitizePresencePath(null)).toBeNull();
    expect(sanitizePresencePath('/' + 'a'.repeat(200))?.length).toBe(120);
  });

  it('traduz rotas conhecidas e faz fallback limpo', () => {
    expect(formatPresencePathLabel('/dashboard')).toBe('Início (Minha Mesa)');
    expect(formatPresencePathLabel('/qualificacao-registral/painel-oficial')).toBe('Painel do Oficial');
    expect(formatPresencePathLabel('/qualificacao-registral')).toBe('Assistente Registral');
    expect(formatPresencePathLabel('/matricula/12345')).toBe('Ficha da Matrícula');
    expect(formatPresencePathLabel('/minha-it')).toBe('Minha IT');
    expect(formatPresencePathLabel('/minha-conta')).toBe('Minha Conta');
    expect(formatPresencePathLabel('/outra-rota')).toBe('/outra-rota');
  });
});

describe('GET /api/master/usuarios-online (exclusivo MASTER)', () => {
  it('bloqueia qualquer perfil não-MASTER com HTTP 403 sem consultar o banco', async () => {
    mockRequireRole.mockReset();
    mockListOnline.mockReset();
    mockRequireRole.mockRejectedValueOnce(
      new Error('Acesso negado: Permissão insuficiente para realizar esta operação.'),
    );

    const res = await GET();
    expect(res.status).toBe(403);
    expect(mockRequireRole).toHaveBeenCalledWith('MASTER');
    expect(mockListOnline).not.toHaveBeenCalled();
  });

  it('retorna lista de usuários online para MASTER', async () => {
    mockRequireRole.mockReset();
    mockListOnline.mockReset();
    mockRequireRole.mockResolvedValueOnce({
      id: 'u-master',
      tenantId: 't1',
      role: 'MASTER',
    });
    mockListOnline.mockResolvedValueOnce({
      serverNow: '2026-12-28T19:40:00.000Z',
      onlineWindowSeconds: 120,
      totalOnline: 2,
      users: [
        {
          userId: 'u-master',
          name: 'Henrique Master',
          email: 'admin@fiorix.com.br',
          role: 'MASTER',
          departamento: 'TI',
          currentPath: '/dashboard',
          sessionStartedAt: '2026-12-28T18:30:00.000Z',
          lastSeenAt: '2026-12-28T19:39:50.000Z',
          onlineDurationSeconds: 4200,
          idleSeconds: 10,
        },
      ],
    });

    const res = await GET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; totalOnline: number };
    expect(body.ok).toBe(true);
    expect(body.totalOnline).toBe(2);
    expect(mockListOnline).toHaveBeenCalledWith('t1');
  });
});
