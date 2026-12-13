import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

test('API refuses the former example JWT secret and explains how to replace it', () => {
  const result = spawnSync(process.execPath, ['dist/env.js'], {
    cwd: new URL('../', import.meta.url),
    env: {
      DATABASE_URL: 'mysql://localhost/hovod',
      S3_ENDPOINT: 'http://localhost:9000',
      S3_REGION: 'us-east-1',
      S3_BUCKET: 'hovod-vod',
      S3_ACCESS_KEY_ID: 'test',
      S3_SECRET_ACCESS_KEY: 'test',
      S3_PUBLIC_BASE_URL: 'http://localhost:9000/hovod-vod',
      JWT_SECRET: 'change-me-generate-with-openssl-rand-hex-32',
    },
    encoding: 'utf8',
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /JWT_SECRET.*openssl rand -hex 32/);
});
