import type { AnalyticsTimeSeries } from '../../lib/types.js';

const UTC_DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validate a daily UTC series for client-side CSV fallback when the server lacks
 * `/v1/analytics/overview/export`.
 *
 * Returns `null` for hourly input (`7d`), because hourly distinct viewer counts cannot
 * be summed into daily unique viewers without overcounting returning viewers.
 */
export function toDailyExportSeries(
  points: AnalyticsTimeSeries[],
  granularity: 'hour' | 'day',
): AnalyticsTimeSeries[] | null {
  if (granularity !== 'day') return null;
  for (const p of points) {
    if (!UTC_DAY_RE.test(p.date)) return null;
  }
  return [...points].sort((a, b) => a.date.localeCompare(b.date));
}

/** Serialise a daily analytics series as RFC 4180 CSV (CRLF line endings, UTC calendar dates). */
export function buildDailySeriesCsv(points: AnalyticsTimeSeries[]): string {
  const lines = ['date,views,unique_viewers,watch_time_sec'];
  for (const p of points) {
    lines.push(`${p.date},${p.views},${p.uniqueViewers},${p.watchTimeSec}`);
  }
  return `${lines.join('\r\n')}\r\n`;
}

/** Trigger a browser download of a UTF-8 CSV file. */
export function downloadCsv(csv: string, filename: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
