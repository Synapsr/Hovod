/**
 * Unit tests for analytics helpers (local peak-hour shifting, CSV export, deltas).
 * Run: npm test -w @hovod/dashboard
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { shiftPeakHoursToLocal, utcHourToLocalLabel } from '../src/components/analytics/time.ts';
import { aggregateToDailySeries, buildDailySeriesCsv } from '../src/components/analytics/csv.ts';
import { formatStatDelta } from '../src/components/analytics/delta.ts';

test('shiftPeakHoursToLocal converts UTC hours into whole-hour local time zones', () => {
  const utcData = [{ hour: 12, views: 42 }, { hour: 23, views: 7 }];

  // UTC+1 (Europe/Paris winter: getTimezoneOffset() === -60)
  const paris = shiftPeakHoursToLocal(utcData, 'fr', -60);
  assert.equal(paris.length, 24);
  // 23:00 UTC becomes 00:00 local (first bucket); 12:00 UTC becomes 13:00 local
  assert.equal(paris[0].localStartMin, 0);
  assert.equal(paris[0].utcHour, 23);
  assert.equal(paris[0].views, 7);
  assert.equal(paris[13].localStartMin, 13 * 60);
  assert.equal(paris[13].utcHour, 12);
  assert.equal(paris[13].views, 42);
  assert.match(paris[13].rangeLabel, /13:00\s*–\s*13:59/);

  // UTC-5 (America/New_York winter: getTimezoneOffset() === +300)
  const ny = shiftPeakHoursToLocal(utcData, 'en', 300);
  // 12:00 UTC becomes 07:00 local
  assert.equal(ny[7].utcHour, 12);
  assert.equal(ny[7].views, 42);
  assert.equal(ny[18].utcHour, 23);
  assert.equal(ny[18].views, 7);
});

test('shiftPeakHoursToLocal handles half-hour time zones (UTC+5:30)', () => {
  const ist = shiftPeakHoursToLocal([{ hour: 0, views: 10 }, { hour: 18, views: 5 }], 'en-GB', -330);
  assert.equal(ist.length, 24);
  // 18:00 UTC + 5:30 = 23:30 local (last bucket); 00:00 UTC + 5:30 = 05:30 local
  assert.equal(ist[0].localStartMin, 30);
  assert.equal(ist[5].utcHour, 0);
  assert.equal(ist[5].views, 10);
  assert.match(ist[5].rangeLabel, /05:30\s*–\s*06:29/);
  assert.equal(ist[23].utcHour, 18);
  assert.equal(ist[23].views, 5);
  assert.match(ist[23].rangeLabel, /23:30\s*–\s*00:29/);
});

test('utcHourToLocalLabel formats single peak hour in local time', () => {
  assert.equal(utcHourToLocalLabel(12, 'fr', -60), '13:00');
  assert.equal(utcHourToLocalLabel(23, 'de', -60), '00:00');
  assert.equal(utcHourToLocalLabel(2, 'en-GB', 300), '21:00');
});

test('aggregateToDailySeries and buildDailySeriesCsv produce UTC daily CSV', () => {
  const daily = [
    { date: '2026-09-03', views: 5, uniqueViewers: 4, watchTimeSec: 120 },
    { date: '2026-09-04', views: 12, uniqueViewers: 9, watchTimeSec: 400 },
  ];
  assert.deepEqual(aggregateToDailySeries(daily, 'day'), daily);
  assert.equal(
    buildDailySeriesCsv(daily),
    'date,views,unique_viewers,watch_time_sec\n2026-09-03,5,4,120\n2026-09-04,12,9,400\n',
  );

  const hourly = [
    { date: '2026-09-04T09:00:00Z', views: 2, uniqueViewers: 2, watchTimeSec: 60 },
    { date: '2026-09-04T10:00:00Z', views: 3, uniqueViewers: 3, watchTimeSec: 90 },
    { date: '2026-09-03T23:00:00Z', views: 1, uniqueViewers: 1, watchTimeSec: 30 },
  ];
  assert.deepEqual(aggregateToDailySeries(hourly, 'hour'), [
    { date: '2026-09-03', views: 1, uniqueViewers: 1, watchTimeSec: 30 },
    { date: '2026-09-04', views: 5, uniqueViewers: 5, watchTimeSec: 150 },
  ]);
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
