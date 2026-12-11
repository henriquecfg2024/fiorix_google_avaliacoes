/**
 * Exportação CSV segura contra CSV/Formula Injection (SPEC §7).
 */

const FORMULA_TRIGGER = /^[\s\uFEFF]*[=+\-@\t\r]/;

export function sanitizeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = FORMULA_TRIGGER.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildCsvUtf8Bom(rows: ReadonlyArray<ReadonlyArray<unknown>>): string {
  const body = rows.map((row) => row.map(sanitizeCsvCell).join(';')).join('\r\n');
  return `\uFEFF${body}\r\n`;
}
