/**
 * Radar Normativo anti-SSRF do Aprenda Mais (SPEC §7, §9.4 e §10.3).
 *
 * Regras invioláveis:
 * - Allowlist HTTPS fixa de domínios oficiais.
 * - Resolução DNS prévia com bloqueio de IPs privados/loopback/link-local/reservados.
 * - Redirect manual revalidado a cada salto (máximo 3).
 * - Respeito estrito a robots.txt, rate limit 1 req/s por host, timeout 15s e limite de 5 MB.
 * - Jamais contorna CAPTCHA, paywall ou bloqueio HTTP: registra em SyncLog para inclusão manual.
 */
import dns from 'node:dns';
import net from 'node:net';
import { prisma } from '@/lib/prisma';
import { generateHash } from '@/lib/security/hash';
import { APRENDA_MAIS_ALLOWLIST_HOSTS, NORMA_TIPOS } from './schemas';

export const RADAR_USER_AGENT = 'FIORIX-AprendaMais/1.0';
export const RADAR_TIMEOUT_MS = 15_000;
export const RADAR_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const RADAR_HOST_MIN_INTERVAL_MS = 1_000; // 1 req/s por host

export const RADAR_ALLOWED_HOSTS: ReadonlySet<string> = new Set(APRENDA_MAIS_ALLOWLIST_HOSTS);

export interface OfficialNormaSourceSpec {
  key: string;
  tipo: (typeof NORMA_TIPOS)[number];
  numero: string;
  ano: number;
  orgao: string;
  esfera: 'FEDERAL' | 'ESTADUAL' | 'MUNICIPAL' | 'CORREGEDORIA' | 'CNJ';
  titulo: string;
  ementa: string;
  dataPublicacao: string | null;
  fonteUrl: string;
  fallbackUrls?: readonly string[];
  vincularAoTemaSlug?: string;
  modulosChave?: string[];
}

/**
 * Fontes oficiais com URL confirmada na allowlist HTTPS (SPEC §9.4).
 * Normas sem URL oficial confirmada permanecem na fila manual (`RADAR_MANUAL_QUEUE_REFERENCES`).
 */
export const RADAR_OFFICIAL_SOURCES: readonly OfficialNormaSourceSpec[] = [
  {
    key: 'EC_132_2023',
    tipo: 'EC',
    numero: '132',
    ano: 2023,
    orgao: 'Congresso Nacional',
    esfera: 'FEDERAL',
    titulo: 'Emenda Constitucional nº 132/2023',
    ementa:
      'Altera o Sistema Tributário Nacional e institui o IBS, a CBS e as regras constitucionais de transição (2026–2033).',
    dataPublicacao: '2023-12-21',
    fonteUrl:
      'https://www2.camara.leg.br/legin/fed/emecon/2023/emendaconstitucional-132-20-dezembro-2023-795084-publicacaooriginal-170513-pl.html',
    fallbackUrls: [
      'https://www.planalto.gov.br/ccivil_03/constituicao/emendas/emc/emc132.htm',
    ],
    vincularAoTemaSlug: 'reforma-tributaria-jan-2027',
    modulosChave: ['M1', 'M2', 'M3', 'M4'],
  },
  {
    key: 'LC_214_2025',
    tipo: 'LC',
    numero: '214',
    ano: 2025,
    orgao: 'Presidência da República',
    esfera: 'FEDERAL',
    titulo: 'Lei Complementar nº 214/2025',
    ementa:
      'Institui o IBS, a CBS e o Imposto Seletivo; trata de base de cálculo, não cumulatividade, créditos e split payment gradual.',
    dataPublicacao: '2025-01-16',
    fonteUrl: 'https://legis.senado.leg.br/norma/40180341/publicacao/40181429',
    fallbackUrls: [
      'https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm',
    ],
    vincularAoTemaSlug: 'reforma-tributaria-jan-2027',
    modulosChave: ['M1', 'M2', 'M3', 'M4'],
  },
  {
    key: 'LEI_SP_11331_2002',
    tipo: 'LEI_SP',
    numero: '11.331',
    ano: 2002,
    orgao: 'ALESP',
    esfera: 'ESTADUAL',
    titulo: 'Lei Estadual SP nº 11.331/2002',
    ementa:
      'Dispõe sobre os emolumentos relativos aos atos praticados pelos serviços notariais e de registro no Estado de São Paulo (rateio e critério de arredondamento).',
    dataPublicacao: '2002-12-26',
    fonteUrl: 'https://www.al.sp.gov.br/repositorio/legislacao/lei/2002/lei-11331-26.12.2002.html',
    vincularAoTemaSlug: 'reforma-tributaria-jan-2027',
    modulosChave: ['M1'],
  },
  {
    key: 'PORTAL_NFSE_GOVBR',
    tipo: 'NT_NFSE',
    numero: 'Portal',
    ano: 2026,
    orgao: 'RFB / CGNFSE',
    esfera: 'FEDERAL',
    titulo: 'Portal da Nota Fiscal de Serviço Eletrônica Nacional (NFS-e)',
    ementa:
      'Página oficial com comunicados e referências às Notas Técnicas da NFS-e Padrão Nacional (adequação IBS/CBS).',
    dataPublicacao: null,
    fonteUrl: 'https://www.gov.br/nfse',
    vincularAoTemaSlug: 'reforma-tributaria-jan-2027',
    modulosChave: ['M2', 'M3'],
  },
];

