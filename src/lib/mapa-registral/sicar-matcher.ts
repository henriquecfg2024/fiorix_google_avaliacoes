import { createHash, randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { validarFormatoCarFederal, validarImovelIndividualOnrV130 } from './onr-validator';
import type { ParsedSicarCarRecord } from './gpkg-parser';
import type {
  CarMatchFonte,
  CarSuggestionDTO,
  GeoMetadataDTO,
  OnrValidationErrorDTO,
  SicarBaseStatusDTO,
} from './types';
import { distancePointToRingsMeters, extractGeoMetadataFromOcr } from './utm-sirgas2000';

export interface SicarPolygonCandidate {
  codImovel: string;
  uf: string;
  municipio: string;
  indStatus: string;
  desCondic: string | null;
  numAreaHa: number;
  datCriacao: string | null;
  centroidLat: number;
  centroidLon: number;
  bboxMinLat: number;
  bboxMaxLat: number;
  bboxMinLon: number;
  bboxMaxLon: number;
  ringsJson: number[][][];
}

export interface SicarMatcherGroupMember {
  itemId: string;
  matricula: number;
  sicarEstadualDetectado: string | null;
  codSncr: string | null;
  areaHaExtraida: number | null;
  geoMetadata: GeoMetadataDTO;
}

export interface SicarGroupMatchDecision {
  groupKey: string;
  autoCar: string | null;
  fonte: CarMatchFonte | null;
  topScore: number | null;
  suggestions: CarSuggestionDTO[];
}

const BBOX_SEARCH_MARGIN_DEG = 0.011; // ~1,2 km

export function parseGeoMetadataValue(
  rawGeo: unknown,
  payloadJson?: Record<string, unknown>,
  trechoOcr?: string | null,
): GeoMetadataDTO | null {
  if (rawGeo && typeof rawGeo === 'object' && !Array.isArray(rawGeo)) {
    const obj = rawGeo as Record<string, unknown>;
    const sample = Array.isArray(obj.sampleLatLon)
      ? (obj.sampleLatLon as Array<[number, number]>).filter(
          (pt) => Array.isArray(pt) && pt.length === 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1]),
        )
      : [];
    const bboxRaw =
      obj.bboxMatricula && typeof obj.bboxMatricula === 'object'
        ? (obj.bboxMatricula as Record<string, unknown>)
        : null;
    const bbox =
      bboxRaw &&
      typeof bboxRaw.minLat === 'number' &&
      typeof bboxRaw.maxLat === 'number' &&
      typeof bboxRaw.minLon === 'number' &&
      typeof bboxRaw.maxLon === 'number'
        ? {
            minLat: bboxRaw.minLat,
            maxLat: bboxRaw.maxLat,
            minLon: bboxRaw.minLon,
            maxLon: bboxRaw.maxLon,
          }
        : null;
    const centroidRaw =
      Array.isArray(obj.centroidLatLon) &&
      obj.centroidLatLon.length === 2 &&
      typeof obj.centroidLatLon[0] === 'number' &&
      typeof obj.centroidLatLon[1] === 'number'
        ? ([obj.centroidLatLon[0], obj.centroidLatLon[1]] as [number, number])
        : null;

    return {
      utmPointsCount: Number(obj.utmPointsCount || sample.length),
      sampleLatLon: sample,
      centroidLatLon: centroidRaw,
      bboxMatricula: bbox,
      areaHaExtraida: typeof obj.areaHaExtraida === 'number' ? obj.areaHaExtraida : null,
    };
  }

  // Fallback a partir de `area_terreno_total` / `trechoOcr` quando `geoMetadataJson` ainda não veio do connector
  let areaHa: number | null = null;
  if (payloadJson?.area_terreno_total && typeof payloadJson.area_terreno_total === 'object') {
    const areaObj = payloadJson.area_terreno_total as Record<string, unknown>;
    const v = Number(areaObj.valor);
    const u = Number(areaObj.unidade);
    if (Number.isFinite(v) && v > 0) {
      areaHa = u === 1 ? Number((v / 10_000).toFixed(4)) : Number(v.toFixed(4));
    }
  }
  if (trechoOcr || areaHa) {
    const fallbackGeo = extractGeoMetadataFromOcr(trechoOcr || '', areaHa);
    if (fallbackGeo.utmPointsCount > 0 || fallbackGeo.areaHaExtraida) {
      return fallbackGeo;
    }
  }
  return null;
}

