import type { AnalyticsTimeSeries } from '../../lib/types.js';

/**
 * Ensure a time series is grouped by UTC calendar day (`YYYY-MM-DD`).
 * Daily series pass through unchanged; hourly series (`7d` fallback when talking to an
 * older API) are summed per UTC day.
 */
export function aggregateToDailySeries(
  points: AnalyticsTimeSeries[],
  granularity: 'hour' | 'day',
): AnalyticsTimeSeries[] {
  if (granularity === 'day') return points;
  const byDay = new Map<string, AnalyticsTimeSeries>();
  for (const p of points) {
    const day = p.date.slice(0, 10);
    const existing = byDay.get(day);
    if (existing) {
      existing.views += p.views;
      existing.uniqueViewers += p.uniqueViewers;
      existing.watchTimeSec += p.watchTimeSec;
    } else {
      byDay.set(day, {
        date: day,
        views: p.views,
        uniqueViewers: p.uniqueViewers,
        watchTimeSec: p.watchTimeSec,
      });
    }
  }
  return Array.from(byDay.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/** Serialise a daily analytics series as RFC 4180 CSV (UTC calendar dates). */
export function buildDailySeriesCsv(points: AnalyticsTimeSeries[]): string {
  const lines = ['date,views,unique_viewers,watch_time_sec'];
  for (const p of points) {
    lines.push(`${p.date},${p.views},${p.uniqueViewers},${p.watchTimeSec}`);
  }
  return `${lines.join('\n')}\n`;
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
