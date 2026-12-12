import { describe, expect, it } from 'vitest';
import { buildCsvUtf8Bom, sanitizeCsvCell } from '@/lib/aprenda-mais/csv';
import {
  parseInlineMarkdown,
  parseSafeMarkdown,
  sanitizeHttpsLink,
} from '@/lib/aprenda-mais/markdown';

describe('Aprenda Mais — Markdown Seguro', () => {
  it('rejeita esquemas inseguros e aceita apenas HTTPS', () => {
    expect(sanitizeHttpsLink('https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm')).toBe(
      'https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp214.htm'
    );
    expect(sanitizeHttpsLink('javascript:alert(1)')).toBeNull();
    expect(sanitizeHttpsLink('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeHttpsLink('http://example.com')).toBeNull();
  });

  it('converte links javascript: em texto inerte e preserva tags HTML como texto puro', () => {
    const nodes = parseInlineMarkdown('Veja [clique](javascript:alert(1)) e <script>x</script>');
    expect(nodes.some((n) => n.type === 'link')).toBe(false);
    expect(nodes.map((n) => ('value' in n ? n.value : '')).join('')).toContain('clique');
    expect(nodes.map((n) => ('value' in n ? n.value : '')).join('')).toContain('<script>x</script>');
  });

  it('interpreta títulos, listas, tabelas e blocos de alerta', () => {
    const blocks = parseSafeMarkdown(`
# Título Principal
Parágrafo com **negrito** e [lei](https://www.gov.br/rfb).
- Item 1
- Item 2

| Coluna A | Coluna B |
| --- | --- |
| 10,4% | R$ 100,00 |

> Atenção: exemplo informativo.
    `);

    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'list', 'table', 'callout']);
  });
});

describe('Aprenda Mais — Exportação CSV Segura contra Formula Injection', () => {
  it('prefixa células iniciadas por = + - @ tab ou CR com aspa simples', () => {
    expect(sanitizeCsvCell('=SUM(A1:A2)')).toBe('"\'=SUM(A1:A2)"');
    expect(sanitizeCsvCell('+cmd|calc')).toBe('"\'+cmd|calc"');
    expect(sanitizeCsvCell('-1+1')).toBe('"\'-1+1"');
    expect(sanitizeCsvCell('@HYPERLINK("x")')).toBe('"\'@HYPERLINK(""x"")"');
    expect(sanitizeCsvCell(' =1+1')).toBe('"\' =1+1"');
    expect(sanitizeCsvCell('Financeiro')).toBe('"Financeiro"');
  });

  it('gera CSV com BOM UTF-8 e separador ponto-e-vírgula', () => {
    const csv = buildCsvUtf8Bom([
      ['Nome', 'Formula'],
      ['Maria', '=1+1'],
    ]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Nome";"Formula"\r\n"Maria";"\'=1+1"\r\n');
  });
});
