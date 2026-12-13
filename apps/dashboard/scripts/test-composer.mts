/**
 * Comment composer: a stored comment clears only the draft that was sent.
 * Run: npm test -w @hovod/dashboard
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { composerReducer, initialComposer, type ComposerAction, type ComposerState } from '../src/components/watch/composer-state.ts';

const run = (actions: ComposerAction[], from: ComposerState = initialComposer) => actions.reduce(composerReducer, from);

test('typing keeps the moment the viewer started at', () => {
  const s = run([
    { type: 'edit', value: 'N', now: 12 },
    { type: 'edit', value: 'Nice', now: 15 },
  ]);
  assert.equal(s.body, 'Nice');
  assert.equal(s.frozenAt, 12);
  assert.equal(run([{ type: 'edit', value: '', now: 20 }], s).frozenAt, null);
});

test('a stored comment clears the draft that was sent', () => {
  const typed = run([{ type: 'edit', value: 'First', now: 8 }, { type: 'toggleTime', now: 9 }]);
  const cleared = composerReducer(typed, { type: 'sent', revision: typed.revision });
  assert.equal(cleared.body, '');
  assert.equal(cleared.attachTime, true);
  assert.equal(cleared.frozenAt, null);
});

test('a draft written while the first one was sending survives its reply', () => {
  const sending = run([{ type: 'edit', value: 'First', now: 8 }]);
  const sentRevision = sending.revision;
  // The viewer replaces the text and its time while the request is out.
  const edited = run([
    { type: 'edit', value: '', now: 30 },
    { type: 'edit', value: 'Second thought', now: 31 },
    { type: 'toggleTime', now: 31 },
  ], sending);
  const after = composerReducer(edited, { type: 'sent', revision: sentRevision });
  assert.equal(after, edited);
  assert.equal(after.body, 'Second thought');
  assert.equal(after.attachTime, false);
});

test('changing only the time chip during the send also keeps the draft', () => {
  const sending = run([{ type: 'edit', value: 'Hello', now: 5 }]);
  const edited = composerReducer(sending, { type: 'toggleTime', now: 6 });
  assert.equal(composerReducer(edited, { type: 'sent', revision: sending.revision }).body, 'Hello');
});

test('a failed send keeps the draft for a retry, which then clears it', () => {
  const draft = run([{ type: 'edit', value: 'Retry me', now: 3 }]);
  // Failure: no `sent` action, the draft is untouched.
  const retried = composerReducer(draft, { type: 'sent', revision: draft.revision });
  assert.equal(retried.body, '');
});
