import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import initSqlJs from 'sql.js';

export interface ParsedSicarCarRecord {
  codImovel: string;
  uf: string;
  municipio: string;
  indStatus: string;
  desCondic: string | null;
  indTipo: string | null;
  numAreaHa: number;
  modFiscal: number | null;
  datCriacao: string | null;
  datAtualizacao: string | null;
  numRetific: number | null;
  centroidLat: number;
  centroidLon: number;
  bboxMinLat: number;
  bboxMaxLat: number;
  bboxMinLon: number;
  bboxMaxLon: number;
  ringsJson: number[][][];
}

export interface ParsedGeoPackageSummary {
  records: ParsedSicarCarRecord[];
  totalRows: number;
  validRecords: number;
  skippedInvalidCar: number;
  skippedEmptyGeom: number;
  statusBreakdown: Record<string, number>;
}

const CAR_FEDERAL_RE = /^[A-Z]{2}-\d{7}-[A-Z0-9]{32}$/;

function perpendicularDistanceDeg(
  pt: [number, number],
  lineStart: [number, number],
  lineEnd: [number, number],
): number {
  const dx = lineEnd[0] - lineStart[0];
  const dy = lineEnd[1] - lineStart[1];
  if (dx === 0 && dy === 0) {
    return Math.hypot(pt[0] - lineStart[0], pt[1] - lineStart[1]);
  }
  const num = Math.abs(
    dy * pt[0] - dx * pt[1] + lineEnd[0] * lineStart[1] - lineEnd[1] * lineStart[0],
  );
  const den = Math.hypot(dx, dy);
  return num / den;
}

function douglasPeucker(
  pts: Array<[number, number]>,
  epsilon: number,
): Array<[number, number]> {
  if (pts.length <= 2) return pts;
  let maxDist = 0;
  let idx = 0;
  const end = pts.length - 1;
  for (let i = 1; i < end; i += 1) {
    const d = perpendicularDistanceDeg(pts[i]!, pts[0]!, pts[end]!);
    if (d > maxDist) {
      maxDist = d;
      idx = i;
    }
  }
  if (maxDist > epsilon) {
    const left = douglasPeucker(pts.slice(0, idx + 1), epsilon);
    const right = douglasPeucker(pts.slice(idx), epsilon);
    return [...left.slice(0, -1), ...right];
  }
  return [pts[0]!, pts[end]!];
}

export function simplifyRing(rawRing: Array<[number, number]>): number[][] {
  if (rawRing.length < 3) return [];
  let work = rawRing;
  if (work.length > 25) {
    const simplified = douglasPeucker(work, 0.00002); // ~2 metros
    if (simplified.length >= 4) {
      work = simplified;
    }
  }
  if (work.length > 120) {
    const step = work.length / 119;
    const stride: Array<[number, number]> = [];
    for (let i = 0; i < 119; i += 1) {
      stride.push(work[Math.floor(i * step)]!);
    }
    stride.push(work[0]!);
    work = stride;
  }

  const rounded = work.map(([lon, lat]) => [
    Number(lon.toFixed(6)),
    Number(lat.toFixed(6)),
  ]);
  const first = rounded[0]!;
  const last = rounded[rounded.length - 1]!;
  if (first[0] !== last[0] || first[1] !== last[1]) {
    rounded.push([first[0]!, first[1]!]);
  }
  return rounded;
}

/**
 * Decodifica o binário GeoPackage (`GP` header + WKB Polygon / MultiPolygon,
 * suportando Little Endian e Big Endian). Retorna anéis externos `[lon, lat][]`.
 */
