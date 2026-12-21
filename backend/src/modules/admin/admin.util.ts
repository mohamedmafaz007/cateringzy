export function slugifyCategory(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
}

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel CWE-1236) by prefixing
 * leading formula triggers (`=`, `+`, `-`, `@`, tab, CR) with a single quote.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const raw =
    value instanceof Date
      ? value.toISOString()
      : Array.isArray(value)
        ? value.join('; ')
        : typeof value === 'object'
          ? JSON.stringify(value)
          : String(value);

  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCsvDocument<T>(
  columns: Array<{ header: string; value: (row: T) => unknown }>,
  rows: T[],
): string {
  const headerLine = columns.map((c) => sanitizeCsvCell(c.header)).join(',');
  const bodyLines = rows.map((row) =>
    columns.map((c) => sanitizeCsvCell(c.value(row))).join(','),
  );
  return [headerLine, ...bodyLines].join('\r\n');
}

export function dateBucketKey(date: Date, granularity: 'day' | 'week' | 'month'): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  if (granularity === 'month') {
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  }
  if (granularity === 'week') {
    const day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() - day + 1);
  }
  return d.toISOString().slice(0, 10);
}

export function maskDeviceToken(token: string): string {
  if (!token || token.length <= 8) return '****';
  return `••••${token.slice(-8)}`;
}

