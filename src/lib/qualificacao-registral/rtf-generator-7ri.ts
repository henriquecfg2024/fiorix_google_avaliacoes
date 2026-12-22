/**
 * Gerador RTF padrão 7º Oficial de Registro de Imóveis de São Paulo (Arial 11pt, justificado).
 *
 * Porta `B:\henrique-dev\siplan_ia\server\lib\rtf.js` para TypeScript puro
 * (browser + server safe, sem imports `node:*`), compatível com Editor WebRI (`SPEDT0004`)
 * e Portal SiplanIA.
 */

export interface RtfAtoEntry7Ri {
  prefix?: 'Av.' | 'R.';
  avNum?: string;
  labelLine?: string | null;
  bodyMarkdown: string;
  /** Quando omitido, mantém `{registro_data_extenso}`. */
  registroDataExtenso?: string | null;
  /** Quando omitido, mantém `{protocolo_externo}`. */
  protocoloExterno?: string | null;
  /** Quando omitido, mantém `{data_protocolo}`. */
  dataProtocolo?: string | null;
}

/**
 * Escapa texto UTF-16 para ASCII RTF (`ansicpg1252`), preservando chaves literais
 * como `{protocolo_externo}` e `{data_protocolo}`.
 */
export function escapeRtfText(str: string | null | undefined): string {
  let out = '';
  for (const ch of String(str ?? '')) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch === '\\') {
      out += '\\\\';
    } else if (ch === '{') {
      out += '\\{';
    } else if (ch === '}') {
      out += '\\}';
    } else if (code >= 0x20 && code <= 0x7e) {
      out += ch;
    } else if (code >= 0xa0 && code <= 0xff) {
      out += `\\'${code.toString(16).padStart(2, '0')}`;
    } else if (code === 0x0a || code === 0x0d) {
      out += ' ';
    } else if (code > 0xff) {
      const signed = code > 32767 ? code - 65536 : code;
      out += `\\u${signed}?`;
    }
  }
  return out;
}

/**
 * Converte marcação inline Markdown (`**negrito**`, `_itálico_`, `<u>sublinhado</u>`)
 * em grupos RTF (`{\b ...}`, `{\i ...}`, `{\ul ...}`), suportando combinações aninhadas.
 */
export function markdownInlineToRtf(text: string | null | undefined): string {
  const input = String(text ?? '').replace(/&nbsp;/g, ' ');
  let i = 0;

  function parseSegment(stopTokens: string[]): string {
    let buf = '';
    while (i < input.length) {
      for (const stop of stopTokens) {
        if (input.startsWith(stop, i)) {
          return buf;
        }
      }

      if (input.startsWith('**', i)) {
        i += 2;
        const inner = parseSegment(['**', ...stopTokens]);
        if (input.startsWith('**', i)) i += 2;
        buf += `{\\b ${inner}}`;
        continue;
      }

      if (input.startsWith('<u>', i)) {
        i += 3;
        const inner = parseSegment(['</u>', ...stopTokens]);
        if (input.startsWith('</u>', i)) i += 4;
        buf += `{\\ul ${inner}}`;
        continue;
      }

      if (input[i] === '_') {
        i += 1;
        const inner = parseSegment(['_', ...stopTokens]);
        if (input[i] === '_') i += 1;
        buf += `{\\i ${inner}}`;
        continue;
      }

      buf += escapeRtfText(input[i]);
      i += 1;
    }
    return buf;
  }

  return parseSegment([]);
}

/**
 * Extrai exemplos anonimizados de um arquivo Markdown da Apostila (`03_EXEMPLOS_APOSTILA/`),
 * removendo rótulos de matrícula e linhas de selo digital.
 */
