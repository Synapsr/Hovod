/**
 * Unit tests for analytics helpers (DST-accurate peak hours, UTC default,
 * daily CSV fallback & RFC 4180 CRLF, referrer shares, period guards, plurals, deltas).
 * Run: npm test -w @hovod/dashboard
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { computePeakHours, resolveDatedPeakHourBuckets } from '../src/components/analytics/time.ts';
import { toDailyExportSeries, buildDailySeriesCsv } from '../src/components/analytics/csv.ts';
import { formatStatDelta } from '../src/components/analytics/delta.ts';
import {
  formatCountLabel,
  referrerSharePercent,
  resolveOverviewViewState,
} from '../src/components/analytics/metrics.ts';
import type { OverviewAnalytics } from '../src/lib/types.ts';

test('computePeakHours preserves UTC by default even in a non-UTC browser timezone', () => {
  const utcData = [
    { hour: 8, views: 10 },
    { hour: 23, views: 6 },
  ];
  const res = computePeakHours({
    data: utcData,
    locale: 'fr',
    ianaTimeZone: 'Europe/Paris',
  });
  assert.equal(res.buckets.length, 24);
  assert.equal(res.usesFixedOffset, false);
  // UTC hours 08 and 23 must stay at 08:00 and 23:00 (not shifted to 09:00 and 00:00).
  assert.equal(res.buckets[8].utcHour, 8);
  assert.equal(res.buckets[8].views, 10);
  assert.match(res.buckets[8].rangeLabel, /08:00\s*–\s*08:59/);
  assert.equal(res.buckets[23].utcHour, 23);
  assert.equal(res.buckets[23].views, 6);
  assert.match(res.buckets[23].rangeLabel, /23:00\s*–\s*23:59/);
  assert.equal(res.peakStartMin, 8 * 60);
  assert.equal(res.peakLabel, '08:00');
});

test('computePeakHours applies date-specific offsets across Europe/Paris DST transition', () => {
  // 12:00 UTC on Oct 24 (CEST, UTC+2) -> 14:00 local; 12:00 UTC on Oct 26 (CET, UTC+1) -> 13:00 local.
  // Add a second view at 13:00 UTC on Oct 26 (14:00 CET) so local peak is 14:00 (2 views) while UTC peak is 12:00 (2 views).
  const res = computePeakHours({
    data: [
      { hour: 12, views: 2 },
      { hour: 13, views: 1 },
    ],
    datedBuckets: [
      { bucket: '2026-10-24T12:00:00Z', views: 1 },
      { bucket: '2026-10-26T12:00:00Z', views: 1 },
      { bucket: '2026-10-26T13:00:00Z', views: 1 },
    ],
    timeZone: 'local',
    locale: 'fr',
    ianaTimeZone: 'Europe/Paris',
    now: new Date(Date.UTC(2026, 11, 13, 12, 0, 0)),
  });

  assert.equal(res.usesFixedOffset, false);
  assert.equal(res.spansDstChange, true);
  assert.equal(res.buckets.length, 24);
  assert.equal(res.buckets[13].views, 1);
  assert.equal(res.buckets[14].views, 2);
  assert.equal(res.peakStartMin, 14 * 60);
  assert.equal(res.peakLabel, '14:00');
  assert.match(res.buckets[14].rangeLabel, /14:00\s*–\s*14:59/);
});

test('computePeakHours preserves fractional-offset ranges (Asia/Kolkata UTC+5:30)', () => {
  const res = computePeakHours({
    data: [
      { hour: 0, views: 10 },
      { hour: 18, views: 5 },
    ],
    datedBuckets: [
      { bucket: '2026-10-24T00:00:00Z', views: 10 },
      { bucket: '2026-10-24T18:00:00Z', views: 5 },
    ],
    timeZone: 'local',
    locale: 'en-GB',
    ianaTimeZone: 'Asia/Kolkata',
  });

  assert.equal(res.usesFixedOffset, false);
  assert.equal(res.spansDstChange, false);
  assert.equal(res.buckets.length, 24);
  assert.equal(res.buckets[0].startMin, 30);
  assert.equal(res.buckets[5].startMin, 5 * 60 + 30);
  assert.equal(res.buckets[5].views, 10);
  assert.match(res.buckets[5].rangeLabel, /05:30\s*–\s*06:29/);
  assert.equal(res.buckets[23].startMin, 23 * 60 + 30);
  assert.equal(res.buckets[23].views, 5);
  assert.match(res.buckets[23].rangeLabel, /23:30\s*–\s*00:29/);
  assert.equal(res.peakLabel, '05:30');
});

test('computePeakHours marks fixed-offset fallback explicitly when dated buckets are absent', () => {
  const res = computePeakHours({
    data: [
      { hour: 0, views: 10 },
      { hour: 18, views: 5 },
    ],
    timeZone: 'local',
    locale: 'en-GB',
    fallbackOffsetMinutes: -330, // UTC+5:30
  });
  assert.equal(res.usesFixedOffset, true);
  assert.equal(res.buckets[5].views, 10);
  assert.match(res.buckets[23].rangeLabel, /23:30\s*–\s*00:29/);
  assert.equal(res.peakLabel, '05:30');
});

test('resolveDatedPeakHourBuckets uses peakHourBuckets first, then 7d hourly timeSeries', () => {
  const explicit = [{ bucket: '2026-10-24T12:00:00Z', views: 2 }];
  assert.deepEqual(resolveDatedPeakHourBuckets(explicit, [], 'day'), explicit);

  const fromHourly = resolveDatedPeakHourBuckets(
    undefined,
    [
      { date: '2026-10-24T12:00:00Z', views: 0, uniqueViewers: 0, watchTimeSec: 0 },
      { date: '2026-10-24T13:00:00Z', views: 4, uniqueViewers: 3, watchTimeSec: 120 },
    ],
    'hour',
  );
  assert.deepEqual(fromHourly, [{ bucket: '2026-10-24T13:00:00Z', views: 4 }]);
  assert.equal(resolveDatedPeakHourBuckets(undefined, [], 'day'), undefined);
});

test('toDailyExportSeries rejects hourly input and buildDailySeriesCsv emits RFC 4180 CRLF', () => {
  const daily = [
    { date: '2026-09-04', views: 12, uniqueViewers: 9, watchTimeSec: 400 },
    { date: '2026-09-03', views: 5, uniqueViewers: 4, watchTimeSec: 120 },
  ];
  const prepared = toDailyExportSeries(daily, 'day');
  assert.deepEqual(prepared, [daily[1], daily[0]]);
  assert.equal(
    buildDailySeriesCsv(prepared!),
    'date,views,unique_viewers,watch_time_sec\r\n2026-09-03,5,4,120\r\n2026-09-04,12,9,400\r\n',
  );

  // Hourly distinct viewer counts cannot be summed into daily unique_viewers without overcounting.
  const hourly = [
    { date: '2026-12-12T09:00:00Z', views: 1, uniqueViewers: 1, watchTimeSec: 10 },
    { date: '2026-12-12T10:00:00Z', views: 1, uniqueViewers: 1, watchTimeSec: 10 },
  ];
  assert.equal(toDailyExportSeries(hourly, 'hour'), null);
  assert.equal(toDailyExportSeries(hourly, 'day'), null);
});

test('referrerSharePercent divides by summary.views across all sources and guards zero', () => {
  // 12 total views across 6 sources (top 5 sum to 11; 6th has 1): 6/12 = 50%, not 6/11 = 55%.
  assert.equal(referrerSharePercent(6, 12), 50);
  assert.equal(referrerSharePercent(1, 12), 8);
  assert.equal(referrerSharePercent(0, 0), 0);
  assert.equal(referrerSharePercent(3, 0), 0);
});

test('resolveOverviewViewState prevents mislabeling or exporting stale period data', () => {
  const data30d: OverviewAnalytics = {
    period: '30d',
    granularity: 'day',
    summary: {
      views: 12,
      uniqueViewers: 8,
      watchTimeSec: 240,
      avgWatchPercent: 50,
      completionRate: 25,
      engagementScore: 48,
      errorSessions: 0,
      errorCount: 0,
      bufferRatio: 0,
      bufferCount: 0,
      peakHour: 12,
      totalAssets: 3,
    },
    deltas: null,
    timeSeries: [{ date: '2026-12-12', views: 12, uniqueViewers: 8, watchTimeSec: 240 }],
    topAssets: [],
    topReferrers: [],
    peakHours: [],
    devices: {},
  };

  // While 7d is requested and only 30d data exists: must show loading and disable export.
  const mismatched = resolveOverviewViewState({
    requestedPeriod: '7d',
    data: data30d,
    isPending: false,
    isError: false,
    exporting: false,
  });
  assert.equal(mismatched.periodMatches, false);
  assert.equal(mismatched.loading, true);
  assert.equal(mismatched.canExport, false);
  assert.equal(mismatched.canRefresh, false);

  // Once 30d matches requestedPeriod: export and refresh are enabled.
  const matched = resolveOverviewViewState({
    requestedPeriod: '30d',
    data: data30d,
    isPending: false,
    isError: false,
    exporting: false,
  });
  assert.equal(matched.periodMatches, true);
  assert.equal(matched.loading, false);
  assert.equal(matched.canExport, true);
  assert.equal(matched.canRefresh, true);
});

test('formatCountLabel selects localized singular and plural forms', () => {
  assert.equal(formatCountLabel(1, '1', '{count} view', '{count} views', 'en'), '1 view');
  assert.equal(formatCountLabel(0, '0', '{count} view', '{count} views', 'en'), '0 views');
  assert.equal(formatCountLabel(12, '12', '{count} view', '{count} views', 'en'), '12 views');
  assert.equal(formatCountLabel(1, '1', '{count} vue', '{count} vues', 'fr'), '1 vue');
  assert.equal(formatCountLabel(0, '0', '{count} vue', '{count} vues', 'fr'), '0 vue');
  assert.equal(formatCountLabel(2, '2', '{count} vue', '{count} vues', 'fr'), '2 vues');
  assert.equal(formatCountLabel(1, '1', '{count} Aufruf', '{count} Aufrufe', 'de'), '1 Aufruf');
  assert.equal(formatCountLabel(3, '3', '{count} Aufruf', '{count} Aufrufe', 'de'), '3 Aufrufe');
  assert.equal(formatCountLabel(1, '1', '{count} vista', '{count} vistas', 'es'), '1 vista');
  assert.equal(formatCountLabel(4, '4', '{count} vista', '{count} vistas', 'es'), '4 vistas');
});

test('formatStatDelta formats signs, units, locale decimals and polarity', () => {
  const units = { pp: 'pp', pts: 'pts' };

  const upViews = formatStatDelta({ value: 18.2, unit: '%' }, 'en', units);
  assert.deepEqual(upViews, { text: '+18.2%', direction: 'up', tone: 'positive' });

  const downWatch = formatStatDelta({ value: -2.5, unit: 'pp' }, 'fr', units);
  assert.deepEqual(downWatch, { text: '\u22122,5 pp', direction: 'down', tone: 'negative' });

  const upErrors = formatStatDelta({ value: 50, unit: '%', polarity: 'negative' }, 'en', units);
  assert.deepEqual(upErrors, { text: '+50%', direction: 'up', tone: 'negative' });

  const downErrors = formatStatDelta({ value: -100, unit: '%', polarity: 'negative' }, 'en', units);
  assert.deepEqual(downErrors, { text: '\u2212100%', direction: 'down', tone: 'positive' });

  const flat = formatStatDelta({ value: 0, unit: 'pts' }, 'en', units);
  assert.deepEqual(flat, { text: '0 pts', direction: 'flat', tone: 'neutral' });
});
