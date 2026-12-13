/**
 * Reaction clicks: shown at once, written one at a time, never left wrong.
 * Run: npm test -w @hovod/dashboard
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { ReactionSync, type ReactionKey, type ReactionState } from '../src/components/watch/reaction-sync.ts';

/** A fake server: keeps the real state, answers each write when told to. */
function fakeServer(initial: ReactionState = { counts: {}, userReactions: [] }) {
  const state = { counts: { ...initial.counts }, mine: new Set(initial.userReactions) };
  const calls: Array<{ emoji: ReactionKey; active: boolean }> = [];
  const pending: Array<{ resolve: () => void; reject: (e: Error) => void }> = [];
  let inFlight = 0;
  let maxInFlight = 0;

  const send = (emoji: ReactionKey, active: boolean) => {
    calls.push({ emoji, active });
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    return new Promise<ReactionState>((resolve, reject) => {
      pending.push({
        resolve: () => {
          inFlight--;
          const had = state.mine.has(emoji);
          if (active && !had) { state.mine.add(emoji); state.counts[emoji] = (state.counts[emoji] ?? 0) + 1; }
          if (!active && had) { state.mine.delete(emoji); state.counts[emoji] = (state.counts[emoji] ?? 0) - 1; }
          resolve({ counts: { ...state.counts }, userReactions: [...state.mine] });
        },
        reject: (e) => { inFlight--; reject(e); },
      });
    });
  };
  return {
    send,
    calls,
    get maxInFlight() { return maxInFlight; },
    /** Answer the oldest waiting write. */
    async answer() {
      const next = pending.shift();
      assert.ok(next, 'a write is waiting');
      next.resolve();
      await tick();
    },
    async fail() {
      const next = pending.shift();
      assert.ok(next, 'a write is waiting');
      next.reject(new Error('503'));
      await tick();
    },
    get waiting() { return pending.length; },
    truth(): ReactionState { return { counts: { ...state.counts }, userReactions: [...state.mine] }; },
  };
}

async function tick(ms = 0) {
  await new Promise((r) => setTimeout(r, ms));
}

/** Debounce of 0: the writes start on the next tick. */
function makeSync(server: ReturnType<typeof fakeServer>, extra: { failed?: ReactionKey[] } = {}) {
  return new ReactionSync({
    send: server.send,
    debounceMs: 0,
    onFailed: (emoji) => extra.failed?.push(emoji),
  });
}

test('a click shows at once and is confirmed by the server', async () => {
  const server = fakeServer({ counts: { heart: 4 }, userReactions: [] });
  const sync = makeSync(server);
  sync.receive(server.truth());

  sync.toggle('heart');
  assert.deepEqual(sync.view(), { counts: { heart: 5 }, userReactions: ['heart'] });
  await tick();
  assert.deepEqual(server.calls, [{ emoji: 'heart', active: true }]);
  await server.answer();
  assert.deepEqual(sync.view(), { counts: { heart: 5 }, userReactions: ['heart'] });
  assert.equal(sync.busy, false);
});

test('a double click within the debounce sends nothing', async () => {
  const server = fakeServer();
  const sync = new ReactionSync({ send: server.send, debounceMs: 20 });
  sync.receive(server.truth());
  sync.toggle('heart');
  sync.toggle('heart');
  assert.deepEqual(sync.view().userReactions, []);
  await tick(40);
  assert.deepEqual(server.calls, []);
  assert.equal(sync.busy, false);
});

test('clicks during a slow write end on the last choice, one write at a time', async () => {
  const server = fakeServer();
  const sync = makeSync(server);
  sync.receive(server.truth());

  sync.toggle('heart'); // on
  await tick();
  sync.toggle('heart'); // off, while the first write is out
  sync.toggle('fire'); // another emoji, same queue
  assert.deepEqual(sync.view(), { counts: { fire: 1 }, userReactions: ['fire'] });

  await server.answer(); // heart on lands: the view must keep showing it off
  assert.deepEqual(sync.view().userReactions, ['fire']);
  assert.equal(sync.view().counts.heart, 0);
  await server.answer();
  await server.answer();
  assert.equal(server.waiting, 0);

  assert.equal(server.maxInFlight, 1, 'writes never overlap');
  assert.deepEqual(server.calls, [
    { emoji: 'heart', active: true },
    { emoji: 'heart', active: false },
    { emoji: 'fire', active: true },
  ]);
  assert.deepEqual(sync.view(), server.truth());
  assert.deepEqual(sync.view().userReactions, ['fire']);
});

test('a failed first click with nothing loaded falls back to no reaction', async () => {
  const server = fakeServer();
  const failed: ReactionKey[] = [];
  const sync = makeSync(server, { failed });

  sync.toggle('clap');
  assert.deepEqual(sync.view(), { counts: { clap: 1 }, userReactions: ['clap'] });
  await tick();
  await server.fail();
  assert.deepEqual(sync.view(), { counts: {}, userReactions: [] });
  assert.deepEqual(failed, ['clap']);
  assert.equal(sync.busy, false);
});

test('a failure keeps the confirmed state and the other pending clicks', async () => {
  const server = fakeServer({ counts: { heart: 2, fire: 1 }, userReactions: ['heart'] });
  const sync = makeSync(server);
  sync.receive(server.truth());

  sync.toggle('heart'); // off
  sync.toggle('fire'); // on
  await tick();
  await server.fail(); // heart off fails: heart stays selected
  assert.deepEqual(sync.view().userReactions.sort(), ['fire', 'heart']);
  await server.answer();
  assert.deepEqual(sync.view(), server.truth());
  assert.deepEqual(sync.view().counts, { heart: 2, fire: 2 });
});

test('a refresh received while writes are pending is ignored', async () => {
  const server = fakeServer();
  const sync = makeSync(server);
  sync.receive(server.truth());
  sync.toggle('heart');
  await tick();
  sync.receive({ counts: {}, userReactions: [] }); // stale refresh
  assert.deepEqual(sync.view().userReactions, ['heart']);
  await server.answer();
  sync.receive({ counts: { heart: 3 }, userReactions: ['heart'] }); // idle: accepted
  assert.equal(sync.view().counts.heart, 3);
});

test('after dispose nothing is sent', async () => {
  const server = fakeServer();
  const sync = new ReactionSync({ send: server.send, debounceMs: 10 });
  sync.toggle('heart');
  sync.dispose();
  await tick(20);
  assert.deepEqual(server.calls, []);
});