export interface ManualQueueReference {
  referencia: string;
  orgao: string;
  motivo: string;
  tipoSugerido?: string;
  esferaSugerida?: 'FEDERAL' | 'ESTADUAL' | 'MUNICIPAL' | 'CORREGEDORIA' | 'CNJ';
  tituloSugerido?: string;
  ementaSugerida?: string;
}

/**
 * Fontes mencionadas na especificação sem URL direta individual confirmada ou que exigem
 * validação de domínio/ato oficial específico antes de coleta automática.
 */
export const RADAR_MANUAL_QUEUE_REFERENCES: readonly ManualQueueReference[] = [
  {
    referencia: 'Resolução do Senado — Alíquota de Referência 2027 (origem PRS 76/2026)',
    orgao: 'Senado Federal',
    motivo: 'Aguarda publicação oficial e confirmação do link no portal do Senado Federal / DOU.',
    tipoSugerido: 'RESOLUCAO_SENADO',
    esferaSugerida: 'FEDERAL',
    tituloSugerido: 'Resolução do Senado — Alíquota de Referência 2027 (origem PRS 76/2026)',
    ementaSugerida: 'Define a alíquota de referência aplicável em 2027 no âmbito da Reforma Tributária (origem PRS 76/2026).',
  },
  {
    referencia: 'Atos normativos da RFB sobre CBS e cronograma do split payment',
    orgao: 'Receita Federal do Brasil',
    motivo: 'Aguarda publicação e seleção das Instruções Normativas e Portarias específicas da Receita Federal.',
    tipoSugerido: 'IN_RFB',
    esferaSugerida: 'FEDERAL',
    tituloSugerido: 'Atos normativos da RFB sobre CBS e cronograma do split payment',
    ementaSugerida: 'Regulamenta obrigações acessórias da CBS e cronograma de implantação do split payment.',
  },
  {
    referencia: 'Resoluções do Comitê Gestor do IBS (CGIBS)',
    orgao: 'CGIBS',
    motivo: 'Aguarda definição do portal oficial dedicado do Comitê Gestor do IBS para monitoramento automático.',
    tipoSugerido: 'RESOLUCAO_CGIBS',
    esferaSugerida: 'FEDERAL',
    tituloSugerido: 'Resoluções do Comitê Gestor do IBS (CGIBS)',
    ementaSugerida: 'Normas operacionais do Comitê Gestor do IBS com impacto nas rotinas fiscais e emolumentos.',
  },
  {
    referencia: 'Leis Complementares posteriores da Reforma Tributária',
    orgao: 'Congresso Nacional',
    motivo: 'Inclusão após promulgação oficial e conferência jurídica pela equipe do 7º RI.',
    tipoSugerido: 'LC',
    esferaSugerida: 'FEDERAL',
    tituloSugerido: 'Leis Complementares posteriores da Reforma Tributária',
    ementaSugerida: 'Regulamentações complementares supervenientes à LC nº 214/2025.',
  },
  {
    referencia: 'NSCGJ-SP Tomo II, Cap. XX e Provimentos CNJ pertinentes',
    orgao: 'TJSP / CNJ',
    motivo: 'Normas consolidadas em PDF ou alterações de layout DICOGE/Selo Digital para inclusão manual.',
    tipoSugerido: 'PROVIMENTO_CGJSP',
    esferaSugerida: 'CORREGEDORIA',
    tituloSugerido: 'NSCGJ-SP Tomo II, Cap. XX e Provimentos CNJ pertinentes',
    ementaSugerida: 'Atualizações nas Normas de Serviço da Corregedoria Geral da Justiça de SP e Provimentos do CNJ.',
  },
];

export type DnsLookupFn = (
  hostname: string
) => Promise<Array<{ address: string; family: number }>>;

export type FetchLikeFn = (
  input: string,
  init?: RequestInit
) => Promise<Response>;

export interface RadarNetworkDeps {
  dnsLookup?: DnsLookupFn;
  fetchImpl?: FetchLikeFn;
  nowMs?: () => number;
  sleep?: (ms: number) => Promise<void>;
  robotsCache?: Map<string, string[]>;
  hostThrottleMap?: Map<string, number>;
}

const defaultHostThrottleMap = new Map<string, number>();
const defaultRobotsCache = new Map<string, string[]>();

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function defaultDnsLookup(
  hostname: string
): Promise<Array<{ address: string; family: number }>> {
  const results = await dns.promises.lookup(hostname, { all: true });
  return results.map((r) => ({ address: r.address, family: r.family }));
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    value = (value << 8) | n;
  }
  return value >>> 0;
}

function isPrivateIpv4Int(n: number): boolean {
  const b0 = (n >>> 24) & 0xff;
  const b1 = (n >>> 16) & 0xff;
  if (b0 === 0) return true; // 0.0.0.0/8 ("this network")
  if (b0 === 10) return true; // 10.0.0.0/8
  if (b0 === 100 && b1 >= 64 && b1 <= 127) return true; // 100.64.0.0/10 CGNAT
  if (b0 === 127) return true; // 127.0.0.0/8 loopback
  if (b0 === 169 && b1 === 254) return true; // 169.254.0.0/16 link-local / metadata
  if (b0 === 172 && b1 >= 16 && b1 <= 31) return true; // 172.16.0.0/12
  if (b0 === 192 && b1 === 168) return true; // 192.168.0.0/16
  if (b0 === 192 && b1 === 0 && ((n >>> 8) & 0xff) === 0) return true; // 192.0.0.0/24
  if (b0 === 192 && b1 === 0 && ((n >>> 8) & 0xff) === 2) return true; // 192.0.2.0/24 TEST-NET
  if (b0 === 198 && (b1 === 18 || b1 === 19)) return true; // 198.18.0.0/15
  if (b0 >= 224) return true; // multicast & reserved
  return false;
}

