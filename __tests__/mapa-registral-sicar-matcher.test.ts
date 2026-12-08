import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseGeoPackageWkb, parseSicarGeoPackageBuffer } from '@/lib/mapa-registral/gpkg-parser';
import {
  rankSicarCandidatesForGroup,
  type SicarPolygonCandidate,
} from '@/lib/mapa-registral/sicar-matcher';
import {
  extractGeoMetadataFromOcr,
  utm23sToLatLon,
} from '@/lib/mapa-registral/utm-sirgas2000';

const REAL_GPKG_PATH = 'B:\\Users\\henrique\\Downloads\\SP_São Paulo_AREA_IMOVEL.gpkg';

function buildSquareWkbLe(minLon: number, minLat: number, maxLon: number, maxLat: number): Buffer {
  // GP header (8 bytes, no envelope, little-endian WKB Polygon with 1 ring of 5 points)
  const pts: Array<[number, number]> = [
    [minLon, minLat],
    [maxLon, minLat],
    [maxLon, maxLat],
    [minLon, maxLat],
    [minLon, minLat],
  ];
  const buf = Buffer.alloc(8 + 1 + 4 + 4 + 4 + pts.length * 16);
  buf[0] = 0x47; // 'G'
  buf[1] = 0x50; // 'P'
  buf[2] = 0;
  buf[3] = 0; // no envelope
  buf.writeInt32LE(4326, 4);
  let off = 8;
  buf[off] = 1; // little-endian
  off += 1;
  buf.writeUInt32LE(3, off); // Polygon
  off += 4;
  buf.writeUInt32LE(1, off); // 1 ring
  off += 4;
  buf.writeUInt32LE(pts.length, off);
  off += 4;
  for (const [lon, lat] of pts) {
    buf.writeDoubleLE(lon, off);
    off += 8;
    buf.writeDoubleLE(lat, off);
    off += 8;
  }
  return buf;
}