export function parseGeoPackageWkb(raw: Uint8Array | Buffer): number[][][] {
  const buf = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
  if (buf.length < 16) return [];

  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let offset = 0;

  // Header GeoPackage Standard Binary ('G' 'P')
  if (buf[0] === 0x47 && buf[1] === 0x50) {
    const flags = buf[3]!;
    const emptyFlag = (flags >> 4) & 0x01;
    if (emptyFlag === 1) return [];
    const envType = (flags >> 1) & 0x07;
    const envSizes = [0, 32, 48, 48, 64];
    offset = 8 + (envSizes[envType] ?? 0);
  }

  const rings: number[][][] = [];

  const readGeometry = () => {
    if (offset + 5 > buf.length) return;
    const littleEndian = buf[offset] === 1;
    offset += 1;

    const readU32 = () => {
      const val = view.getUint32(offset, littleEndian);
      offset += 4;
      return val;
    };
    const readF64 = () => {
      const val = view.getFloat64(offset, littleEndian);
      offset += 8;
      return val;
    };

    const rawType = readU32();
    const baseType = rawType & 0xff;
    const hasZ = (rawType & 0x80000000) !== 0 || (rawType >= 1000 && rawType < 2000) || rawType >= 3000;
    const hasM = (rawType & 0x40000000) !== 0 || rawType >= 2000;
    const extraCoords = (hasZ ? 1 : 0) + (hasM ? 1 : 0);

    if (baseType === 3) {
      // Polygon
      const numRings = readU32();
      for (let r = 0; r < numRings; r += 1) {
        const numPts = readU32();
        const ringPts: Array<[number, number]> = [];
        for (let p = 0; p < numPts; p += 1) {
          if (offset + (2 + extraCoords) * 8 > buf.length) break;
          const x = readF64();
          const y = readF64();
          for (let ex = 0; ex < extraCoords; ex += 1) readF64();
          ringPts.push([x, y]);
        }
        if (r === 0 && ringPts.length >= 3) {
          const simplified = simplifyRing(ringPts);
          if (simplified.length >= 4) rings.push(simplified);
        }
      }
    } else if (baseType === 6) {
      // MultiPolygon
      const numPolys = readU32();
      for (let p = 0; p < numPolys; p += 1) {
        readGeometry();
      }
    }
  };

  readGeometry();
  return rings;
}

export function computeRingsBboxAndCentroid(rings: number[][][]): {
  centroidLat: number;
  centroidLon: number;
  bboxMinLat: number;
  bboxMaxLat: number;
  bboxMinLon: number;
  bboxMaxLon: number;
} | null {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  let sumLat = 0;
  let sumLon = 0;
  let count = 0;

  for (const ring of rings) {
    // Exclui último ponto duplicado do fecho no cálculo do centróide
    const limit = ring.length > 1 ? ring.length - 1 : ring.length;
    for (let i = 0; i < limit; i += 1) {
      const pt = ring[i]!;
      const lon = pt[0]!;
      const lat = pt[1]!;
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lon < minLon) minLon = lon;
      if (lon > maxLon) maxLon = lon;
      sumLat += lat;
      sumLon += lon;
      count += 1;
    }
  }

  if (count === 0) return null;
  return {
    centroidLat: Number((sumLat / count).toFixed(6)),
    centroidLon: Number((sumLon / count).toFixed(6)),
    bboxMinLat: Number(minLat.toFixed(6)),
    bboxMaxLat: Number(maxLat.toFixed(6)),
    bboxMinLon: Number(minLon.toFixed(6)),
    bboxMaxLon: Number(maxLon.toFixed(6)),
  };
}

let cachedWasmBinary: Uint8Array | null = null;

function loadSqlJsWasmBinary(): Uint8Array {
  if (cachedWasmBinary) return cachedWasmBinary;

  const candidates = [
    path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
    path.join(process.cwd(), 'fiorix', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'),
  ];

  try {
    const req = createRequire(import.meta.url);
    candidates.unshift(req.resolve('sql.js/dist/sql-wasm.wasm'));
  } catch {
    // ignora fallback via require.resolve
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      cachedWasmBinary = new Uint8Array(fs.readFileSync(candidate));
      return cachedWasmBinary;
    }
  }

  throw new Error('Binário sql-wasm.wasm não encontrado no servidor para leitura de .gpkg.');
}

function readStringCol(row: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    const val = row[k];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return String(val).trim();
    }
  }
  return null;
}