/**
 * Bloqueia qualquer IP privado, loopback, link-local, multicast ou reservado (IPv4 e IPv6,
 * incluindo IPv6 mapeado IPv4 `::ffff:x.x.x.x` / hex).
 */
export function isPrivateOrReservedIp(rawIp: string): boolean {
  const cleaned = rawIp.trim().toLowerCase().replace(/%.*$/, '').replace(/^\[|\]$/g, '');
  if (!cleaned) return true;

  if (net.isIPv4(cleaned)) {
    const asInt = ipv4ToInt(cleaned);
    return asInt === null ? true : isPrivateIpv4Int(asInt);
  }

  if (!net.isIPv6(cleaned)) {
    return true;
  }

  if (cleaned === '::' || cleaned === '::1') return true;
  if (cleaned.startsWith('fc') || cleaned.startsWith('fd')) return true; // fc00::/7 ULA
  if (/^fe[89ab][0-9a-f]:/i.test(cleaned) || /^fe[89ab][0-9a-f]$/i.test(cleaned)) {
    return true; // fe80::/10 link-local
  }
  if (cleaned.startsWith('ff')) return true; // multicast

  // ::ffff:127.0.0.1 ou ::ffff:7f00:1
  if (cleaned.startsWith('::ffff:')) {
    const tail = cleaned.slice('::ffff:'.length);
    if (net.isIPv4(tail)) {
      const asInt = ipv4ToInt(tail);
      return asInt === null ? true : isPrivateIpv4Int(asInt);
    }
    const hexParts = tail.split(':');
    if (hexParts.length === 2 && /^[0-9a-f]{1,4}$/.test(hexParts[0]) && /^[0-9a-f]{1,4}$/.test(hexParts[1])) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      const asInt = (((hi & 0xffff) << 16) | (lo & 0xffff)) >>> 0;
      return isPrivateIpv4Int(asInt);
    }
    return true;
  }

  return false;
}

export interface ValidatedRadarUrlResult {
  url: URL;
  hostname: string;
  resolvedIps: string[];
}

export async function validateRadarUrl(
  rawUrl: string,
  deps?: { dnsLookup?: DnsLookupFn }
): Promise<ValidatedRadarUrlResult> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('URL inválida para coleta oficial.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error(`Esquema não permitido (${parsed.protocol}); somente HTTPS é aceito.`);
  }
  if (parsed.username || parsed.password) {
    throw new Error('Credenciais embutidas na URL não são permitidas.');
  }
  if (parsed.port && parsed.port !== '443') {
    throw new Error(`Porta não permitida (${parsed.port}); somente porta 443 padrão.`);
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!RADAR_ALLOWED_HOSTS.has(hostname)) {
    throw new Error(`Host fora da allowlist oficial (${hostname}).`);
  }

  if (net.isIP(hostname) !== 0) {
    throw new Error('Endereços IP literais não são permitidos; utilize apenas domínios da allowlist.');
  }

  const dnsLookup = deps?.dnsLookup ?? defaultDnsLookup;
  const resolved = await dnsLookup(hostname);
  if (!resolved || resolved.length === 0) {
    throw new Error(`DNS não retornou endereços válidos para ${hostname}.`);
  }

  const ips = resolved.map((r) => r.address);
  for (const ip of ips) {
    if (isPrivateOrReservedIp(ip)) {
      throw new Error(`Acesso bloqueado: ${hostname} resolveu para IP privado/reservado (${ip}).`);
    }
  }

  return { url: parsed, hostname, resolvedIps: ips };
}

export function parseRobotsDisallowPaths(robotsTxt: string): string[] {
  const lines = robotsTxt.split(/\r?\n/);
  const disallowed: string[] = [];
  let inRelevantGroup = false;

  for (const rawLine of lines) {
    const noComment = rawLine.replace(/#.*$/, '').trim();
    if (!noComment) continue;
    const colon = noComment.indexOf(':');
    if (colon <= 0) continue;

    const field = noComment.slice(0, colon).trim().toLowerCase();
    const val = noComment.slice(colon + 1).trim();

    if (field === 'user-agent') {
      const agent = val.toLowerCase();
      inRelevantGroup = agent === '*' || agent.startsWith('fiorix-aprendamais');
    } else if (field === 'disallow' && inRelevantGroup && val) {
      disallowed.push(val);
    }
  }

  return disallowed;
}

export function isPathAllowedByRobots(pathname: string, disallowedPrefixes: string[]): boolean {
  for (const prefix of disallowedPrefixes) {
    if (prefix === '/') return false;
    if (pathname.startsWith(prefix)) return false;
  }
  return true;
}

async function waitForHostRateLimit(host: string, deps?: RadarNetworkDeps): Promise<void> {
  const map = deps?.hostThrottleMap ?? defaultHostThrottleMap;
  const nowFn = deps?.nowMs ?? (() => Date.now());
  const sleepFn = deps?.sleep ?? defaultSleep;

  const last = map.get(host) ?? 0;
  const elapsed = nowFn() - last;
  if (last > 0 && elapsed < RADAR_HOST_MIN_INTERVAL_MS) {
    await sleepFn(RADAR_HOST_MIN_INTERVAL_MS - elapsed);
  }
  map.set(host, nowFn());
}

async function readResponseWithSizeLimit(
  response: Response,
  maxBytes: number
): Promise<Uint8Array> {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new Error(`Documento excede o limite de ${(maxBytes / (1024 * 1024)).toFixed(0)} MB (${declared} bytes declarados).`);
    }
  }

  if (!response.body) {
    const buf = new Uint8Array(await response.arrayBuffer());
    if (buf.byteLength > maxBytes) {
      throw new Error(`Documento excede o limite de ${(maxBytes / (1024 * 1024)).toFixed(0)} MB.`);
    }
    return buf;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error(`Documento excede o limite de ${(maxBytes / (1024 * 1024)).toFixed(0)} MB.`);
      }
      chunks.push(value);
    }
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return merged;
}

