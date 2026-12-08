/**
 * Conversão SIRGAS2000 / WGS84 UTM Fuso 23S <-> Lat/Lon e primitivas geodésicas
 * em TypeScript puro (sem dependências nativas, compatível com Vercel serverless e Node).
 */

export interface GeoBbox {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

export interface GeoMetadataDTO {
  utmPointsCount: number;
  sampleLatLon: Array<[number, number]>; // [lat, lon]
  centroidLatLon: [number, number] | null;
  bboxMatricula: GeoBbox | null;
  areaHaExtraida: number | null;
}

const WGS84_A = 6378137.0;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = 2 * WGS84_F - WGS84_F * WGS84_F;
const WGS84_EP2 = WGS84_E2 / (1 - WGS84_E2);
const UTM_K0 = 0.9996;
const UTM_FE = 500000.0;
const UTM_FN_SOUTH = 10000000.0;
const UTM_23_LON0_RAD = (-45 * Math.PI) / 180;

/**
 * Converte coordenadas UTM Fuso 23S (SIRGAS2000 / WGS84, em metros) para graus decimais (lat, lon).
 */
export function utm23sToLatLon(easting: number, northing: number): { lat: number; lon: number } {
  const x = easting - UTM_FE;
  const y = northing - UTM_FN_SOUTH;
  const m = y / UTM_K0;
  const mu =
    m /
    (WGS84_A *
      (1 -
        WGS84_E2 / 4 -
        (3 * WGS84_E2 * WGS84_E2) / 64 -
        (5 * Math.pow(WGS84_E2, 3)) / 256));
  const sqrtOneMinusE2 = Math.sqrt(1 - WGS84_E2);
  const e1 = (1 - sqrtOneMinusE2) / (1 + sqrtOneMinusE2);
  const phi1 =
    mu +
    ((3 * e1) / 2 - (27 * Math.pow(e1, 3)) / 32) * Math.sin(2 * mu) +
    ((21 * e1 * e1) / 16 - (55 * Math.pow(e1, 4)) / 32) * Math.sin(4 * mu) +
    ((151 * Math.pow(e1, 3)) / 96) * Math.sin(6 * mu) +
    ((1097 * Math.pow(e1, 4)) / 512) * Math.sin(8 * mu);

  const sinP = Math.sin(phi1);
  const cosP = Math.cos(phi1);
  const tanP = Math.tan(phi1);
  const n1 = WGS84_A / Math.sqrt(1 - WGS84_E2 * sinP * sinP);
  const t1 = tanP * tanP;
  const c1 = WGS84_EP2 * cosP * cosP;
  const r1 = (WGS84_A * (1 - WGS84_E2)) / Math.pow(1 - WGS84_E2 * sinP * sinP, 1.5);
  const d = x / (n1 * UTM_K0);

  const latRad =
    phi1 -
    ((n1 * tanP) / r1) *
      ((d * d) / 2 -
        ((5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * WGS84_EP2) * Math.pow(d, 4)) / 24 +
        ((61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * WGS84_EP2 - 3 * c1 * c1) *
          Math.pow(d, 6)) /
          720);

  const lonRad =
    UTM_23_LON0_RAD +
    (d -
      ((1 + 2 * t1 + c1) * Math.pow(d, 3)) / 6 +
      ((5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * WGS84_EP2 + 24 * t1 * t1) *
        Math.pow(d, 5)) /
        120) /
      cosP;

  return {
    lat: Number(((latRad * 180) / Math.PI).toFixed(7)),
    lon: Number(((lonRad * 180) / Math.PI).toFixed(7)),
  };
}

export function isValidGreaterSpLatLon(lat: number, lon: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -24.1 &&
    lat <= -23.2 &&
    lon >= -47.0 &&
    lon <= -46.1
  );
}

/**
 * Normaliza números UTM reais extraídos via OCR:
 * - Easting esperado na RMSP: ~300.000 a ~380.000 m (6 dígitos inteiros)
 * - Northing esperado na RMSP: ~7.350.000 a ~7.420.000 m (7 dígitos inteiros)
 * Suporta formatos:
 *   "355.836,26", "355,721,44", "353.830.898", "354.231204",
 *   "7.389.024,50", "7.389.888.047", "7.389.694.267"
 */
