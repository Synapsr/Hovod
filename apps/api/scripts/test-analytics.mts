/**
 * Analytics integration test (plain node + tsx, no framework). Run from apps/api after
 * `npm run build -w @hovod/db`:
 *
 *   npm test                                     # starts a throwaway mysql:8.4 container
 *   HOVOD_ANALYTICS_TEST_IMAGE=mariadb:10.11 npm test
 *   HOVOD_ANALYTICS_TEST_URL=mysql://root:root@127.0.0.1:3306 npm test   # reuse a server
 *
 *  [A] legacy import: baseline tables + fake analytics_events → migration 0002
 *      produces the expected playback_sessions and drops the old tables.
 *  [B] ingestion: synthetic batches (view_start + heartbeats + view_end for two
 *      sessions, plus owner / unknown / NaN / not-ready edge cases) → asserts
 *      the computed analytics (views, watch time, retention, engagement…).
 *
 * By default every run gets its own container (hovod-analytics-test-<pid>-<random>) published
 * on a free loopback port chosen by Docker, so runs never collide; the container is removed
 * (with its volume) when the run ends, fails or is interrupted. Only the container this run
 * created is ever removed.
 *
 * Env overrides: HOVOD_ANALYTICS_TEST_PORT (fixed host port instead of one chosen by Docker),
 * HOVOD_ANALYTICS_TEST_CONTAINER (fixed container name; a stale container of that name is
 * replaced), HOVOD_ANALYTICS_TEST_IMAGE (default mysql:8.4), HOVOD_ANALYTICS_TEST_URL.
 */
import { reportSkipped } from '../../../scripts/report-skipped.mjs';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';

const FIXED_PORT = process.env.HOVOD_ANALYTICS_TEST_PORT ? Number(process.env.HOVOD_ANALYTICS_TEST_PORT) : null;
const FIXED_CONTAINER = process.env.HOVOD_ANALYTICS_TEST_CONTAINER || null;
const CONTAINER = FIXED_CONTAINER ?? `hovod-analytics-test-${process.pid}-${randomBytes(3).toString('hex')}`;
const IMAGE = process.env.HOVOD_ANALYTICS_TEST_IMAGE ?? 'mysql:8.4';
const EXTERNAL = process.env.HOVOD_ANALYTICS_TEST_URL; // e.g. mysql://root:root@127.0.0.1:3306

function sh(cmd: string, args: string[]) {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  return { code: r.status, out: (r.stdout ?? '') + (r.stderr ?? '') };
}

/** Host port Docker published for the container's 3306/tcp. */
function publishedPort(container: string): number {
  const r = sh('docker', ['port', container, '3306/tcp']);
  const m = r.code === 0 ? r.out.match(/:(\d+)\s*$/m) : null;
  if (!m) throw new Error(`docker port failed: ${r.out}`);
  return Number(m[1]);
}

let serverUrl = EXTERNAL ?? '';
if (!EXTERNAL) {
  if (sh('docker', ['version', '--format', '{{.Server.Version}}']).code !== 0) {
    reportSkipped('analytics tests', 'docker CLI unavailable and HOVOD_ANALYTICS_TEST_URL not set');
    process.exit(0);
  }
  // An explicit HOVOD_ANALYTICS_TEST_CONTAINER name is the caller's own: replace a stale one.
  if (FIXED_CONTAINER) sh('docker', ['rm', '-f', '-v', CONTAINER]);
  const run = sh('docker', [
    'run', '-d', '--rm', '--name', CONTAINER, '-p', `127.0.0.1:${FIXED_PORT ?? ''}:3306`,
    '-e', 'MYSQL_ROOT_PASSWORD=root', '-e', 'MARIADB_ROOT_PASSWORD=root', IMAGE,
  ]);
  if (run.code !== 0) throw new Error(`docker run failed: ${run.out}`);
  // Remove only the container this run created, on normal exit, failure and signals.
  let removed = false;
  const removeContainer = () => {
    if (removed) return;
    removed = true;
    const rm = sh('docker', ['rm', '-f', '-v', CONTAINER]);
    console.log(`\n  removed container ${CONTAINER}${rm.code === 0 ? '' : ` (docker rm failed: ${rm.out})`}`);
  };
  process.on('exit', removeContainer);
  process.on('SIGINT', () => process.exit(130));
  process.on('SIGTERM', () => process.exit(143));
  serverUrl = `mysql://root:root@127.0.0.1:${FIXED_PORT ?? publishedPort(CONTAINER)}`;
}
const rootUrl = `${serverUrl}/mysql`;
const dbUrl = (db: string) => `${serverUrl}/${db}`;

// The API module tree reads env at import time — dummy values, the pool is passed explicitly.
process.env.DATABASE_URL = dbUrl('hovod_wpa_ingest');
process.env.S3_ENDPOINT = 'http://127.0.0.1:9000';
process.env.S3_REGION = 'us-east-1';
process.env.S3_BUCKET = 'hovod-vod';
process.env.S3_ACCESS_KEY_ID = 'minioadmin';
process.env.S3_SECRET_ACCESS_KEY = 'minioadmin';
process.env.S3_PUBLIC_BASE_URL = 'http://127.0.0.1:9000/hovod-vod';
process.env.JWT_SECRET = 'x'.repeat(40);
process.env.REDIS_URL = 'redis://127.0.0.1:6399';