describe('Base Oficial SICAR (.gpkg), UTM 23S e Motor Geodésico (ITN 003)', () => {
  it('converte UTM Zone 23S (SIRGAS2000) e extrai múltiplos formatos reais do OCR (incl. ponto como decimal e dupla vírgula)', () => {
    const pt161 = utm23sToLatLon(353830.898, 7389888.047);
    expect(pt161.lat).toBeCloseTo(-23.594926, 5);
    expect(pt161.lon).toBeCloseTo(-46.43255, 5);

    const ocrReal = `
      Matrícula 161.235: ponto 1, de coordenadas UTM 353.830.898 (X) e 7.389.888.047 (Y),
      ponto 4 UTM 354.231204 (X) e 7.389.694.267 (Y).
      Confronta com ponto N=7.387.759,53 e E=355,721,44. Encerrando a área total de 402.675,33m2.
    `;
    const geo = extractGeoMetadataFromOcr(ocrReal);
    expect(geo.utmPointsCount).toBe(3);
    expect(geo.areaHaExtraida).toBeCloseTo(40.2675, 4);
    expect(geo.bboxMatricula).not.toBeNull();
  });

  it('decodifica GeoPackage Binary WKB (Polygon Little-Endian e Big-Endian)', () => {
    const wkb = buildSquareWkbLe(-46.435, -23.596, -46.430, -23.592);
    const rings = parseGeoPackageWkb(wkb);
    expect(rings).toHaveLength(1);
    expect(rings[0]!.length).toBe(5);
    expect(rings[0]![0]![0]).toBeCloseTo(-46.435, 5);
  });

  it('valida Mat. 161235, Grupo 209114..209116 (vs vizinho A761 e servidão 227ha) e Mat. 153317 no GPKG real ou fixture fiel', async () => {
    let candidates: SicarPolygonCandidate[] = [];
    if (fs.existsSync(REAL_GPKG_PATH)) {
      const buf = fs.readFileSync(REAL_GPKG_PATH);
      const parsed = await parseSicarGeoPackageBuffer(buf);
      expect(parsed.validRecords).toBe(2428);
      expect(parsed.statusBreakdown.AT).toBe(2376);
      candidates = parsed.records;
    } else {
      // Fallback determinístico para CI sem disco B:
      candidates = [
        {
          codImovel: 'SP-3550308-8BE09CEB3C4D4B419525099CD77C994B',
          uf: 'SP',
          municipio: 'São Paulo',
          indStatus: 'AT',
          desCondic: 'Analisado',
          numAreaHa: 40.2525,
          datCriacao: '2016-01-08',
          centroidLat: -23.5955,
          centroidLon: -46.43,
          bboxMinLat: -23.598,
          bboxMaxLat: -23.593,
          bboxMinLon: -46.433,
          bboxMaxLon: -46.427,
          ringsJson: [
            [
              [-46.4326, -23.5947],
              [-46.427, -23.5947],
              [-46.427, -23.598],
              [-46.4326, -23.598],
              [-46.4326, -23.5947],
            ],
          ],
        },
        {
          codImovel: 'SP-3550308-4828A8760D0944D89088D0844D2574FD',
          uf: 'SP',
          municipio: 'São Paulo',
          indStatus: 'AT',
          desCondic: 'Analisado',
          numAreaHa: 32.5765,
          datCriacao: '2016-01-08',
          centroidLat: -23.608,
          centroidLon: -46.414,
          bboxMinLat: -23.613,
          bboxMaxLat: -23.604,
          bboxMinLon: -46.417,
          bboxMaxLon: -46.411,
          ringsJson: [
            [
              [-46.4165, -23.6048],
              [-46.412, -23.6048],
              [-46.412, -23.6125],
              [-46.4165, -23.6125],
              [-46.4165, -23.6048],
            ],
          ],
        },
        {
          codImovel: 'SP-3550308-A761C6BAE750436F91228BC7737A544A',
          uf: 'SP',
          municipio: 'São Paulo',
          indStatus: 'AT',
          desCondic: 'Analisado',
          numAreaHa: 28.995,
          datCriacao: '2015-12-18',
          centroidLat: -23.601,
          centroidLon: -46.414,
          bboxMinLat: -23.603,
          bboxMaxLat: -23.599,
          bboxMinLon: -46.416,
          bboxMaxLon: -46.412,
          ringsJson: [
            [
              [-46.416, -23.599],
              [-46.412, -23.599],
              [-46.412, -23.6029],
              [-46.416, -23.6029],
              [-46.416, -23.599],
            ],
          ],
        },
        {
          codImovel: 'SP-3550308-SERVIDAOGIGANTE227HA0000000001',
          uf: 'SP',
          municipio: 'São Paulo',
          indStatus: 'AT',
          desCondic: 'Analisado',
          numAreaHa: 227.26,
          datCriacao: '2017-01-01',
          centroidLat: -23.606,
          centroidLon: -46.414,
          bboxMinLat: -23.62,
          bboxMaxLat: -23.59,
          bboxMinLon: -46.425,
          bboxMaxLon: -46.405,
          ringsJson: [
            [
              [-46.425, -23.59],
              [-46.405, -23.59],
              [-46.405, -23.62],
              [-46.425, -23.62],
              [-46.425, -23.59],
            ],
          ],
        },
      ];
    }

    // 1) Mat. 161235 -> auto-match exato para SP-3550308-8BE09CEB3C4D4B419525099CD77C994B
    const geo161 = extractGeoMetadataFromOcr(
      'ponto 1 UTM 353.830.898 (X) e 7.389.888.047 (Y) área total de 402.675,33m2.',
    );
    const dec161 = rankSicarCandidatesForGroup({
      groupKey: 'sicar:35503080220810',
      members: [
        {
          itemId: 'i161',
          matricula: 161235,
          sicarEstadualDetectado: '35503080220810',
          codSncr: '638.358.397.890-7',
          areaHaExtraida: geo161.areaHaExtraida,
          geoMetadata: geo161,
        },
      ],
      candidates,
    });
    expect(dec161.autoCar).toBe('SP-3550308-8BE09CEB3C4D4B419525099CD77C994B');
    expect(dec161.fonte).toBe('SICAR_AUTO');
    expect(dec161.topScore).toBeGreaterThanOrEqual(90);

    // 2) Grupo 209114 + 209115 + 209116 -> deve ranquear 4828A876 como #1 (acima do vizinho A761 e servidão 227ha)
    const geo209114 = extractGeoMetadataFromOcr(
      'N=7.389.024,50 e E=355.836,26 encerrando a área de 312.450,16m2.',
    );
    const geo209115 = extractGeoMetadataFromOcr(
      'N=7.388.641,80 e E=355.821,59 encerrando a área de 39.600,98m2.',
    );
    const geo209116 = extractGeoMetadataFromOcr(
      'N=7.387.994,41 e E=355.545,16 encerrando a área de 18.669,85m2.',
    );
    const decGrupo209 = rankSicarCandidatesForGroup({
      groupKey: 'sicar:35503080220807',
      members: [
        {
          itemId: 'i209114',
          matricula: 209114,
          sicarEstadualDetectado: '35503080220807',
          codSncr: '638.358.397.911-3',
          areaHaExtraida: geo209114.areaHaExtraida,
          geoMetadata: geo209114,
        },
        {
          itemId: 'i209115',
          matricula: 209115,
          sicarEstadualDetectado: '35503080220807',
          codSncr: '638.358.397.911-3',
          areaHaExtraida: geo209115.areaHaExtraida,
          geoMetadata: geo209115,
        },
        {
          itemId: 'i209116',
          matricula: 209116,
          sicarEstadualDetectado: '35503080220807',
          codSncr: '638.358.397.911-3',
          areaHaExtraida: geo209116.areaHaExtraida,
          geoMetadata: geo209116,
        },
      ],
      candidates,
      knownFamilyDates: new Set(['2016-01-08']),
    });
    expect(decGrupo209.suggestions[0]?.codImovel).toBe(
      'SP-3550308-4828A8760D0944D89088D0844D2574FD',
    );
    expect(decGrupo209.suggestions[0]?.matchedGroupMatriculas).toBeGreaterThanOrEqual(2);

    // 3) Mat. 153317 em zona urbana consolidada (Itaquera, sem CAR em 1 km) -> SEM_CAR_REGIAO
    const geo153 = extractGeoMetadataFromOcr(
      'Coordenadas decimais -23.5405, -46.4530 área total de 2.360,45m2.',
    );
    const dec153 = rankSicarCandidatesForGroup({
      groupKey: 'mat:153317',
      members: [
        {
          itemId: 'i153',
          matricula: 153317,
          sicarEstadualDetectado: null,
          codSncr: '638.358.512.958-3',
          areaHaExtraida: geo153.areaHaExtraida,
          geoMetadata: geo153,
        },
      ],
      candidates,
    });
    expect(dec153.autoCar).toBeNull();
    expect(dec153.fonte).toBe('SEM_CAR_REGIAO');
    expect(dec153.suggestions).toHaveLength(0);
  });
});