function median(nums: number[]): number {
  if (nums.length === 0) return Infinity;
  const sorted = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function bboxOverlapsWithMargin(
  matBbox: { minLat: number; maxLat: number; minLon: number; maxLon: number },
  poly: SicarPolygonCandidate,
  marginDeg = BBOX_SEARCH_MARGIN_DEG,
): boolean {
  return !(
    poly.bboxMaxLat < matBbox.minLat - marginDeg ||
    poly.bboxMinLat > matBbox.maxLat + marginDeg ||
    poly.bboxMaxLon < matBbox.minLon - marginDeg ||
    poly.bboxMinLon > matBbox.maxLon + marginDeg
  );
}

/**
 * Motor puro multi-sinal para ranquear polígonos do SICAR (.gpkg) para uma matrícula
 * ou grupo de matrículas que compartilham o mesmo `SICAR-SP` / `cod_sncr`.
 */
export function rankSicarCandidatesForGroup(params: {
  groupKey: string;
  members: SicarMatcherGroupMember[];
  candidates: SicarPolygonCandidate[];
  knownFamilyDates?: Set<string>;
}): SicarGroupMatchDecision {
  const { groupKey, members, candidates, knownFamilyDates } = params;

  const membersWithPts = members.filter(
    (m) => m.geoMetadata.sampleLatLon.length > 0 && m.geoMetadata.bboxMatricula,
  );
  if (membersWithPts.length === 0) {
    return {
      groupKey,
      autoCar: null,
      fonte: null,
      topScore: null,
      suggestions: [],
    };
  }

  // Deduplica membros pela matrícula para cálculo de cobertura do grupo
  const distinctMatMembers = new Map<number, SicarMatcherGroupMember>();
  for (const m of membersWithPts) {
    if (!distinctMatMembers.has(m.matricula)) {
      distinctMatMembers.set(m.matricula, m);
    }
  }
  const uniqueMembers = [...distinctMatMembers.values()];
  const areaValues = uniqueMembers
    .map((m) => m.areaHaExtraida ?? m.geoMetadata.areaHaExtraida)
    .filter((a): a is number => typeof a === 'number' && Number.isFinite(a) && a > 0);
  const sumAreaHa = areaValues.reduce((acc, v) => acc + v, 0);
  const maxAreaHa = areaValues.length > 0 ? Math.max(...areaValues) : null;
  const areaRefs = [...new Set([...areaValues, ...(sumAreaHa > 0 ? [sumAreaHa] : [])])];

  // Filtra apenas candidatos AT ou PE próximos de pelo menos um membro
  const nearbyPolys = candidates.filter((poly) => {
    if (poly.indStatus === 'CA' || poly.indStatus === 'SU') return false;
    return uniqueMembers.some((m) =>
      m.geoMetadata.bboxMatricula ? bboxOverlapsWithMargin(m.geoMetadata.bboxMatricula, poly) : false,
    );
  });

  if (nearbyPolys.length === 0) {
    return {
      groupKey,
      autoCar: null,
      fonte: 'SEM_CAR_REGIAO',
      topScore: 0,
      suggestions: [],
    };
  }

  const scored: Array<
    CarSuggestionDTO & {
      minDistM: number;
      matchedGroupMatriculas: number;
      totalGroupMatriculas: number;
    }
  > = [];

  for (const poly of nearbyPolys) {
    const rings = Array.isArray(poly.ringsJson) ? poly.ringsJson : [];
    if (rings.length === 0) continue;

    let bestMemberMinDist = Infinity;
    let bestMemberMedianDist = Infinity;
    let bestInsideRatio = 0;
    let bestNear50Ratio = 0;
    let matchedMats = 0;
    const allPtsDist: number[] = [];

    for (const m of uniqueMembers) {
      const memberDists: number[] = [];
      let insideCnt = 0;
      let near50Cnt = 0;

      for (const [lat, lon] of m.geoMetadata.sampleLatLon) {
        const res = distancePointToRingsMeters(lat, lon, rings);
        memberDists.push(res.distM);
        allPtsDist.push(res.distM);
        if (res.inside) insideCnt += 1;
        if (res.inside || res.distM <= 50) near50Cnt += 1;
      }

      const mMin = Math.min(...memberDists);
      const mMedian = median(memberDists);
      const mInsideRatio = insideCnt / memberDists.length;
      const mNear50Ratio = near50Cnt / memberDists.length;

      if (mMin < bestMemberMinDist) bestMemberMinDist = mMin;
      if (mMedian < bestMemberMedianDist) bestMemberMedianDist = mMedian;
      if (mInsideRatio > bestInsideRatio) bestInsideRatio = mInsideRatio;
      if (mNear50Ratio > bestNear50Ratio) bestNear50Ratio = mNear50Ratio;

      if (mMin <= 80 || mMedian <= 150) {
        matchedMats += 1;
      }
    }

    // Só considera polígonos a até 1.000 m de algum vértice real
    if (bestMemberMinDist > 1000) continue;

    // 1. Proximidade & cobertura espacial (0..50 pts)
    let proxPts = 0;
    const evalDist = bestInsideRatio > 0.4 ? 0 : bestMemberMedianDist;
    if (evalDist <= 5) proxPts = 30;
    else if (evalDist <= 30) proxPts = 28;
    else if (evalDist <= 65) proxPts = 24;
    else if (bestMemberMinDist <= 30) proxPts = 18;
    else if (bestMemberMinDist <= 65) proxPts = 14;
    else if (bestMemberMinDist <= 150) proxPts = 10;
    else if (bestMemberMinDist <= 400) proxPts = 5;
    else proxPts = 2;

    const covPts = Math.round(20 * Math.max(bestInsideRatio, bestNear50Ratio * 0.9));

    // 2. Compatibilidade de área (0..35 pts, com penalidade para polígonos gigantes tipo servidão)
    let areaPts = 0;
    let bestAreaDiffPct: number | null = null;
    if (areaRefs.length > 0 && poly.numAreaHa > 0) {
      let minDiffRatio = Infinity;
      for (const ref of areaRefs) {
        const diffRatio = Math.abs(poly.numAreaHa - ref) / ref;
        if (diffRatio < minDiffRatio) minDiffRatio = diffRatio;
      }
      bestAreaDiffPct = Number((minDiffRatio * 100).toFixed(1));
      if (minDiffRatio <= 0.02) areaPts = 35;
      else if (minDiffRatio <= 0.05) areaPts = 32;
      else if (minDiffRatio <= 0.1) areaPts = 26;
      else if (minDiffRatio <= 0.2) areaPts = 18;
      else if (minDiffRatio <= 0.35) areaPts = 10;
      else if (minDiffRatio <= 0.6) areaPts = 4;

      const largestRef = maxAreaHa && sumAreaHa ? Math.max(maxAreaHa, sumAreaHa) : areaRefs[0]!;
      if (poly.numAreaHa > largestRef * 2.0) {
        areaPts -= 25;
      } else if (poly.numAreaHa < (maxAreaHa || areaRefs[0]!) * 0.25) {
        areaPts -= 15;
      }
    }

    // 3. Precisão combinada / cobertura multi-matrícula do mesmo grupo (0..15 pts)
    let groupPts = 0;
    if (uniqueMembers.length >= 2) {
      groupPts = Math.round(15 * (matchedMats / uniqueMembers.length));
    } else if (bestMemberMinDist <= 50 && (bestAreaDiffPct ?? 999) <= 5) {
      groupPts = 15;
    } else if (bestMemberMinDist <= 80 && (bestAreaDiffPct ?? 999) <= 10) {
      groupPts = 10;
    }

    // 4. Bônus/desempate por consistência temporal com outra família/matrícula resolvida (+5 pts)
    let familyBonus = 0;
    if (poly.datCriacao && knownFamilyDates?.has(poly.datCriacao)) {
      familyBonus = 5;
    }

    // Penalidade por status PE (-15)
    const statusPenalty = poly.indStatus === 'AT' ? 0 : -15;

    const rawScore = proxPts + covPts + areaPts + groupPts + familyBonus + statusPenalty;
    const score = Math.max(0, Math.min(100, rawScore));

    const motivos: string[] = [];
    if (bestInsideRatio > 0) {
      motivos.push(`${Math.round(bestInsideRatio * 100)}% dos pontos dentro do polígono`);
    } else {
      motivos.push(`distância mínima ${Math.round(bestMemberMinDist)} m da borda`);
    }
    if (bestAreaDiffPct !== null) {
      motivos.push(`área ${poly.numAreaHa.toFixed(2)} ha (diff ${bestAreaDiffPct}%)`);
    }
    if (uniqueMembers.length >= 2) {
      motivos.push(`cobre ${matchedMats}/${uniqueMembers.length} matrículas do grupo`);
    }
    if (familyBonus > 0 && poly.datCriacao) {
      motivos.push(`data criação ${poly.datCriacao} coincidente`);
    }

    scored.push({
      codImovel: poly.codImovel,
      score,
      numAreaHa: Number(poly.numAreaHa.toFixed(4)),
      areaDiffPct: bestAreaDiffPct,
      distM: Math.round(bestMemberMinDist),
      minDistM: bestMemberMinDist,
      inside: bestInsideRatio > 0,
      datCriacao: poly.datCriacao,
      indStatus: poly.indStatus,
      desCondic: poly.desCondic,
      municipio: poly.municipio,
      uf: poly.uf,
      matchedGroupMatriculas: matchedMats,
      totalGroupMatriculas: uniqueMembers.length,
      motivos,
    });
  }

  if (scored.length === 0) {
    return {
      groupKey,
      autoCar: null,
      fonte: 'SEM_CAR_REGIAO',
      topScore: 0,
      suggestions: [],
    };
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.matchedGroupMatriculas !== a.matchedGroupMatriculas) {
      return b.matchedGroupMatriculas - a.matchedGroupMatriculas;
    }
    if (a.minDistM !== b.minDistM) return a.minDistM - b.minDistM;
    return (a.areaDiffPct ?? 999) - (b.areaDiffPct ?? 999);
  });

  const top1 = scored[0]!;
  const top2 = scored[1];
  const top3: CarSuggestionDTO[] = scored.slice(0, 3).map((item) => ({
    codImovel: item.codImovel,
    score: item.score,
    numAreaHa: item.numAreaHa,
    areaDiffPct: item.areaDiffPct,
    distM: item.distM,
    inside: item.inside,
    datCriacao: item.datCriacao,
    indStatus: item.indStatus,
    desCondic: item.desCondic,
    municipio: item.municipio,
    uf: item.uf,
    matchedGroupMatriculas: item.matchedGroupMatriculas,
    totalGroupMatriculas: item.totalGroupMatriculas,
    motivos: item.motivos,
  }));

  const marginOverSecond = top1.score - (top2?.score ?? 0);
  const singleAreaOk = (top1.areaDiffPct ?? 999) <= 5;
  const multiMatOk =
    uniqueMembers.length >= 2 &&
    top1.matchedGroupMatriculas >= 2 &&
    (top1.areaDiffPct ?? 999) <= 15;

  const eligibleForAuto =
    top1.indStatus === 'AT' &&
    top1.score >= 90 &&
    top1.minDistM <= 65 &&
    (singleAreaOk || multiMatOk) &&
    marginOverSecond >= 20;

  if (eligibleForAuto) {
    return {
      groupKey,
      autoCar: top1.codImovel,
      fonte: 'SICAR_AUTO',
      topScore: top1.score,
      suggestions: top3,
    };
  }

  if (top1.score >= 50) {
    return {
      groupKey,
      autoCar: null,
      fonte: 'SICAR_SUGESTAO',
      topScore: top1.score,
      suggestions: top3,
    };
  }

  return {
    groupKey,
    autoCar: null,
    fonte: 'SICAR_SUGESTAO',
    topScore: top1.score,
    suggestions: top3,
  };
}

