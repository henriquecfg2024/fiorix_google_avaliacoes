import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { PrismaClient } from '@prisma/client';

const CAR_FEDERAL_RE = /^[A-Z]{2}-\d{7}-[A-Z0-9]{32}$/;

function perpendicularDistanceDeg(pt, lineStart, lineEnd) {
  const dx = lineEnd[0] - lineStart[0];
  const dy = lineEnd[1] - lineStart[1];
  if (dx === 0 && dy === 0) return Math.hypot(pt[0] - lineStart[0], pt[1] - lineStart[1]);
  return (
    Math.abs(dy * pt[0] - dx * pt[1] + lineEnd[0] * lineStart[1] - lineEnd[1] * lineStart[0]) /
    Math.hypot(dx, dy)
  );
}

function douglasPeucker(pts, epsilon) {
  if (pts.length <= 2) return pts;
  let maxDist = 0;
  let idx = 0;
  const end = pts.length - 1;
  for (let i = 1; i < end; i += 1) {
    const d = perpendicularDistanceDeg(pts[i], pts[0], pts[end]);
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
  return [pts[0], pts[end]];
}

function simplifyRing(rawRing) {
  if (rawRing.length < 3) return [];
  let work = rawRing;
  if (work.length > 25) {
    const simplified = douglasPeucker(work, 0.00002);
    if (simplified.length >= 4) work = simplified;
  }
  if (work.length > 120) {
    const step = work.length / 119;
    const stride = [];
    for (let i = 0; i < 119; i += 1) stride.push(work[Math.floor(i * step)]);
    stride.push(work[0]);
    work = stride;
  }
  const rounded = work.map(([lon, lat]) => [Number(lon.toFixed(6)), Number(lat.toFixed(6))]);
  const first = rounded[0];
  const last = rounded[rounded.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) rounded.push([first[0], first[1]]);
  return rounded;
}

function parseGeoPackageWkb(raw) {
  const buf = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
  if (buf.length < 16) return [];
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let offset = 0;
  if (buf[0] === 0x47 && buf[1] === 0x50) {
    const flags = buf[3];
    if (((flags >> 4) & 0x01) === 1) return [];
    const envType = (flags >> 1) & 0x07;
    offset = 8 + ([0, 32, 48, 48, 64][envType] ?? 0);
  }
  const rings = [];
  const readGeom = () => {
    if (offset + 5 > buf.length) return;
    const le = buf[offset] === 1;
    offset += 1;
    const u32 = () => {
      const v = view.getUint32(offset, le);
      offset += 4;
      return v;
    };
    const f64 = () => {
      const v = view.getFloat64(offset, le);
      offset += 8;
      return v;
    };
    const rawType = u32();
    const baseType = rawType & 0xff;
    const hasZ = (rawType & 0x80000000) !== 0 || (rawType >= 1000 && rawType < 2000) || rawType >= 3000;
    const hasM = (rawType & 0x40000000) !== 0 || rawType >= 2000;
    const extraCoords = (hasZ ? 1 : 0) + (hasM ? 1 : 0);
    if (baseType === 3) {
      const numRings = u32();
      for (let r = 0; r < numRings; r += 1) {
        const numPts = u32();
        const ringPts = [];
        for (let p = 0; p < numPts; p += 1) {
          const x = f64();
          const y = f64();
          for (let ex = 0; ex < extraCoords; ex += 1) f64();
          ringPts.push([x, y]);
        }
        if (r === 0 && ringPts.length >= 3) {
          const s = simplifyRing(ringPts);
          if (s.length >= 4) rings.push(s);
        }
      }
    } else if (baseType === 6) {
      const numPolys = u32();
      for (let p = 0; p < numPolys; p += 1) readGeom();
    }
  };
  readGeom();
  return rings;
}

function computeGeo(rings) {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  let sumLat = 0;
  let sumLon = 0;
  let count = 0;
  for (const ring of rings) {
    const limit = ring.length > 1 ? ring.length - 1 : ring.length;
    for (let i = 0; i < limit; i += 1) {
      const [lon, lat] = ring[i];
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

async function main() {
  const candidates = [
    process.argv[2],
    'B:\\Users\\henrique\\Downloads\\SP_São Paulo_AREA_IMOVEL.gpkg',
    'C:\\Users\\henrique\\.gemini\\antigravity\\brain\\49f60782-b318-452d-b2c7-edd96f650fce\\.user_uploaded\\media_1796759138221_ab36e1c9.gpkg',
  ].filter(Boolean);
  const gpkgPath = candidates.find((p) => fs.existsSync(p));
  if (!gpkgPath) {
    throw new Error('Arquivo .gpkg nao encontrado nos caminhos esperados.');
  }

  const db = new DatabaseSync(gpkgPath, { readOnly: true });
  const rows = db.prepare('SELECT * FROM "AREA_IMOVEL"').all();
  db.close();

  const records = [];
  for (const r of rows) {
    const codImovel = String(r.cod_imovel || '').trim().toUpperCase();
    if (!CAR_FEDERAL_RE.test(codImovel) || !r.the_geom) continue;
    const rings = parseGeoPackageWkb(r.the_geom);
    const geo = computeGeo(rings);
    if (rings.length === 0 || !geo) continue;

    records.push({
      codImovel,
      uf: String(r.cod_estado || codImovel.slice(0, 2)).trim().toUpperCase(),
      municipio: String(r.municipio || 'São Paulo').trim(),
      indStatus: String(r.ind_status || 'AT').trim().toUpperCase(),
      desCondic: r.des_condic ? String(r.des_condic).trim() : null,
      indTipo: r.ind_tipo ? String(r.ind_tipo).trim() : null,
      numAreaHa: Number(r.num_area || 0),
      modFiscal: r.mod_fiscal !== null && r.mod_fiscal !== undefined ? Number(r.mod_fiscal) : null,
      datCriacao: r.dat_criaca ? String(r.dat_criaca).trim() : null,
      datAtualizacao: r.dat_atuali ? String(r.dat_atuali).trim() : null,
      numRetific: r.num_retific !== null && r.num_retific !== undefined ? Math.trunc(Number(r.num_retific)) : null,
      ...geo,
      ringsJson: rings,
    });
  }

  const prisma = new PrismaClient();
  const arquivoOrigem = path.basename(gpkgPath);
  const CHUNK_SIZE = 150;
  let total = 0;

  try {
    for (let i = 0; i < records.length; i += CHUNK_SIZE) {
      const chunk = records.slice(i, i + CHUNK_SIZE);
      const placeholders = [];
      const values = [];
      let pIdx = 1;
      for (const r of chunk) {
        const id = createHash('sha256').update(`car-base:${r.codImovel}`).digest('hex').slice(0, 25);
        const cols = [
          id, r.codImovel, r.uf, r.municipio, r.indStatus, r.desCondic, r.indTipo,
          r.numAreaHa, r.modFiscal, r.datCriacao, r.datAtualizacao, r.numRetific,
          r.centroidLat, r.centroidLon, r.bboxMinLat, r.bboxMaxLat, r.bboxMinLon, r.bboxMaxLon,
          JSON.stringify(r.ringsJson), arquivoOrigem, 'seed-sicar-gpkg',
        ];
        const ph = [];
        for (let c = 0; c < cols.length; c += 1) {
          ph.push(c === 18 ? `$${pIdx}::jsonb` : `$${pIdx}`);
          values.push(cols[c]);
          pIdx += 1;
        }
        placeholders.push(`(${ph.join(', ')}, CURRENT_TIMESTAMP)`);
      }

      const sql = `
        INSERT INTO public.fiorix_mapa_registral_car_base (
          id, cod_imovel, uf, municipio, ind_status, des_condic, ind_tipo,
          num_area_ha, mod_fiscal, dat_criacao, dat_atualizacao, num_retific,
          centroid_lat, centroid_lon, bbox_min_lat, bbox_max_lat, bbox_min_lon, bbox_max_lon,
          rings_json, arquivo_origem, importado_por, importado_em
        ) VALUES ${placeholders.join(', ')}
        ON CONFLICT (cod_imovel) DO UPDATE SET
          uf = EXCLUDED.uf,
          municipio = EXCLUDED.municipio,
          ind_status = EXCLUDED.ind_status,
          des_condic = EXCLUDED.des_condic,
          ind_tipo = EXCLUDED.ind_tipo,
          num_area_ha = EXCLUDED.num_area_ha,
          mod_fiscal = EXCLUDED.mod_fiscal,
          dat_criacao = EXCLUDED.dat_criacao,
          dat_atualizacao = EXCLUDED.dat_atualizacao,
          num_retific = EXCLUDED.num_retific,
          centroid_lat = EXCLUDED.centroid_lat,
          centroid_lon = EXCLUDED.centroid_lon,
          bbox_min_lat = EXCLUDED.bbox_min_lat,
          bbox_max_lat = EXCLUDED.bbox_max_lat,
          bbox_min_lon = EXCLUDED.bbox_min_lon,
          bbox_max_lon = EXCLUDED.bbox_max_lon,
          rings_json = EXCLUDED.rings_json,
          arquivo_origem = EXCLUDED.arquivo_origem,
          importado_por = EXCLUDED.importado_por,
          importado_em = CURRENT_TIMESTAMP
      `;
      await prisma.$executeRawUnsafe(sql, ...values);
      total += chunk.length;
    }

    const countInDb = await prisma.mapaRegistralCarBase.count();
    console.log(JSON.stringify({ ok: true, arquivoOrigem, parsed: records.length, upserted: total, countInDb }));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('SEED_ERR:', err.message);
  process.exit(1);
});