function normalizeCharsetLabel(raw: string | null | undefined): string {
  const clean = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/["']/g, '');
  if (!clean) return 'utf-8';
  if (clean === 'iso-8859-1' || clean === 'iso8859-1' || clean === 'latin1' || clean === 'cp1252') {
    return 'windows-1252';
  }
  if (clean === 'utf8') return 'utf-8';
  return clean;
}

export function detectAndDecodeBytes(
  bytes: Uint8Array,
  contentTypeHeader?: string | null
): { text: string; charset: string } {
  // 1. Content-Type header
  const headerMatch = /charset\s*=\s*([^\s;]+)/i.exec(contentTypeHeader ?? '');
  let charset = headerMatch ? normalizeCharsetLabel(headerMatch[1]) : '';

  // 2. HTML <meta> no cabeçalho ASCII inicial caso header não especifique
  if (!charset) {
    const headAscii = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
    const metaCharset =
      /<meta[^>]+charset\s*=\s*["']?\s*([a-z0-9_-]+)/i.exec(headAscii) ||
      /<meta[^>]+http-equiv\s*=\s*["']?content-type["']?[^>]+content\s*=\s*["'][^"']*charset=([a-z0-9_-]+)/i.exec(
        headAscii
      );
    if (metaCharset?.[1]) {
      charset = normalizeCharsetLabel(metaCharset[1]);
    }
  }

  if (!charset) {
    charset = 'utf-8';
  }

  try {
    const decoder = new TextDecoder(charset, { fatal: false });
    return { text: decoder.decode(bytes), charset };
  } catch {
    return {
      text: new TextDecoder('windows-1252', { fatal: false }).decode(bytes),
      charset: 'windows-1252',
    };
  }
}

export async function checkRobotsTxtAllowed(
  targetUrl: URL,
  deps?: RadarNetworkDeps
): Promise<{ allowed: boolean; reason?: string }> {
  const cache = deps?.robotsCache ?? defaultRobotsCache;
  const hostKey = targetUrl.origin;

  let disallowed = cache.get(hostKey);
  if (!disallowed) {
    const robotsUrl = `${targetUrl.origin}/robots.txt`;
    try {
      await validateRadarUrl(robotsUrl, deps);
      await waitForHostRateLimit(targetUrl.hostname, deps);

      const fetchFn = deps?.fetchImpl ?? ((u: string, init?: RequestInit) => fetch(u, init));
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5_000);
      try {
        const res = await fetchFn(robotsUrl, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: { 'User-Agent': RADAR_USER_AGENT },
        });
        if (res.status >= 200 && res.status < 300) {
          const bytes = await readResponseWithSizeLimit(res, 256 * 1024);
          const { text } = detectAndDecodeBytes(bytes, res.headers.get('content-type'));
          disallowed = parseRobotsDisallowPaths(text);
        } else {
          disallowed = [];
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      disallowed = [];
    }
    cache.set(hostKey, disallowed);
  }

  if (!isPathAllowedByRobots(targetUrl.pathname, disallowed)) {
    return { allowed: false, reason: 'Coleta bloqueada por robots.txt da fonte oficial.' };
  }
  return { allowed: true };
}

function looksLikeAntiBotOrPaywall(statusCode: number, htmlOrText: string): string | null {
  if (statusCode === 401 || statusCode === 403 || statusCode === 407 || statusCode === 429 || statusCode === 451) {
    return `Acesso restrito pela fonte oficial (HTTP ${statusCode}).`;
  }
  const lower = htmlOrText.slice(0, 12_000).toLowerCase();
  if (
    lower.includes('cf-turnstile') ||
    lower.includes('g-recaptcha') ||
    lower.includes('hcaptcha') ||
    lower.includes('just a moment...') ||
    lower.includes('verify you are human') ||
    lower.includes('enable javascript and cookies to continue')
  ) {
    return 'Desafio anti-bot ou CAPTCHA detectado na fonte oficial (inclusão manual necessária).';
  }
  return null;
}

export type SafeFetchDocumentResult =
  | {
      ok: true;
      finalUrl: string;
      statusCode: number;
      charset: string;
      rawHtml: string;
      contentType: string;
    }
  | {
      ok: false;
      blocked: boolean;
      statusCode?: number;
      reason: string;
    };

export async function safeFetchOfficialDocument(
  rawUrl: string,
  deps?: RadarNetworkDeps
): Promise<SafeFetchDocumentResult> {
  let currentUrl = rawUrl;
  const maxRedirects = 3;
  const fetchFn = deps?.fetchImpl ?? ((u: string, init?: RequestInit) => fetch(u, init));

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    let validated: ValidatedRadarUrlResult;
    try {
      validated = await validateRadarUrl(currentUrl, deps);
    } catch (err) {
      return {
        ok: false,
        blocked: true,
        reason: err instanceof Error ? err.message : 'URL bloqueada pela política anti-SSRF.',
      };
    }

    const robots = await checkRobotsTxtAllowed(validated.url, deps);
    if (!robots.allowed) {
      return {
        ok: false,
        blocked: true,
        reason: robots.reason ?? 'Bloqueado por robots.txt.',
      };
    }

    await waitForHostRateLimit(validated.hostname, deps);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), RADAR_TIMEOUT_MS);

    let res: Response;
    try {
      res = await fetchFn(validated.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': RADAR_USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
        },
      });
    } catch (err) {
      clearTimeout(timer);
      const cause =
        err instanceof Error && 'cause' in err
          ? (err as { cause?: unknown }).cause
          : undefined;
      const causeDetail =
        cause instanceof Error
          ? cause.message
          : cause && typeof cause === 'object'
            ? String(
                (cause as { code?: unknown; message?: unknown }).code ??
                  (cause as { message?: unknown }).message ??
                  ''
              ).trim()
            : '';
      const baseMsg =
        err instanceof Error && err.name === 'AbortError'
          ? `Timeout de ${RADAR_TIMEOUT_MS / 1000}s ao consultar ${validated.hostname}.`
          : err instanceof Error
            ? err.message
            : 'Erro de rede na coleta oficial.';
      const msg =
        causeDetail && !baseMsg.includes(causeDetail)
          ? `${baseMsg} (${causeDetail})`
          : baseMsg;
      return { ok: false, blocked: false, reason: msg };
    }

    if (res.status >= 300 && res.status < 400) {
      clearTimeout(timer);
      const location = res.headers.get('location');
      if (!location) {
        return {
          ok: false,
          blocked: true,
          statusCode: res.status,
          reason: `Redirecionamento HTTP ${res.status} sem cabeçalho Location.`,
        };
      }
      if (hop === maxRedirects) {
        return {
          ok: false,
          blocked: true,
          statusCode: res.status,
          reason: 'Limite máximo de redirecionamentos atingido.',
        };
      }
      try {
        currentUrl = new URL(location, validated.url).toString();
      } catch {
        return {
          ok: false,
          blocked: true,
          reason: 'Cabeçalho Location inválido no redirecionamento.',
        };
      }
      continue;
    }

    let bytes: Uint8Array;
    try {
      bytes = await readResponseWithSizeLimit(res, RADAR_MAX_BYTES);
    } catch (err) {
      clearTimeout(timer);
      return {
        ok: false,
        blocked: true,
        statusCode: res.status,
        reason: err instanceof Error ? err.message : 'Falha ao ler resposta oficial.',
      };
    } finally {
      clearTimeout(timer);
    }

    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.toLowerCase().includes('application/pdf')) {
      return {
        ok: false,
        blocked: true,
        statusCode: res.status,
        reason: 'Documento em PDF requer extração/curadoria manual.',
      };
    }

    const { text, charset } = detectAndDecodeBytes(bytes, contentType);
    const blockReason = looksLikeAntiBotOrPaywall(res.status, text);
    if (blockReason) {
      return {
        ok: false,
        blocked: true,
        statusCode: res.status,
        reason: blockReason,
      };
    }

    if (res.status < 200 || res.status >= 300) {
      return {
        ok: false,
        blocked: false,
        statusCode: res.status,
        reason: `Fonte oficial retornou HTTP ${res.status}.`,
      };
    }

    return {
      ok: true,
      finalUrl: validated.url.toString(),
      statusCode: res.status,
      charset,
      rawHtml: text,
      contentType,
    };
  }

  return { ok: false, blocked: true, reason: 'Fluxo de coleta encerrado sem resposta válida.' };
}

