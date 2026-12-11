/**
 * Parser próprio de Markdown seguro do Aprenda Mais (SPEC §7).
 *
 * Converte texto Markdown para uma árvore tipada (`MarkdownBlock[]`), renderizada
 * exclusivamente com elementos React em `MarkdownSafeRenderer`. Nunca produz HTML bruto
 * nem utiliza `dangerouslySetInnerHTML`. Tags HTML inline (`<script>`, `<img>`, `onerror=`)
 * viram texto puro escapado pelo React; links só são aceitos com esquema `https:`.
 */

export type InlineNode =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'code'; value: string }
  | { type: 'link'; label: string; href: string };

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3; inlines: InlineNode[] }
  | { type: 'paragraph'; inlines: InlineNode[] }
  | { type: 'list'; ordered: boolean; items: InlineNode[][] }
  | { type: 'table'; headers: InlineNode[][]; rows: InlineNode[][][] }
  | { type: 'callout'; tone: 'info' | 'warning'; inlines: InlineNode[] };

export function sanitizeHttpsLink(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function parseInlineMarkdown(text: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  const tokenRegex =
    /(\*\*[^*]+?\*\*|\*[^*]+?\*|`[^`]+?`|\[[^\]]+?\]\([^)]+?\))/g;

  let cursor = 0;
  for (const match of text.matchAll(tokenRegex)) {
    const index = match.index ?? 0;
    if (index > cursor) {
      nodes.push({ type: 'text', value: text.slice(cursor, index) });
    }
    const token = match[0];

    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push({ type: 'bold', value: token.slice(2, -2) });
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push({ type: 'italic', value: token.slice(1, -1) });
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push({ type: 'code', value: token.slice(1, -1) });
    } else if (token.startsWith('[')) {
      const m = /^\[([^\]]+?)\]\(([^)]+?)\)$/.exec(token);
      if (m) {
        const safeHref = sanitizeHttpsLink(m[2]);
        if (safeHref) {
          nodes.push({ type: 'link', label: m[1], href: safeHref });
        } else {
          // Esquema inseguro (javascript:, data:, http:, vbscript:) vira texto inerte
          nodes.push({ type: 'text', value: m[1] });
        }
      } else {
        nodes.push({ type: 'text', value: token });
      }
    }

    cursor = index + token.length;
  }

  if (cursor < text.length) {
    nodes.push({ type: 'text', value: text.slice(cursor) });
  }

  return nodes.length > 0 ? nodes : [{ type: 'text', value: '' }];
}

function splitTableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  return /^\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?$/.test(line.trim());
}

export function parseSafeMarkdown(markdown: string): MarkdownBlock[] {
  const lines = String(markdown ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('### ')) {
      blocks.push({ type: 'heading', level: 3, inlines: parseInlineMarkdown(trimmed.slice(4)) });
      i += 1;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      blocks.push({ type: 'heading', level: 2, inlines: parseInlineMarkdown(trimmed.slice(3)) });
      i += 1;
      continue;
    }
    if (trimmed.startsWith('# ')) {
      blocks.push({ type: 'heading', level: 1, inlines: parseInlineMarkdown(trimmed.slice(2)) });
      i += 1;
      continue;
    }

    if (trimmed.startsWith('> ')) {
      const content = trimmed.slice(2).trim();
      const tone = /a_validar|atenção|alerta|aviso/i.test(content) ? 'warning' : 'info';
      blocks.push({ type: 'callout', tone, inlines: parseInlineMarkdown(content) });
      i += 1;
      continue;
    }

    // Tabela Markdown
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableCells(trimmed).map((h) => parseInlineMarkdown(h));
      i += 2;
      const rows: InlineNode[][][] = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push(splitTableCells(lines[i]).map((cell) => parseInlineMarkdown(cell)));
        i += 1;
      }
      blocks.push({ type: 'table', headers, rows });
      continue;
    }

    // Lista não ordenada (- ou *)
    if (/^[-*]\s+/.test(trimmed)) {
      const items: InlineNode[][] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(parseInlineMarkdown(lines[i].trim().replace(/^[-*]\s+/, '')));
        i += 1;
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // Lista ordenada (1. )
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: InlineNode[][] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(parseInlineMarkdown(lines[i].trim().replace(/^\d+\.\s+/, '')));
        i += 1;
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    // Parágrafo contínuo
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,3}\s+|>\s+|[-*]\s+|\d+\.\s+)/.test(lines[i].trim()) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push({ type: 'paragraph', inlines: parseInlineMarkdown(paraLines.join(' ')) });
  }

  return blocks;
}

/**
 * Converte blocos Markdown em texto puro (sem sintaxe de formatação) para indexação e IA.
 */
export function markdownToPlainText(markdown: string): string {
  return parseSafeMarkdown(markdown)
    .map((block) => {
      const flat = (nodes: InlineNode[]) =>
        nodes
          .map((n) => (n.type === 'link' ? `${n.label} (${n.href})` : n.value))
          .join('');
      if (block.type === 'list') return block.items.map(flat).join('\n');
      if (block.type === 'table') {
        return [
          block.headers.map(flat).join(' | '),
          ...block.rows.map((r) => r.map(flat).join(' | ')),
        ].join('\n');
      }
      return flat(block.inlines);
    })
    .join('\n');
}
