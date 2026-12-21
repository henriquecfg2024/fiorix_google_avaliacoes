/**
 * Gerador nativo OOXML (.docx) para a Mesa de Qualificação Registral do 7º RI-SP.
 * Constrói exclusivamente o BLOCO EXTERNO (minuta do ato ou nota devolutiva),
 * sem jamais incluir anotações internas privadas do escrevente.
 * Zero dependências externas (PKZIP Store + CRC-32 + logotipo oficial PNG).
 */
import { obterBytesLogo7riManifestacao } from '@/lib/documental/logo7riManifestacao';
import { parseAtoRichText } from '@/lib/qualificacao-registral/ato-rtf-parser';
import {
  FATORES_EXIGENCIA_META,
  type ExigenciaNotaDTO,
  type FatorExigenciaNota,
} from '@/lib/qualificacao-registral/dossie-workspace';

function escXml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatDateTimePt(raw: string | Date): string {
  const d = typeof raw === 'string' ? new Date(raw) : raw;
  if (Number.isNaN(d.getTime())) return String(raw || '');
  return d.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ─── PKZIP Store (Método 0) com CRC-32 ──────────────────────────────────────

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function zipEntries(entries: Array<{ nome: string; dados: Uint8Array }>): Uint8Array {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.nome);
    const data = entry.dados;
    const sum = crc32(data);
    const len = data.length;

    const local = new Uint8Array(30 + nameBytes.length + len);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, sum, true);
    lv.setUint32(18, len, true);
    lv.setUint32(22, len, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);
    locals.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, sum, true);
    cv.setUint32(20, len, true);
    cv.setUint32(24, len, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centrals.push(central);

    offset += local.length;
  }

  const centralSize = centrals.reduce((acc, b) => acc + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const out = new Uint8Array(offset + centralSize + eocd.length);
  let pos = 0;
  for (const l of locals) {
    out.set(l, pos);
    pos += l.length;
  }
  for (const c of centrals) {
    out.set(c, pos);
    pos += c.length;
  }
  out.set(eocd, pos);
  return out;
}

// ─── Primitivas WordprocessingML ────────────────────────────────────────────

function wRun(
  text: string,
  opts: {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    sizeHalfPt?: number;
    color?: string;
    highlight?: 'yellow';
  } = {},
): string {
  const rPr: string[] = ['<w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>'];
  if (opts.bold) rPr.push('<w:b/><w:bCs/>');
  if (opts.italic) rPr.push('<w:i/><w:iCs/>');
  if (opts.underline) rPr.push('<w:u w:val="single"/>');
  if (opts.color) rPr.push(`<w:color w:val="${opts.color}"/>`);
  if (opts.highlight) rPr.push(`<w:highlight w:val="${opts.highlight}"/>`);
  const sz = opts.sizeHalfPt ?? 22;
  rPr.push(`<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`);
  return `<w:r><w:rPr>${rPr.join('')}</w:rPr><w:t xml:space="preserve">${escXml(text)}</w:t></w:r>`;
}

function wParagraph(
  runsXml: string,
  opts: {
    align?: 'left' | 'center' | 'right' | 'both';
    before?: number;
    after?: number;
    firstLine?: number;
    left?: number;
    shading?: string;
    borderBox?: string;
    borderBottom?: string;
    borderTop?: string;
  } = {},
): string {
  const pPr: string[] = [];
  if (opts.align) pPr.push(`<w:jc w:val="${opts.align}"/>`);
  if (opts.firstLine || opts.left) {
    const ind: string[] = [];
    if (opts.left) ind.push(`w:left="${opts.left}"`);
    if (opts.firstLine) ind.push(`w:firstLine="${opts.firstLine}"`);
    pPr.push(`<w:ind ${ind.join(' ')}/>`);
  }
  pPr.push(
    `<w:spacing w:before="${opts.before ?? 0}" w:after="${opts.after ?? 120}" w:line="280" w:lineRule="auto"/>`,
  );
  if (opts.shading) {
    pPr.push(`<w:shd w:val="clear" w:color="auto" w:fill="${opts.shading}"/>`);
  }
  if (opts.borderBox || opts.borderBottom || opts.borderTop) {
    const b: string[] = [];
    if (opts.borderBox) {
      b.push(`<w:top w:val="single" w:sz="6" w:space="6" w:color="${opts.borderBox}"/>`);
      b.push(`<w:left w:val="single" w:sz="6" w:space="8" w:color="${opts.borderBox}"/>`);
      b.push(`<w:bottom w:val="single" w:sz="6" w:space="6" w:color="${opts.borderBox}"/>`);
      b.push(`<w:right w:val="single" w:sz="6" w:space="8" w:color="${opts.borderBox}"/>`);
    } else {
      if (opts.borderTop) {
        b.push(`<w:top w:val="single" w:sz="6" w:space="4" w:color="${opts.borderTop}"/>`);
      }
      if (opts.borderBottom) {
        b.push(`<w:bottom w:val="single" w:sz="6" w:space="4" w:color="${opts.borderBottom}"/>`);
      }
    }
    pPr.push(`<w:pBdr>${b.join('')}</w:pBdr>`);
  }
  return `<w:p><w:pPr>${pPr.join('')}</w:pPr>${runsXml}</w:p>`;
}

