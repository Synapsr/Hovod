#!/usr/bin/env tsx
/**
 * Logo reconcile: deletes only logo objects that no settings row references and
 * that are older than the minimum age, reading the references after listing.
 * Runs against a fake storage listing and fake settings; nothing is contacted.
 *
 *   npx tsx apps/api/scripts/test-logo-reconcile.mts
 */
import assert from 'node:assert/strict';
import { reconcileLogoObjects, type StoredObject } from '../src/services/logo-reconcile.js';

let passed = 0;
const ok = (label: string) => { passed += 1; console.log(`  ✓ ${label}`); };

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 13, 12);
const at = (ageMs: number) => new Date(NOW - ageMs);

interface World {
  objects: Map<string, Date | undefined>;
  references: Set<string>;
  deleted: string[];
  /** Called once a page has been handed over, before the reconcile reads references. */
  afterList?: (page: StoredObject[]) => void;
  pageSize: number;
}

function deps(world: World) {
  return {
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

console.log(`\n${passed} checks passed`);