export function parseUtmCoordNumber(raw: string, expectedIntDigits: 6 | 7): number | null {
  const s = String(raw || '').trim().replace(/\s+/g, '');
  if (!s) return null;

  const digitsOnly = s.replace(/\D/g, '');
  if (digitsOnly.length < expectedIntDigits) return null;

  // Se houver vírgula, a última vírgula normalmente separa decimais (ex.: "7.389.024,50" ou OCR "355,721,44")
  if (s.includes(',')) {
    const lastComma = s.lastIndexOf(',');
    const intPartDigits = s.slice(0, lastComma).replace(/\D/g, '');
    const decPartDigits = s.slice(lastComma + 1).replace(/\D/g, '');
    if (intPartDigits.length === expectedIntDigits) {
      const val = Number(`${intPartDigits}.${decPartDigits || '0'}`);
      return Number.isFinite(val) ? val : null;
    }
  }

  // Sem vírgula ou OCR trocou vírgula por ponto (ex.: "353.830.898", "7.389.888.047", "354.231204")
  const intPart = digitsOnly.slice(0, expectedIntDigits);
  const decPart = digitsOnly.slice(expectedIntDigits);
  const val = Number(`${intPart}.${decPart || '0'}`);
  return Number.isFinite(val) ? val : null;
}

function parseUtmCandidatePair(
  rawFirst: string,
  rawSecond: string,
  firstIsNorthing: boolean,
): { easting: number; northing: number } | null {
  const rawN = firstIsNorthing ? rawFirst : rawSecond;
  const rawE = firstIsNorthing ? rawSecond : rawFirst;
  const n = parseUtmCoordNumber(rawN, 7);
  const e = parseUtmCoordNumber(rawE, 6);
  if (n === null || e === null) return null;
  if (n < 7_320_000 || n > 7_450_000 || e < 290_000 || e > 420_000) return null;
  return { easting: e, northing: n };
}

