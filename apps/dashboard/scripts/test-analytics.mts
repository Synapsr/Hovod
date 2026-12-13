/**
 * Unit tests for analytics helpers (DST-accurate peak hours, UTC default,
 * daily CSV fallback & RFC 4180 CRLF, referrer shares, period guards, plurals, deltas).
 * Run: npm test -w @hovod/dashboard
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computePeakHours,
  formatPeakHoursTimeZoneLabel,
  formatPeakHourTooltipLabel,
  resolveDatedPeakHourBuckets,
  localPeakHours,
} from '../src/components/analytics/time.ts';
import { toDailyExportSeries, buildDailySeriesCsv } from '../src/components/analytics/csv.ts';
import { formatStatDelta } from '../src/components/analytics/delta.ts';
import {
  referrerSharePercent,
  resolveOverviewViewState,
} from '../src/components/analytics/metrics.ts';
import type { OverviewAnalytics } from '../src/lib/types.ts';
import { plural } from '../src/lib/i18n/plural.ts';
import enAnalytics from '../src/lib/i18n/messages/en/analytics.ts';
import frAnalytics from '../src/lib/i18n/messages/fr/analytics.ts';
import deAnalytics from '../src/lib/i18n/messages/de/analytics.ts';
import esAnalytics from '../src/lib/i18n/messages/es/analytics.ts';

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
  assert.deepEqual(res.timeZoneOffsets, ['UTC']);
  assert.equal(formatPeakHoursTimeZoneLabel(res, 'heure locale'), 'UTC');
  assert.equal(formatPeakHourTooltipLabel(res.buckets[8].rangeLabel, 'UTC'), '08:00 – 08:59 (UTC)');
});

test('computePeakHours labels Europe/Paris winter-only, summer-only and mixed periods from contributing buckets', () => {
  const winterNow = new Date(Date.UTC(2026, 11, 13, 12, 0, 0)); // Dec 13 (GMT+1)
  const summerNow = new Date(Date.UTC(2026, 6, 15, 12, 0, 0)); // Jul 15 (GMT+2)

  // Winter clock (Dec 13) viewing summer-only activity (Oct 24, 12:00 UTC -> 14:00 GMT+2).
  // A zero-view winter bucket must not change the detected offset.
  const summerOnly = computePeakHours({
    data: [{ hour: 12, views: 6 }],
    datedBuckets: [
      { bucket: '2026-10-24T12:00:00Z', views: 6 },
      { bucket: '2026-12-10T12:00:00Z', views: 0 },
    ],
    timeZone: 'local',
    locale: 'en',
    ianaTimeZone: 'Europe/Paris',
    now: winterNow,
  });
  assert.equal(summerOnly.usesFixedOffset, false);
  assert.equal(summerOnly.spansDstChange, false);
  assert.equal(summerOnly.peakStartMin, 14 * 60);
  assert.equal(summerOnly.peakLabel, '02:00 PM');
  assert.deepEqual(summerOnly.timeZoneOffsets, ['GMT+2']);
  assert.equal(formatPeakHoursTimeZoneLabel(summerOnly, 'local time'), 'GMT+2');
  assert.equal(
    formatPeakHourTooltipLabel(summerOnly.buckets[14].rangeLabel, formatPeakHoursTimeZoneLabel(summerOnly, 'local time')),
    '02:00 PM – 02:59 PM (GMT+2)',
  );

  // Summer clock (Jul 15) viewing winter-only activity (Jan 15, 12:00 UTC -> 13:00 GMT+1).
  const winterOnly = computePeakHours({
    data: [{ hour: 12, views: 4 }],
    datedBuckets: [{ bucket: '2026-01-15T12:00:00Z', views: 4 }],
    timeZone: 'local',
    locale: 'en',
    ianaTimeZone: 'Europe/Paris',
    now: summerNow,
  });
  assert.equal(winterOnly.usesFixedOffset, false);
  assert.equal(winterOnly.spansDstChange, false);
  assert.equal(winterOnly.peakStartMin, 13 * 60);
  assert.equal(winterOnly.peakLabel, '01:00 PM');
  assert.deepEqual(winterOnly.timeZoneOffsets, ['GMT+1']);
  assert.equal(formatPeakHoursTimeZoneLabel(winterOnly, 'local time'), 'GMT+1');

  // Mixed DST period: 12:00 UTC on Oct 24 (CEST, GMT+2) -> 14:00; 12:00 UTC on Oct 26 (CET, GMT+1) -> 13:00;
  // 13:00 UTC on Oct 26 -> 14:00. Local peak is 14:00 (2 views) while UTC peak is 12:00 (2 views).
  const mixedEn = computePeakHours({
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
    locale: 'en',
    ianaTimeZone: 'Europe/Paris',
    now: winterNow,
  });
  assert.equal(mixedEn.usesFixedOffset, false);
  assert.equal(mixedEn.spansDstChange, true);
  assert.equal(mixedEn.buckets.length, 24);
  assert.equal(mixedEn.buckets[13].views, 1);
  assert.equal(mixedEn.buckets[14].views, 2);
  assert.equal(mixedEn.peakStartMin, 14 * 60);
  assert.equal(mixedEn.peakLabel, '02:00 PM');
  assert.deepEqual(mixedEn.timeZoneOffsets, ['GMT+1', 'GMT+2']);
  const mixedEnLabel = formatPeakHoursTimeZoneLabel(mixedEn, 'local time');
  assert.equal(mixedEnLabel, 'local time (GMT+1/GMT+2)');
  assert.equal(
    formatPeakHourTooltipLabel(mixedEn.buckets[14].rangeLabel, mixedEnLabel),
    '02:00 PM – 02:59 PM · local time (GMT+1/GMT+2)',
  );

  // Same mixed period in French locale uses localized zone names and 24-hour clock.
  const mixedFr = computePeakHours({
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
    now: winterNow,
  });
  assert.equal(mixedFr.peakLabel, '14:00');
  assert.match(mixedFr.buckets[14].rangeLabel, /14:00\s*–\s*14:59/);
  assert.deepEqual(mixedFr.timeZoneOffsets, ['UTC+1', 'UTC+2']);
  assert.equal(formatPeakHoursTimeZoneLabel(mixedFr, 'heure locale'), 'heure locale (UTC+1/UTC+2)');
});

test('computePeakHours labels America/New_York winter-only, summer-only and mixed periods accurately', () => {
  const winterNow = new Date(Date.UTC(2026, 11, 13, 12, 0, 0)); // Dec 13 (EST)
  const summerNow = new Date(Date.UTC(2026, 6, 15, 12, 0, 0)); // Jul 15 (EDT)

  // Winter-only activity viewed on a summer clock: 17:00 UTC in Jan -> 12:00 PM EST.
  const winterOnly = computePeakHours({
    data: [{ hour: 17, views: 5 }],
    datedBuckets: [{ bucket: '2026-01-15T17:00:00Z', views: 5 }],
    timeZone: 'local',
    locale: 'en',
    ianaTimeZone: 'America/New_York',
    now: summerNow,
  });
  assert.equal(winterOnly.spansDstChange, false);
  assert.equal(winterOnly.peakStartMin, 12 * 60);
  assert.equal(winterOnly.peakLabel, '12:00 PM');
  assert.deepEqual(winterOnly.timeZoneOffsets, ['EST']);
  assert.equal(formatPeakHoursTimeZoneLabel(winterOnly, 'local time'), 'EST');

  // Summer-only activity viewed on a winter clock: 16:00 UTC in Jul -> 12:00 PM EDT.
  const summerOnly = computePeakHours({
    data: [{ hour: 16, views: 7 }],
    datedBuckets: [{ bucket: '2026-07-15T16:00:00Z', views: 7 }],
    timeZone: 'local',
    locale: 'en',
    ianaTimeZone: 'America/New_York',
    now: winterNow,
  });
  assert.equal(summerOnly.spansDstChange, false);
  assert.equal(summerOnly.peakStartMin, 12 * 60);
  assert.equal(summerOnly.peakLabel, '12:00 PM');
  assert.deepEqual(summerOnly.timeZoneOffsets, ['EDT']);
  assert.equal(formatPeakHoursTimeZoneLabel(summerOnly, 'local time'), 'EDT');

  // Mixed period across US fall-back DST (Nov 1, 2026):
  // Oct 31 16:00 UTC (EDT, UTC-4) -> 12:00 PM; Nov 2 16:00 UTC (EST, UTC-5) -> 11:00 AM;
  // Nov 2 17:00 UTC (EST, UTC-5) -> 12:00 PM.
  const mixed = computePeakHours({
    data: [
      { hour: 16, views: 2 },
      { hour: 17, views: 1 },
    ],
    datedBuckets: [
      { bucket: '2026-10-31T16:00:00Z', views: 1 },
      { bucket: '2026-11-02T16:00:00Z', views: 1 },
      { bucket: '2026-11-02T17:00:00Z', views: 1 },
    ],
    timeZone: 'local',
    locale: 'en',
    ianaTimeZone: 'America/New_York',
    now: winterNow,
  });
  assert.equal(mixed.spansDstChange, true);
  assert.equal(mixed.buckets[11].views, 1);
  assert.equal(mixed.buckets[12].views, 2);
  assert.equal(mixed.peakStartMin, 12 * 60);
  assert.equal(mixed.peakLabel, '12:00 PM');
  assert.deepEqual(mixed.timeZoneOffsets, ['EST', 'EDT']);
  assert.equal(formatPeakHoursTimeZoneLabel(mixed, 'local time'), 'local time (EST/EDT)');
  assert.equal(
    formatPeakHourTooltipLabel(mixed.buckets[12].rangeLabel, formatPeakHoursTimeZoneLabel(mixed, 'local time')),
    '12:00 PM – 12:59 PM · local time (EST/EDT)',
  );
});

test('computePeakHours preserves fractional-offset ranges and single offset in Asia/Kolkata across winter, summer and mixed periods', () => {
  const winterNow = new Date(Date.UTC(2026, 11, 13, 12, 0, 0));
  const summerNow = new Date(Date.UTC(2026, 6, 15, 12, 0, 0));

  for (const scenario of [
    {
      name: 'winter-only',
      datedBuckets: [
        { bucket: '2026-01-15T00:00:00Z', views: 10 },
        { bucket: '2026-01-15T18:00:00Z', views: 5 },
      ],
      now: summerNow,
    },
    {
      name: 'summer-only',
      datedBuckets: [
        { bucket: '2026-07-15T00:00:00Z', views: 10 },
        { bucket: '2026-07-15T18:00:00Z', views: 5 },
      ],
      now: winterNow,
    },
    {
      name: 'mixed winter+summer',
      datedBuckets: [
        { bucket: '2026-01-15T00:00:00Z', views: 10 },
        { bucket: '2026-07-15T18:00:00Z', views: 5 },
      ],
      now: winterNow,
    },
  ]) {
    const res = computePeakHours({
      data: [
        { hour: 0, views: 10 },
        { hour: 18, views: 5 },
      ],
      datedBuckets: scenario.datedBuckets,
      timeZone: 'local',
      locale: 'en-GB',
      ianaTimeZone: 'Asia/Kolkata',
      now: scenario.now,
    });

    assert.equal(res.usesFixedOffset, false, scenario.name);
    assert.equal(res.spansDstChange, false, scenario.name);
    assert.equal(res.buckets.length, 24, scenario.name);
    assert.equal(res.buckets[0].startMin, 30, scenario.name);
    assert.equal(res.buckets[5].startMin, 5 * 60 + 30, scenario.name);
    assert.equal(res.buckets[5].views, 10, scenario.name);
    assert.match(res.buckets[5].rangeLabel, /05:30\s*–\s*06:29/, scenario.name);
    assert.equal(res.buckets[23].startMin, 23 * 60 + 30, scenario.name);
    assert.equal(res.buckets[23].views, 5, scenario.name);
    assert.match(res.buckets[23].rangeLabel, /23:30\s*–\s*00:29/, scenario.name);
    assert.equal(res.peakLabel, '05:30', scenario.name);
    assert.deepEqual(res.timeZoneOffsets, ['GMT+5:30'], scenario.name);
    assert.equal(formatPeakHoursTimeZoneLabel(res, 'local time'), 'GMT+5:30', scenario.name);
    assert.equal(
      formatPeakHourTooltipLabel(res.buckets[23].rangeLabel, formatPeakHoursTimeZoneLabel(res, 'local time')),
      '23:30 – 00:29 (GMT+5:30)',
      scenario.name,
    );
  }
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
  assert.equal(res.spansDstChange, false);
  assert.equal(res.buckets[5].views, 10);
  assert.match(res.buckets[23].rangeLabel, /23:30\s*–\s*00:29/);
  assert.equal(res.peakLabel, '05:30');
  assert.deepEqual(res.timeZoneOffsets, ['GMT+5:30']);
  assert.equal(formatPeakHoursTimeZoneLabel(res, 'local time'), 'GMT+5:30');

  // Without explicit fallbackOffsetMinutes, uses the current offset of `now` in `ianaTimeZone`.
  const winterFallback = computePeakHours({
    data: [{ hour: 12, views: 6 }],
    timeZone: 'local',
    locale: 'en',
    ianaTimeZone: 'Europe/Paris',
    now: new Date(Date.UTC(2026, 11, 13, 12, 0, 0)),
  });
  assert.equal(winterFallback.usesFixedOffset, true);
  assert.equal(winterFallback.peakStartMin, 13 * 60);
  assert.deepEqual(winterFallback.timeZoneOffsets, ['GMT+1']);
  assert.equal(formatPeakHoursTimeZoneLabel(winterFallback, 'local time'), 'GMT+1');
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

test('localPeakHours: the organization page and a video tab project the same buckets with the same label', () => {
  // Late October in Paris: summer time (GMT+2) until the 25th, winter time (GMT+1) after.
  const source = {
    peakHours: [{ hour: 12, views: 3 }, { hour: 13, views: 1 }],
    peakHourBuckets: [
      { bucket: '2026-10-24T12:00:00Z', views: 3 },
      { bucket: '2026-10-26T13:00:00Z', views: 1 },
    ],
    timeSeries: [],
    granularity: 'day' as const,
  };
  const local = localPeakHours(source, 'fr', 'heure locale', { ianaTimeZone: 'Europe/Paris' });
  const direct = computePeakHours({
    data: source.peakHours, datedBuckets: source.peakHourBuckets, timeZone: 'local', locale: 'fr', ianaTimeZone: 'Europe/Paris',
  });
  assert.deepEqual(local.peak, direct);
  assert.equal(local.datedBuckets, source.peakHourBuckets);
  assert.equal(local.peak.peakStartMin, 14 * 60, '12:00 UTC on a summer-time day is 14:00 in Paris');
  assert.equal(local.peak.usesFixedOffset, false);
  assert.equal(local.timeZoneLabel, 'heure locale (UTC+1/UTC+2)', 'both offsets named, as on the organization page');

  // No dated buckets (an older server): the current offset, flagged as such.
  const fallback = localPeakHours({ peakHours: source.peakHours }, 'en', 'local time', {
    ianaTimeZone: 'Asia/Kolkata', now: new Date('2026-12-13T10:00:00Z'),
  });
  assert.equal(fallback.datedBuckets, undefined);
  assert.equal(fallback.peak.usesFixedOffset, true);
  assert.equal(fallback.peak.peakStartMin, 17 * 60 + 30, '12:00 UTC is 17:30 in India');
  assert.equal(fallback.timeZoneLabel, 'GMT+5:30');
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

test('view, viewer and video counts use each locale’s plural forms', () => {
  assert.equal(plural('en', 1, enAnalytics.viewCount), '1 view');
  assert.equal(plural('en', 0, enAnalytics.viewCount), '0 views');
  assert.equal(plural('en', 12, enAnalytics.viewCount), '12 views');
  assert.equal(plural('en', 1, enAnalytics.videoCount), '1 video');
  assert.equal(plural('en', 1200, enAnalytics.viewerCount, '1.2K'), '1.2K viewers');
  assert.equal(plural('fr', 1, frAnalytics.viewCount!), '1 vue');
  assert.equal(plural('fr', 0, frAnalytics.viewCount!), '0 vue');
  assert.equal(plural('fr', 2, frAnalytics.viewCount!), '2 vues');
  assert.equal(plural('fr', 0, frAnalytics.videoCount!), '0 vidéo');
  assert.equal(plural('de', 1, deAnalytics.viewCount!), '1 Aufruf');
  assert.equal(plural('de', 3, deAnalytics.viewCount!), '3 Aufrufe');
  assert.equal(plural('es', 1, esAnalytics.viewCount!), '1 vista');
  assert.equal(plural('es', 4, esAnalytics.viewCount!), '4 vistas');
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
