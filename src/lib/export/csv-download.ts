import { formatCsvRow } from '@/lib/security/csv-escape';

/**
 * Exportação CSV padrão do FIORIX (Kit UI — Fase 4B).
 * Todas as células passam por `escapeCsvCell` (RFC 4180 + proteção CWE-1236 contra fórmulas).
 */

export interface BuildCsvOptions {
  delimiter?: ';' | ',';
  /** Prefixa BOM UTF-8 para abrir acentuação corretamente no Excel. */
  bom?: boolean;
}

export function buildCsvContent(
  headers: readonly unknown[],
  rows: readonly (readonly unknown[])[],
  options: BuildCsvOptions = {}
): string {
  const delimiter = options.delimiter ?? ';';
  const bom = options.bom ?? true;
  const lines = [formatCsvRow([...headers], delimiter), ...rows.map((r) => formatCsvRow([...r], delimiter))];
  return `${bom ? '\uFEFF' : ''}${lines.join('\r\n')}`;
}

/** Remove caracteres inválidos para nomes de arquivo e garante a extensão .csv. */
export function sanitizeCsvFilename(raw: string): string {
  const base = String(raw || 'exportacao')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\.csv$/i, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '')
    .slice(0, 120);
  return `${base || 'exportacao'}.csv`;
}

/** Dispara o download no navegador (somente client-side). */
export function downloadCsvFile(
  filename: string,
  headers: readonly unknown[],
  rows: readonly (readonly unknown[])[],
  options: BuildCsvOptions = {}
): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const content = buildCsvContent(headers, rows, options);
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', sanitizeCsvFilename(filename));
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