function decodeHtmlEntities(input: string): string {
  const named: Record<string, string> = {
    '&nbsp;': ' ',
    '&amp;': '&',
    '&lt;': '<',
    '&gt;': '>',
    '&quot;': '"',
    '&#39;': "'",
    '&apos;': "'",
    '&ordm;': 'º',
    '&ordf;': 'ª',
    '&sect;': '§',
    '&ndash;': '–',
    '&mdash;': '—',
    '&lsquo;': '‘',
    '&rsquo;': '’',
    '&ldquo;': '“',
    '&rdquo;': '”',
    '&aacute;': 'á',
    '&Aacute;': 'Á',
    '&agrave;': 'à',
    '&Agrave;': 'À',
    '&acirc;': 'â',
    '&Acirc;': 'Â',
    '&atilde;': 'ã',
    '&Atilde;': 'Ã',
    '&eacute;': 'é',
    '&Eacute;': 'É',
    '&ecirc;': 'ê',
    '&Ecirc;': 'Ê',
    '&iacute;': 'í',
    '&Iacute;': 'Í',
    '&oacute;': 'ó',
    '&Oacute;': 'Ó',
    '&ocirc;': 'ô',
    '&Ocirc;': 'Ô',
    '&otilde;': 'õ',
    '&Otilde;': 'Õ',
    '&uacute;': 'ú',
    '&Uacute;': 'Ú',
    '&uuml;': 'ü',
    '&Uuml;': 'Ü',
    '&ccedil;': 'ç',
    '&Ccedil;': 'Ç',
  };

  return input
    .replace(/&[a-zA-Z0-9]+;/g, (entity) => named[entity] ?? entity)
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    });
}