const dbPkg = await import('@hovod/db');
const { runMigrations, parseMigrationSql, MIGRATIONS_DIR, createDb } = dbPkg;
const svc = await import('../src/services/analytics.js');

let passed = 0;
function ok(label: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  ok   ${label}`);
  } catch (err) {
    console.log(`  FAIL ${label}\n       ${(err as Error).message}`);
    process.exitCode = 1;
  }
}

async function waitForMysql() {
  let lastErr: unknown;
  for (let i = 0; i < 90; i++) {
    try {
      const c = await mysql.createConnection(rootUrl);
      await c.query('SELECT 1');
      await c.end();
      return;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  throw new Error(`MySQL not ready: ${(lastErr as Error)?.message}`);
}

console.log(`\nAnalytics checks (${EXTERNAL ? serverUrl : `${IMAGE} at ${serverUrl}`})`);

const quiet = { info() {}, warn() {} };

async function tables(pool: mysql.Pool): Promise<string[]> {
  const [rows] = await pool.query<mysql.RowDataPacket[]>(
    'SELECT TABLE_NAME AS t FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME',
  );
  return rows.map((r) => String(r.t));
}

await waitForMysql();
const admin = await mysql.createConnection(rootUrl);
for (const db of ['hovod_wpa_legacy', 'hovod_wpa_ingest']) {
  await admin.query(`DROP DATABASE IF EXISTS \`${db}\``);
  await admin.query(`CREATE DATABASE \`${db}\``);
}
await admin.end();

