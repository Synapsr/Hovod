import assert from 'node:assert/strict';
import test from 'node:test';
import { canAssignRole, canEditMember } from './permissions.js';

test('only owners can grant admin access, including on invitation replacement', () => {
  assert.equal(canAssignRole('owner', 'admin'), true);
  assert.equal(canAssignRole('admin', 'admin'), false);
  assert.equal(canAssignRole('admin', 'member'), true);
  assert.equal(canAssignRole('member', 'member'), false);
});

test('member controls exclude self, owners and read-only callers', () => {
  for (const actor of ['owner', 'admin']) {
    assert.equal(canEditMember(actor, 'owner', false), false);
    assert.equal(canEditMember(actor, actor, true), false);
    assert.equal(canEditMember(actor, 'member', false), true);
    assert.equal(canEditMember(actor, 'admin', false), true);
  }
  assert.equal(canEditMember('member', 'member', false), false);
});
