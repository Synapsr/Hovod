#!/usr/bin/env tsx
/**
 * A video's Analytics tab shows its peak hours in the viewer's local time with
 * the offset it used, computed like the organization Analytics page, not in UTC.
 * Rendered through Vite as the app loads it, in a fixed non-UTC time zone.
 * Run with: npx tsx --test apps/dashboard/scripts/test-asset-analytics.mts
 */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer, type Plugin, type ViteDevServer } from 'vite';

// India has no daylight-saving time: +5:30 all year, so the expected hours never move.
process.env.TZ = 'Asia/Kolkata';

const root = fileURLToPath(new URL('..', import.meta.url));
const DEPS = 'virtual:asset-analytics-test-deps';
const deps: Plugin = {
  name: 'asset-analytics-test-deps',
  resolveId: (id) => (id === DEPS ? `\0${DEPS}` : undefined),
  load: (id) => (id === `\0${DEPS}`
    ? [
      "export { createElement } from 'react';",
      "export { renderToString } from 'react-dom/server';",
      "export * as rq from '@tanstack/react-query';",
    ].join('\n')
    : undefined),
};

let vite: ViteDevServer;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let createElement: any, renderToString: (node: unknown) => string, rq: any, AssetAnalytics: any, I18nProvider: any;

before(async () => {
  vite = await createServer({ root, logLevel: 'error', appType: 'custom', plugins: [deps], server: { middlewareMode: true, hmr: false, ws: false, watch: null } });
  ({ createElement, renderToString, rq } = await vite.ssrLoadModule(DEPS));
  ({ AssetAnalytics } = await vite.ssrLoadModule('/src/components/AssetAnalytics.tsx'));
  ({ I18nProvider } = await vite.ssrLoadModule('/src/lib/i18n/index.ts'));
});

after(async () => {
  await vite?.close();
});

function analytics(peakHourBuckets?: { bucket: string; views: number }[]) {
  return {
    period: '30d',
    granularity: 'day',
    summary: {
      views: 6, uniqueViewers: 4, watchTimeSec: 300, avgWatchPercent: 50, completionRate: 20, engagementScore: 40,
      errorSessions: 0, errorCount: 0, bufferRatio: 0, bufferCount: 0, peakHour: 8,
    },
    timeSeries: [{ date: '2026-12-10', views: 6, uniqueViewers: 4, watchTimeSec: 300 }],
    retentionCurve: [100, 90, 80, 70, 60, 50, 40, 30, 20, 10],
    peakHours: Array.from({ length: 24 }, (_, hour) => ({ hour, views: hour === 8 ? 5 : hour === 9 ? 1 : 0 })),
    ...(peakHourBuckets ? { peakHourBuckets } : {}),
    devices: { desktop: 6 },
    qualityDistribution: { '720p': 6 },
    topReferrers: [],
  };
}

/** The tab's peak-hours heading, as text. */
function peakHeading(data: ReturnType<typeof analytics>): string {
  const client = new rq.QueryClient();
  client.setQueryData(['analytics', 'asset', 'a1', '30d'], data);
  const html = renderToString(
    createElement(I18nProvider, null,
      createElement(rq.QueryClientProvider, { client }, createElement(AssetAnalytics, { assetId: 'a1' }))),
  );
  const heading = html.match(/<h4[^>]*data-testid="asset-peak-hours"[^>]*>([\s\S]*?)<\/h4>/);
  assert.ok(heading, 'the peak-hours heading is rendered');
  return heading[1].replace(/<!-- -->/g, '').replace(/<[^>]+>/g, '');
}

test('peak hours are shown in local time with the offset used, from the dated buckets', () => {
  const text = peakHeading(analytics([
    { bucket: '2026-12-10T08:00:00Z', views: 5 },
    { bucket: '2026-12-11T09:00:00Z', views: 1 },
  ]));
  assert.match(text, /^Peak hours/);
  assert.match(text, /GMT\+5:30/, text);
  assert.match(text, /Peak hour 01:30\sPM/, `08:00 UTC is 1:30 PM in India: ${text}`);
  assert.doesNotMatch(text, /UTC|current offset/, text);
});

test('without dated buckets the current offset is used and said so, as on the organization page', () => {
  const text = peakHeading(analytics());
  assert.match(text, /GMT\+5:30 \(current offset\)/, text);
  assert.match(text, /Peak hour 01:30\sPM/, text);
});