export async function obterStatusBaseSicar(): Promise<SicarBaseStatusDTO> {
  const [totalCarregados, ativosCount, grupos, ultima] = await Promise.all([
    prisma.mapaRegistralCarBase.count(),
    prisma.mapaRegistralCarBase.count({ where: { indStatus: 'AT' } }),
    prisma.mapaRegistralCarBase.groupBy({
      by: ['uf', 'municipio'],
      _count: { _all: true },
      orderBy: { _count: { uf: 'desc' } },
      take: 10,
    }),
    prisma.mapaRegistralCarBase.findFirst({
      orderBy: { importadoEm: 'desc' },
      select: { importadoEm: true, arquivoOrigem: true, importadoPor: true },
    }),
  ]);

  return {
    totalCarregados,
    ativosCount,
    municipios: grupos.map((g) => ({
      uf: g.uf,
      municipio: g.municipio,
      count: g._count._all,
    })),
    ultimaCargaEm: ultima?.importadoEm ? ultima.importadoEm.toISOString() : null,
    arquivoOrigem: ultima?.arquivoOrigem ?? null,
    importadoPor: ultima?.importadoPor ?? null,
  };
}

/**
 * Faz upsert em lote na `MapaRegistralCarBase` via PostgreSQL `UNNEST`/`ON CONFLICT` parametrizado.
 */
