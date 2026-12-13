import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { parseEnv } from 'node:util';

function fixture(t, contents) {
  const cwd = mkdtempSync(join(tmpdir(), 'hovod-dev-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'scripts'));
  copyFileSync(new URL('./dev-env.mjs', import.meta.url), join(cwd, 'scripts/dev-env.mjs'));
  copyFileSync(new URL('../.env.example', import.meta.url), join(cwd, '.env.example'));
  const file = join(cwd, '.env');
  if (contents !== undefined) writeFileSync(file, contents);
  const run = (...args) => spawnSync(process.execPath, ['scripts/dev-env.mjs', ...args], { cwd, encoding: 'utf8' });
  return { file, run, read: () => readFileSync(file, 'utf8') };
}

test('fresh install creates private credentials once and directs existing stacks to the guide', t => {
  const { file, run, read } = fixture(t);
  assert.equal(run().status, 0);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  const original = read();
  const env = parseEnv(original);
  assert.ok(env.MYSQL_ROOT_PASSWORD);
  assert.equal(new URL(env.DATABASE_URL).password, env.MYSQL_ROOT_PASSWORD);
  assert.equal(env.S3_PUBLIC_ACL, 'false');
  assert.match(run().stderr, /DOCKER.md#upgrading-a-local-stack/);
  assert.equal(read(), original);
});

test('legacy URL supplies the existing password and the old S3 port survives repeated upgrades', t => {
  const original = '# MYSQL_ROOT_PASSWORD=root\nDATABASE_URL=mysql://root:root@mysql:3306/hovod\nMINIO_PORT=19200';
  const { run, read } = fixture(t, original);
  assert.equal(run('--upgrade').status, 0);
  const upgraded = read();
  assert.ok(upgraded.startsWith(original + '\n'));
  const env = parseEnv(upgraded);
  assert.equal(env.MYSQL_ROOT_PASSWORD, 'root');
  assert.equal(env.S3_PORT, '19200');
  assert.ok(env.JWT_SECRET && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY);
  assert.equal(run('--upgrade').status, 0);
  assert.equal(read(), upgraded);
});

test('explicit credentials and overrides are never replaced', t => {
  const original = "MYSQL_ROOT_PASSWORD='custom'\nJWT_SECRET=keep\nS3_ACCESS_KEY_ID=old\nS3_PORT=18000\nMINIO_PORT=19000\n";
  const { run, read } = fixture(t, original);
  assert.equal(run('--upgrade').status, 0);
  assert.ok(read().startsWith(original));
  for (const [key, value] of Object.entries(parseEnv(original))) assert.equal(parseEnv(read())[key], value);
});

test('upgrade refuses to guess a database password or silently rotate the example JWT', t => {
  for (const original of ['', 'DATABASE_URL=mysql://root:other@remote/hovod', 'MYSQL_ROOT_PASSWORD=root\nJWT_SECRET=change-me-generate-with-openssl-rand-hex-32']) {
    const { run, read } = fixture(t, original);
    assert.equal(run('--upgrade').status, 1);
    assert.equal(read(), original);
  }
});
