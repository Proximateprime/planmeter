/**
 * Escapes a single CSV cell: quotes values containing commas/quotes/newlines,
 * and neutralises formula injection by prefixing a leading `=`, `+`, `-` or
 * `@` with a single quote (the classic CSV/Excel "DDE" mitigation), matching
 * the convention used by GitHub, Google Sheets exports, etc.
 */
export function csvEscapeCell(raw: string): string {
  let value = raw;
  if (/^[\s]*[=+\-@]/.test(value) || /^[\t\r]/.test(value)) {
    value = `'${value}`;
  }
  const needsQuoting = /[",\n\r]/.test(value);
  if (needsQuoting) {
    value = `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function toCsv(rows: string[][]): string {
  return rows.map((row) => row.map(csvEscapeCell).join(',')).join('\r\n');
}