export async function upsertBaseSicarCarEmLotes(params: {
  records: ParsedSicarCarRecord[];
  arquivoOrigem: string;
  importadoPor: string;
}): Promise<{ inseridosOuAtualizados: number }> {
  const { records, arquivoOrigem, importadoPor } = params;
  if (records.length === 0) return { inseridosOuAtualizados: 0 };

  const CHUNK_SIZE = 150;
  let total = 0;

  for (let i = 0; i < records.length; i += CHUNK_SIZE) {
    const chunk = records.slice(i, i + CHUNK_SIZE);
    const placeholders: string[] = [];
    const values: unknown[] = [];
    let paramIdx = 1;

    for (const r of chunk) {
      const id = createHash('sha256').update(`car-base:${r.codImovel}`).digest('hex').slice(0, 25);
      const rowPlaceholders: string[] = [];
      const rowVals: unknown[] = [
        id,
        r.codImovel,
        r.uf,
        r.municipio,
        r.indStatus,
        r.desCondic,
        r.indTipo,
        r.numAreaHa,
        r.modFiscal,
        r.datCriacao,
        r.datAtualizacao,
        r.numRetific,
        r.centroidLat,
        r.centroidLon,
        r.bboxMinLat,
        r.bboxMaxLat,
        r.bboxMinLon,
        r.bboxMaxLon,
        JSON.stringify(r.ringsJson),
        arquivoOrigem,
        importadoPor,
      ];

      for (let colIdx = 0; colIdx < rowVals.length; colIdx += 1) {
        if (colIdx === 18) {
          rowPlaceholders.push(`$${paramIdx}::jsonb`);
        } else {
          rowPlaceholders.push(`$${paramIdx}`);
        }
        values.push(rowVals[colIdx]);
        paramIdx += 1;
      }
      placeholders.push(`(${rowPlaceholders.join(', ')}, CURRENT_TIMESTAMP)`);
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

  return { inseridosOuAtualizados: total };
}

function parseCarFromPayload(payload: Record<string, unknown>): string | null {
  if (typeof payload.car === 'string' && validarFormatoCarFederal(payload.car)) {
    return payload.car.trim().toUpperCase();
  }
  return null;
}

/**
 * Executa o cruzamento geodésico automático entre os imóveis rurais de uma competência
 * e a Base Oficial SICAR carregada em `fiorix_mapa_registral_car_base`.
 */
export async function cruzarCompetenciaComBaseSicar(params: {
  tenantId: string;
  ano: number;
  mes: number;
  apenasPendentes?: boolean;
}): Promise<{
  competenciaId: string | null;
  avaliados: number;
  memoriaAplicada: number;
  autoPreenchidos: number;
  sugestoes: number;
  semCarRegiao: number;
}> {
  const { tenantId, ano, mes, apenasPendentes = false } = params;

  const comp = await prisma.mapaRegistralCompetencia.findUnique({
    where: { tenantId_ano_mes: { tenantId, ano, mes } },
  });
  if (!comp) {
    return {
      competenciaId: null,
      avaliados: 0,
      memoriaAplicada: 0,
      autoPreenchidos: 0,
      sugestoes: 0,
      semCarRegiao: 0,
    };
  }

  const baseCount = await prisma.mapaRegistralCarBase.count({
    where: { indStatus: { in: ['AT', 'PE'] } },
  });

  const ruralItems = await prisma.mapaRegistralItem.findMany({
    where: {
      tenantId,
      competenciaId: comp.id,
      natureza: 'RURAL',
      decisaoJud: false,
      status: { not: 'DESCARTADO' },
    },
  });

  if (ruralItems.length === 0) {
    return {
      competenciaId: comp.id,
      avaliados: 0,
      memoriaAplicada: 0,
      autoPreenchidos: 0,
      sugestoes: 0,
      semCarRegiao: 0,
    };
  }

  // Carrega toda a memória permanente do tenant (por matrícula e por SICAR-SP estadual)
  const memRows = await prisma.mapaRegistralCadastroImovel.findMany({
    where: { tenantId, carFederal: { not: null } },
    select: { matricula: true, sicarEstadual: true, carFederal: true },
  });
  const memByMat = new Map<number, string>();
  const memBySicar = new Map<string, string>();
  for (const m of memRows) {
    if (m.carFederal && validarFormatoCarFederal(m.carFederal)) {
      memByMat.set(m.matricula, m.carFederal.toUpperCase());
      if (m.sicarEstadual) {
        memBySicar.set(m.sicarEstadual.trim(), m.carFederal.toUpperCase());
      }
    }
  }

  let memoriaAplicada = 0;
  let autoPreenchidos = 0;
  let sugestoes = 0;
  let semCarRegiao = 0;
  let avaliados = 0;

  // Coleta itens sem CAR confirmado manualmente/memória para cruzar com Base SICAR
  const pendingMembers: Array<{
    row: (typeof ruralItems)[number];
    payload: Record<string, unknown>;
    geo: GeoMetadataDTO;
    groupKey: string;
  }> = [];

  for (const row of ruralItems) {
    const payload =
      row.payloadJson && typeof row.payloadJson === 'object' && !Array.isArray(row.payloadJson)
        ? { ...(row.payloadJson as Record<string, unknown>) }
        : {};
    const existingCar = parseCarFromPayload(payload);

    if (apenasPendentes && existingCar) continue;
    if (row.revisadoEm && existingCar && row.carMatchFonte === 'MANUAL') continue;

    // 1) Verifica Memória Permanente (matrícula direta ou irmã pelo mesmo SICAR-SP)
    const carMemoria =
      memByMat.get(row.matricula) ||
      (row.sicarEstadualDetectado ? memBySicar.get(row.sicarEstadualDetectado.trim()) : undefined) ||
      null;

    if (carMemoria && !existingCar) {
      payload.car = carMemoria;
      const val = validarImovelIndividualOnrV130({ cns: comp.cns, imovel: payload });
      await prisma.mapaRegistralItem.update({
        where: { id: row.id },
        data: {
          payloadJson: payload as Prisma.InputJsonValue,
          errosValidacaoJson: val.errors as unknown as Prisma.InputJsonValue,
          qtdErrosOnr: val.errors.length,
          status: val.valid ? 'APTO' : 'COM_PENDENCIA',
          carMatchScore: 100,
          carMatchFonte: 'MEMORIA',
        },
      });
      memoriaAplicada += 1;
      avaliados += 1;
      continue;
    }

    if (existingCar && apenasPendentes) continue;

    const geo = parseGeoMetadataValue(row.geoMetadataJson, payload, row.trechoOcr);
    if (!geo || geo.sampleLatLon.length === 0 || !geo.bboxMatricula) {
      continue;
    }

    const codSncr = typeof payload.cod_sncr === 'string' ? payload.cod_sncr.trim() : '';
    const groupKey = row.sicarEstadualDetectado
      ? `sicar:${row.sicarEstadualDetectado.trim()}`
      : codSncr
        ? `sncr:${codSncr}`
        : `mat:${row.matricula}`;

    pendingMembers.push({ row, payload, geo, groupKey });
  }

  if (baseCount > 0 && pendingMembers.length > 0) {
    // Pré-filtra polígonos da Base SICAR que cobrem o bbox conjunto de todas as matrículas pendentes
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    for (const pm of pendingMembers) {
      const b = pm.geo.bboxMatricula!;
      if (b.minLat < minLat) minLat = b.minLat;
      if (b.maxLat > maxLat) maxLat = b.maxLat;
      if (b.minLon < minLon) minLon = b.minLon;
      if (b.maxLon > maxLon) maxLon = b.maxLon;
    }

    const polyRows = await prisma.mapaRegistralCarBase.findMany({
      where: {
        indStatus: { in: ['AT', 'PE'] },
        bboxMaxLat: { gte: minLat - BBOX_SEARCH_MARGIN_DEG },
        bboxMinLat: { lte: maxLat + BBOX_SEARCH_MARGIN_DEG },
        bboxMaxLon: { gte: minLon - BBOX_SEARCH_MARGIN_DEG },
        bboxMinLon: { lte: maxLon + BBOX_SEARCH_MARGIN_DEG },
      },
    });

    const candidates: SicarPolygonCandidate[] = polyRows.map((p) => ({
      codImovel: p.codImovel,
      uf: p.uf,
      municipio: p.municipio,
      indStatus: p.indStatus,
      desCondic: p.desCondic,
      numAreaHa: p.numAreaHa,
      datCriacao: p.datCriacao,
      centroidLat: p.centroidLat,
      centroidLon: p.centroidLon,
      bboxMinLat: p.bboxMinLat,
      bboxMaxLat: p.bboxMaxLat,
      bboxMinLon: p.bboxMinLon,
      bboxMaxLon: p.bboxMaxLon,
      ringsJson: Array.isArray(p.ringsJson) ? (p.ringsJson as number[][][]) : [],
    }));

    const groups = new Map<string, typeof pendingMembers>();
    for (const pm of pendingMembers) {
      const list = groups.get(pm.groupKey) || [];
      list.push(pm);
      groups.set(pm.groupKey, list);
    }

    // Passagem 1: resolve grupos para descobrir datas de criação de matches de alta confiança (ex.: 161235 -> 2016-01-08)
    const knownFamilyDates = new Set<string>();
    const pass1Results = new Map<string, SicarGroupMatchDecision>();
    for (const [gk, list] of groups.entries()) {
      const res = rankSicarCandidatesForGroup({
        groupKey: gk,
        members: list.map((x) => ({
          itemId: x.row.id,
          matricula: x.row.matricula,
          sicarEstadualDetectado: x.row.sicarEstadualDetectado,
          codSncr: typeof x.payload.cod_sncr === 'string' ? x.payload.cod_sncr : null,
          areaHaExtraida: x.geo.areaHaExtraida,
          geoMetadata: x.geo,
        })),
        candidates,
      });
      pass1Results.set(gk, res);
      if (res.autoCar && res.suggestions[0]?.datCriacao) {
        knownFamilyDates.add(res.suggestions[0].datCriacao);
      }
    }

    // Passagem 2: re-ranqueia grupos que não tiveram auto-match usando `knownFamilyDates` como desempate
    for (const [gk, list] of groups.entries()) {
      const prev = pass1Results.get(gk)!;
      const decision =
        !prev.autoCar && knownFamilyDates.size > 0
          ? rankSicarCandidatesForGroup({
              groupKey: gk,
              members: list.map((x) => ({
                itemId: x.row.id,
                matricula: x.row.matricula,
                sicarEstadualDetectado: x.row.sicarEstadualDetectado,
                codSncr: typeof x.payload.cod_sncr === 'string' ? x.payload.cod_sncr : null,
                areaHaExtraida: x.geo.areaHaExtraida,
                geoMetadata: x.geo,
              })),
              candidates,
              knownFamilyDates,
            })
          : prev;

      for (const pm of list) {
        const nextPayload = { ...pm.payload };
        const existingCar = parseCarFromPayload(nextPayload);
        let erros: OnrValidationErrorDTO[] = Array.isArray(pm.row.errosValidacaoJson)
          ? (pm.row.errosValidacaoJson as unknown as OnrValidationErrorDTO[])
          : [];
        let nextStatus = pm.row.status;

        if (!existingCar && decision.autoCar) {
          nextPayload.car = decision.autoCar;
          const val = validarImovelIndividualOnrV130({ cns: comp.cns, imovel: nextPayload });
          erros = val.errors;
          nextStatus = val.valid ? 'APTO' : 'COM_PENDENCIA';
          autoPreenchidos += 1;
        } else if (decision.fonte === 'SEM_CAR_REGIAO' && !existingCar) {
          semCarRegiao += 1;
        } else if (decision.suggestions.length > 0 && !existingCar) {
          sugestoes += 1;
        }

        await prisma.mapaRegistralItem.update({
          where: { id: pm.row.id },
          data: {
            payloadJson: nextPayload as Prisma.InputJsonValue,
            errosValidacaoJson: erros as unknown as Prisma.InputJsonValue,
            qtdErrosOnr: erros.length,
            status: nextStatus,
            carMatchScore: decision.topScore,
            carMatchFonte: existingCar ? pm.row.carMatchFonte ?? 'MANUAL' : decision.fonte,
            carSuggestionsJson: decision.suggestions as unknown as Prisma.InputJsonValue,
            geoMetadataJson: pm.geo as unknown as Prisma.InputJsonValue,
          },
        });
        avaliados += 1;
      }
    }
  }

  // Recalcula contadores da competência no banco
  const { recalcularCompetenciaNoBanco } = await import('./connector-audit');
  await recalcularCompetenciaNoBanco(tenantId, comp.id);

  return {
    competenciaId: comp.id,
    avaliados,
    memoriaAplicada,
    autoPreenchidos,
    sugestoes,
    semCarRegiao,
  };
}

export function newBatchId(): string {
  return randomUUID();
}