export function htmlToCleanPlainText(html: string): string {
  const withoutScripts = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<head\b[\s\S]*?<\/head>/gi, ' ');

  const withBreaks = withoutScripts
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|li|tr|h[1-6]|section|article|blockquote)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const decoded = decodeHtmlEntities(withBreaks);
  const lines = decoded
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0);

  return lines.join('\n');
}

export interface ParsedDispositivo {
  rotulo: string;
  ordem: number;
  texto: string;
}

const ART_HEADER_RE = /^(Art\.?\s*\d+(?:-[A-Z0-9]+)?[º°.]?|Artigo\s+\d+[º°.]?)\s*(.*)$/i;
const PAR_HEADER_RE = /^(§\s*\d+[º°.]?|Par[áa]grafo\s+[úu]nico\.?)\s*(.*)$/i;

/**
 * Divide o texto limpo da norma em dispositivos (Art., §, Parágrafo único, e quando dentro de
 * artigos longos, sub-blocos preservando os incisos e alíneas associados).
 */
export function parseDispositivosFromText(
  plainText: string,
  maxItems = 800
): ParsedDispositivo[] {
  const lines = plainText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items: ParsedDispositivo[] = [];
  let currentArt = '';
  let currentRotulo = '';
  let buffer: string[] = [];

  const flush = () => {
    const joined = buffer.join('\n').trim();
    if (!joined) return;
    if (items.length < maxItems) {
      items.push({
        rotulo: (currentRotulo || `Trecho ${items.length + 1}`).slice(0, 120),
        ordem: items.length + 1,
        texto: joined.slice(0, 8000),
      });
    }
    buffer = [];
  };

  for (const line of lines) {
    const artMatch = ART_HEADER_RE.exec(line);
    if (artMatch) {
      flush();
      const rawLabel = artMatch[1].replace(/\s+/g, ' ').replace(/\.$/, '');
      currentArt = rawLabel
        .replace(/^artigo\s+/i, 'Art. ')
        .replace(/^art\.?\s*/i, 'Art. ');
      currentRotulo = currentArt;
      buffer.push(line);
      continue;
    }

    const parMatch = PAR_HEADER_RE.exec(line);
    if (parMatch && currentArt) {
      flush();
      const subLabel = parMatch[1].replace(/\s+/g, ' ').replace(/\.$/, '');
      currentRotulo = `${currentArt}, ${subLabel}`;
      buffer.push(line);
      continue;
    }

    if (!currentRotulo && items.length === 0 && buffer.length === 0) {
      currentRotulo = 'Preâmbulo / Ementa';
    }
    buffer.push(line);
  }
  flush();

  if (items.length === 0 && plainText.trim()) {
    const chunks = plainText.trim().match(/[\s\S]{1,2500}/g) ?? [];
    return chunks.slice(0, 50).map((chunk, idx) => ({
      rotulo: chunks.length > 1 ? `Texto (${idx + 1}/${chunks.length})` : 'Texto integral',
      ordem: idx + 1,
      texto: chunk.trim(),
    }));
  }

  return items;
}

export function diffDispositivos(
  previous: Array<{ rotulo: string; texto: string }>,
  next: Array<{ rotulo: string; texto: string }>
): { dispositivosAlterados: string[]; resumoAlteracao: string } {
  if (previous.length === 0) {
    const sample = next.slice(0, 5).map((d) => d.rotulo);
    return {
      dispositivosAlterados: next.slice(0, 50).map((d) => d.rotulo),
      resumoAlteracao: `Carga inicial: ${next.length} dispositivo(s) indexado(s)${
        sample.length > 0 ? ` (${sample.join(', ')})` : ''
      }.`,
    };
  }

  const prevMap = new Map(previous.map((d) => [d.rotulo, generateHash(d.texto)]));
  const nextMap = new Map(next.map((d) => [d.rotulo, generateHash(d.texto)]));

  const alterados: string[] = [];
  let incluidos = 0;
  let modificados = 0;
  let removidos = 0;

  for (const [rotulo, hash] of nextMap.entries()) {
    const oldHash = prevMap.get(rotulo);
    if (!oldHash) {
      incluidos += 1;
      alterados.push(rotulo);
    } else if (oldHash !== hash) {
      modificados += 1;
      alterados.push(rotulo);
    }
  }

  for (const rotulo of prevMap.keys()) {
    if (!nextMap.has(rotulo)) {
      removidos += 1;
      alterados.push(rotulo);
    }
  }

  if (alterados.length === 0) {
    return {
      dispositivosAlterados: [],
      resumoAlteracao: `Atualização textual sem mudança estrutural nos ${next.length} dispositivo(s).`,
    };
  }

  const sample = alterados.slice(0, 8).join(', ');
  const suffix = alterados.length > 8 ? ` (+${alterados.length - 8})` : '';
  const resumoAlteracao =
    `Alteração detectada: ${incluidos} incluído(s), ${modificados} modificado(s), ${removidos} removido(s). ` +
    `Dispositivos: ${sample}${suffix}.`;

  return {
    dispositivosAlterados: alterados.slice(0, 50),
    resumoAlteracao,
  };
}