function wTable(rows: string[][]): string {
  const trs = rows
    .map((row, rowIdx) => {
      const isHeader = rowIdx === 0 && rows.length > 1;
      const tcs = row
        .map((cell) => {
          const shd = isHeader ? '<w:shd w:val="clear" w:color="auto" w:fill="EEF2FF"/>' : '';
          const p = wParagraph(
            wRun(cell || '—', { bold: isHeader, sizeHalfPt: 17, color: '1E293B' }),
            { before: 20, after: 20 },
          );
          return `<w:tc><w:tcPr>${shd}<w:tcMar><w:top w:w="60" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tcMar></w:tcPr>${p}</w:tc>`;
        })
        .join('');
      return `<w:tr>${tcs}</w:tr>`;
    })
    .join('');

  return (
    `<w:tbl>` +
    `<w:tblPr>` +
    `<w:tblW w:w="0" w:type="auto"/>` +
    `<w:tblBorders>` +
    `<w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>` +
    `<w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>` +
    `<w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>` +
    `<w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>` +
    `<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>` +
    `<w:insideV w:val="single" w:sz="4" w:space="0" w:color="E2E8F0"/>` +
    `</w:tblBorders>` +
    `</w:tblPr>` +
    trs +
    `</w:tbl>`
  );
}

function buildDocxPackage(bodyXml: string): Uint8Array {
  const encoder = new TextEncoder();
  const logoCx = 5904000;
  const logoCy = 1256035;

  const header1Xml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ` +
    `xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ` +
    `xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ` +
    `xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="100"/></w:pPr>` +
    `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0">` +
    `<wp:extent cx="${logoCx}" cy="${logoCy}"/>` +
    `<wp:effectExtent l="0" t="0" r="0" b="0"/>` +
    `<wp:docPr id="1" name="Logo7RI" descr="7º Oficial de Registro de Imóveis da Capital - SP"/>` +
    `<wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
    `<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
    `<pic:pic><pic:nvPicPr><pic:cNvPr id="1" name="logo-7ri.png" descr="7º RI-SP"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="rIdLogo7ri"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${logoCx}" cy="${logoCy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    `</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p></w:hdr>`;

  const header1RelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rIdLogo7ri" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo-7ri.png"/>` +
    `</Relationships>`;

  const documentXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<w:body>${bodyXml}` +
    `<w:sectPr><w:headerReference w:type="default" r:id="rId2"/>` +
    `<w:pgSz w:w="11906" w:h="16838"/>` +
    `<w:pgMar w:top="2300" w:right="1134" w:bottom="1134" w:left="1418" w:header="567" w:footer="709" w:gutter="0"/>` +
    `</w:sectPr></w:body></w:document>`;

  const stylesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="pt-BR"/></w:rPr></w:rPrDefault>` +
    `<w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>`;

  const settingsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:view w:val="print"/><w:zoom w:percent="100"/></w:settings>`;

  const contentTypesXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Default Extension="png" ContentType="image/png"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>` +
    `<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>` +
    `<Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/>` +
    `</Types>`;

  const rootRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `</Relationships>`;

  const docRelsXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>` +
    `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>` +
    `</Relationships>`;

  return zipEntries([
    { nome: '[Content_Types].xml', dados: encoder.encode(contentTypesXml) },
    { nome: '_rels/.rels', dados: encoder.encode(rootRelsXml) },
    { nome: 'word/_rels/document.xml.rels', dados: encoder.encode(docRelsXml) },
    { nome: 'word/_rels/header1.xml.rels', dados: encoder.encode(header1RelsXml) },
    { nome: 'word/styles.xml', dados: encoder.encode(stylesXml) },
    { nome: 'word/settings.xml', dados: encoder.encode(settingsXml) },
    { nome: 'word/header1.xml', dados: encoder.encode(header1Xml) },
    { nome: 'word/media/logo-7ri.png', dados: obterBytesLogo7riManifestacao() },
    { nome: 'word/document.xml', dados: encoder.encode(documentXml) },
  ]);
}

export interface MinutaAtoDocxItem {
  codigoAto?: string | null;
  tipoAto?: string | null;
  nomeNegocio?: string | null;
  matricula?: string | null;
  textoOuRtf: string;
  templateIncompleto?: boolean;
  partesAto?: Array<{ nome: string; tipoParticipacao: string; documento?: string | null }>;
}

function renderBlocoCorpoAto(
  parts: string[],
  item: {
    textoOuRtf: string;
    templateIncompleto?: boolean;
    partesAto?: Array<{ nome: string; tipoParticipacao: string; documento?: string | null }>;
  },
): void {
  if (item.templateIncompleto) {
    parts.push(
      wParagraph(
        wRun('MINUTA PENDENTE DE PREENCHIMENTO: ', {
          bold: true,
          sizeHalfPt: 20,
          color: '92400E',
        }) +
          wRun(item.textoOuRtf || 'O robô SiplanIA gravou modelo genérico sem preenchimento. Cole o texto redigido no WebRI ou edite este ato antes de lavrar.', {
            sizeHalfPt: 20,
            color: '78350F',
          }),
        { align: 'both', before: 60, after: 160, shading: 'FEF3C7', borderBox: 'F59E0B' },
      ),
    );
    return;
  }

  if (item.partesAto && item.partesAto.length > 0) {
    parts.push(
      wParagraph(wRun('PARTES DO ATO', { bold: true, sizeHalfPt: 18, color: '475569' }), {
        before: 80,
        after: 60,
      }),
    );
    parts.push(
      wTable([
        ['Tipo de Participação', 'Nome', 'Documento'],
        ...item.partesAto.map((p) => [p.tipoParticipacao, p.nome, p.documento || '—']),
      ]),
    );
    parts.push(wParagraph(wRun('', { sizeHalfPt: 8 }), { before: 0, after: 80 }));
  }

  const parsed = parseAtoRichText(item.textoOuRtf);
  if (parsed.blocks.length === 0) {
    parts.push(
      wParagraph(wRun(item.textoOuRtf || 'Sem conteúdo textual.', { sizeHalfPt: 22 }), {
        align: 'both',
        after: 140,
      }),
    );
  } else {
    for (const blk of parsed.blocks) {
      if (blk.type === 'paragraph') {
        const runs = blk.runs
          .map((r) =>
            wRun(r.text, {
              bold: r.bold,
              italic: r.italic,
              underline: r.underline,
              sizeHalfPt: 22,
              highlight: r.isPlaceholder ? 'yellow' : undefined,
            }),
          )
          .join('');
        parts.push(wParagraph(runs, { align: 'both', after: 140 }));
      } else {
        parts.push(wTable(blk.rows));
        parts.push(wParagraph(wRun('', { sizeHalfPt: 8 }), { before: 0, after: 80 }));
      }
    }
  }
}

/**
 * Gera `.docx` limpo (BLOCO EXTERNO) para Minuta de Ato (Registro ou Averbação),
 * suportando um único ato ou múltiplos atos consolidados (ex.: R.06 Compra e Venda + R.07 Alienação Fiduciária).
 * Não inclui anotações internas privadas do escrevente e não autoriza escrita direta em `.KEN`.
 */
export function gerarDocxMinutaQualificacao(params: {
  tenantNome: string;
  numeroProtocolo: string;
  matriculas: string[];
  codigoAto?: string | null;
  tipoAto?: string | null;
  statusGateLabel: string;
  hashSha256Conteudo: string;
  emitidoEm: string | Date;
  textoOuRtf: string;
  partesAto?: Array<{ nome: string; tipoParticipacao: string; documento?: string | null }>;
  atos?: MinutaAtoDocxItem[];
}): Uint8Array {
  const parts: string[] = [];
  const matText = params.matriculas.length > 0 ? params.matriculas.join(', ') : '—';
  const multiAtos = params.atos && params.atos.length > 0 ? params.atos : null;
  const atosResumoBanner =
    multiAtos && multiAtos.length > 1
      ? `  |  Atos: ${multiAtos.map((a) => a.codigoAto).filter(Boolean).join(', ')}`
      : '';

  parts.push(
    wParagraph(
      wRun(`[${params.statusGateLabel}]`, { bold: true, sizeHalfPt: 20, color: '3730A3' }) +
        wRun(
          `  |  Protocolo: ${params.numeroProtocolo}  |  Matrícula(s): ${matText}${atosResumoBanner}`,
          {
            sizeHalfPt: 18,
            color: '1E293B',
          },
        ),
      { align: 'center', before: 40, after: 180, shading: 'EEF2FF', borderBox: 'C7D2FE' },
    ),
  );

  if (multiAtos) {
    multiAtos.forEach((atoItem, idx) => {
      const matSuffix = atoItem.matricula ? ` (Mat. ${atoItem.matricula})` : '';
      const tituloAto =
        [atoItem.codigoAto, atoItem.tipoAto, atoItem.nomeNegocio]
          .filter(Boolean)
          .join(' — ') || `Minuta de Ato ${idx + 1}`;
      parts.push(
        wParagraph(wRun(`${tituloAto}${matSuffix}`, { bold: true, sizeHalfPt: 24, color: '0F172A' }), {
          before: idx > 0 ? 220 : 40,
          after: 120,
          borderBottom: 'CBD5E1',
        }),
      );
      renderBlocoCorpoAto(parts, atoItem);
    });
  } else {
    const titulo = [params.codigoAto, params.tipoAto].filter(Boolean).join(' — ') || 'Minuta de Ato Registral';
    parts.push(
      wParagraph(wRun(titulo, { bold: true, sizeHalfPt: 24, color: '0F172A' }), {
        before: 40,
        after: 120,
        borderBottom: 'CBD5E1',
      }),
    );
    renderBlocoCorpoAto(parts, {
      textoOuRtf: params.textoOuRtf,
      partesAto: params.partesAto,
    });
  }

  parts.push(
    wParagraph(
      wRun(
        `Documento gerado pelo FIORIX (${params.tenantNome}) em ${formatDateTimePt(params.emitidoEm)}. ` +
          `Esta exportação editável NÃO substitui a aprovação final do escrevente qualificador (Lei nº 8.935/1994, art. 20) ` +
          `nem autoriza gravação direta no arquivo .KEN. A lavratura, selagem e assinatura ocorrem exclusivamente no WebRI.`,
        { sizeHalfPt: 15, color: '475569', italic: true },
      ),
      { before: 240, after: 40, borderTop: '94A3B8' },
    ),
  );
  parts.push(
    wParagraph(wRun(`SHA-256 do conteúdo: ${params.hashSha256Conteudo}`, { sizeHalfPt: 14, color: '64748B' }), {
      before: 0,
      after: 0,
    }),
  );

  return buildDocxPackage(parts.join(''));
}

/**
 * Gera `.docx` limpo (BLOCO EXTERNO) para Nota Devolutiva de Exigências Registrais.
 * Nunca inclui anotações internas privadas do escrevente.
 */
export function gerarDocxNotaDevolutiva(params: {
  tenantNome: string;
  numeroProtocolo: string;
  matriculas: string[];
  naturezaTitulo?: string | null;
  dataLimiteValidade?: string | null;
  exigencias: ExigenciaNotaDTO[];
  textoLivreExterno?: string | null;
  hashSha256Conteudo: string;
  emitidoEm: string | Date;
}): Uint8Array {
  const parts: string[] = [];
  const matText = params.matriculas.length > 0 ? params.matriculas.join(', ') : 'a conferir';
  const prazoText = params.dataLimiteValidade
    ? params.dataLimiteValidade.slice(0, 10)
    : 'conforme prazo legal da prenotação';

  parts.push(
    wParagraph(
      wRun('NOTA DEVOLUTIVA — EXIGÊNCIAS REGISTRAIS', {
        bold: true,
        sizeHalfPt: 26,
        color: '0F172A',
      }),
      { align: 'center', before: 40, after: 140, borderBottom: '0F3D6E' },
    ),
  );

  parts.push(
    wParagraph(
      wRun('Protocolo / Prenotação: ', { bold: true, sizeHalfPt: 20 }) +
        wRun(`${params.numeroProtocolo}    `, { sizeHalfPt: 20 }) +
        wRun('Matrícula(s): ', { bold: true, sizeHalfPt: 20 }) +
        wRun(matText, { sizeHalfPt: 20 }),
      { after: 60 },
    ),
  );
  if (params.naturezaTitulo) {
    parts.push(
      wParagraph(
        wRun('Natureza do título: ', { bold: true, sizeHalfPt: 20 }) +
          wRun(params.naturezaTitulo, { sizeHalfPt: 20 }),
        { after: 60 },
      ),
    );
  }
  parts.push(
    wParagraph(
      wRun('Prazo de prenotação (referência): ', { bold: true, sizeHalfPt: 20 }) +
        wRun(prazoText, { sizeHalfPt: 20 }),
      { after: 180 },
    ),
  );

  const textoCustom = params.textoLivreExterno?.trim();
  if (textoCustom) {
    for (const line of textoCustom.split(/\r?\n/)) {
      const t = line.trim();
      if (!t) continue;
      const isHeading = /^\[.+\]$/.test(t) || /^NOTA DEVOLUTIVA/i.test(t);
      parts.push(
        wParagraph(wRun(t, { bold: isHeading, sizeHalfPt: isHeading ? 21 : 21 }), {
          align: isHeading ? 'left' : 'both',
          before: isHeading ? 120 : 0,
          after: isHeading ? 60 : 100,
        }),
      );
    }
  } else {
    parts.push(
      wParagraph(wRun('Prezado(a) apresentante,', { bold: true, sizeHalfPt: 22 }), { after: 100 }),
    );
    parts.push(
      wParagraph(
        wRun(
          'Submetido o título à qualificação registral nos termos da Lei nº 6.015/1973 e das Normas de Serviço da Corregedoria Geral da Justiça de São Paulo (NSCGJ-SP), para prosseguimento do registro ou averbação solicitamos o atendimento das exigências abaixo:',
          { sizeHalfPt: 21 },
        ),
        { align: 'both', after: 140 },
      ),
    );

    const grouped = new Map<FatorExigenciaNota, ExigenciaNotaDTO[]>();
    for (const ex of params.exigencias) {
      const list = grouped.get(ex.fator) ?? [];
      list.push(ex);
      grouped.set(ex.fator, list);
    }
    const orderedKeys = Array.from(grouped.keys()).sort(
      (a, b) => FATORES_EXIGENCIA_META[a].order - FATORES_EXIGENCIA_META[b].order,
    );

    let idx = 1;
    for (const fator of orderedKeys) {
      parts.push(
        wParagraph(
          wRun(FATORES_EXIGENCIA_META[fator].label.toUpperCase(), {
            bold: true,
            sizeHalfPt: 20,
            color: '3730A3',
          }),
          { before: 120, after: 60, shading: 'F1F5F9' },
        ),
      );
      for (const ex of grouped.get(fator) ?? []) {
        const ref = ex.referenciaPaginaOuAto ? ` (${ex.referenciaPaginaOuAto})` : '';
        parts.push(
          wParagraph(
            wRun(`${idx}. ${ex.titulo}${ref}`, { bold: true, sizeHalfPt: 21 }),
            { after: 40 },
          ),
        );
        if (ex.descricao) {
          parts.push(
            wParagraph(wRun(ex.descricao, { sizeHalfPt: 20 }), {
              left: 360,
              align: 'both',
              after: 40,
            }),
          );
        }
        if (ex.baseLegal) {
          const vig = ex.conferirVigencia ? ' [conferir vigência normativa atual]' : '';
          parts.push(
            wParagraph(
              wRun(`Fundamento legal: ${ex.baseLegal}${vig}`, {
                italic: true,
                sizeHalfPt: 18,
                color: '475569',
              }),
              { left: 360, after: 100 },
            ),
          );
        }
        idx += 1;
      }
    }
  }

  parts.push(
    wParagraph(
      wRun(
        `Emitido por ${params.tenantNome} em ${formatDateTimePt(params.emitidoEm)}. ` +
          `BLOQUEIO TOTAL de alteração no arquivo .KEN até o cumprimento integral das exigências e nova qualificação. ` +
          `SHA-256: ${params.hashSha256Conteudo}`,
        { sizeHalfPt: 15, color: '475569', italic: true },
      ),
      { before: 240, after: 0, borderTop: '94A3B8' },
    ),
  );

  return buildDocxPackage(parts.join(''));
}