function readNumberCol(row: Record<string, unknown>, keys: string[]): number | null {
  for (const k of keys) {
    const val = row[k];
    if (val !== undefined && val !== null && val !== '') {
      const n = Number(val);
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

function quoteIdent(ident: string): string {
  if (!/^[A-Za-z0-9_]+$/.test(ident)) {
    throw new Error(`Identificador SQLite inválido no GeoPackage: ${ident}`);
  }
  return `"${ident}"`;
}

/**
 * Faz o parse completo de um arquivo `.gpkg` do SICAR (via `sql.js` em WASM, 100% compatível com Vercel).
 */
export async function parseSicarGeoPackageBuffer(
  buffer: Uint8Array | Buffer,
): Promise<ParsedGeoPackageSummary> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const magic = Buffer.from(bytes.subarray(0, 15)).toString('ascii');
  if (magic !== 'SQLite format 3') {
    throw new Error('Arquivo inválido: o arquivo enviado não é um GeoPackage SQLite 3 válido.');
  }

  const wasmBinary = loadSqlJsWasmBinary();
  const SQL = await initSqlJs({ wasmBinary: wasmBinary.buffer as ArrayBuffer });
  const db = new SQL.Database(bytes);

  try {
    let tableName = 'AREA_IMOVEL';
    let geomCol = 'the_geom';

    const metaRes = db.exec(
      "SELECT table_name, column_name FROM gpkg_geometry_columns LIMIT 1",
    );
    if (metaRes[0]?.values?.[0]) {
      const t = metaRes[0].values[0][0];
      const g = metaRes[0].values[0][1];
      if (typeof t === 'string' && t) tableName = t;
      if (typeof g === 'string' && g) geomCol = g;
    }

    const qRes = db.exec(`SELECT * FROM ${quoteIdent(tableName)}`);
    if (!qRes[0]) {
      return {
        records: [],
        totalRows: 0,
        validRecords: 0,
        skippedInvalidCar: 0,
        skippedEmptyGeom: 0,
        statusBreakdown: {},
      };
    }

    const { columns, values } = qRes[0];
    const records: ParsedSicarCarRecord[] = [];
    const statusBreakdown: Record<string, number> = {};
    let skippedInvalidCar = 0;
    let skippedEmptyGeom = 0;

    for (const vals of values) {
      const rowObj: Record<string, unknown> = {};
      for (let i = 0; i < columns.length; i += 1) {
        rowObj[columns[i]!] = vals[i];
      }

      const rawCar = readStringCol(rowObj, ['cod_imovel', 'codImovel']);
      const codImovel = rawCar ? rawCar.toUpperCase() : '';
      if (!CAR_FEDERAL_RE.test(codImovel)) {
        skippedInvalidCar += 1;
        continue;
      }

      const rawGeom = rowObj[geomCol] ?? rowObj.the_geom ?? rowObj.geom ?? rowObj.geometry;
      if (!(rawGeom instanceof Uint8Array)) {
        skippedEmptyGeom += 1;
        continue;
      }

      const rings = parseGeoPackageWkb(rawGeom);
      const geo = computeRingsBboxAndCentroid(rings);
      if (rings.length === 0 || !geo) {
        skippedEmptyGeom += 1;
        continue;
      }

      const indStatus = (readStringCol(rowObj, ['ind_status', 'indStatus']) || 'AT').toUpperCase();
      statusBreakdown[indStatus] = (statusBreakdown[indStatus] ?? 0) + 1;

      records.push({
        codImovel,
        uf: (readStringCol(rowObj, ['cod_estado', 'uf']) || codImovel.slice(0, 2)).toUpperCase(),
        municipio: readStringCol(rowObj, ['municipio']) || 'São Paulo',
        indStatus,
        desCondic: readStringCol(rowObj, ['des_condic', 'desCondic']),
        indTipo: readStringCol(rowObj, ['ind_tipo', 'indTipo']),
        numAreaHa: readNumberCol(rowObj, ['num_area', 'num_area_ha', 'numAreaHa']) ?? 0,
        modFiscal: readNumberCol(rowObj, ['mod_fiscal', 'modFiscal']),
        datCriacao: readStringCol(rowObj, ['dat_criaca', 'dat_criacao', 'datCriacao']),
        datAtualizacao: readStringCol(rowObj, ['dat_atuali', 'dat_atualizacao', 'datAtualizacao']),
        numRetific: (() => {
          const n = readNumberCol(rowObj, ['num_retific', 'numRetific']);
          return n !== null ? Math.trunc(n) : null;
        })(),
        centroidLat: geo.centroidLat,
        centroidLon: geo.centroidLon,
        bboxMinLat: geo.bboxMinLat,
        bboxMaxLat: geo.bboxMaxLat,
        bboxMinLon: geo.bboxMinLon,
        bboxMaxLon: geo.bboxMaxLon,
        ringsJson: rings,
      });
    }

    return {
      records,
      totalRows: values.length,
      validRecords: records.length,
      skippedInvalidCar,
      skippedEmptyGeom,
      statusBreakdown,
    };
  } finally {
    db.close();
  }
}
