export interface RtfTextRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  isPlaceholder?: boolean;
}

export type RtfBlock =
  | { type: 'paragraph'; runs: RtfTextRun[] }
  | { type: 'table'; rows: string[][] };

export interface ParsedAtoContent {
  isRtf: boolean;
  blocks: RtfBlock[];
  plainText: string;
  placeholders: string[];
}

export interface AtoMetadataFormatted {
  codigoAto: string;
  tipoRotulo: string;
  matriculaNumero: string | null;
  matriculaFormatada: string | null;
  livroRotulo: string;
  imovelResumo: string | null;
  origemRotulo: string;
  statusAssentamento: 'PRÉVIA / NÃO ASSENTADA' | 'ASSENTADO';
}

const IGNORED_DESTINATIONS = new Set([
  'fonttbl',
  'colortbl',
  'stylesheet',
  'info',
  'listtable',
  'listoverridetable',
  'pgdsctbl',
  'generator',
  'header',
  'footer',
  'headerl',
  'headerr',
  'headerf',
  'footerl',
  'footerr',
  'footerf',
  'pict',
  'object',
  'fldinst',
  'revtbl',
  'rsidtbl',
  'mmathpr',
  'themedata',
  'colorschememapping',
  'datastore',
  'xmlnstbl',
  'latentstyles',
  'defchp',
  'defpap',
  'ftnsep',
  'ftnsepc',
  'aftnsep',
  'aftnsepc',
]);

// Tabela Windows-1252 para bytes 0x80..0x9F (usados por RTF ansicpg1252)
const WIN1252_MAP: Record<number, string> = {
  0x80: '€',
  0x82: '‚',
  0x83: 'ƒ',
  0x84: '„',
  0x85: '…',
  0x86: '†',
  0x87: '‡',
  0x88: 'ˆ',
  0x89: '‰',
  0x8a: 'Š',
  0x8b: '‹',
  0x8c: 'Œ',
  0x8e: 'Ž',
  0x91: '‘',
  0x92: '’',
  0x93: '“',
  0x94: '”',
  0x95: '•',
  0x96: '–',
  0x97: '—',
  0x98: '˜',
  0x99: '™',
  0x9a: 'š',
  0x9b: '›',
  0x9c: 'œ',
  0x9e: 'ž',
  0x9f: 'Ÿ',
};

function decodeWin1252Byte(byte: number): string {
  if (byte >= 0x80 && byte <= 0x9f) {
    return WIN1252_MAP[byte] ?? '';
  }
  return String.fromCharCode(byte);
}

const PLACEHOLDER_REGEX = /(\{[a-zA-Z0-9_.-]+\}|\(Aguardando\s+Registro\)|\[\s*…\s*\]|\[\s*\.\.\.\s*\])/gi;

function normalizeSpaces(text: string): string {
  return text
    .replace(/[\u2002\u2003\u2009\u00a0]/g, ' ')
    .replace(/[ \t]+/g, ' ');
}

function splitRunsWithPlaceholders(runs: RtfTextRun[]): {
  runs: RtfTextRun[];
  placeholders: string[];
} {
  const out: RtfTextRun[] = [];
  const placeholders: string[] = [];

  for (const run of runs) {
    if (!run.text) continue;
    PLACEHOLDER_REGEX.lastIndex = 0;
    let lastIdx = 0;
    let match: RegExpExecArray | null = null;
    while ((match = PLACEHOLDER_REGEX.exec(run.text)) !== null) {
      if (match.index > lastIdx) {
        out.push({
          ...run,
          text: run.text.slice(lastIdx, match.index),
        });
      }
      const token = match[0];
      placeholders.push(token);
      out.push({
        text: token,
        bold: run.bold,
        italic: run.italic,
        underline: run.underline,
        isPlaceholder: true,
      });
      lastIdx = match.index + token.length;
    }
    if (lastIdx < run.text.length) {
      out.push({
        ...run,
        text: run.text.slice(lastIdx),
      });
    }
  }

  return { runs: out, placeholders };
}

function mergeAdjacentRuns(runs: RtfTextRun[]): RtfTextRun[] {
  const merged: RtfTextRun[] = [];
  for (const run of runs) {
    if (!run.text) continue;
    const prev = merged[merged.length - 1];
    if (
      prev &&
      !prev.isPlaceholder &&
      !run.isPlaceholder &&
      Boolean(prev.bold) === Boolean(run.bold) &&
      Boolean(prev.italic) === Boolean(run.italic) &&
      Boolean(prev.underline) === Boolean(run.underline)
    ) {
      prev.text += run.text;
    } else {
      merged.push({ ...run });
    }
  }
  return merged;
}

