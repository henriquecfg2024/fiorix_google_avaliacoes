import { isSameOriginRequest } from '@/lib/documental/origin';

/**
 * Métodos HTTP mutáveis sujeitos à validação centralizada de mesma origem (CSRF) em `/api/*`.
 */
export const API_CSRF_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Prefixos de API isentos da checagem de Origin/Referer de navegador:
 * autenticação NextAuth, comunicação máquina-a-máquina do FIORIX Connector,
 * cron jobs autenticados por segredo, callback OAuth Google e beacons de telemetria.
 */
export const API_CSRF_EXEMPT_PREFIXES = [
  '/api/auth/',
  '/api/v1/connector/',
  '/api/cron/',
  '/api/google/callback',
  '/api/telemetry/',
] as const;

export type ApiCsrfDecision =
  | { allowed: true; reason: 'not_api' | 'safe_method' | 'exempt_path' | 'cron_secret_header' | 'same_origin' | 'same_origin_referer' }
  | { allowed: false; reason: 'origin_mismatch' | 'missing_origin_and_referer' };

export function isApiCsrfExemptPath(pathname: string): boolean {
  if (pathname === '/api/auth') return true;
  return API_CSRF_EXEMPT_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function isSameOriginFromReferer(req: Request): boolean {
  const rawReferer = req.headers.get('referer')?.trim();
  if (!rawReferer) return false;

  let refererOrigin: string;
  try {
    refererOrigin = new URL(rawReferer).origin;
  } catch {
    return false;
  }

  const headers = new Headers();
  const host = req.headers.get('host');
  const forwardedHost = req.headers.get('x-forwarded-host');
  const forwardedProto = req.headers.get('x-forwarded-proto');
  if (host) headers.set('host', host);
  if (forwardedHost) headers.set('x-forwarded-host', forwardedHost);
  if (forwardedProto) headers.set('x-forwarded-proto', forwardedProto);
  headers.set('origin', refererOrigin);

  return isSameOriginRequest(new Request(req.url, { headers }));
}

/**
 * Avalia se uma requisição mutável em `/api/*` cumpre defesa de mesma origem (CSRF).
 * Reutiliza `isSameOriginRequest` (compatível com proxies Vercel `x-forwarded-host`).
 */
export function evaluateApiCsrfMiddleware(req: Request, pathname: string): ApiCsrfDecision {
  if (!pathname.startsWith('/api/')) {
    return { allowed: true, reason: 'not_api' };
  }
  if (!API_CSRF_METHODS.has(req.method.toUpperCase())) {
    return { allowed: true, reason: 'safe_method' };
  }
  if (isApiCsrfExemptPath(pathname)) {
    return { allowed: true, reason: 'exempt_path' };
  }
  if (req.headers.get('x-cron-secret')?.trim()) {
    return { allowed: true, reason: 'cron_secret_header' };
  }

  if (req.headers.has('origin')) {
    return isSameOriginRequest(req)
      ? { allowed: true, reason: 'same_origin' }
      : { allowed: false, reason: 'origin_mismatch' };
  }

  if (isSameOriginFromReferer(req)) {
    return { allowed: true, reason: 'same_origin_referer' };
  }

  return { allowed: false, reason: 'missing_origin_and_referer' };
}