/* ─── [A] legacy import ─────────────────────────────────── */
console.log('\n[A] legacy analytics_events import');
{
  const { pool } = createDb(dbUrl('hovod_wpa_legacy'), { connectionLimit: 3 });
  // Apply the baseline only and record it, so the runner only has 0002 left to apply.
  const baseline = parseMigrationSql(await readFile(path.join(MIGRATIONS_DIR, '0001_baseline.sql'), 'utf8'));
  for (const s of baseline) await pool.query(s);
  await pool.query('CREATE TABLE schema_migrations (name VARCHAR(255) PRIMARY KEY, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)');
  await pool.query("INSERT INTO schema_migrations (name) VALUES ('0001_baseline.sql')");

  await pool.query("INSERT INTO assets (id, org_id, status, title, playback_id) VALUES ('asset1', 'org1', 'ready', 'One', 'pb1'), ('asset2', 'org1', 'ready', 'Two', 'pb2')");

  const base = new Date(Date.UTC(2026, 7, 1, 12, 0, 0));
  const at = (sec: number) => new Date(base.getTime() + sec * 1000);
  let n = 0;
  const ev = (session: string, asset: string, type: string, extra: Record<string, unknown> = {}, sec = 0) => {
    n++;
    const cols: Record<string, unknown> = {
      id: `e${n}`, session_id: session, asset_id: asset, playback_id: asset === 'asset1' ? 'pb1' : 'pb2', event_type: type,
      created_at: at(sec), device_type: 'desktop', country: 'FR', user_agent: 'UA', referrer: 'https://ref.example/page', player_type: 'embed',
      ...extra,
    };
    const keys = Object.keys(cols);
    return pool.query(`INSERT INTO analytics_events (${keys.map((k) => `\`${k}\``).join(',')}) VALUES (${keys.map(() => '?').join(',')})`, keys.map((k) => cols[k]));
  };
  // Session A: 3 heartbeats, pause, seek, buffer, not completed
  await ev('sessA', 'asset1', 'view_start', { current_time: 0, duration: 100, quality_height: 720 }, 0);
  await ev('sessA', 'asset1', 'heartbeat', { current_time: 10, duration: 100, quality_height: 720 }, 10);
  await ev('sessA', 'asset1', 'heartbeat', { current_time: 20, duration: 100, quality_height: 1080 }, 20);
  await ev('sessA', 'asset1', 'heartbeat', { current_time: 30, duration: 100 }, 30);
  await ev('sessA', 'asset1', 'pause', { current_time: 30, duration: 100 }, 31);
  await ev('sessA', 'asset1', 'seek', { current_time: 35, duration: 100 }, 32);
  await ev('sessA', 'asset1', 'buffer_end', { current_time: 35, duration: 100, buffer_duration_ms: 500 }, 33);
  await ev('sessA', 'asset1', 'error', { current_time: 36, duration: 100, error_message: 'boom' }, 34);
  await ev('sessA', 'asset1', 'view_end', { current_time: 36, duration: 100 }, 35);
  // Session B: 10 heartbeats, completed
  await ev('sessB', 'asset2', 'view_start', { current_time: 0, duration: 100 }, 0);
  for (let i = 1; i <= 10; i++) await ev('sessB', 'asset2', 'heartbeat', { current_time: Math.min(95, i * 10), duration: 100, quality_height: 360 }, i * 10);
  // Server-side session: must be dropped
  await ev('srv-abc', 'asset1', 'view_start', { current_time: 0, duration: 100 }, 0);
  // Session for an asset that no longer exists: dropped by the inner join
  await ev('sessGhost', 'nope', 'view_start', { current_time: 0, duration: 100 }, 0);

  const res = await runMigrations(pool, { logger: quiet });
  ok('0002 applied on top of the baseline', () => { assert.ok(res.applied.includes('0002_playback_sessions.sql')); assert.ok(!res.applied.includes('0001_baseline.sql')); });
  const t = await tables(pool);
  ok('legacy tables dropped', () => {
    for (const x of ['analytics_events', 'analytics_daily', 'analytics_asset_stats']) assert.ok(!t.includes(x), x);
  });
  ok('playback_sessions created', () => assert.ok(t.includes('playback_sessions')));

  const [rows] = await pool.query<mysql.RowDataPacket[]>('SELECT * FROM playback_sessions ORDER BY id');
  ok('two sessions imported (srv-* and orphan dropped)', () => assert.deepEqual(rows.map((r) => r.id), ['sessA', 'sessB']));
  const a = rows[0]; const b = rows[1];
  ok('session A aggregates', () => {
    assert.equal(a.asset_id, 'asset1');
    assert.equal(a.org_id, 'org1');
    assert.equal(a.playback_id, 'pb1');
    assert.equal(Number(a.watched_sec), 30);
    assert.equal(Number(a.max_position_sec), 36);
    assert.equal(Number(a.duration_sec), 100);
    assert.equal(Number(a.quality_height), 1080);
    assert.equal(Number(a.pause_count), 1);
    assert.equal(Number(a.seek_count), 1);
    assert.equal(Number(a.buffer_count), 1);
    assert.equal(Number(a.buffer_ms), 500);
    assert.equal(Number(a.error_count), 1);
    assert.equal(a.last_error, 'boom');
    assert.equal(Number(a.completed), 0);
    assert.equal(a.device_type, 'desktop');
    assert.equal(a.country, 'FR');
    assert.equal(a.referrer, 'https://ref.example/page');
    assert.equal(new Date(a.started_at).toISOString(), at(0).toISOString());
    assert.equal(new Date(a.last_seen_at).toISOString(), at(35).toISOString());
  });
  ok('session B aggregates (completed)', () => {
    assert.equal(b.asset_id, 'asset2');
    assert.equal(Number(b.watched_sec), 100);
    assert.equal(Number(b.max_position_sec), 95);
    assert.equal(Number(b.completed), 1);
    assert.equal(Number(b.quality_height), 360);
  });

  // The imported history is readable through the read model
  const now = new Date(Date.UTC(2026, 7, 3, 0, 0, 0));
  const stats = await svc.getAssetAnalytics('asset1', '7d', pool, now);
  ok('imported session A reads back (views=1, watch=30s, avg 36%)', () => {
    assert.equal(stats.summary.views, 1);
    assert.equal(stats.summary.watchTimeSec, 30);
    assert.equal(stats.summary.avgWatchPercent, 36);
    assert.equal(stats.summary.errorCount, 1);
    assert.deepEqual(stats.retentionCurve, [100, 100, 100, 0, 0, 0, 0, 0, 0, 0]);
  });
  const over = await svc.getOverviewAnalytics('org1', '30d', pool, now);
  ok('overview after import: 2 views, top asset is the completed one', () => {
    assert.equal(over.summary.views, 2);
    assert.equal(over.summary.completionRate, 50);
    assert.equal(over.topAssets.length, 2);
    assert.equal(over.topAssets[0].views, 1);
  });
  await pool.end();
}

/* ─── [B] ingestion ─────────────────────────────────────── */
console.log('\n[B] ingestion → read model');
{
  const { pool } = createDb(dbUrl('hovod_wpa_ingest'), { connectionLimit: 4 });
  const res = await runMigrations(pool, { logger: quiet });
  ok('fresh install applies the baseline and 0002', () => { assert.equal(res.applied[0], '0001_baseline.sql'); assert.ok(res.applied.includes('0002_playback_sessions.sql')); });
  const t = await tables(pool);
  ok('fresh install has playback_sessions and no legacy tables', () => {
    assert.ok(t.includes('playback_sessions'));
    assert.ok(!t.includes('analytics_events'));
  });

  await pool.query("INSERT INTO assets (id, org_id, status, title, playback_id) VALUES ('assetR', 'orgX', 'ready', 'Ready', 'pbReady'), ('assetP', 'orgX', 'processing', 'Pending', 'pbPending'), ('assetD', 'orgX', 'deleted', 'Gone', 'pbGone')");
  await pool.query("INSERT INTO playback_sessions (id, asset_id, org_id, playback_id, started_at, last_seen_at, watched_sec, max_position_sec) VALUES ('oldSession0001', 'assetD', 'orgX', 'pbGone', '2020-01-01 00:00:00', '2020-01-01 00:00:00', 50, 50)");

  const now = new Date(Date.UTC(2026, 8, 4, 10, 30, 0));
  const ctx = { userAgent: 'Mozilla/5.0 (Macintosh) Chrome/120', acceptLanguage: 'fr-FR,fr;q=0.9', now };
  const E = (sessionId: string, viewerId: string, type: string, extra: Record<string, unknown> = {}) => ({
    sessionId, viewerId, playbackId: 'pbReady', type, playerType: 'embed', referrer: 'https://example.com/blog/post', ...extra,
  }) as unknown as import('../src/services/analytics.js').IngestEvent;

  // Session 1: view_start immediately, then heartbeats
  const r1 = await svc.ingestEvents([E('sessionAAAAAAAA', 'viewerAAAAAAAA', 'view_start', { currentTime: 2, duration: 100, qualityHeight: 720 })], ctx, pool);
  ok('view_start accepted', () => assert.deepEqual(r1, { accepted: 1, rejected: 0 }));

  const batch1 = [
    E('sessionAAAAAAAA', 'viewerAAAAAAAA', 'heartbeat', { currentTime: 12, duration: 100, watchedMs: 10_000, qualityHeight: 720 }),
    E('sessionAAAAAAAA', 'viewerAAAAAAAA', 'heartbeat', { currentTime: 22, duration: 100, watchedMs: 10_000, qualityHeight: 720 }),
    E('sessionAAAAAAAA', 'viewerAAAAAAAA', 'heartbeat', { currentTime: 32, duration: 100, watchedMs: 10_000, qualityHeight: 720 }),
    E('sessionAAAAAAAA', 'viewerAAAAAAAA', 'pause', { currentTime: 32, duration: 100 }),
    E('sessionAAAAAAAA', 'viewerAAAAAAAA', 'seek', { currentTime: 40, duration: 100 }),
    E('sessionAAAAAAAA', 'viewerAAAAAAAA', 'buffer_start', { currentTime: 40, duration: 100 }),
    E('sessionAAAAAAAA', 'viewerAAAAAAAA', 'buffer_end', { currentTime: 40, duration: 100, bufferMs: 1900 }),
    E('sessionAAAAAAAA', 'viewerAAAAAAAA', 'view_end', { currentTime: 40, duration: 100, watchedMs: 8_000 }),
    // Session 2 in the same batch, completed
    E('sessionBBBBBBBB', 'viewerBBBBBBBB', 'view_start', { currentTime: 1.5, duration: 100, qualityHeight: 1080 }),
    ...Array.from({ length: 9 }, (_, i) => E('sessionBBBBBBBB', 'viewerBBBBBBBB', 'heartbeat', { currentTime: 2 + (i + 1) * 10, duration: 100, watchedMs: 10_000, qualityHeight: 1080 })),
    E('sessionBBBBBBBB', 'viewerBBBBBBBB', 'view_end', { currentTime: 100, duration: 100, watchedMs: 8_000 }),
    // Edge cases
    E('sessionOWNERXXX', 'viewerOWNERXXX', 'view_start', { currentTime: 5, duration: 100, owner: true }),
    E('sessionUNKNOWNX', 'viewerUNKNOWNX', 'view_start', { currentTime: 5, duration: 100, playbackId: 'nope' }),
    E('sessionPENDINGX', 'viewerPENDINGX', 'view_start', { currentTime: 5, duration: 100, playbackId: 'pbPending' }),
    E('sessionNANXXXXX', 'viewerNANXXXXX', 'view_start', { currentTime: Number.NaN, duration: Number.POSITIVE_INFINITY, watchedMs: Number.NaN }),
    E('sessionNANXXXXX', 'viewerNANXXXXX', 'heartbeat', { currentTime: 3, duration: Number.NaN, watchedMs: 5_000_000 }),
  ];
  const r2 = await svc.ingestEvents(batch1, ctx, pool);
  ok('batch: owner accepted-but-dropped, unknown + not-ready rejected', () => assert.deepEqual(r2, { accepted: batch1.length - 2, rejected: 2 }));

  const [sessions] = await pool.query<mysql.RowDataPacket[]>("SELECT * FROM playback_sessions WHERE org_id = 'orgX' AND id <> 'oldSession0001' ORDER BY id");
  ok('three sessions stored (owner never stored)', () => assert.deepEqual(sessions.map((s) => s.id), ['sessionAAAAAAAA', 'sessionBBBBBBBB', 'sessionNANXXXXX']));
  const sA = sessions[0]; const sB = sessions[1]; const sN = sessions[2];
  ok('session A folded into one row', () => {
    assert.equal(Number(sA.watched_sec), 38);
    assert.equal(Number(sA.max_position_sec), 40);
    assert.equal(Number(sA.duration_sec), 100);
    assert.equal(Number(sA.pause_count), 1);
    assert.equal(Number(sA.seek_count), 1);
    assert.equal(Number(sA.buffer_count), 1);
    assert.equal(Number(sA.buffer_ms), 1900);
    assert.equal(Number(sA.completed), 0);
    assert.equal(sA.viewer_id, 'viewerAAAAAAAA');
    assert.equal(sA.device_type, 'desktop');
    assert.equal(sA.country, 'FR');
    assert.equal(sA.player_type, 'embed');
    assert.equal(sA.asset_id, 'assetR');
    assert.equal(sA.org_id, 'orgX');
    assert.equal(new Date(sA.started_at).toISOString(), now.toISOString());
  });
  ok('session B completed', () => {
    assert.equal(Number(sB.watched_sec), 98);
    assert.equal(Number(sB.max_position_sec), 100);
    assert.equal(Number(sB.completed), 1);
    assert.equal(Number(sB.quality_height), 1080);
  });
  ok('NaN / Infinity coerced, watchedMs clamped to 60 s', () => {
    assert.equal(Number(sN.max_position_sec), 3);
    assert.equal(Number(sN.watched_sec), 60);
    assert.equal(sN.duration_sec, null);
  });

  // A later batch keeps folding into session A (reload / mobile tail via sendBeacon)
  const later = new Date(now.getTime() + 60_000);
  await svc.ingestEvents([E('sessionAAAAAAAA', 'viewerAAAAAAAA', 'heartbeat', { currentTime: 45, duration: 100, watchedMs: 5_000 })], { ...ctx, now: later }, pool);
  const [[sA2]] = await pool.query<mysql.RowDataPacket[]>("SELECT * FROM playback_sessions WHERE id = 'sessionAAAAAAAA'");
  ok('second batch upserts the same session (watched 43 s, last_seen moved, started_at kept)', () => {
    assert.equal(Number(sA2.watched_sec), 43);
    assert.equal(Number(sA2.max_position_sec), 45);
    assert.equal(new Date(sA2.started_at).toISOString(), now.toISOString());
    assert.equal(new Date(sA2.last_seen_at).toISOString(), later.toISOString());
  });

  const readNow = new Date(later.getTime() + 60_000);
  const stats = await svc.getAssetAnalytics('assetR', '7d', pool, readNow);
  ok('asset analytics: numbers', () => {
    // sessionNAN has watched 60 s so it counts as a view → 3 views; it has no duration so it is
    // excluded from avg/retention.
    assert.equal(stats.summary.views, 3);
    assert.equal(stats.summary.uniqueViewers, 3);
    assert.equal(stats.summary.watchTimeSec, 43 + 98 + 60);
    assert.equal(stats.summary.avgWatchPercent, 72.5); // (0.45 + 1) / 2
    assert.equal(stats.summary.completionRate, 33.3); // 1 of 3 views
    assert.equal(stats.summary.errorCount, 0);
    assert.equal(stats.summary.bufferCount, 1);
    assert.equal(stats.summary.bufferRatio, Math.round((1.9 / 201) * 1000) / 10);
    // 0.6×72.5 + 0.3×33.3 + 0.1×100 = 43.5 + 9.99 + 10 = 63.49 → 63
    assert.equal(stats.summary.engagementScore, 63);
    assert.equal(stats.summary.peakHour, 10);
    assert.deepEqual(stats.retentionCurve, [100, 100, 100, 100, 50, 50, 50, 50, 50, 50]);
    assert.deepEqual(stats.devices, { desktop: 3 });
    assert.deepEqual(stats.qualityDistribution, { '720': 1, '1080': 1 });
    assert.deepEqual(stats.topReferrers, [{ referrer: 'example.com', views: 3 }]);
    assert.equal(stats.granularity, 'hour');
    assert.equal(stats.period, '7d');
  });
  ok('7d time series: hourly buckets, filled, all views in the 10:00Z bucket', () => {
    assert.ok(stats.timeSeries.length >= 168 && stats.timeSeries.length <= 170, String(stats.timeSeries.length));
    const hit = stats.timeSeries.filter((p) => p.views > 0);
    assert.deepEqual(hit, [{ date: '2026-09-04T10:00:00Z', views: 3, uniqueViewers: 3, watchTimeSec: 201 }]);
    assert.equal(stats.peakHours.length, 24);
    assert.equal(stats.peakHours.reduce((s, p) => s + p.views, 0), 3);
  });
  const stats30 = await svc.getAssetAnalytics('assetR', '30d', pool, readNow);
  ok('30d time series: daily buckets (31 points), same totals', () => {
    assert.equal(stats30.granularity, 'day');
    assert.equal(stats30.timeSeries.length, 31);
    assert.equal(stats30.summary.views, 3);
    assert.deepEqual(stats30.timeSeries.filter((p) => p.views > 0).map((p) => p.date), ['2026-09-04']);
  });
  const statsAll = await svc.getAssetAnalytics('assetR', 'all', pool, readNow);
  ok('all-time: same totals, series starts at the first session', () => {
    assert.equal(statsAll.summary.views, 3);
    assert.equal(statsAll.timeSeries[0].date, '2026-09-04');
  });
  const stats90 = await svc.getAssetAnalytics('assetD', '90d', pool, readNow);
  ok('a 2020 session is outside 90d but inside all', () => {
    assert.equal(stats90.summary.views, 0);
    assert.deepEqual(stats90.retentionCurve, []);
  });
  const statsDAll = await svc.getAssetAnalytics('assetD', 'all', pool, readNow);
  ok('all-time on the deleted asset counts the 2020 session', () => assert.equal(statsDAll.summary.views, 1));

  const over = await svc.getOverviewAnalytics('orgX', '7d', pool, readNow);
  ok('overview: org totals + top assets + top referrers exclude deleted, totalAssets excludes deleted', () => {
    assert.equal(over.summary.views, 3);
    assert.equal(over.summary.uniqueViewers, 3);
    assert.equal(over.summary.watchTimeSec, 201);
    assert.equal(over.summary.totalAssets, 2);
    assert.equal(over.summary.engagementScore, 63);
    assert.deepEqual(over.topAssets.map((a) => a.assetId), ['assetR']);
    assert.equal(over.topAssets[0].views, 3);
    assert.equal(over.topAssets[0].engagementScore, 63);
    assert.deepEqual(over.topReferrers, [{ referrer: 'example.com', views: 3 }]);
    // No views in the previous 7d window -> deltas present with null baselines
    assert.deepEqual(over.deltas, {
      views: null,
      uniqueViewers: null,
      watchTimeSec: null,
      avgWatchPercent: null,
      completionRate: null,
      engagementScore: null,
      bufferRatio: null,
      errorCount: null,
    });
    assert.equal(over.granularity, 'hour');
  });

  // Previous-period deltas (equal-length window [now-14d, now-7d) with same VIEW_COND) + daily CSV
  {
    const prevTime = new Date(readNow.getTime() - 10 * 86_400_000); // inside previous 7d window
    const tooOld = new Date(readNow.getTime() - 15 * 86_400_000); // before previous 7d window
    // 2 valid views in previous 7d: watched 50s (50%, not completed, 1 error) and 100s (100%, completed, 0 errors),
    // plus 1 unstarted session (watched 0, max_position 0 -> must NOT count as a view), plus 1 session outside the prior window.
    await pool.query(
      `INSERT INTO playback_sessions
        (id, asset_id, org_id, playback_id, viewer_id, device_type, referrer, started_at, last_seen_at,
         watched_sec, max_position_sec, duration_sec, error_count, buffer_count, buffer_ms, completed)
       VALUES
        ('prevSess00000001', 'assetR', 'orgX', 'pbReady', 'prevViewer000001', 'desktop', NULL, ?, ?, 50, 50, 100, 1, 0, 0, 0),
        ('prevSess00000002', 'assetR', 'orgX', 'pbReady', 'prevViewer000002', 'mobile', 'https://docs.hovod.dev/guide', ?, ?, 100, 100, 100, 0, 0, 0, 1),
        ('prevSessUnstart1', 'assetR', 'orgX', 'pbReady', 'prevViewer000003', 'desktop', NULL, ?, ?, 0, 0, 100, 0, 0, 0, 0),
        ('prevSessTooOld01', 'assetR', 'orgX', 'pbReady', 'prevViewer000004', 'desktop', NULL, ?, ?, 80, 80, 100, 0, 0, 0, 0)`,
      [prevTime, prevTime, prevTime, prevTime, prevTime, prevTime, tooOld, tooOld],
    );

    const overWithPrev = await svc.getOverviewAnalytics('orgX', '7d', pool, readNow);
    ok('overview 7d deltas compare against previous 7d with the same view definition', () => {
      // Current: views=3, uniqueViewers=3, watchTime=201, avgWatch=72.5, completion=33.3, engagement=63, bufferRatio=0.9, errorCount=0
      // Previous: views=2, uniqueViewers=2, watchTime=150, avgWatch=75.0, completion=50.0, engagement=65 (0.6*75+0.3*50+0.1*50), bufferRatio=0, errorCount=1
      assert.deepEqual(overWithPrev.deltas, {
        views: 50,
        uniqueViewers: 50,
        watchTimeSec: 34,
        avgWatchPercent: -2.5,
        completionRate: -16.7,
        engagementScore: -2,
        bufferRatio: 0.9,
        errorCount: -100,
      });
    });

    const over30 = await svc.getOverviewAnalytics('orgX', '30d', pool, readNow);
    ok('overview 30d topReferrers groups hosts and direct sessions across the org', () => {
      assert.deepEqual(over30.topReferrers, [
        { referrer: 'example.com', views: 3 },
        { referrer: '(direct)', views: 2 },
        { referrer: 'docs.hovod.dev', views: 1 },
      ]);
    });

    const daily7 = await svc.getOverviewDailySeries('orgX', '7d', pool, readNow);
    const csv7 = svc.formatDailySeriesCsv(daily7);
    ok('daily series export for 7d produces UTC YYYY-MM-DD rows and RFC 4180 CRLF CSV', () => {
      assert.ok(daily7.length >= 7 && daily7.length <= 8, String(daily7.length));
      assert.ok(daily7.every((p) => /^\d{4}-\d{2}-\d{2}$/.test(p.date)));
      const nonZero = daily7.filter((p) => p.views > 0);
      assert.deepEqual(nonZero, [{ date: '2026-09-04', views: 3, uniqueViewers: 3, watchTimeSec: 201 }]);
      assert.ok(csv7.endsWith('\r\n'), 'CSV must end with CRLF');
      assert.equal(csv7.replace(/\r\n/g, '').includes('\n'), false, 'CSV must use CRLF throughout');
      const lines = csv7.slice(0, -2).split('\r\n');
      assert.equal(lines[0], 'date,views,unique_viewers,watch_time_sec');
      assert.equal(lines.length, daily7.length + 1);
      assert.ok(lines.includes('2026-09-04,3,3,201'));
    });

    await pool.query("DELETE FROM playback_sessions WHERE id IN ('prevSess00000001', 'prevSess00000002', 'prevSessUnstart1', 'prevSessTooOld01')");
  }

  const overAll = await svc.getOverviewAnalytics('orgX', 'all', pool, readNow);
  ok('overview all-time: deleted asset sessions count in totals, long history (> 1098d) preserves old and current views', () => {
    assert.equal(overAll.summary.views, 4);
    assert.equal(overAll.deltas, null);
    assert.deepEqual(overAll.topAssets.map((a) => a.assetId), ['assetR']);
    assert.equal(overAll.granularity, 'day');
    // oldSession0001 is on 2020-01-01 (> 1,098 days before 2026-09-04): neither row may be truncated.
    assert.deepEqual(
      overAll.timeSeries.map((p) => [p.date, p.views]),
      [['2020-01-01', 1], ['2026-09-04', 3]],
    );
    assert.equal(overAll.timeSeries.reduce((s, p) => s + p.views, 0), overAll.summary.views);
  });
  const dailyAll = await svc.getOverviewDailySeries('orgX', 'all', pool, readNow);
  ok('all-time daily export preserves both > 1098-day-old and current UTC days', () => {
    assert.deepEqual(
      dailyAll.map((p) => [p.date, p.views]),
      [['2020-01-01', 1], ['2026-09-04', 3]],
    );
    assert.equal(dailyAll[dailyAll.length - 1]?.date, '2026-09-04');
  });

  // Dated UTC peak-hour buckets across a DST boundary (Oct 24 CEST vs Oct 26 CET in Europe/Paris)
  {
    const dstNow = new Date(Date.UTC(2026, 11, 13, 12, 0, 0));
    const oct24 = new Date(Date.UTC(2026, 9, 24, 12, 15, 0));
    const oct26 = new Date(Date.UTC(2026, 9, 26, 12, 45, 0));
    await pool.query(
      `INSERT INTO playback_sessions
        (id, asset_id, org_id, playback_id, viewer_id, device_type, referrer, started_at, last_seen_at, watched_sec, max_position_sec)
       VALUES
        ('dstSessOct240001', 'assetR', 'orgX', 'pbReady', 'dstViewer000001', 'desktop', NULL, ?, ?, 30, 30),
        ('dstSessOct260001', 'assetR', 'orgX', 'pbReady', 'dstViewer000002', 'desktop', NULL, ?, ?, 30, 30)`,
      [oct24, oct24, oct26, oct26],
    );
    const dstOverview = await svc.getOverviewAnalytics('orgX', '90d', pool, dstNow);
    const dstAsset = await svc.getAssetAnalytics('assetR', '90d', pool, dstNow);
    ok('overview and asset analytics return separate dated UTC peakHourBuckets across DST transitions', () => {
      const expected = [
        { bucket: '2026-10-24T12:00:00Z', views: 1 },
        { bucket: '2026-10-26T12:00:00Z', views: 1 },
      ];
      assert.deepEqual(dstOverview.peakHourBuckets, expected);
      assert.deepEqual(dstAsset.peakHourBuckets, expected);
      assert.equal(dstOverview.peakHours[12].views, 2);
      assert.equal(dstAsset.peakHours[12].views, 2);
      assert.equal(dstOverview.summary.peakHour, 12);
    });
    await pool.query("DELETE FROM playback_sessions WHERE id IN ('dstSessOct240001', 'dstSessOct260001')");
  }

  // Six referrer sources: topReferrers caps at 5 while summary.views includes the 6th source
  {
    const refNow = new Date(Date.UTC(2026, 10, 10, 12, 0, 0));
    const refRows: Array<[string, string]> = [
      ['refSess000000001', 'https://one.example/a'],
      ['refSess000000002', 'https://one.example/b'],
      ['refSess000000003', 'https://one.example/c'],
      ['refSess000000004', 'https://one.example/d'],
      ['refSess000000005', 'https://one.example/e'],
      ['refSess000000006', 'https://one.example/f'],
      ['refSess000000007', 'https://two.example/a'],
      ['refSess000000008', 'https://three.example/a'],
      ['refSess000000009', 'https://four.example/a'],
      ['refSess000000010', 'https://five.example/a'],
      ['refSess000000011', 'https://six.example/a'],
      ['refSess000000012', 'https://two.example/b'],
    ];
    for (const [id, ref] of refRows) {
      await pool.query(
        `INSERT INTO playback_sessions
          (id, asset_id, org_id, playback_id, viewer_id, device_type, referrer, started_at, last_seen_at, watched_sec, max_position_sec)
         VALUES (?, 'assetR', 'orgX', 'pbReady', ?, 'desktop', ?, ?, ?, 20, 20)`,
        [id, id, ref, refNow, refNow],
      );
    }
    const refOver = await svc.getOverviewAnalytics('orgX', '7d', pool, refNow);
    ok('topReferrers returns top 5 while summary.views reflects all 6 sources', () => {
      assert.equal(refOver.summary.views, 12);
      assert.equal(refOver.topReferrers.length, 5);
      assert.equal(refOver.topReferrers[0].referrer, 'one.example');
      assert.equal(refOver.topReferrers[0].views, 6);
      assert.equal(refOver.topReferrers.reduce((s, r) => s + r.views, 0), 11);
    });
    await pool.query("DELETE FROM playback_sessions WHERE id LIKE 'refSess%'");
  }
  const overOther = await svc.getOverviewAnalytics('orgOther', 'all', pool, readNow);
  ok('overview is org-scoped', () => assert.equal(overOther.summary.views, 0));

  // Cache: a playback that becomes ready is picked up after the TTL
  const miss = await svc.resolvePlayback('pbPending', pool, readNow.getTime());
  await pool.query("UPDATE assets SET status = 'ready' WHERE id = 'assetP'");
  const stillMiss = await svc.resolvePlayback('pbPending', pool, readNow.getTime() + 1000);
  const hit = await svc.resolvePlayback('pbPending', pool, readNow.getTime() + 61_000);
  ok('playback cache: 60 s TTL for misses too', () => {
    assert.equal(miss, null);
    assert.equal(stillMiss, null);
    assert.deepEqual(hit, { assetId: 'assetP', orgId: 'orgX' });
  });

  // Cascade delete
  await pool.query("DELETE FROM assets WHERE id = 'assetD'");
  const [[cnt]] = await pool.query<mysql.RowDataPacket[]>("SELECT COUNT(*) AS c FROM playback_sessions WHERE asset_id = 'assetD'");
  ok('sessions cascade with the asset', () => assert.equal(Number(cnt.c), 0));

  // Retention cleanup (same DELETE loop as the worker)
  await pool.query("INSERT INTO playback_sessions (id, asset_id, org_id, playback_id, started_at, last_seen_at) VALUES ('ancientSession01', 'assetR', 'orgX', 'pbReady', '2019-01-01 00:00:00', '2019-01-01 00:00:00')");
  const cutoff = new Date(readNow.getTime() - 400 * 86_400_000);
  const [del] = await pool.query<mysql.ResultSetHeader>('DELETE FROM playback_sessions WHERE started_at < ? LIMIT ?', [cutoff, 10_000]);
  const [[left]] = await pool.query<mysql.RowDataPacket[]>('SELECT COUNT(*) AS c FROM playback_sessions');
  ok('retention delete removes only sessions older than 400 days', () => {
    assert.equal(del.affectedRows, 1);
    assert.equal(Number(left.c), 3);
  });

  // UTC pinning: the session started_at written via a JS Date reads back identical
  const [[tz]] = await pool.query<mysql.RowDataPacket[]>('SELECT @@session.time_zone AS tz');
  ok("pool session time_zone is '+00:00'", () => assert.equal(tz.tz, '+00:00'));

  // HTTP route checks for overview (deltas + topReferrers) and CSV export
  const { default: Fastify } = await import('fastify');
  const { analyticsRoutes } = await import('../src/routes/analytics.js');
  const { pool: defaultPool } = await import('../src/db.js');
  const app = Fastify();
  app.addHook('preHandler', async (request) => {
    request.orgId = 'orgX';
  });
  await app.register(analyticsRoutes);

  const overviewRes = await app.inject({ method: 'GET', url: '/v1/analytics/overview?period=all' });
  ok('GET /v1/analytics/overview returns deltas and topReferrers', () => {
    assert.equal(overviewRes.statusCode, 200);
    const body = overviewRes.json() as { data: { summary: { views: number }; deltas: unknown; topReferrers: Array<{ referrer: string; views: number }> } };
    assert.equal(body.data.summary.views, 3);
    assert.equal(body.data.deltas, null);
    assert.deepEqual(body.data.topReferrers, [{ referrer: 'example.com', views: 3 }]);
  });

  const csvRes = await app.inject({ method: 'GET', url: '/v1/analytics/overview/export?period=all' });
  ok('GET /v1/analytics/overview/export returns RFC 4180 CRLF text/csv daily series', () => {
    assert.equal(csvRes.statusCode, 200);
    assert.match(String(csvRes.headers['content-type']), /^text\/csv/);
    assert.match(String(csvRes.headers['content-disposition']), /hovod-analytics-all\.csv/);
    assert.equal(String(csvRes.headers['cache-control']), 'no-store');
    assert.ok(csvRes.body.endsWith('\r\n'), 'HTTP CSV must end with CRLF');
    assert.equal(csvRes.body.replace(/\r\n/g, '').includes('\n'), false, 'HTTP CSV must use CRLF throughout');
    const lines = csvRes.body.slice(0, -2).split('\r\n');
    assert.equal(lines[0], 'date,views,unique_viewers,watch_time_sec');
    assert.ok(lines.includes('2026-09-04,3,3,201'));
  });

  await app.close();
  await defaultPool.end();
  await pool.end();
}

console.log('\n[C] asset list pagination, counts and views');
{
  const { checkAssetList } = await import('./asset-list-checks.mjs');
  const { db, pool } = createDb(dbUrl('hovod_wpa_ingest'));
  try {
    await checkAssetList(db);
    console.log('  ok   all six sorts, filters and analytics');
  } finally {
    await pool.end();
  }
}

const cleanup = await mysql.createConnection(rootUrl);
for (const db of ['hovod_wpa_legacy', 'hovod_wpa_ingest']) await cleanup.query(`DROP DATABASE IF EXISTS \`${db}\``);
await cleanup.end();

console.log(`\n${passed} checks passed${process.exitCode ? ', some FAILED' : ''}`);