function normalizeParagraphRuns(runs: RtfTextRun[]): RtfTextRun[] {
  const merged = mergeAdjacentRuns(runs);
  const cleaned: RtfTextRun[] = [];
  for (const r of merged) {
    const t = normalizeSpaces(r.text);
    if (t) cleaned.push({ ...r, text: t });
  }
  // Remove leading/trailing whitespace across paragraph boundaries
  if (cleaned.length > 0) {
    cleaned[0].text = cleaned[0].text.replace(/^\s+/, '');
    cleaned[cleaned.length - 1].text = cleaned[cleaned.length - 1].text.replace(/\s+$/, '');
  }
  return cleaned.filter((r) => r.text.length > 0);
}

function cleanCellText(raw: string): string {
  return normalizeSpaces(raw)
    .replace(/\s+:/g, ':')
    .replace(/\s+,\s+/g, ', ')
    .trim();
}

interface RtfState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  uc: number;
  skip: boolean;
}

/**
 * Decodifica strings RTF (`{\rtf1...}`) ou texto simples em blocos estruturados seguros
 * (parágrafos com negrito/itálico/sublinhado + tabelas), destacando placeholders pendentes.
 */
export function parseAtoRichText(raw: string | null | undefined): ParsedAtoContent {
  if (!raw || typeof raw !== 'string') {
    return { isRtf: false, blocks: [], plainText: '', placeholders: [] };
  }

  const trimmedStart = raw.trimStart();
  const isRtf = trimmedStart.startsWith('{\\rtf');

  if (!isRtf) {
    const lines = raw.replace(/\r\n/g, '\n').split(/\n+/);
    const blocks: RtfBlock[] = [];
    const placeholderSet = new Set<string>();
    const plainParts: string[] = [];

    for (const line of lines) {
      const cleanedLine = line.trim();
      if (!cleanedLine) continue;
      const split = splitRunsWithPlaceholders([{ text: cleanedLine }]);
      split.placeholders.forEach((p) => placeholderSet.add(p));
      blocks.push({ type: 'paragraph', runs: split.runs });
      plainParts.push(cleanedLine);
    }

    return {
      isRtf: false,
      blocks,
      plainText: plainParts.join('\n\n'),
      placeholders: Array.from(placeholderSet),
    };
  }

  const src = trimmedStart;
  const len = src.length;
  const stack: RtfState[] = [];
  let state: RtfState = { bold: false, italic: false, underline: false, uc: 1, skip: false };

  const blocks: RtfBlock[] = [];
  let currentRuns: RtfTextRun[] = [];
  let inTable = false;
  let currentCellText = '';
  let currentRow: string[] = [];
  let pendingTableRows: string[][] = [];
  let skipFallbackChars = 0;

  const flushParagraph = () => {
    const norm = normalizeParagraphRuns(currentRuns);
    currentRuns = [];
    if (norm.length === 0) return;
    const onlyPunct = norm.map((r) => r.text).join('').trim();
    if (!onlyPunct) return;
    blocks.push({ type: 'paragraph', runs: norm });
  };

  const flushTable = () => {
    if (pendingTableRows.length === 0) return;
    blocks.push({ type: 'table', rows: pendingTableRows });
    pendingTableRows = [];
  };

  const appendChar = (ch: string) => {
    if (state.skip) return;
    if (skipFallbackChars > 0) {
      skipFallbackChars -= 1;
      return;
    }
    if (inTable) {
      currentCellText += ch;
      return;
    }
    const last = currentRuns[currentRuns.length - 1];
    if (
      last &&
      Boolean(last.bold) === state.bold &&
      Boolean(last.italic) === state.italic &&
      Boolean(last.underline) === state.underline
    ) {
      last.text += ch;
    } else {
      currentRuns.push({
        text: ch,
        bold: state.bold || undefined,
        italic: state.italic || undefined,
        underline: state.underline || undefined,
      });
    }
  };

  const appendTextRaw = (txt: string) => {
    for (let k = 0; k < txt.length; k += 1) {
      appendChar(txt[k]);
    }
  };

  let i = 0;
  while (i < len) {
    const ch = src[i];

    if (ch === '{') {
      stack.push({ ...state });
      i += 1;
      continue;
    }

    if (ch === '}') {
      const prev = stack.pop();
      if (prev) state = prev;
      i += 1;
      continue;
    }

    if (ch === '\\') {
      i += 1;
      if (i >= len) break;
      const next = src[i];

      // Ignorable destination marker `\*`
      if (next === '*') {
        state.skip = true;
        i += 1;
        continue;
      }

      // Hex escape \'xx (Windows-1252)
      if (next === "'") {
        const hex = src.slice(i + 1, i + 3);
        i += 3;
        if (skipFallbackChars > 0) {
          skipFallbackChars -= 1;
          continue;
        }
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          appendTextRaw(decodeWin1252Byte(Number.parseInt(hex, 16)));
        }
        continue;
      }

      // Escaped literals
      if (next === '{' || next === '}' || next === '\\') {
        appendChar(next);
        i += 1;
        continue;
      }
      if (next === '~') {
        appendChar(' ');
        i += 1;
        continue;
      }
      if (next === '_') {
        appendChar('-');
        i += 1;
        continue;
      }
      if (next === '-' || next === ':' || next === '|') {
        i += 1;
        continue;
      }
      if (next === '\n' || next === '\r') {
        i += 1;
        continue;
      }

      // Control word: letters + optional signed integer
      let word = '';
      while (i < len && /[a-zA-Z]/.test(src[i])) {
        word += src[i];
        i += 1;
      }

      let numStr = '';
      if (i < len && (src[i] === '-' || /[0-9]/.test(src[i]))) {
        numStr += src[i];
        i += 1;
        while (i < len && /[0-9]/.test(src[i])) {
          numStr += src[i];
          i += 1;
        }
      }
      // Single optional space delimiter belongs to the control word
      if (i < len && src[i] === ' ') {
        i += 1;
      }

      const wordLower = word.toLowerCase();
      const hasNum = numStr.length > 0;
      const numVal = hasNum ? Number.parseInt(numStr, 10) : null;

      if (IGNORED_DESTINATIONS.has(wordLower)) {
        state.skip = true;
        continue;
      }

      if (state.skip) continue;

      if (wordLower === 'uc' && numVal !== null && numVal >= 0) {
        state.uc = numVal;
      } else if (wordLower === 'u' && numVal !== null) {
        const codePoint = numVal < 0 ? numVal + 65536 : numVal;
        const decoded =
          codePoint === 0x2003 || codePoint === 0x2002 || codePoint === 0x2009 || codePoint === 0x00a0
            ? ' '
            : String.fromCodePoint(codePoint);
        // Append unicode character BEFORE setting fallback skip count
        if (inTable) {
          currentCellText += decoded;
        } else {
          const last = currentRuns[currentRuns.length - 1];
          if (
            last &&
            Boolean(last.bold) === state.bold &&
            Boolean(last.italic) === state.italic &&
            Boolean(last.underline) === state.underline
          ) {
            last.text += decoded;
          } else {
            currentRuns.push({
              text: decoded,
              bold: state.bold || undefined,
              italic: state.italic || undefined,
              underline: state.underline || undefined,
            });
          }
        }
        skipFallbackChars = state.uc;
      } else if (wordLower === 'b') {
        state.bold = numVal !== 0;
      } else if (wordLower === 'i') {
        state.italic = numVal !== 0;
      } else if (wordLower === 'ul') {
        state.underline = numVal !== 0;
      } else if (wordLower === 'ulnone') {
        state.underline = false;
      } else if (wordLower === 'plain') {
        state.bold = false;
        state.italic = false;
        state.underline = false;
      } else if (wordLower === 'tab') {
        appendChar(' ');
      } else if (wordLower === 'intbl') {
        if (!inTable) {
          flushParagraph();
          inTable = true;
        }
      } else if (wordLower === 'cell') {
        currentRow.push(cleanCellText(currentCellText));
        currentCellText = '';
      } else if (wordLower === 'row') {
        if (currentCellText.trim()) {
          currentRow.push(cleanCellText(currentCellText));
          currentCellText = '';
        }
        if (currentRow.some((c) => c.length > 0)) {
          pendingTableRows.push(currentRow);
        }
        currentRow = [];
        inTable = false;
      } else if (wordLower === 'par' || wordLower === 'line') {
        if (inTable) {
          currentCellText += ' ';
        } else {
          flushTable();
          flushParagraph();
        }
      } else if (wordLower === 'pard') {
        if (!inTable && pendingTableRows.length > 0 && currentRuns.length > 0) {
          flushParagraph();
        }
        inTable = false;
      }

      continue;
    }

    // Raw newline inside RTF source is layout noise, not a paragraph break
    if (ch === '\n' || ch === '\r') {
      i += 1;
      continue;
    }

    appendChar(ch);
    i += 1;
  }

  if (inTable && currentCellText.trim()) {
    currentRow.push(cleanCellText(currentCellText));
  }
  if (currentRow.some((c) => c.length > 0)) {
    pendingTableRows.push(currentRow);
  }
  flushParagraph();
  flushTable();

  // Passa marcadores de placeholder em todos os parágrafos e gera plainText limpo
  const finalBlocks: RtfBlock[] = [];
  const placeholderSet = new Set<string>();
  const plainParts: string[] = [];

  for (const blk of blocks) {
    if (blk.type === 'paragraph') {
      const split = splitRunsWithPlaceholders(blk.runs);
      split.placeholders.forEach((p) => placeholderSet.add(p));
      finalBlocks.push({ type: 'paragraph', runs: split.runs });
      const lineText = split.runs.map((r) => r.text).join('').trim();
      if (lineText) plainParts.push(lineText);
    } else {
      finalBlocks.push(blk);
      for (const row of blk.rows) {
        const line = row.map((c) => c.trim()).join(' | ').trim();
        if (line) plainParts.push(line);
      }
    }
  }

  return {
    isRtf: true,
    blocks: finalBlocks,
    plainText: plainParts.join('\n\n'),
    placeholders: Array.from(placeholderSet),
  };
}

