import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AbortMultipartUploadCommand, DeleteObjectsCommand, ListMultipartUploadsCommand, ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import { abortSourceUploads, deleteObjects } from '../dist/services/delete-objects.js';

test('retries only failed keys and keeps paging after a permanent failure', async () => {
  const batches = [];
  const pages = [];
  const client = {
    async send(command) {
      const { Prefix, ContinuationToken, Delete } = command.input;
      if (command instanceof ListObjectsV2Command) {
        pages.push([Prefix, ContinuationToken]);
        if (Prefix === 'sources/') return {};
        if (ContinuationToken) return { Contents: [{ Key: 'playback/d' }] };
        return {
          Contents: ['a', 'b', 'c'].map(name => ({ Key: 'playback/' + name })),
          IsTruncated: true, NextContinuationToken: 'next',
        };
      }
      assert.ok(command instanceof DeleteObjectsCommand);
      batches.push(Delete.Objects.map(o => o.Key));
      if (batches.length === 1) return { Errors: [{ Key: 'playback/b' }, { Key: 'playback/c' }] };
      if (batches.length <= 3) return { Errors: [{ Key: 'playback/c', Code: 'AccessDenied', Message: 'Denied' }] };
      return {};
    },
  };
  assert.deepEqual(await deleteObjects(client, 'bucket', ['playback/', 'sources/']), [
    { key: 'playback/c', code: 'AccessDenied', message: 'Denied' },
  ]);
  assert.deepEqual(batches, [
    ['playback/a', 'playback/b', 'playback/c'], ['playback/b', 'playback/c'], ['playback/c'], ['playback/d'],
  ]);
  assert.deepEqual(pages, [['playback/', undefined], ['playback/', 'next'], ['sources/', undefined]]);
});

test('a successful retry leaves no failures', async () => {
  let attempts = 0;
  const client = {
    async send(command) {
      if (command instanceof ListObjectsV2Command) return { Contents: [{ Key: 'sources/input' }] };
      return ++attempts === 1 ? { Errors: [{ Key: 'sources/input' }] } : {};
    },
  };
  assert.deepEqual(await deleteObjects(client, 'bucket', ['sources/']), []);
  assert.equal(attempts, 2);
});

test('incomplete pages and unidentifiable errors cannot report success or delete unrelated keys', async () => {
  for (const responses of [
    [{ IsTruncated: true }],
    [{ Contents: [{ Key: 'other/file' }] }],
    [{ Contents: [{ Key: 'sources/input' }] }, { Errors: [{ Code: 'Denied' }] }],
    [{ Contents: [{ Key: 'sources/input' }] }, { Errors: [{ Key: 'other/file' }] }],
  ]) {
    const client = { async send() { return responses.shift() ?? {}; } };
    await assert.rejects(deleteObjects(client, 'bucket', ['sources/']), /storage/);
  }
});

test('aborts only exact source uploads across pages and tolerates an already closed upload', async () => {
  const key = 'sources/id/input.mp4';
  const aborted = [];
  const client = {
    async send(command) {
      if (command instanceof ListMultipartUploadsCommand) {
        assert.equal(command.input.Prefix, key);
        if (!command.input.KeyMarker) return {
          Uploads: [{ Key: key, UploadId: 'one' }], IsTruncated: true,
          NextKeyMarker: key, NextUploadIdMarker: 'one',
        };
        assert.equal(command.input.KeyMarker, key);
        assert.equal(command.input.UploadIdMarker, 'one');
        return { Uploads: [{ Key: key, UploadId: 'two' }, { Key: key + '.bak', UploadId: 'other' }] };
      }
      assert.ok(command instanceof AbortMultipartUploadCommand);
      aborted.push(command.input.UploadId);
      if (command.input.UploadId === 'one') throw Object.assign(new Error(), { name: 'NoSuchUpload' });
      return {};
    },
  };
  await abortSourceUploads(client, 'bucket', key, assert.fail);
  assert.deepEqual(aborted, ['one', 'two']);
});

test('abort failures are propagated', async () => {
  const client = {
    async send(command) {
      if (command instanceof ListMultipartUploadsCommand) return { Uploads: [{ Key: 'source', UploadId: 'id' }] };
      throw Object.assign(new Error('AccessDenied'), { name: 'AccessDenied' });
    },
  };
  await assert.rejects(abortSourceUploads(client, 'bucket', 'source', assert.fail), /AccessDenied/);
});

test('only unsupported or denied multipart listings are skipped with a warning', async () => {
  for (const name of ['AccessDenied', 'NotImplemented', 'SlowDown']) {
    const err = Object.assign(new Error(name), { name });
    const client = { async send() { throw err; } };
    const warnings = [];
    const result = abortSourceUploads(client, 'bucket', 'source', error => warnings.push(error));
    if (name === 'SlowDown') await assert.rejects(result, err);
    else await result;
    assert.deepEqual(warnings, name === 'SlowDown' ? [] : [err]);
  }
});
