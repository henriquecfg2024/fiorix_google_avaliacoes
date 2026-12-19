import { describe, it, expect } from 'vitest';
import { deveRegistrarCienciaAutomatica } from '@/lib/its/ciencia-automatica';

describe('Minha IT — regra de ciência automática (Fase 0)', () => {
  it('registra automaticamente apenas para o responsável principal fora do modo supervisão', () => {
    expect(deveRegistrarCienciaAutomatica('RESPONSAVEL_PRINCIPAL', false)).toBe(true);
  });

  it('nunca registra em modo supervisão (ADMIN/MASTER vendo IT de outra pessoa)', () => {
    expect(deveRegistrarCienciaAutomatica('RESPONSAVEL_PRINCIPAL', true)).toBe(false);
  });

  it('exige ciência explícita de leitores e corresponsáveis', () => {
    expect(deveRegistrarCienciaAutomatica('LEITOR', false)).toBe(false);
    expect(deveRegistrarCienciaAutomatica('CORRESPONSAVEL', false)).toBe(false);
    expect(deveRegistrarCienciaAutomatica(null, false)).toBe(false);
    expect(deveRegistrarCienciaAutomatica(undefined, false)).toBe(false);
  });
});
