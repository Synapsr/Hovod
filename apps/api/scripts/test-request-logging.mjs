import assert from 'node:assert/strict';
import test from 'node:test';

Object.assign(process.env, {
  DATABASE_URL: 'mysql://u:p@127.0.0.1:3306/db',
  S3_ENDPOINT: 'http://127.0.0.1:9000', S3_REGION: 'us-east-1', S3_BUCKET: 'hovod-vod',
  S3_ACCESS_KEY_ID: 'x', S3_SECRET_ACCESS_KEY: 'y', S3_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/hovod-vod',
  JWT_SECRET: 'x'.repeat(40),
});

const { createServer } = await import('../dist/server.js');

test('request logs contain route patterns and request ids, including on errors and misses', async (t) => {
  let output = '';
  const app = createServer({ write(line) { output += line; } });
  t.after(() => app.close());

  const route = '/v1/invitations/:token';
  app.get(route, async () => ({ data: {} }));
  app.post(route, async (request) => {
    throw Object.assign(new Error(request.url), { input: request.url });
  });

  for (const [method, path, status] of [
    ['GET', '/v1/invitations', 200],
    ['POST', '/v1/invitations', 500],
    ['GET', '/reset-password', 404],
  ]) {
    const response = await app.inject({ method, url: `${path}/path-secret?key=query-secret` });
    assert.equal(response.statusCode, status);
  }

  assert.doesNotMatch(output, /path-secret|query-secret/);
  const logs = output.trim().split('\n').map((line) => JSON.parse(line));
  const requests = logs.filter((log) => log.msg === 'request completed');
  assert.deepEqual(requests.map(({ req, statusCode }) => [req.method, req.route, statusCode]), [
    ['GET', route, 200], ['POST', route, 500], ['GET', 'unmatched', 404],
  ]);
  assert.ok(requests.every((log) => log.reqId));
  assert.equal(new Set(requests.map((log) => log.reqId)).size, 3);
  assert.equal(logs.find((log) => log.level === 50)?.reqId, requests[1].reqId);
});

test('500 logs keep diagnostics without credentials or provider payloads', async (t) => {
  let output = '';
  const app = createServer({ write(line) { output += line; } });
  t.after(() => app.close());

  app.get('/fail', async function databaseFailure() {
    const message = [
      'database unavailable', 'https://storage.example/secret-file?X-Amz-Signature=secret-signature',
      '/invite/secret-invite', '/reset-password/secret-reset', '?key=secret-query',
      'Bearer secret-bearer', 'mk_live_secret-key', 'eyJabc.secret-jwt.xyz',
      'X-Amz-Signature=secret-detached', 'secret-' + 'x'.repeat(36),
    ].join(' ');
    const error = Object.assign(new Error(message), {
      code: 'ECONNREFUSED', statusCode: 500, input: 'secret-input', rawPacket: 'secret-packet',
    });
    error.stack += '\n    at fetch (https://example.test/secret-stack:1:2)';
    throw error;
  });

  assert.equal((await app.inject('/fail')).statusCode, 500);
  assert.doesNotMatch(output, /secret-|example\.test|storage\.example/);
  const logs = output.trim().split('\n').map((line) => JSON.parse(line));
  const { err } = logs.find((log) => log.msg === 'request failed');
  assert.equal(err.type, 'Error');
  assert.equal(err.code, 'ECONNREFUSED');
  assert.equal(err.statusCode, 500);
  assert.match(err.message, /^database unavailable/);
  assert.match(err.stack, /at .*databaseFailure .*test-request-logging\.mjs:\d+:\d+/);
});