function extrairAreaHaDeTexto(texto: string): number | null {
  const clean = String(texto || '').replace(/\s+/g, ' ');
  const mM2 = clean.match(
    /(?:encerrando\s+(?:a\s+)?[áa]rea(?:\s+(?:total|global))?|[áa]rea\s+(?:total|global|do\s+im[óo]vel)|com\s+a\s+[áa]rea)\s*(?:de\s*)?([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{1,4}|[0-9]+,[0-9]{1,4})\s*(?:m2|m²|metros\s+quadrados)/i,
  );
  if (mM2) {
    const valM2 = Number(mM2[1]!.replace(/\./g, '').replace(',', '.'));
    if (Number.isFinite(valM2) && valM2 > 0) {
      return Number((valM2 / 10_000).toFixed(4));
    }
  }

  const mHa = clean.match(
    /\b([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{1,4}|[0-9]+,[0-9]{1,4})\s*(?:ha|hectares?)\b/i,
  );
  if (mHa) {
    const valHa = Number(mHa[1]!.replace(/\./g, '').replace(',', '.'));
    if (Number.isFinite(valHa) && valHa > 0) return Number(valHa.toFixed(4));
  }

  const mIncra = clean.match(
    /em\s+hectares\s*:?\s*[áa]rea\s+total\s*[;:]\s*([0-9]{1,3}(?:\.[0-9]{3})*,[0-9]{1,4})/i,
  );
  if (mIncra) {
    const valHa = Number(mIncra[1]!.replace(/\./g, '').replace(',', '.'));
    if (Number.isFinite(valHa) && valHa > 0) return Number(valHa.toFixed(4));
  }

  return null;
}

/**
 * Extrai todos os pares UTM 23S / LatLon / GMS do texto OCR completo da matrícula
 * e gera `GeoMetadataDTO` normalizado para cruzamento com a Base SICAR.
 */
export function extractGeoMetadataFromOcr(
  textoCompleto: string,
  areaHaFallback?: number | null,
): GeoMetadataDTO {
  const clean = String(textoCompleto || '').replace(/\r\n/g, '\n');
  const points: Array<[number, number]> = [];
  const dedup = new Set<string>();

  const pushLatLon = (lat: number, lon: number) => {
    if (!isValidGreaterSpLatLon(lat, lon)) return;
    const latR = Number(lat.toFixed(6));
    const lonR = Number(lon.toFixed(6));
    const key = `${latR}|${lonR}`;
    if (dedup.has(key)) return;
    dedup.add(key);
    points.push([latR, lonR]);
  };

  // Padrão A: N=7.389.024,50 ... E=355.836,26 (ou Y=... X=...)
  const reNE =
    /\b(?:N|Y)\s*[:=]?\s*(7[.,]\d{3}[.,]\d{3}(?:[.,]\d{1,4})?)[\s,.;eEyYnNxX/()=:-]{1,22}\b(?:E|X)\s*[:=]?\s*(3\d{2}[.,]?\d{3}(?:[.,]\d{1,6}|\d{1,4})?)/gi;
  for (const m of clean.matchAll(reNE)) {
    const pair = parseUtmCandidatePair(m[1]!, m[2]!, true);
    if (pair) {
      const { lat, lon } = utm23sToLatLon(pair.easting, pair.northing);
      pushLatLon(lat, lon);
    }
  }

  // Padrão B: E=355.836,26 ... N=7.389.024,50 ou UTM 353.830.898 (X) e 7.389.888.047 (Y)
  const reEN =
    /(?:\b(?:E|X)\s*[:=]?\s*|\bUTM\s+)(3\d{2}[.,]?\d{3}(?:[.,]\d{1,6}|\d{1,4})?)[\s,.;eEyYnNxX/()=:-]{1,24}(7[.,]\d{3}[.,]\d{3}(?:[.,]\d{1,6})?)/gi;
  for (const m of clean.matchAll(reEN)) {
    const pair = parseUtmCandidatePair(m[1]!, m[2]!, false);
    if (pair) {
      const { lat, lon } = utm23sToLatLon(pair.easting, pair.northing);
      pushLatLon(lat, lon);
    }
  }

  // Padrão C: lat/lon decimais explícitas (ex.: -23.5949, -46.4325)
  const reLatLon = /(-23\.\d{4,7})\s*[,;\s/]\s*(-46\.\d{4,7})/g;
  for (const m of clean.matchAll(reLatLon)) {
    pushLatLon(Number(m[1]), Number(m[2]));
  }

  // Padrão D: GMS (ex.: 23°35'41,7"S ... 46°25'57,2"W)
  const reDms =
    /(2[34])[°º]\s*(\d{1,2})['′]\s*(\d{1,2}(?:[.,]\d+)?)["″]?\s*S[^\n\r]{0,30}?(4[67])[°º]\s*(\d{1,2})['′]\s*(\d{1,2}(?:[.,]\d+)?)["″]?\s*[WO]/gi;
  for (const m of clean.matchAll(reDms)) {
    const lat = -(
      Number(m[1]) +
      Number(m[2]) / 60 +
      Number(String(m[3]).replace(',', '.')) / 3600
    );
    const lon = -(
      Number(m[4]) +
      Number(m[5]) / 60 +
      Number(String(m[6]).replace(',', '.')) / 3600
    );
    pushLatLon(lat, lon);
  }

  let sampleLatLon: Array<[number, number]> = points;
  if (points.length > 40) {
    const step = points.length / 40;
    const sampled: Array<[number, number]> = [];
    for (let i = 0; i < 40; i += 1) {
      sampled.push(points[Math.min(points.length - 1, Math.floor(i * step))]!);
    }
    sampleLatLon = sampled;
  }

  let centroidLatLon: [number, number] | null = null;
  let bboxMatricula: GeoBbox | null = null;

  if (points.length > 0) {
    let sumLat = 0;
    let sumLon = 0;
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;

    for (const [lat, lon] of points) {
      sumLat += lat;
      sumLon += lon;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
    }

    centroidLatLon = [
      Number((sumLat / points.length).toFixed(6)),
      Number((sumLon / points.length).toFixed(6)),
    ];
    bboxMatricula = { minLat, maxLat, minLon, maxLon };
  }

  const areaHa =
    areaHaFallback && Number.isFinite(areaHaFallback) && areaHaFallback > 0
      ? Number(areaHaFallback.toFixed(4))
      : extrairAreaHaDeTexto(clean);

  return {
    utmPointsCount: points.length,
    sampleLatLon,
    centroidLatLon,
    bboxMatricula,
    areaHaExtraida: areaHa,
  };
}

export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Ray-casting Point-in-Polygon. Ring usa [lon, lat].
 */
export function pointInRing(lat: number, lon: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ptI = ring[i];
    const ptJ = ring[j];
    if (!ptI || !ptJ) continue;
    const xi = ptI[0]!;
    const yi = ptI[1]!;
    const xj = ptJ[0]!;
    const yj = ptJ[1]!;
    const intersect =
      yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distPointToSegmentMeters(
  lat: number,
  lon: number,
  lon1: number,
  lat1: number,
  lon2: number,
  lat2: number,
): number {
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const kx = 111_320 * cosLat;
  const ky = 110_540;
  const ax = (lon1 - lon) * kx;
  const ay = (lat1 - lat) * ky;
  const bx = (lon2 - lon) * kx;
  const by = (lat2 - lat) * ky;
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq));
  return Math.hypot(ax + t * dx, ay + t * dy);
}

/**
 * Calcula se `(lat, lon)` está dentro de algum anel externo `[lon, lat][]`
 * e retorna a distância mínima em metros até o polígono (0 se dentro).
 */
export function distancePointToRingsMeters(
  lat: number,
  lon: number,
  rings: number[][][],
): { inside: boolean; distM: number; borderM: number } {
  let inside = false;
  let minBorderM = Infinity;

  for (const ring of rings) {
    if (ring.length < 3) continue;
    if (pointInRing(lat, lon, ring)) {
      inside = true;
    }
    for (let i = 0; i < ring.length - 1; i += 1) {
      const p1 = ring[i]!;
      const p2 = ring[i + 1]!;
      const d = distPointToSegmentMeters(lat, lon, p1[0]!, p1[1]!, p2[0]!, p2[1]!);
      if (d < minBorderM) minBorderM = d;
    }
  }

  return {
    inside,
    distM: inside ? 0 : minBorderM,
    borderM: minBorderM,
  };
}