export async function upsertIngestedNorma(params: {
  source: OfficialNormaSourceSpec;
  plainText: string;
  dispositivos: ParsedDispositivo[];
  now?: Date;
}) {
  const now = params.now ?? new Date();
  const cleanText = params.plainText.trim();
  const hashConteudo = generateHash(cleanText);
  const dataPublicacao = params.source.dataPublicacao
    ? new Date(`${params.source.dataPublicacao}T00:00:00.000Z`)
    : null;

  const existing = await prisma.aprendaMaisNorma.findUnique({
    where: {
      tipo_numero_ano_orgao: {
        tipo: params.source.tipo,
        numero: params.source.numero,
        ano: params.source.ano,
        orgao: params.source.orgao,
      },
    },
    include: {
      dispositivos: {
        orderBy: { ordem: 'asc' },
        select: { rotulo: true, texto: true },
      },
      versoes: {
        orderBy: { versao: 'desc' },
        take: 1,
        select: { versao: true },
      },
    },
  });

  if (!existing) {
    const created = await prisma.aprendaMaisNorma.create({
      data: {
        tipo: params.source.tipo,
        numero: params.source.numero,
        ano: params.source.ano,
        orgao: params.source.orgao,
        esfera: params.source.esfera,
        titulo: params.source.titulo,
        ementa: params.source.ementa,
        dataPublicacao,
        fonteUrl: params.source.fonteUrl,
        hashConteudo,
        textoIntegral: cleanText,
        status: 'A_VALIDAR',
        coletadoEm: now,
      },
    });

    if (params.dispositivos.length > 0) {
      await prisma.aprendaMaisDispositivo.createMany({
        data: params.dispositivos.map((d) => ({
          normaId: created.id,
          rotulo: d.rotulo,
          ordem: d.ordem,
          texto: d.texto,
        })),
      });
    }

    const initialDiff = diffDispositivos([], params.dispositivos);
    await prisma.aprendaMaisNormaVersao.create({
      data: {
        normaId: created.id,
        versao: 1,
        hashConteudo,
        coletadoEm: now,
        dispositivosAlterados: initialDiff.dispositivosAlterados,
        resumoAlteracao: initialDiff.resumoAlteracao,
      },
    });

    return {
      action: 'NOVA' as const,
      normaId: created.id,
      versao: 1,
      dispositivosCount: params.dispositivos.length,
    };
  }

  // Idempotente: mesmo hash E dispositivos já indexados -> não cria versão nova nem derruba status
  if (existing.hashConteudo === hashConteudo && existing.dispositivos.length > 0) {
    return {
      action: 'INALTRADA' as const,
      normaId: existing.id,
      versao: existing.versoes[0]?.versao ?? 1,
      dispositivosCount: existing.dispositivos.length,
    };
  }

  const isFirstRealText = existing.textoIntegral.trim().length === 0;
  const nextVersao = (existing.versoes[0]?.versao ?? 0) + 1;
  const prevDispsForDiff = isFirstRealText ? [] : existing.dispositivos;
  const diff = diffDispositivos(prevDispsForDiff, params.dispositivos);

  await prisma.$transaction(async (tx) => {
    await tx.aprendaMaisDispositivo.deleteMany({
      where: { normaId: existing.id },
    });

    if (params.dispositivos.length > 0) {
      await tx.aprendaMaisDispositivo.createMany({
        data: params.dispositivos.map((d) => ({
          normaId: existing.id,
          rotulo: d.rotulo,
          ordem: d.ordem,
          texto: d.texto,
        })),
      });
    }

    await tx.aprendaMaisNormaVersao.create({
      data: {
        normaId: existing.id,
        versao: nextVersao,
        hashConteudo,
        coletadoEm: now,
        dispositivosAlterados: diff.dispositivosAlterados,
        resumoAlteracao: diff.resumoAlteracao,
      },
    });

    await tx.aprendaMaisNorma.update({
      where: { id: existing.id },
      data: {
        fonteUrl: params.source.fonteUrl,
        hashConteudo,
        textoIntegral: cleanText,
        coletadoEm: now,
        // Sempre volta para A_VALIDAR quando o texto normativo muda (exige nova conferência humana)
        status: 'A_VALIDAR',
        validadoPorId: null,
        validadoEm: null,
      },
    });
  });

  return {
    action: isFirstRealText ? ('NOVA' as const) : ('ALTERADA' as const),
    normaId: existing.id,
    versao: nextVersao,
    dispositivosCount: params.dispositivos.length,
  };
}

export interface RadarSourceExecutionItem {
  key: string;
  titulo: string;
  fonteUrl: string;
  outcome: 'NOVA' | 'ALTERADA' | 'INALTRADA' | 'BLOQUEADA' | 'ERRO';
  dispositivosCount: number;
  versao?: number;
  charset?: string;
  detail?: string;
}

export interface RadarSyncReport {
  dryRun: boolean;
  iniciadoEm: string;
  finalizadoEm: string;
  novas: number;
  alteradas: number;
  inalteradas: number;
  bloqueadas: number;
  erros: number;
  totalDispositivos: number;
  items: RadarSourceExecutionItem[];
  manualQueue: readonly ManualQueueReference[];
  syncLogId?: string;
}

