#!/usr/bin/env tsx
/**
 * Logo reconcile: deletes only logo objects that belong to a settings row of this
 * database, that no settings row references and that are older than the minimum
 * age, reading the ids and references after listing.
 * Runs against a fake storage listing and fake settings; nothing is contacted.
 *
 *   npx tsx apps/api/scripts/test-logo-reconcile.mts
 */
import assert from 'node:assert/strict';
import { logoOwnerId, reconcileLogoObjects, type StoredObject } from '../src/services/logo-reconcile.js';

let passed = 0;
const ok = (label: string) => { passed += 1; console.log(`  ✓ ${label}`); };

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 13, 12);
const at = (ageMs: number) => new Date(NOW - ageMs);

interface World {
  objects: Map<string, Date | undefined>;
  references: Set<string>;
  /** Settings ids of this database; every id of the listing when omitted. */
  known?: Set<string>;
  deleted: string[];
  /** Called once a page has been handed over, before the reconcile reads references. */
  afterList?: (page: StoredObject[]) => void;
  pageSize: number;
}

function deps(world: World) {
  return {
    prefix: 'settings/',
    knownSettingsIds: async (ids: string[]) => {
      const known = world.known ?? new Set([...world.objects.keys()].map((k) => logoOwnerId(k, 'settings/')));
      return new Set(ids.filter((id) => known.has(id)));
    },
    async *listPages() {
      const all = [...world.objects].map(([key, lastModified]) => ({ key, lastModified }));
      for (let i = 0; i < all.length; i += world.pageSize) {
        const page = all.slice(i, i + world.pageSize);
        world.afterList?.(page);
        yield page;
      }
    },
    referenced: async (keys: string[]) => new Set(keys.filter((k) => world.references.has(k))),
    deleteKeys: async (keys: string[]) => {
      // A deletion must never hit a key referenced at the moment it runs
      for (const k of keys) assert.ok(!world.references.has(k), `deleted a referenced logo: ${k}`);
      for (const k of keys) { world.objects.delete(k); world.deleted.push(k); }
      return keys.length;
    },
    now: () => NOW,
    minAgeMs: DAY,
  };
}

/* ── The four cases in one listing ─────────────────────────── */
{
  const world: World = {
    objects: new Map([
      ['settings/a/logo-referenced.png', at(30 * DAY)],
      ['settings/a/logo-young.png', at(2 * HOUR)],
      ['settings/a/logo-old.png', at(2 * DAY)],
      ['settings/b/logo-late.jpg', at(3 * DAY)],
      ['settings/c/logo-no-date.png', undefined],
      ['settings/d/logo.png', at(DAY)], // exactly the minimum age: old enough
    ]),
    references: new Set(['settings/a/logo-referenced.png']),
    deleted: [],
    pageSize: 1000,
  };
  // A settings write that commits between the listing and the deletion
  world.afterList = () => { world.references.add('settings/b/logo-late.jpg'); };

  const summary = await reconcileLogoObjects(deps(world));
  assert.deepEqual(world.deleted.sort(), ['settings/a/logo-old.png', 'settings/d/logo.png']);
  assert.deepEqual(summary, { listed: 6, deleted: 2 });
  ok('referenced → kept');
  ok('unreferenced but younger than a day → kept');
  ok('unreferenced and older than a day → deleted');
  ok('a reference written between listing and deletion → kept');
  ok('no timestamp → kept');
}

/* ── References are re-read for every page ─────────────────── */
{
  const keys = Array.from({ length: 5 }, (_, i) => `settings/p/logo-${i}.png`);
  const world: World = {
    objects: new Map(keys.map((k) => [k, at(10 * DAY)])),
    references: new Set(),
    deleted: [],
    pageSize: 2,
  };
  let pages = 0;
  world.afterList = (page) => {
    pages += 1;
    // While page 1 is being processed, a row starts pointing at an object of page 3
    if (pages === 1) world.references.add(keys[4]!);
    // Page 2 gets a reference to its own first key only once it is listed
    if (pages === 2) world.references.add(page[0]!.key);
  };
  const summary = await reconcileLogoObjects(deps(world));
  assert.equal(pages, 3);
  assert.deepEqual(world.deleted.sort(), [keys[0], keys[1], keys[3]].sort());
  assert.deepEqual(summary, { listed: 5, deleted: 3 });
  ok('paginated listing: references read again before each page is deleted');
}

