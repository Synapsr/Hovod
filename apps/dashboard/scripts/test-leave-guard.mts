#!/usr/bin/env tsx
/** Run with: npx tsx --test apps/dashboard/scripts/test-leave-guard.mts */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createMemoryRouter, type BlockerFunction } from 'react-router-dom';
import { LEAVE_WITHOUT_ASKING, leaveNeedsConfirm } from '../src/components/video-detail/leave.js';

/**
 * The page's leave guard is a router blocker built on `leaveNeedsConfirm`, so
 * the router holds a navigation before it changes the page. Back/Forward,
 * links and `navigate()` all go through the same check.
 */
function setup(entries: string[], dirty = true, initialIndex = entries.length - 1) {
  const router = createMemoryRouter(
    [{ path: '/videos', element: null }, { path: '/videos/:id', element: null }],
    { initialEntries: entries, initialIndex },
  );
  const state = { dirty };
  const block: BlockerFunction = ({ currentLocation, nextLocation }) =>
    leaveNeedsConfirm(state.dirty, currentLocation, nextLocation);
  const blocker = () => router.getBlocker('leave', block);
  blocker();
  const where = () => `${router.state.location.pathname}${router.state.location.search}`;
  const settle = () => new Promise((r) => setTimeout(r, 10));
  return { router, state, blocker, where, settle };
}

test('Back with unsaved edits is held until the user agrees, then goes back once', async () => {
  const { router, blocker, where, settle } = setup(['/videos', '/videos/abc']);
  await router.navigate(-1);
  await settle();
  assert.equal(where(), '/videos/abc', 'the page (and its editors) is still there');
  assert.equal(blocker().state, 'blocked', 'the confirmation is asked');

  blocker().proceed?.();
  await settle();
  assert.equal(where(), '/videos');
  assert.equal(blocker().state, 'unblocked');
  // Exactly one step: Forward leads back to the video, nothing was replayed twice.
  router.deleteBlocker('leave');
  await router.navigate(1);
  await settle();
  assert.equal(where(), '/videos/abc');
});

test('Forward, a tab change through the address and a link are held too; "Keep editing" stays', async () => {
  const { router, blocker, where, settle } = setup(['/videos/abc?tab=captions', '/videos/abc', '/videos'], true, 0);
  await router.navigate(1);
  await settle();
  assert.equal(where(), '/videos/abc?tab=captions', 'Forward to another tab of the same video');
  assert.equal(blocker().state, 'blocked');
  blocker().reset?.();
  await settle();
  assert.equal(where(), '/videos/abc?tab=captions', 'cancelled: nothing moved');

  await router.navigate('/videos');
  assert.equal(blocker().state, 'blocked', 'a link or navigate() is held the same way');
  blocker().reset?.();
  assert.equal(where(), '/videos/abc?tab=captions');
});

test('nothing is held without unsaved edits, within the same address, or when leaving on purpose', async () => {
  const clean = setup(['/videos', '/videos/abc'], false);
  await clean.router.navigate(-1);
  await clean.settle();
  assert.equal(clean.where(), '/videos');

  const dirty = setup(['/videos', '/videos/abc']);
  await dirty.router.navigate('/videos/abc#comments');
  assert.equal(dirty.blocker().state, 'unblocked', 'same page');
  await dirty.router.navigate('/videos', { state: LEAVE_WITHOUT_ASKING });
  assert.equal(dirty.blocker().state, 'unblocked');
  assert.equal(dirty.where(), '/videos', 'after a delete, leaving is not asked');
});
