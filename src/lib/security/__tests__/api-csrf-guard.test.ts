import { describe, expect, it } from 'vitest';
import { evaluateApiCsrfMiddleware } from '@/lib/security/api-csrf-guard';
import { checkRateLimit } from '@/lib/security/rate-limit';

function makeReq(
  method: string,
  url: string,
  headers: Record<string, string> = {},
): Request {
  return new Request(url, { method, headers });
}

describe('evaluateApiCsrfMiddleware (CSRF centralizado em /api/*)', () => {
  it('permite métodos seguros (GET, HEAD, OPTIONS) sem exigir Origin', () => {
    for (const method of ['GET', 'HEAD', 'OPTIONS']) {
      expect(
        evaluateApiCsrfMiddleware(makeReq(method, 'https://fiorix.app/api/agenda/events'), '/api/agenda/events'),
      ).toEqual({ allowed: true, reason: 'safe_method' });
    }
  });

  it('ignora caminhos fora de /api/*', () => {
    expect(
      evaluateApiCsrfMiddleware(makeReq('POST', 'https://fiorix.app/dashboard'), '/dashboard'),
    ).toEqual({ allowed: true, reason: 'not_api' });
  });

  it('permite rotas máquina-a-máquina e auth isentas mesmo sem Origin', () => {
    const exemptPaths = [
      '/api/auth/callback/credentials',
      '/api/v1/connector/sync',
      '/api/cron/agenda-reminders',
      '/api/telemetry/adoption',
      '/api/google/callback',
    ];
    for (const pathname of exemptPaths) {
      expect(
        evaluateApiCsrfMiddleware(makeReq('POST', `https://fiorix.app${pathname}`), pathname),
      ).toEqual({ allowed: true, reason: 'exempt_path' });
    }
  });

  it('permite requisição autenticada via header x-cron-secret', () => {
    expect(
      evaluateApiCsrfMiddleware(
        makeReq('POST', 'https://fiorix.app/api/bi/produtividade/sync', {
          'x-cron-secret': 'segredo-teste',
        }),
        '/api/bi/produtividade/sync',
      ),
    ).toEqual({ allowed: true, reason: 'cron_secret_header' });
  });

  it('permite mutações com Origin da mesma origem (incluindo proxy Vercel)', () => {
    expect(
      evaluateApiCsrfMiddleware(
        makeReq('POST', 'https://fiorix.app/api/agenda/events', {
          origin: 'https://fiorix.app',
          host: 'fiorix.app',
          'x-forwarded-proto': 'https',
        }),
        '/api/agenda/events',
      ),
    ).toEqual({ allowed: true, reason: 'same_origin' });
  });

  it('bloqueia mutações com Origin externo ou null', () => {
    expect(
      evaluateApiCsrfMiddleware(
        makeReq('POST', 'https://fiorix.app/api/agenda/events', {
          origin: 'https://evil.example',
          host: 'fiorix.app',
        }),
        '/api/agenda/events',
      ),
    ).toEqual({ allowed: false, reason: 'origin_mismatch' });

    expect(
      evaluateApiCsrfMiddleware(
        makeReq('DELETE', 'https://fiorix.app/api/agenda/events/123', {
          origin: 'null',
          host: 'fiorix.app',
        }),
        '/api/agenda/events/123',
      ),
    ).toEqual({ allowed: false, reason: 'origin_mismatch' });
  });

  it('permite fallback por Referer de mesma origem quando Origin estiver ausente', () => {
    expect(
      evaluateApiCsrfMiddleware(
        makeReq('PATCH', 'https://fiorix.app/api/agenda/preferences', {
          referer: 'https://fiorix.app/agenda',
          host: 'fiorix.app',
          'x-forwarded-proto': 'https',
        }),
        '/api/agenda/preferences',
      ),
    ).toEqual({ allowed: true, reason: 'same_origin_referer' });
  });

  it('bloqueia mutações sem Origin e sem Referer válido (ou de outro domínio)', () => {
    expect(
      evaluateApiCsrfMiddleware(
        makeReq('POST', 'https://fiorix.app/api/agenda/events', { host: 'fiorix.app' }),
        '/api/agenda/events',
      ),
    ).toEqual({ allowed: false, reason: 'missing_origin_and_referer' });

    expect(
      evaluateApiCsrfMiddleware(
        makeReq('POST', 'https://fiorix.app/api/agenda/events', {
          referer: 'https://attacker.example/form',
          host: 'fiorix.app',
        }),
        '/api/agenda/events',
      ),
    ).toEqual({ allowed: false, reason: 'missing_origin_and_referer' });
  });
});

describe('Rate limit de its-universal-parser', () => {
  it('permite até 20 requisições/hora por usuário e bloqueia a 21ª', () => {
    const key = `its-universal-parser:test-tenant:${Date.now()}-${Math.random()}`;
    for (let i = 1; i <= 20; i++) {
      expect(checkRateLimit(key, { windowMs: 60 * 60 * 1000, max: 20 }).ok).toBe(true);
    }
    const blocked = checkRateLimit(key, { windowMs: 60 * 60 * 1000, max: 20 });
    expect(blocked.ok).toBe(false);
    expect((blocked.retryAfterMs ?? 0)).toBeGreaterThan(0);
  });
});