/* ── Nothing old enough: references are not even read ─────── */
{
  let reads = 0;
  const world: World = {
    objects: new Map([['settings/y/logo-new.webp', at(HOUR)]]),
    references: new Set(),
    deleted: [],
    pageSize: 1000,
  };
  const d = deps(world);
  const summary = await reconcileLogoObjects({ ...d, referenced: async (k) => { reads += 1; return d.referenced(k); } });
  assert.deepEqual(summary, { listed: 1, deleted: 0 });
  assert.equal(reads, 0);
  ok('only young objects → nothing read, nothing deleted');
}

/* ── A failing reference read deletes nothing ──────────────── */
{
  const world: World = {
    objects: new Map([['settings/z/logo-old.png', at(5 * DAY)]]),
    references: new Set(),
    deleted: [],
    pageSize: 1000,
  };
  await assert.rejects(reconcileLogoObjects({ ...deps(world), referenced: async () => { throw new Error('database unreachable'); } }));
  assert.deepEqual(world.deleted, []);
  ok('database unreachable → the pass stops, nothing deleted');
}

/* ── Another installation sharing the bucket ──────────────── */
{
  const world: World = {
    objects: new Map([
      ['settings/ours/logo-old.png', at(5 * DAY)],
      ['settings/ours/logo-live.png', at(5 * DAY)],
      // Another installation's settings rows: unknown ids here, live over there
      ['settings/theirs1/logo-live.png', at(40 * DAY)],
      ['settings/theirs2/logo-abc.webp', at(3 * DAY)],
      // Shapes that are not a logo key of any settings row
      ['settings/stray.png', at(9 * DAY)],
      ['settings/ours/nested/logo.png', at(9 * DAY)],
      ['settings//logo.png', at(9 * DAY)],
    ]),
    references: new Set(['settings/ours/logo-live.png']),
    known: new Set(['ours']),
    deleted: [],
    pageSize: 1000,
  };
  const asked: string[][] = [];
  const d = deps(world);
  const summary = await reconcileLogoObjects({ ...d, knownSettingsIds: async (ids) => { asked.push([...ids]); return d.knownSettingsIds(ids); } });
  assert.deepEqual(world.deleted, ['settings/ours/logo-old.png']);
  assert.deepEqual(summary, { listed: 7, deleted: 1 });
  assert.deepEqual(asked.map((ids) => ids.sort()), [['ours', 'theirs1', 'theirs2']]);
  ok("another installation's logos (settings ids unknown here) → kept");
  ok('keys that are not settings/<id>/<file> → kept');
}

/* ── Only foreign objects: references are not read ─────────── */
{
  let reads = 0;
  const world: World = {
    objects: new Map([['settings/theirs/logo-old.png', at(5 * DAY)]]),
    references: new Set(),
    known: new Set(['ours']),
    deleted: [],
    pageSize: 1000,
  };
  const d = deps(world);
  const summary = await reconcileLogoObjects({ ...d, referenced: async (k) => { reads += 1; return d.referenced(k); } });
  assert.deepEqual(summary, { listed: 1, deleted: 0 });
  assert.equal(reads, 0);
  ok('a page with no object of this installation → nothing deleted');
}

/* ── A failing settings-id read deletes nothing ────────────── */
{
  const world: World = {
    objects: new Map([['settings/ours/logo-old.png', at(5 * DAY)]]),
    references: new Set(),
    deleted: [],
    pageSize: 1000,
  };
  await assert.rejects(reconcileLogoObjects({ ...deps(world), knownSettingsIds: async () => { throw new Error('database unreachable'); } }));
  assert.deepEqual(world.deleted, []);
  ok('settings ids unreadable → the pass stops, nothing deleted');
}

/* ── Key parsing ───────────────────────────────────────────── */
{
  assert.equal(logoOwnerId('settings/abc123/logo-x1.png', 'settings/'), 'abc123');
  assert.equal(logoOwnerId('settings/abc123/logo.png', 'settings/'), 'abc123');
  for (const key of ['settings/abc123/', 'settings/abc123', 'settings/a/b/c.png', 'settings//x.png', 'playback/abc/x.png']) {
    assert.equal(logoOwnerId(key, 'settings/'), null, key);
  }
  ok('logo keys parsed as settings/<id>/<file>, anything else ignored');
}

console.log(`\n${passed} checks passed`);
