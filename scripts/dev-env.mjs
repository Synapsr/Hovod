import { randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, readFileSync, writeFileSync } from 'node:fs';
import * as util from 'node:util';

const secret = (bytes = 32) => randomBytes(bytes).toString('hex');
const file = new URL('../.env', import.meta.url);
const guide = 'See DOCKER.md#upgrading-a-local-stack.';

function fail(message) {
  console.error(message, guide);
  process.exit(1);
}

function create() {
  const mysqlPassword = secret();
  const template = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
  const env = template
    .replace(/^MYSQL_ROOT_PASSWORD=$/m, `MYSQL_ROOT_PASSWORD=${mysqlPassword}`)
    .replace('mysql://root:@', `mysql://root:${mysqlPassword}@`)
    .replace(/^S3_ACCESS_KEY_ID=$/m, `S3_ACCESS_KEY_ID=${secret(10)}`)
    .replace(/^S3_SECRET_ACCESS_KEY=$/m, `S3_SECRET_ACCESS_KEY=${secret(20)}`)
    .replace(/^JWT_SECRET=$/m, `JWT_SECRET=${secret()}`)
    .replace('# S3_PUBLIC_ACL=true', 'S3_PUBLIC_ACL=false');

  try {
    writeFileSync(file, env, { flag: 'wx', mode: 0o600 });
    console.log('Created .env with fresh development credentials.');
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    fail('Keeping existing .env. To upgrade, use node scripts/dev-env.mjs --upgrade.');
  }
}

function upgrade() {
  if (!util.parseEnv) fail('Upgrade requires Node.js 20.12+ or 22+.');
  let env;
  try {
    env = util.parseEnv(readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    fail('Restore the original .env before upgrading.');
  }

  const additions = [];
  function add(key, value) {
    if (env[key] === '') fail(`Set or remove the empty ${key} line in .env first.`);
    if (env[key] === undefined) additions.push(`${key}=${value}`);
  }

  if (!env.MYSQL_ROOT_PASSWORD) {
    // The old template only specified the password in the Compose database URL.
    const password = env.DATABASE_URL?.match(/^mysql:\/\/root:([\w.~-]+)@(?:mysql|localhost|127\.0\.0\.1)(?::\d+)?\/hovod(?:\?|$)/)?.[1];
    if (!password) fail('Set MYSQL_ROOT_PASSWORD in .env to the existing MySQL root password.');
    add('MYSQL_ROOT_PASSWORD', password);
  }
  if (env.JWT_SECRET === 'change-me-generate-with-openssl-rand-hex-32') {
    fail('Remove the example JWT_SECRET line from .env and run --upgrade again.');
  }
  add('JWT_SECRET', secret());
  add('S3_ACCESS_KEY_ID', secret(10));
  add('S3_SECRET_ACCESS_KEY', secret(20));
  add('S3_BUCKET', 'hovod-vod');
  add('S3_REGION', 'us-east-1');
  add('S3_PUBLIC_ACL', 'false');
  if (env.MINIO_PORT && !env.S3_PORT) {
    if (!/^\d+$/.test(env.MINIO_PORT)) fail('Set S3_PORT to the old MinIO host port.');
    add('S3_PORT', env.MINIO_PORT);
  }

  chmodSync(file, 0o600);
  if (additions.length) appendFileSync(file, '\n' + additions.join('\n') + '\n');
  console.log(`Added ${additions.length} missing development settings. ${guide}`);
}

if (process.argv.length === 2) create();
else if (process.argv[2] === '--upgrade') upgrade();
else fail('Usage: node scripts/dev-env.mjs [--upgrade]');
