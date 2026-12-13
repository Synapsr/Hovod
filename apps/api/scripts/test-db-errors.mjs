import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import { DrizzleQueryError } from 'drizzle-orm';
import { createDb, users } from '@hovod/db';

Object.assign(process.env, {
  DATABASE_URL: 'mysql://localhost/test', JWT_SECRET: 'x'.repeat(40),
  S3_ENDPOINT: 'http://localhost', S3_REGION: 'test', S3_BUCKET: 'test',
  S3_ACCESS_KEY_ID: 'x', S3_SECRET_ACCESS_KEY: 'y', S3_PUBLIC_BASE_URL: 'http://localhost',
});
const { registerErrorHandler, loggerOptions } = await import('../dist/middleware/error-handler.js');

const email = 'duplicate@example.test';
const passwordHash = '$2b$12$secret-hash';
const diagnostics = { code: 'ER_DUP_ENTRY', errno: 1062, sqlState: '23000' };

async function checkLogs(fail) {
  let output = '';
  const app = Fastify({ logger: { ...loggerOptions, stream: { write(line) { output += line; } } } });
  registerErrorHandler(app);
  app.get('/', async (request) => {
    try {
      await fail();
    } catch (err) {
      request.log.warn({ err }, 'insert failed');
      throw err;
    }
  });
  try {
    const response = await app.inject('/');
    assert.equal(response.statusCode, 500);
    assert.deepEqual(response.json(), { error: 'Internal server error' });
    assert.ok(!output.includes(email), 'email leaked');
    assert.ok(!output.includes(passwordHash), 'password hash leaked');
    assert.doesNotMatch(output, /params|insert into|sqlMessage/i);
    const records = output.trim().split('\n').map(JSON.parse).filter(record => record.err);
    assert.equal(records.length, 2);
    for (const { err } of records) {
      const { code, errno, sqlState } = err;
      assert.deepEqual({ code, errno, sqlState }, diagnostics);
    }
  } finally {
    await app.close();
  }
}

test('query errors omit parameters and driver text from Fastify logs', async () => {
  const sqlMessage = `Duplicate entry '${email}'`;
  const cause = Object.assign(new Error(sqlMessage), diagnostics, { sqlMessage, sql: `INSERT INTO users VALUES ('${passwordHash}')` });
  await checkLogs(() => { throw new DrizzleQueryError('INSERT INTO users VALUES (?, ?)', [email, passwordHash], cause); });
});

test('duplicate users.email insert keeps SQL diagnostics without credentials', {
  skip: !process.env.HOVOD_TEST_DATABASE_URL,
}, async () => {
  const { db, pool } = createDb(process.env.HOVOD_TEST_DATABASE_URL, { connectionLimit: 1 });
  try {
    await pool.query('CREATE TEMPORARY TABLE users_template LIKE users');
    await pool.query('CREATE TEMPORARY TABLE users LIKE users_template');
    await db.insert(users).values({ id: 'first', email, passwordHash });
    await checkLogs(() => db.insert(users).values({ id: 'second', email, passwordHash }));
  } finally {
    await pool.end();
  }
});
