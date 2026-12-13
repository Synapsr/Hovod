import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { WEBHOOK_EVENT, assertPublicHttpUrl, deliverWebhook, publicLookup } from '../dist/index.js';

const event = WEBHOOK_EVENT.ASSET_READY;
const payload = JSON.stringify({ type: event, data: { assetId: 'abc' } });

function warnings(t) {
  const messages = [];
  t.mock.method(console, 'warn', (...args) => messages.push(args.join(' ')));
  return messages;
}

test('rechecks DNS at connection time and blocks private literals before connecting', { timeout: 15_000 }, async (t) => {
  const messages = warnings(t);
  const target = 'https://localhost/secret?token=hidden';
  // A stored URL passed preflight, but now resolves to loopback.
  await assertPublicHttpUrl(target, { resolve: async () => ['1.1.1.1'] });
  const request = t.mock.method(https, 'request');
  for (const url of [target, 'https://127.0.0.1/', 'https://[::1]/', 'http://localhost/',
    'https://user:password@localhost/', 'https://localhost:9000/']) {
    await deliverWebhook(url, event, payload);
    assert.equal(messages.pop(), `[webhook] ${event} to ${new URL(url).hostname} failed: blocked target`);
  }
  assert.equal(request.mock.callCount(), 1);
  assert.equal(request.mock.calls[0].arguments[1].lookup, publicLookup);
  // A fresh socket per delivery: no keep-alive reuse and no proxy agent.
  assert.equal(request.mock.calls[0].arguments[1].agent, false);
});

test('the delivery deadline covers an unresolved DNS lookup', { timeout: 15_000 }, async (t) => {
  const messages = warnings(t);
  const controller = new AbortController();
  t.mock.method(AbortSignal, 'timeout', () => controller.signal);
  const request = https.request;
  t.mock.method(https, 'request', (url, options, callback) => request(url, {
    ...options,
    lookup: () => setImmediate(() => controller.abort()),
  }, callback));
  await deliverWebhook('https://hooks.test/secret?token=hidden', event, payload);
  assert.deepEqual(messages, [`[webhook] ${event} to hooks.test failed: timeout`]);
});

test('HTTPS delivery keeps the hostname and bounds response handling', { timeout: 15_000 }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hovod-webhook-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cert = execFileSync('openssl', [
    'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
    '-subj', '/CN=hooks.test', '-addext', 'subjectAltName=DNS:hooks.test',
    '-keyout', join(dir, 'key.pem'),
  ], { stdio: ['ignore', 'pipe', 'ignore'] });

  const requests = [];
  const userAgents = [];
  const server = https.createServer({ cert, key: readFileSync(join(dir, 'key.pem')) }, async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push([req.method, req.socket.servername, req.headers.host, req.url, body]);
    userAgents.push(req.headers['user-agent']);
    switch (req.url.split('?')[0]) {
      case '/redirect': return res.writeHead(307, { location: '/other' }).end();
      case '/error': return res.writeHead(503, 'secret').end();
      case '/large': return res.write(Buffer.alloc(16 * 1024 + 1));
      case '/stall': return res.write('partial');
      default: res.end('ok');
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });

  // Route the test socket to the ephemeral server and trust only its cert.
  const request = https.request;
  t.mock.method(https, 'request', (url, options, callback) => request(url, {
    ...options,
    port: server.address().port,
    ca: cert,
    family: 4,
    lookup: (_host, _opts, done) => done(null, '127.0.0.1', 4),
  }, callback));
  const messages = warnings(t);
  const send = (path) => deliverWebhook(`https://hooks.test/${path}?token=hidden`, event, payload);

  await send('ok');
  assert.deepEqual(messages, []);
  assert.deepEqual(requests, [['POST', 'hooks.test', `hooks.test:${server.address().port}`, '/ok?token=hidden', payload]]);
  assert.deepEqual(userAgents, ['Hovod-Webhook/1']);
  await deliverWebhook('https://wrong.test/secret?token=hidden', event, payload);
  assert.equal(messages.pop(), `[webhook] ${event} to wrong.test failed: request failed`);

  await send('redirect');
  assert.equal(requests.length, 2);
  assert.equal(messages.pop(), `[webhook] ${event} to hooks.test failed: HTTP 307`);
  await send('error');
  assert.equal(messages.pop(), `[webhook] ${event} to hooks.test failed: HTTP 503`);
  await send('large');
  assert.equal(messages.pop(), `[webhook] ${event} to hooks.test failed: response too large`);

  const timeout = AbortSignal.timeout;
  t.mock.method(AbortSignal, 'timeout', () => timeout(250));
  await send('stall');
  assert.equal(messages.pop(), `[webhook] ${event} to hooks.test failed: timeout`);
});