export async function runNormativeRadarSync(options?: {
  dryRun?: boolean;
  sourceKeys?: string[];
  deps?: RadarNetworkDeps;
  now?: Date;
}): Promise<RadarSyncReport> {
  const dryRun = Boolean(options?.dryRun);
  const started = options?.now ?? new Date();
  const sources = options?.sourceKeys?.length
    ? RADAR_OFFICIAL_SOURCES.filter((s) => options.sourceKeys!.includes(s.key))
    : RADAR_OFFICIAL_SOURCES;

  let novas = 0;
  let alteradas = 0;
  let inalteradas = 0;
  let bloqueadas = 0;
  let erros = 0;
  let totalDispositivos = 0;
  const items: RadarSourceExecutionItem[] = [];

  for (const source of sources) {
    const candidateUrls = [source.fonteUrl, ...(source.fallbackUrls ?? [])];
    let fetchResult: SafeFetchDocumentResult = {
      ok: false,
      blocked: false,
      reason: 'Nenhuma URL configurada para esta fonte oficial.',
    };

    for (const candidateUrl of candidateUrls) {
      fetchResult = await safeFetchOfficialDocument(candidateUrl, options?.deps);
      if (fetchResult.ok) break;
      // Bloqueio (robots.txt, CAPTCHA, HTTP 403/429, domínio fora da allowlist): interrompe imediatamente
      if (fetchResult.blocked) break;
    }

    if (!fetchResult.ok) {
      if (fetchResult.blocked) {
        bloqueadas += 1;
        items.push({
          key: source.key,
          titulo: source.titulo,
          fonteUrl: source.fonteUrl,
          outcome: 'BLOQUEADA',
          dispositivosCount: 0,
          detail: fetchResult.reason,
        });
      } else {
        erros += 1;
        items.push({
          key: source.key,
          titulo: source.titulo,
          fonteUrl: source.fonteUrl,
          outcome: 'ERRO',
          dispositivosCount: 0,
          detail: fetchResult.reason,
        });
      }
      continue;
    }

    const effectiveSource: OfficialNormaSourceSpec =
      fetchResult.finalUrl && fetchResult.finalUrl !== source.fonteUrl
        ? { ...source, fonteUrl: fetchResult.finalUrl }
        : source;

    const plainText = htmlToCleanPlainText(fetchResult.rawHtml);
    if (plainText.length < 100) {
      bloqueadas += 1;
      items.push({
        key: source.key,
        titulo: source.titulo,
        fonteUrl: effectiveSource.fonteUrl,
        outcome: 'BLOQUEADA',
        dispositivosCount: 0,
        charset: fetchResult.charset,
        detail: 'Conteúdo textual insuficiente após remoção de marcação HTML.',
      });
      continue;
    }

    const dispositivos = parseDispositivosFromText(plainText);
    totalDispositivos += dispositivos.length;

    if (dryRun) {
      const candidateHash = generateHash(plainText);
      const existing = await prisma.aprendaMaisNorma.findUnique({
        where: {
          tipo_numero_ano_orgao: {
            tipo: source.tipo,
            numero: source.numero,
            ano: source.ano,
            orgao: source.orgao,
          },
        },
        select: { hashConteudo: true, textoIntegral: true, _count: { select: { dispositivos: true } } },
      });

      let outcome: RadarSourceExecutionItem['outcome'] = 'NOVA';
      if (existing) {
        if (existing.hashConteudo === candidateHash && existing._count.dispositivos > 0) {
          outcome = 'INALTRADA';
          inalteradas += 1;
        } else if (existing.textoIntegral.trim().length > 0) {
          outcome = 'ALTERADA';
          alteradas += 1;
        } else {
          outcome = 'NOVA';
          novas += 1;
        }
      } else {
        novas += 1;
      }

      items.push({
        key: source.key,
        titulo: source.titulo,
        fonteUrl: effectiveSource.fonteUrl,
        outcome,
        dispositivosCount: dispositivos.length,
        charset: fetchResult.charset,
      });
      continue;
    }

    try {
      const persisted = await upsertIngestedNorma({
        source: effectiveSource,
        plainText,
        dispositivos,
        now: started,
      });
      if (persisted.action === 'NOVA') novas += 1;
      else if (persisted.action === 'ALTERADA') alteradas += 1;
      else inalteradas += 1;

      items.push({
        key: source.key,
        titulo: source.titulo,
        fonteUrl: effectiveSource.fonteUrl,
        outcome: persisted.action,
        dispositivosCount: persisted.dispositivosCount,
        versao: persisted.versao,
        charset: fetchResult.charset,
      });
    } catch (err) {
      erros += 1;
      items.push({
        key: source.key,
        titulo: source.titulo,
        fonteUrl: effectiveSource.fonteUrl,
        outcome: 'ERRO',
        dispositivosCount: 0,
        detail: err instanceof Error ? err.message : 'Erro ao persistir norma no banco.',
      });
    }
  }

  const finished = new Date();
  let syncLogId: string | undefined;

  if (!dryRun) {
    const errorNotes = items
      .filter((i) => i.outcome === 'BLOQUEADA' || i.outcome === 'ERRO')
      .map((i) => `[${i.outcome}] ${i.key}: ${i.detail ?? ''}`)
      .join(' | ');

    const syncLog = await prisma.aprendaMaisSyncLog.create({
      data: {
        fonte: sources.map((s) => s.key).join(','),
        iniciadoEm: started,
        finalizadoEm: finished,
        novas,
        alteradas,
        bloqueadas: bloqueadas + erros,
        erro: errorNotes || null,
      },
      select: { id: true },
    });
    syncLogId = syncLog.id;
  }

  return {
    dryRun,
    iniciadoEm: started.toISOString(),
    finalizadoEm: finished.toISOString(),
    novas,
    alteradas,
    inalteradas,
    bloqueadas,
    erros,
    totalDispositivos,
    items,
    manualQueue: RADAR_MANUAL_QUEUE_REFERENCES,
    syncLogId,
  };
}
