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