export function parseExamplesFromMarkdown(mdContent: string | null | undefined): RtfAtoEntry7Ri[] {
  const sections = String(mdContent ?? '')
    .split(/^## (?:Exemplo|Modelo(?: de Referência)?) \d+.*$/gm)
    .slice(1);
  const entries: RtfAtoEntry7Ri[] = [];
  const fallbackNums = ['02', '05', '08', '11', '14', '17', '20', '23', '26', '29', '32'];

  sections.forEach((sec, idx) => {
    const lines = sec.replace(/\r\n/g, '\n').split('\n');
    let avNum = fallbackNums[idx] || String((idx + 1) * 2).padStart(2, '0');
    let prefix: 'Av.' | 'R.' = 'Av.';
    let labelLine: string | null = null;
    const bodyLines: string[] = [];

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line === '---') continue;
      if (/^\*\*(Referência|Enquadramento SiplanIA):\*\*/i.test(line)) continue;
      if (/^\*\(Nota:/i.test(line)) continue;
      if (/^selo:\s*/i.test(line)) continue;

      if (/^---------\s*MODELO\s+/i.test(line)) {
        labelLine = line;
        continue;
      }

      const headerMatch = line.match(/^(?:\*\*)?(Av\.|R\.)\s*(\d{2,3}),/i);
      if (headerMatch) {
        prefix = headerMatch[1].toUpperCase() === 'R.' ? 'R.' : 'Av.';
        avNum = headerMatch[2].padStart(2, '0');
        continue;
      }

      bodyLines.push(line);
    }

    if (bodyLines.length > 0) {
      const normalizedBody = bodyLines
        .join(' ')
        .replace(/n°s\b/g, 'nºs')
        .replace(/n°/g, 'nº')
        .replace(/\s+/g, ' ')
        .trim();

      entries.push({
        prefix,
        avNum,
        labelLine,
        bodyMarkdown: normalizedBody,
      });
    }
  });

  return entries;
}

/**
 * Constrói o documento RTF completo no padrão do 7º RI / Editor WebRI / SiplanIA:
 * Arial 11pt, parágrafos justificados, cabeçalho `R./Av. XX, em ({registro_data_extenso}) - (PRENOTAÇÃO n° ...)`.
 */
export function buildRtfDocument7Ri(entries: readonly RtfAtoEntry7Ri[]): string {
  const header =
    '{\\rtf1\\ansi\\ansicpg1252\\deff0\\nouicompat{\\fonttbl{\\f0\\fswiss\\fcharset0 Arial;}}' +
    '\\paperw11906\\paperh16838\\margl1701\\margr1701\\margt1417\\margb1417\\viewkind4\\uc1';

  const paragraphs = entries.map((entry, idx) => {
    const prefix = escapeRtfText(entry.prefix || 'Av.');
    const avNum = escapeRtfText(String(entry.avNum || '02').padStart(2, '0'));
    const dataExt = entry.registroDataExtenso?.trim()
      ? escapeRtfText(entry.registroDataExtenso.trim())
      : '\\{registro_data_extenso\\}';
    const protExt = entry.protocoloExterno?.trim()
      ? escapeRtfText(entry.protocoloExterno.trim())
      : '\\{protocolo_externo\\}';
    const dataProt = entry.dataProtocolo?.trim()
      ? escapeRtfText(entry.dataProtocolo.trim())
      : '\\{data_protocolo\\}';

    const parts: string[] = [];
    if (entry.labelLine) {
      parts.push(
        `\\pard\\qj\\f0\\fs22\\sl276\\slmult1\\sa60 ${escapeRtfText(entry.labelLine)}\\par`,
      );
    }

    const avHeader =
      `\\pard\\qj\\f0\\fs22\\sl276\\slmult1\\sa60` +
      `{\\b ${prefix} ${avNum}, em (${dataExt}) -} (PRENOTA\\'c7\\'c3O n\\'b0 ${protExt} de ${dataProt}).\\par`;
    parts.push(avHeader);

    const spaceAfter = idx === entries.length - 1 ? 0 : 200;
    const bodyRtf =
      `\\pard\\qj\\f0\\fs22\\sl276\\slmult1\\sa${spaceAfter} ` +
      `${markdownInlineToRtf(entry.bodyMarkdown)}\\par`;
    parts.push(bodyRtf);

    return parts.join('\n');
  });

  return `${header}\n${paragraphs.join('\n')}\n}`;
}
