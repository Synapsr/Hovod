import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const secret = (bytes = 32) => randomBytes(bytes).toString('hex');
const mysqlPassword = secret();
const template = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
const env = template
  .replace(/^MYSQL_ROOT_PASSWORD=$/m, `MYSQL_ROOT_PASSWORD=${mysqlPassword}`)
  .replace('mysql://root:@', `mysql://root:${mysqlPassword}@`)
  .replace(/^S3_ACCESS_KEY_ID=$/m, `S3_ACCESS_KEY_ID=${secret(10)}`)
  .replace(/^S3_SECRET_ACCESS_KEY=$/m, `S3_SECRET_ACCESS_KEY=${secret(20)}`)
  .replace(/^JWT_SECRET=$/m, `JWT_SECRET=${secret()}`);

try {
  writeFileSync(new URL('../.env', import.meta.url), env, { flag: 'wx', mode: 0o600 });
  console.log('Created .env with fresh development credentials.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.error('Keeping existing .env. Move it aside first to generate new credentials.');
  process.exitCode = 1;
}
