import { describe, expect, it } from 'vitest';
import {
  FIORIX_CHAT_GEMINI_MODELS,
  FIORIX_IT_GEMINI_MODELS,
} from '@/lib/agent/gemini-models';
import {
  deveRecarregarMatriculaAposDossie,
  normalizarDigitosMatricula,
} from '@/lib/qualificacao-registral/mesa-prefetch';
import { checkRateLimit } from '@/lib/security/rate-limit';

describe('Modelos Gemini ativos', () => {
  it('não contém modelos inválidos (3.*) nem legados (1.5-*)', () => {
    const todos = [...FIORIX_CHAT_GEMINI_MODELS, ...FIORIX_IT_GEMINI_MODELS];
    expect(todos.length).toBeGreaterThanOrEqual(2);
    for (const model of todos) {
      expect(model).not.toMatch(/gemini-3\./i);
      expect(model).not.toMatch(/gemini-1\.5-/i);
      expect(model).toMatch(/^gemini-2\.5-/);
    }
  });

  it('mantém fallback válido no chat e no gerador de IT', () => {
    expect(FIORIX_CHAT_GEMINI_MODELS).toEqual(['gemini-2.5-flash-lite', 'gemini-2.5-flash']);
    expect(FIORIX_IT_GEMINI_MODELS).toEqual(['gemini-2.5-flash', 'gemini-2.5-flash-lite']);
  });
});

describe('Prefetch paralelo de matrícula (.KEN) na Mesa de Qualificação', () => {
  it('normaliza dígitos removendo pontuação e zeros à esquerda', () => {
    expect(normalizarDigitosMatricula('0042.212')).toBe('42212');
    expect(normalizarDigitosMatricula('Mat. 00036915')).toBe('36915');
    expect(normalizarDigitosMatricula('000')).toBe('');
    expect(normalizarDigitosMatricula(null)).toBe('');
  });

  it('evita recarregar quando a matrícula do dossiê é igual ao pré-carregamento', () => {
    expect(deveRecarregarMatriculaAposDossie('0042212', '42.212')).toBe(false);
    expect(deveRecarregarMatriculaAposDossie('239411', '239411')).toBe(false);
  });

  it('solicita recarga quando não houve pré-fetch ou o dossiê/WebRI corrigiu a matrícula', () => {
    expect(deveRecarregarMatriculaAposDossie(null, '42212')).toBe(true);
    expect(deveRecarregarMatriculaAposDossie('36995', '36915')).toBe(true);
  });

  it('não recarrega quando o dossiê não retornou matrícula válida', () => {
    expect(deveRecarregarMatriculaAposDossie('42212', null)).toBe(false);
    expect(deveRecarregarMatriculaAposDossie(null, '')).toBe(false);
  });
});

describe('Rate limit de fichas de matrícula (proteção de egress)', () => {
  it('permite até 120 requisições/min por usuário e bloqueia a 121ª', () => {
    const id = `ficha-matricula:test-tenant:${Date.now()}-${Math.random()}`;
    for (let i = 1; i <= 120; i++) {
      const res = checkRateLimit(id, { windowMs: 60_000, max: 120 });
      expect(res.ok).toBe(true);
      expect(res.remaining).toBe(120 - i);
    }
    const blocked = checkRateLimit(id, { windowMs: 60_000, max: 120 });
    expect(blocked.ok).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect((blocked.retryAfterMs ?? 0)).toBeGreaterThan(0);
  });
});