function formatNumberPt(rawDigits: string): string {
  const n = Number.parseInt(rawDigits, 10);
  if (!Number.isFinite(n)) return rawDigits;
  return n.toLocaleString('pt-BR');
}

function parseMatriculaRefObject(raw: unknown): Record<string, unknown> | null {
  if (!raw) return null;
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  if (typeof raw === 'string') {
    const t = raw.trim();
    if (!t.startsWith('{')) return null;
    try {
      const parsed: unknown = JSON.parse(t);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function formatAtoMetadata(ato: {
  id: number;
  tipoAto?: string | null;
  livro?: string | null;
  sequencia?: string | null;
  matriculaRef?: string | null;
  ultimaVersaoOrigem?: string | null;
  registradoEm?: string | null;
}): AtoMetadataFormatted {
  const tipoRaw = String(ato.tipoAto || '').trim();
  const tipoNorm = tipoRaw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const seqDigits = String(ato.sequencia || '').replace(/\D+/g, '');
  const seqPad = seqDigits ? seqDigits.padStart(2, '0') : '';

  let codigoAto = `Ato #${ato.id}`;
  let tipoRotulo = tipoRaw || 'Ato Registral';
  if (tipoNorm.includes('averba')) {
    tipoRotulo = 'Averbação';
    codigoAto = seqPad ? `Av.${seqPad}` : `Av. #${ato.id}`;
  } else if (tipoNorm.includes('registr')) {
    tipoRotulo = 'Registro';
    codigoAto = seqPad ? `R.${seqPad}` : `R. #${ato.id}`;
  } else if (seqPad) {
    codigoAto = `Ato ${seqPad}`;
  }

  const refObj = parseMatriculaRefObject(ato.matriculaRef);
  const matFromRef =
    refObj && typeof refObj.Matricula === 'string'
      ? refObj.Matricula.replace(/\D+/g, '')
      : '';
  const livroDigits = String(ato.livro || '').replace(/\D+/g, '');

  // Na tabela `ato_processo` do SiplanIA, a coluna `livro` guarda o nº da matrícula
  const matriculaNumero =
    matFromRef || (livroDigits.length >= 2 ? livroDigits : '') || null;
  const matriculaFormatada = matriculaNumero ? formatNumberPt(matriculaNumero) : null;

  const livroRotulo = matriculaNumero
    ? 'Livro 2 — Registro Geral'
    : livroDigits
      ? `Livro ${livroDigits}`
      : 'Livro não informado';

  let imovelResumo: string | null = null;
  if (refObj) {
    const end = typeof refObj.Endereco === 'string' ? refObj.Endereco.trim() : '';
    const desc = typeof refObj.Descricao === 'string' ? refObj.Descricao.trim() : '';
    const best = end || desc;
    if (best) {
      imovelResumo = best.length > 160 ? `${best.slice(0, 157)}...` : best;
    }
  }

  const origRaw = String(ato.ultimaVersaoOrigem || '').trim().toLowerCase();
  const origemRotulo =
    origRaw === 'ia'
      ? 'Minuta gerada por IA'
      : origRaw === 'manual' || origRaw === 'usuario' || origRaw === 'escrevente'
        ? 'Revisão manual'
        : origRaw
          ? `Origem: ${ato.ultimaVersaoOrigem}`
          : 'SiplanIA';

  return {
    codigoAto,
    tipoRotulo,
    matriculaNumero,
    matriculaFormatada,
    livroRotulo,
    imovelResumo,
    origemRotulo,
    statusAssentamento: ato.registradoEm ? 'ASSENTADO' : 'PRÉVIA / NÃO ASSENTADA',
  };
}

export interface ResolucaoSequenciaAtoWebri {
  atoId: number;
  matriculaNumero: string | null;
  sequenciaSiplania: string | null;
  sequenciaEfetiva: string | null;
  codigoAtoSiplania: string;
  codigoAtoEfetivo: string;
  corrigidoPeloWebri: boolean;
  ultimoAtoRegistradoWebri: number | null;
}

/**
 * Recalcula a numeração sequencial dos atos não assentados usando o `SRVSQL\WEBRI` ao vivo
 * (último ato efetivamente REGISTRADO, `DataAto != null`) como fonte de verdade,
 * corrigindo sequências poluídas do SiplanIA (ex.: `R.111`/`R.112` quando há rascunho `110 R.`
 * sem registro no Editor WebRI e o último ato registrado na matrícula é `12`).
 */
export function resolverSequenciaAtosComWebri(
  atos: ReadonlyArray<{
    id: number;
    tipoAto?: string | null;
    livro?: string | null;
    sequencia?: string | null;
    matriculaRef?: string | null;
    ultimaVersaoOrigem?: string | null;
    registradoEm?: string | null;
  }>,
  opts?: {
    matriculasWebri?: ReadonlyArray<{
      matricula: number;
      ultimoSeqAtoWebri: number | null;
      ultimaDataAtoWebri: string | null;
      ultimaDataDigitacaoWebri?: string | null;
    }> | null;
    minutasProtocoloWebri?: ReadonlyArray<{
      matricula: number;
      seqAto: number;
    }> | null;
    matriculaFallback?: string | null;
  },
): Record<number, ResolucaoSequenciaAtoWebri> {
  const result: Record<number, ResolucaoSequenciaAtoWebri> = {};

  const ultimoRegistradoPorMat = new Map<string, number>();
  for (const m of opts?.matriculasWebri ?? []) {
    const ehMinutaSemRegistro = !m.ultimaDataAtoWebri && Boolean(m.ultimaDataDigitacaoWebri);
    if (
      !ehMinutaSemRegistro &&
      typeof m.ultimoSeqAtoWebri === 'number' &&
      Number.isFinite(m.ultimoSeqAtoWebri) &&
      m.ultimoSeqAtoWebri >= 0
    ) {
      ultimoRegistradoPorMat.set(String(m.matricula), Math.trunc(m.ultimoSeqAtoWebri));
    }
  }

  const minutasProtoPorMat = new Map<string, number[]>();
  for (const mn of opts?.minutasProtocoloWebri ?? []) {
    const matKey = String(mn.matricula);
    const ultReg = ultimoRegistradoPorMat.get(matKey);
    if (typeof ultReg === 'number' && mn.seqAto <= ultReg) continue;
    const list = minutasProtoPorMat.get(matKey) ?? [];
    if (!list.includes(mn.seqAto)) {
      list.push(mn.seqAto);
      list.sort((a, b) => a - b);
      minutasProtoPorMat.set(matKey, list);
    }
  }

  const cursorPorMat = new Map<string, number>(ultimoRegistradoPorMat);
  const idxMinutaProtoPorMat = new Map<string, number>();
  const matFallbackDigits = opts?.matriculaFallback
    ? String(opts.matriculaFallback).replace(/\D+/g, '') || null
    : null;

  for (const ato of atos) {
    const metaOrig = formatAtoMetadata(ato);
    const seqSiplaniaDigits = String(ato.sequencia || '').replace(/\D+/g, '') || null;

    if (ato.registradoEm) {
      result[ato.id] = {
        atoId: ato.id,
        matriculaNumero: metaOrig.matriculaNumero,
        sequenciaSiplania: seqSiplaniaDigits,
        sequenciaEfetiva: seqSiplaniaDigits,
        codigoAtoSiplania: metaOrig.codigoAto,
        codigoAtoEfetivo: metaOrig.codigoAto,
        corrigidoPeloWebri: false,
        ultimoAtoRegistradoWebri: metaOrig.matriculaNumero
          ? (ultimoRegistradoPorMat.get(metaOrig.matriculaNumero) ?? null)
          : null,
      };
      continue;
    }

    const matKey = metaOrig.matriculaNumero || matFallbackDigits;
    if (matKey && ultimoRegistradoPorMat.has(matKey)) {
      const ultReg = ultimoRegistradoPorMat.get(matKey)!;
      const cursor = cursorPorMat.get(matKey) ?? ultReg;
      const minutasDaMat = minutasProtoPorMat.get(matKey) ?? [];
      const usedIdx = idxMinutaProtoPorMat.get(matKey) ?? 0;

      let nextSeq: number;
      if (usedIdx < minutasDaMat.length && minutasDaMat[usedIdx] > cursor) {
        nextSeq = minutasDaMat[usedIdx];
        idxMinutaProtoPorMat.set(matKey, usedIdx + 1);
      } else {
        nextSeq = cursor + 1;
      }
      cursorPorMat.set(matKey, nextSeq);

      const metaCorrigida = formatAtoMetadata({ ...ato, sequencia: String(nextSeq) });
      const seqNumSiplania = seqSiplaniaDigits ? Number.parseInt(seqSiplaniaDigits, 10) : null;
      const corrigidoPeloWebri = seqNumSiplania !== nextSeq;

      result[ato.id] = {
        atoId: ato.id,
        matriculaNumero: matKey,
        sequenciaSiplania: seqSiplaniaDigits,
        sequenciaEfetiva: String(nextSeq),
        codigoAtoSiplania: metaOrig.codigoAto,
        codigoAtoEfetivo: metaCorrigida.codigoAto,
        corrigidoPeloWebri,
        ultimoAtoRegistradoWebri: ultReg,
      };
    } else {
      result[ato.id] = {
        atoId: ato.id,
        matriculaNumero: metaOrig.matriculaNumero,
        sequenciaSiplania: seqSiplaniaDigits,
        sequenciaEfetiva: seqSiplaniaDigits,
        codigoAtoSiplania: metaOrig.codigoAto,
        codigoAtoEfetivo: metaOrig.codigoAto,
        corrigidoPeloWebri: false,
        ultimoAtoRegistradoWebri: null,
      };
    }
  }

  return result;
}

/**
 * Atualiza com segurança apenas o número do cabeçalho/prefixo do ato no texto legado do SiplanIA
 * (ex.: `Registro 111/166925` -> `Registro 13/166925`, `R. 111` -> `R. 13`), preservando matrícula,
 * datas, CPF/CNPJ e demais valores.
 */
export function corrigirNumeroAtoNoTextoSiplania(
  texto: string,
  resolucao: ResolucaoSequenciaAtoWebri | undefined,
): string {
  if (
    !texto ||
    !resolucao ||
    !resolucao.corrigidoPeloWebri ||
    !resolucao.sequenciaSiplania ||
    !resolucao.sequenciaEfetiva
  ) {
    return texto;
  }
  const oldNum = String(Number.parseInt(resolucao.sequenciaSiplania, 10));
  const newNum = String(Number.parseInt(resolucao.sequenciaEfetiva, 10));
  if (!oldNum || !newNum || oldNum === newNum || oldNum === 'NaN' || newNum === 'NaN') {
    return texto;
  }
  const newPad = newNum.padStart(2, '0');
  const escapedOld = oldNum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return texto
    .replace(
      new RegExp(`(Registro\\s+)0*${escapedOld}(\\s*\\/)`, 'gi'),
      `$1${newNum}$2`,
    )
    .replace(
      new RegExp(`(Averba(?:ç|c)(?:ã|a)o\\s+)0*${escapedOld}(\\s*\\/)`, 'gi'),
      `$1${newNum}$2`,
    )
    .replace(
      new RegExp(`\\b(R\\.|Av\\.)\\s*0*${escapedOld}\\b`, 'gi'),
      `$1 ${newPad}`,
    );
}

/**
 * Catálogo SREI de atos mais usados no 7º Oficial de Registro de Imóveis de São Paulo
 * (espelha `public.srei_ato_catalogo` do SRVSIPLANIA\SiplanIA).
 */
export const SREI_ATO_CATALOGO_NOMES: Readonly<Record<number, string>> = {
  4: 'Adjudicação por óbito',
  7: 'Arrematação',
  10: 'Compra e venda',
  11: 'Dação em pagamento',
  13: 'Doação',
  16: 'Integralização de capital social',
  20: 'Partilha por óbito',
  24: 'Transmissão de direitos',
  35: 'Usucapião',
  44: 'Direito de usufruto',
  53: 'Extinção de direito de usufruto',
  63: 'Alienação fiduciária',
  65: 'Hipoteca',
  67: 'Cessão de crédito com imóvel em garantia',
  73: 'Extinção de alienação fiduciária',
  75: 'Extinção de hipoteca',
  81: 'Emissão de cédula de crédito imobiliário',
  86: 'Leilão negativo e quitação de dívida',
  94: 'Promessa de cessão de direitos',
  100: 'Casamento com comunicação de bens',
  105: 'Alteração de dados de casamento com comunicação de bens',
  109: 'Casamento sem comunicação de bens',
  121: 'Divórcio',
  129: 'Alteração de denominação de pessoa jurídica',
  131: 'Alteração de dados de qualificação pessoa jurídica',
  132: 'Alteração de cadastro do imóvel',
  197: 'Contrato de locação com cláusula de vigência',
  208: 'Cláusula de incomunicabilidade',
  210: 'Alteração contratual',
  223: 'Penhora',
};

export function resolverNomeAtoSrei(
  sreiAtoCatalogoId: number | null | undefined,
  fallbackNegocio?: string | null,
): string | null {
  if (typeof sreiAtoCatalogoId === 'number' && Number.isFinite(sreiAtoCatalogoId)) {
    const mapped = SREI_ATO_CATALOGO_NOMES[Math.trunc(sreiAtoCatalogoId)];
    if (mapped) return mapped;
  }
  const fb = String(fallbackNegocio || '').trim();
  return fb || null;
}

export interface ResultadoChecagemPrenotacaoAto {
  pertenceAOutraPrenotacao: boolean;
  protocoloEncontrado: string | null;
  motivo: string | null;
}

/**
 * Verifica se o texto de um ato cita explicitamente outra prenotação/protocolo
 * (suporta números com ou sem ponto de milhar, ex.: `654.579` e `654579`) e NÃO
 * corresponde à prenotação atualmente em tela.
 */
export function detectarConteudoDeOutraPrenotacao(
  textoOuRtf: string | null | undefined,
  protocoloAtual: string | number | null | undefined,
): ResultadoChecagemPrenotacaoAto {
  const protoAtualDigits = String(protocoloAtual ?? '').replace(/\D+/g, '');
  const raw = String(textoOuRtf || '').trim();
  if (!protoAtualDigits || !raw) {
    return { pertenceAOutraPrenotacao: false, protocoloEncontrado: null, motivo: null };
  }
  const parsed = parseAtoRichText(raw);
  const plain = parsed.plainText || raw;
  const regex =
    /(?:PRENOTA[ÇC][ÃA]O|PROTOCOLO)\s*(?:n[º°o.]*\s*)?(\d{1,3}(?:\.\d{3})+|\d{4,9})/gi;
  const encontrados: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(plain)) !== null) {
    const num = match[1].replace(/\D+/g, '');
    if (num.length >= 4 && num.length <= 9) {
      encontrados.push(num);
    }
  }
  if (encontrados.length === 0) {
    return { pertenceAOutraPrenotacao: false, protocoloEncontrado: null, motivo: null };
  }
  if (encontrados.includes(protoAtualDigits)) {
    return { pertenceAOutraPrenotacao: false, protocoloEncontrado: null, motivo: null };
  }
  const primeiroEstranho = encontrados[0];
  return {
    pertenceAOutraPrenotacao: true,
    protocoloEncontrado: primeiroEstranho,
    motivo: `Conteúdo textual refere-se à Prenotação ${primeiroEstranho}, distinta da prenotação em tela (${protoAtualDigits}).`,
  };
}

/**
 * Detecta se o texto vindo do SiplanIA é vazio, o modelo genérico quebrado
 * ("Em 06 de abril de 2022 / Pela Escritura Pública do 1ºTabelião ... 25 de janeiro de 2024"),
 * ou conteúdo proveniente de outra prenotação, impedindo exibição/exportação contaminada.
 */
export function isTemplateIncompletoSiplania(
  textoOuRtf: string | null | undefined,
  protocoloAtual?: string | number | null,
): boolean {
  const raw = String(textoOuRtf || '').trim();
  if (!raw) return true;
  if (protocoloAtual !== undefined && protocoloAtual !== null) {
    if (detectarConteudoDeOutraPrenotacao(raw, protocoloAtual).pertenceAOutraPrenotacao) {
      return true;
    }
  }
  const parsed = parseAtoRichText(raw);
  const plain = (parsed.plainText || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

  if (!plain) return true;

  if (plain.includes('06 de abril de 2022') && plain.includes('25 de janeiro de 2024')) {
    return true;
  }
  if (plain.includes('1ºtabeliao de notas de sao paulo, datado de 25 de janeiro de 2024')) {
    return true;
  }
  if (plain.includes('1otabeliao de notas de sao paulo, datado de 25 de janeiro de 2024')) {
    return true;
  }

  // Remove bloco padrão de emolumentos e placeholders para verificar se há narrativa real
  const semTabela = plain
    .replace(/emolumentos:.*$/i, '')
    .replace(/r\$\s*\[\s*(?:\.{3}|…)\s*\]/g, '')
    .replace(/registro\s+\d+\/[\d.]+/g, '')
    .replace(/[|—–\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (plain.includes('emolumentos:') && (plain.includes('[…]') || plain.includes('[...]')) && semTabela.length < 80) {
    return true;
  }

  if (plain.includes('[nao informado:') || plain.includes('[pendencia de analise:')) {
    return true;
  }

  return false;
}

export interface MinutaAtoConsolidadoItem {
  id: number;
  codigoAto: string;
  tipoAto: string;
  nomeNegocio: string | null;
  matricula: string | null;
  textoOriginal: string;
  textoOuRtf: string;
  textoPlano: string;
  templateIncompleto: boolean;
  conteudoDeOutraPrenotacao?: boolean;
  protocoloEstranhoDetectado?: string | null;
  editadoManualmente: boolean;
  partesAto?: Array<{ nome: string; tipoParticipacao: string; documento?: string | null }>;
}

export function montarMinutaConsolidadaAtos(
  atos: ReadonlyArray<{
    id: number;
    tipoAto?: string | null;
    livro?: string | null;
    sequencia?: string | null;
    matriculaRef?: string | null;
    sreiAtoCatalogoId?: number | null;
    ultimaVersaoOrigem?: string | null;
    ultimaVersaoTexto?: string | null;
    notaRegistroTexto?: string | null;
    registradoEm?: string | null;
  }>,
  opts?: {
    protocoloAtual?: string | number | null;
    negocios?: ReadonlyArray<{ nome?: string | null }>;
    overridesPorAtoId?: Readonly<Record<number, string | undefined>>;
    resolucaoSequenciaPorAtoId?: Readonly<
      Record<number, ResolucaoSequenciaAtoWebri | undefined>
    >;
    partesPorAtoId?: Readonly<
      Record<
        number,
        Array<{ nome: string; tipoParticipacao: string; documento?: string | null }> | undefined
      >
    >;
  },
): {
  itens: MinutaAtoConsolidadoItem[];
  textoConsolidado: string;
  qtdIncompletos: number;
} {
  const itens: MinutaAtoConsolidadoItem[] = [];
  let qtdIncompletos = 0;

  atos.forEach((ato, idx) => {
    const resSeq = opts?.resolucaoSequenciaPorAtoId?.[ato.id];
    const meta = formatAtoMetadata(
      resSeq?.sequenciaEfetiva ? { ...ato, sequencia: resSeq.sequenciaEfetiva } : ato,
    );
    const nomeNegocio = resolverNomeAtoSrei(
      ato.sreiAtoCatalogoId,
      opts?.negocios?.[idx]?.nome ?? null,
    );
    const rawOriginal = ato.ultimaVersaoTexto || ato.notaRegistroTexto || '';
    const override = opts?.overridesPorAtoId?.[ato.id]?.trim() || '';

    const editadoManualmente = Boolean(override);
    const checkOutra = !editadoManualmente
      ? detectarConteudoDeOutraPrenotacao(rawOriginal, opts?.protocoloAtual)
      : { pertenceAOutraPrenotacao: false, protocoloEncontrado: null, motivo: null };
    const templateIncompleto =
      !editadoManualmente &&
      (checkOutra.pertenceAOutraPrenotacao ||
        isTemplateIncompletoSiplania(rawOriginal, opts?.protocoloAtual));
    if (templateIncompleto) qtdIncompletos += 1;

    const avisoPendente = checkOutra.pertenceAOutraPrenotacao
      ? `[MINUTA PENDENTE — ${meta.codigoAto}${nomeNegocio ? ` (${nomeNegocio})` : ''}: conteúdo proveniente de outra prenotação (${checkOutra.protocoloEncontrado}) ocultado por segurança. Utilize o Texto Oficial desta prenotação, redija com IA 7º RI ou edite antes de lavrar.]`
      : `[MINUTA PENDENTE — ${meta.codigoAto}${nomeNegocio ? ` (${nomeNegocio})` : ''}: o robô SiplanIA gravou modelo genérico sem preenchimento. Cole o texto redigido no WebRI ou edite este ato antes de lavrar.]`;

    const rawAjustado =
      !editadoManualmente && !templateIncompleto && resSeq?.corrigidoPeloWebri
        ? corrigirNumeroAtoNoTextoSiplania(rawOriginal, resSeq)
        : rawOriginal;
    const textoOuRtf = editadoManualmente
      ? override
      : templateIncompleto
        ? avisoPendente
        : rawAjustado;
    const textoPlano = editadoManualmente
      ? parseAtoRichText(override).plainText || override
      : templateIncompleto
        ? avisoPendente
        : parseAtoRichText(rawAjustado).plainText || rawAjustado;

    itens.push({
      id: ato.id,
      codigoAto: meta.codigoAto,
      tipoAto: meta.tipoRotulo,
      nomeNegocio,
      matricula: meta.matriculaNumero,
      textoOriginal: templateIncompleto ? '' : rawOriginal,
      textoOuRtf,
      textoPlano,
      templateIncompleto,
      conteudoDeOutraPrenotacao: checkOutra.pertenceAOutraPrenotacao,
      protocoloEstranhoDetectado: checkOutra.protocoloEncontrado,
      editadoManualmente,
      partesAto: opts?.partesPorAtoId?.[ato.id],
    });
  });

  const textoConsolidado = itens
    .map((item) => {
      if (itens.length === 1) return item.textoPlano.trim();
      const headerParts = [item.codigoAto, item.tipoAto, item.nomeNegocio].filter(Boolean);
      return `=== ${headerParts.join(' — ')} ===\n${item.textoPlano.trim()}`;
    })
    .filter(Boolean)
    .join('\n\n');

  return { itens, textoConsolidado, qtdIncompletos };
}
