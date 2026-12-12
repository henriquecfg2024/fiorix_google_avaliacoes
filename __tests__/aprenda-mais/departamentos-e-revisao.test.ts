import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/prisma', () => ({
  prisma: {
    $queryRaw: vi.fn(),
  },
}));

import {
  canReadTemaByDepartment,
  matchUserDepartamento,
  normalizeDepartmentName,
  resolveDepartamentoNames,
  validateDepartamentoIdsForTenant,
} from '@/lib/aprenda-mais/departamentos';
import {
  canPublishTema,
  computeTemaContentHash,
  validateReviewApproval,
} from '@/lib/aprenda-mais/revisao';
import { prisma } from '@/lib/prisma';

describe('Aprenda Mais — Departamentos', () => {
  const depts = [
    { id: '11111111-1111-4111-8111-111111111111', nome: 'Financeiro', sigla: 'FIN', cor: '#10b981', ativo: true, ordem: 1 },
    { id: '22222222-2222-4222-8222-222222222222', nome: 'Qualificação Registral', sigla: 'QR', cor: '#6366f1', ativo: true, ordem: 2 },
  ];

  it('faz match normalizado de acentos e maiúsculas entre User.departamento e fiorix_departamentos', () => {
    expect(normalizeDepartmentName('  Qualificação   Registral ')).toBe('qualificacao registral');
    expect(matchUserDepartamento('FINANCEIRO', depts)?.id).toBe('11111111-1111-4111-8111-111111111111');
    expect(matchUserDepartamento('Inexistente', depts)).toBeNull();
  });

  it('restringe leitura por departamento exceto para lista vazia (TODOS) ou cross-department', () => {
    expect(
      canReadTemaByDepartment({
        temaDepartamentoIds: [],
        userDepartamentoId: null,
        canCrossDepartments: false,
      })
    ).toBe(true);

    expect(
      canReadTemaByDepartment({
        temaDepartamentoIds: ['11111111-1111-4111-8111-111111111111'],
        userDepartamentoId: null,
        canCrossDepartments: false,
      })
    ).toBe(false);

    expect(
      canReadTemaByDepartment({
        temaDepartamentoIds: ['11111111-1111-4111-8111-111111111111'],
        userDepartamentoId: '22222222-2222-4222-8222-222222222222',
        canCrossDepartments: true,
      })
    ).toBe(true);
  });

  it('valida UUIDs de departamento existentes no tenant e resolve nomes', async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValueOnce(depts);
    const res = await validateDepartamentoIdsForTenant('tenant-1', [
      '11111111-1111-4111-8111-111111111111',
      '99999999-9999-4999-8999-999999999999',
    ]);
    expect(res.valid).toBe(false);
    expect(res.invalidIds).toEqual(['99999999-9999-4999-8999-999999999999']);
    expect(resolveDepartamentoNames([], depts)).toEqual(['Todos os departamentos']);
  });
});

describe('Aprenda Mais — Revisão Obrigatória por Duas Pessoas', () => {
  const payload = {
    titulo: 'Reforma Tributária',
    resumo: 'Resumo completo',
    categoria: 'FISCAL',
    impacto: 'ALTO',
    departamentoIds: [],
    dataEfeito: '2027-01-01',
    exigeCiencia: true,
    ferramentas: ['SIMULADOR_FISCAL_7RI'],
    destaques: ['Sem split payment'],
    modulos: [{ chave: 'M1', ordem: 1, titulo: 'Módulo 1', conteudoMd: 'Conteúdo inicial' }],
    faqs: [],
  };

  it('impede autoaprovação pelo curador ou último editor e exige revisão de mesmo hash', () => {
    const hash = computeTemaContentHash(payload);

    expect(
      validateReviewApproval({
        reviewerUserId: 'user-curador',
        curadorId: 'user-curador',
        status: 'EM_REVISAO',
      }).ok
    ).toBe(false);

    expect(
      validateReviewApproval({
        reviewerUserId: 'user-editor',
        curadorId: 'user-curador',
        ultimoEditorId: 'user-editor',
        status: 'EM_REVISAO',
      }).ok
    ).toBe(false);

    expect(
      validateReviewApproval({
        reviewerUserId: 'user-revisor',
        curadorId: 'user-curador',
        ultimoEditorId: 'user-editor',
        status: 'EM_REVISAO',
      }).ok
    ).toBe(true);

    expect(
      canPublishTema({
        status: 'EM_REVISAO',
        hashConteudo: hash,
        revisadoPorId: 'user-revisor',
        revisaoHash: 'hash-desatualizado',
        curadorId: 'user-curador',
      }).ok
    ).toBe(false);

    expect(
      canPublishTema({
        status: 'EM_REVISAO',
        hashConteudo: hash,
        revisadoPorId: 'user-revisor',
        revisaoHash: hash,
        curadorId: 'user-curador',
      }).ok
    ).toBe(true);
  });
});
