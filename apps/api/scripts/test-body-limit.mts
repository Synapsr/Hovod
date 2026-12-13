#!/usr/bin/env tsx
/**
 * Request body limits and uploaded-image validation:
 *   - image sniffing (magic bytes + header dimensions) on synthetic PNG / JPEG / WebP files,
 *     SVG / HTML / GIF refused, pixel cap enforced
 *   - the raw-buffer parser enforces bodyLimit with and without Content-Length (413)
 *     and hands over the exact bytes (a Stripe signature still verifies)
 *   - the streamed upload counts bytes, stops at the limit with a 413, removes the
 *     partial file, and treats a client disconnect as an interruption, whether it
 *     happens before or during the copy (the file is always closed first)
 *
 *   npx tsx apps/api/scripts/test-body-limit.mts
 *
 * Runs an in-process Fastify server; no database, Redis or S3 needed.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { Readable } from 'node:stream';

// env.ts validates at import time: placeholders only, nothing is contacted.
Object.assign(process.env, {
  DATABASE_URL: 'mysql://placeholder@127.0.0.1:1/none',
  S3_ENDPOINT: 'http://127.0.0.1:1', S3_REGION: 'us-east-1', S3_BUCKET: 'b',
  S3_ACCESS_KEY_ID: 'x', S3_SECRET_ACCESS_KEY: 'y', S3_PUBLIC_BASE_URL: 'http://127.0.0.1:1/b',
  JWT_SECRET: 'x'.repeat(40),
  NODE_ENV: 'test',
});

const { default: Fastify } = await import('fastify');
const { default: Stripe } = await import('stripe');
const { registerErrorHandler } = await import('../src/middleware/error-handler.js');
const {
  BODY_LIMITS, PayloadTooLargeError, assertContentLengthWithin, byteLimitTransform, formatBytes, streamWithLimit, useRawBufferParser,
} = await import('../src/services/body-limit.js');
const { IMAGE_LIMITS, detectImageType, inspectImage } = await import('../src/services/image-sniff.js');

let passed = 0;
const ok = (label: string) => { passed += 1; console.log(`  ok   ${label}`); };

function expectStatus(fn: () => unknown, status: number, code: string) {
  assert.throws(fn, (err: { statusCode?: number; code?: string }) => {
    assert.equal(err.statusCode, status);
    assert.equal(err.code, code);
    return true;
  });
}

/* ─── Synthetic image headers ────────────────────────────── */

function png(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(25);
  ihdr.writeUInt32BE(13, 0);
  ihdr.write('IHDR', 4, 'latin1');
  ihdr.writeUInt32BE(width, 8);
  ihdr.writeUInt32BE(height, 12);
  ihdr.set([8, 6, 0, 0, 0], 16);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ihdr, Buffer.alloc(16)]);
}

function jpeg(width: number, height: number, sof = 0xc0): Buffer {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]);
  const dqt = Buffer.concat([Buffer.from([0xff, 0xdb, 0x00, 0x43, 0x00]), Buffer.alloc(64, 1)]);
  const frame = Buffer.from([0xff, 0xff, sof, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, dqt, frame, Buffer.from([0xff, 0xda, 0x00, 0x08]), Buffer.alloc(32), Buffer.from([0xff, 0xd9])]);
}

function riff(chunk: string, payload: Buffer): Buffer {
  const header = Buffer.alloc(20);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(12 + payload.length, 4);
  header.write('WEBP', 8, 'latin1');
  header.write(chunk, 12, 'latin1');
  header.writeUInt32LE(payload.length, 16);
  return Buffer.concat([header, payload, Buffer.alloc(16)]);
}

function webpLossy(width: number, height: number): Buffer {
  const p = Buffer.alloc(10);
  p.set([0x30, 0x01, 0x00, 0x9d, 0x01, 0x2a]);
  p.writeUInt16LE(width, 6);
  p.writeUInt16LE(height, 8);
  return riff('VP8 ', p);
}

function webpLossless(width: number, height: number): Buffer {
  const p = Buffer.alloc(5);
  p[0] = 0x2f;
  p.writeUInt32LE(((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14), 1);
  return riff('VP8L', p);
}

function webpExtended(width: number, height: number): Buffer {
  const p = Buffer.alloc(10);
  p.writeUIntLE(width - 1, 4, 3);
  p.writeUIntLE(height - 1, 7, 3);
  return riff('VP8X', p);
}

console.log('\n[1] image sniffing');
{
  assert.deepEqual(inspectImage(png(640, 360)), { type: 'png', mime: 'image/png', ext: 'png', width: 640, height: 360 });
  ok('PNG → image/png, dimensions from IHDR');
  assert.deepEqual(inspectImage(jpeg(1920, 1080)), { type: 'jpeg', mime: 'image/jpeg', ext: 'jpg', width: 1920, height: 1080 });
  ok('baseline JPEG → image/jpeg, dimensions from SOF0 after APP0/DQT');
  assert.equal(inspectImage(jpeg(800, 600, 0xc2)).width, 800);
  ok('progressive JPEG (SOF2, fill bytes before the marker)');
  assert.deepEqual(inspectImage(webpLossy(1280, 720)), { type: 'webp', mime: 'image/webp', ext: 'webp', width: 1280, height: 720 });
  assert.deepEqual([inspectImage(webpLossless(300, 200)).width, inspectImage(webpLossless(300, 200)).height], [300, 200]);
  assert.deepEqual([inspectImage(webpExtended(4000, 3000)).width, inspectImage(webpExtended(4000, 3000)).height], [4000, 3000]);
  ok('WebP VP8 / VP8L / VP8X → image/webp with dimensions');

  // The client-sent type is irrelevant: only the bytes count
  const svg = Buffer.from('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  expectStatus(() => inspectImage(svg), 415, 'unsupported_image_type');
  expectStatus(() => inspectImage(Buffer.from('<!doctype html><html><script>alert(1)</script></html>')), 415, 'unsupported_image_type');
  expectStatus(() => inspectImage(Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1')), 415, 'unsupported_image_type');
  expectStatus(() => inspectImage(Buffer.from('%PDF-1.7\n')), 415, 'unsupported_image_type');
  expectStatus(() => inspectImage(Buffer.from('RIFF\x00\x00\x00\x00WAVEfmt ', 'latin1')), 415, 'unsupported_image_type');
  ok('SVG, HTML, GIF, PDF and non-WebP RIFF → 415 unsupported_image_type');

  expectStatus(() => inspectImage(Buffer.alloc(0)), 400, 'invalid_image');
  expectStatus(() => inspectImage(undefined), 400, 'invalid_image');
  expectStatus(() => inspectImage(png(640, 360).subarray(0, 12)), 400, 'invalid_image');
  expectStatus(() => inspectImage(png(0, 360)), 400, 'invalid_image');
  expectStatus(() => inspectImage(Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x08, 0, 0, 0, 0, 0, 0])), 400, 'invalid_image');
  expectStatus(() => inspectImage(jpeg(800, 600).subarray(0, 40)), 400, 'invalid_image');
  ok('empty, truncated, zero-sized or frame-less files → 400 invalid_image');

  expectStatus(() => inspectImage(png(IMAGE_LIMITS.MAX_SIDE + 1, 10)), 422, 'image_too_large');
  expectStatus(() => inspectImage(png(8000, 8000)), 422, 'image_too_large');
  expectStatus(() => inspectImage(webpExtended(16_000, 16_000)), 422, 'image_too_large');
  assert.equal(inspectImage(png(7680, 4320)).width, 7680);
  ok(`pixel cap: > ${IMAGE_LIMITS.MAX_SIDE}px per side or > ${IMAGE_LIMITS.MAX_PIXELS / 1e6} MP → 422, 8K frame accepted`);

  assert.equal(detectImageType(png(1, 1)), 'png');
  assert.equal(detectImageType(Buffer.from('<svg')), null);
  ok('detectImageType');
}

console.log('\n[2] limit helpers');
{
  assert.equal(formatBytes(BODY_LIMITS.VIDEO_UPLOAD), '5 GB');
  assert.equal(formatBytes(BODY_LIMITS.THUMBNAIL), '10 MB');
  assert.equal(formatBytes(1000), '1000 bytes');
  ok('formatBytes');

  assertContentLengthWithin(undefined, 10);
  assertContentLengthWithin('', 10);
  assertContentLengthWithin('10', 10);
  assertContentLengthWithin('not-a-number', 10);
  expectStatus(() => assertContentLengthWithin('11', 10), 413, 'payload_too_large');
  expectStatus(() => assertContentLengthWithin(String(6 * 1024 ** 3), BODY_LIMITS.VIDEO_UPLOAD), 413, 'payload_too_large');
  ok('assertContentLengthWithin: missing/at limit pass, above → 413');

  const t = byteLimitTransform(10);
  const out: Buffer[] = [];
  t.on('data', (c: Buffer) => out.push(c));
  const failed = new Promise<Error>((resolve) => t.on('error', resolve));
  t.write(Buffer.alloc(6, 1));
  t.write(Buffer.alloc(4, 2));
  t.write(Buffer.alloc(1, 3));
  const err = await failed;
  assert.ok(err instanceof PayloadTooLargeError);
  assert.equal(Buffer.concat(out).length, 10, 'nothing past the limit is forwarded');
  ok('byteLimitTransform forwards up to the limit, then fails with 413');
}

/* ─── In-process server ──────────────────────────────────── */

const LIMIT = 1024;
const WEBHOOK_SECRET = 'whsec_test_body_limit';
const stripe = new Stripe('sk_test_placeholder');
const tmp = await mkdtemp(path.join(os.tmpdir(), 'hovod-body-limit-'));
let lastStream: { outcome: string; fileLeft: boolean; fdClosed?: boolean; bytes?: number } | null = null;
/** Held requests of `/stream-held`: the handler waits for `release()` before copying. */
const held: Array<{ raw: http.IncomingMessage; release: () => void }> = [];

const app = Fastify({ bodyLimit: 1_048_576 });
registerErrorHandler(app);

app.register(async (scope) => {
  useRawBufferParser(scope);
  scope.put<{ Body: Buffer }>('/buffer', { bodyLimit: LIMIT }, async (request) => ({
    data: { length: request.body.length, sha256: createHash('sha256').update(request.body).digest('hex') },
  }));
  scope.post<{ Body: Buffer }>('/webhook', { bodyLimit: LIMIT }, async (request, reply) => {
    try {
      const event = stripe.webhooks.constructEvent(request.body, String(request.headers['stripe-signature']), WEBHOOK_SECRET);
      return { received: true, id: event.id };
    } catch {
      return reply.code(400).send({ error: 'Invalid Stripe signature' });
    }
  });
});

app.register(async (scope) => {
  scope.removeAllContentTypeParsers();
  scope.addContentTypeParser('*', (_req, payload, done) => done(null, payload));
  scope.put('/stream', { bodyLimit: LIMIT }, async (request) => {
    assertContentLengthWithin(request.headers['content-length'], LIMIT);
    const file = path.join(tmp, `upload-${Date.now()}-${Math.random()}.bin`);
    try {
      const bytes = await streamWithLimit(request.body as Readable, LIMIT, createWriteStream(file));
      lastStream = { outcome: 'ok', fileLeft: existsSync(file), bytes };
      return { data: { bytes, sha256: createHash('sha256').update(await readFile(file)).digest('hex') } };
    } catch (err) {
      await rm(file, { force: true });
      lastStream = { outcome: err instanceof PayloadTooLargeError ? 'too_large' : 'interrupted', fileLeft: existsSync(file) };
      throw err;
    }
  });
});

app.register(async (scope) => {
  scope.removeAllContentTypeParsers();
  scope.addContentTypeParser('*', (_req, payload, done) => done(null, payload));
  // Same as /stream, but the handler stops before the copy (where the real route
  // awaits the database and the file system) until the test releases it.
  scope.put('/stream-held', { bodyLimit: LIMIT }, async (request) => {
    await new Promise<void>((release) => held.push({ raw: request.raw, release }));
    const file = path.join(tmp, `held-${Date.now()}-${Math.random()}.bin`);
    const destination = createWriteStream(file);
    try {
      const bytes = await streamWithLimit(request.body as Readable, LIMIT, destination);
      lastStream = { outcome: 'ok', fileLeft: existsSync(file), fdClosed: destination.closed, bytes };
      return { data: { bytes } };
    } catch (err) {
      const fdClosed = destination.closed;
      await rm(file, { force: true });
      lastStream = { outcome: 'interrupted', fileLeft: existsSync(file), fdClosed };
      throw err;
    }
  });
});

await app.listen({ port: 0, host: '127.0.0.1' });
const port = (app.server.address() as AddressInfo).port;

interface Sent { status: number; json: Record<string, unknown> | null; headers: http.IncomingHttpHeaders }

/** Send `chunks` with node:http (chunked unless a content-length header is given). */
function send(method: string, url: string, chunks: Buffer[], headers: Record<string, string> = {}): Promise<Sent> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: url, headers: { 'content-type': 'application/octet-stream', ...headers } });
    let answered = false;
    req.on('response', (res) => {
      answered = true;
      let raw = '';
      res.on('data', (d) => { raw += d; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(raw); } catch { /* not JSON */ }
        resolve({ status: res.statusCode ?? 0, json, headers: res.headers });
      });
    });
    // The server may answer 413 and close while we are still writing
    req.on('error', (err) => { if (!answered) reject(err); });
    for (const c of chunks) req.write(c);
    req.end();
  });
}

const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const waitFor = async (cond: () => boolean, label: string) => {
  for (let i = 0; i < 100 && !cond(); i++) await new Promise((r) => setTimeout(r, 20));
  assert.ok(cond(), label);
};

try {
  console.log('\n[3] buffered bodies (thumbnail, logo, Stripe webhook)');
  {
    const body = Buffer.concat([png(10, 10), Buffer.from([0x00, 0xff, 0x0d, 0x0a, 0x20])]);
    let r = await send('PUT', '/buffer', [body], { 'content-length': String(body.length) });
    assert.equal(r.status, 200); assert.equal(r.json?.data && (r.json.data as { sha256: string }).sha256, sha(body));
    ok('within the limit → 200, exact bytes');

    r = await send('PUT', '/buffer', [Buffer.alloc(512), Buffer.alloc(512)]);
    assert.equal(r.status, 200); assert.equal((r.json?.data as { length: number }).length, LIMIT);
    ok('chunked, exactly at the limit → 200');

    r = await send('PUT', '/buffer', [Buffer.alloc(LIMIT + 1)], { 'content-length': String(LIMIT + 1) });
    assert.equal(r.status, 413); assert.equal(r.json?.code, 'payload_too_large'); assert.equal(r.headers.connection, 'close');
    ok('Content-Length above the limit → 413 payload_too_large, connection closed');

    r = await send('PUT', '/buffer', [Buffer.alloc(600), Buffer.alloc(600), Buffer.alloc(600)]);
    assert.equal(r.status, 413); assert.equal(r.json?.code, 'payload_too_large');
    ok('chunked without Content-Length, above the limit → 413 while reading');

    const payload = JSON.stringify({ id: 'evt_limits', object: 'event', type: 'customer.created', data: { object: { id: 'cus_1', name: 'Zoë  é' } } }, null, 2);
    const signature = stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
    const half = Buffer.from(payload).subarray(0, 40);
    const rest = Buffer.from(payload).subarray(40);
    r = await send('POST', '/webhook', [half, rest], { 'content-type': 'application/json; charset=utf-8', 'stripe-signature': signature });
    assert.equal(r.status, 200); assert.equal(r.json?.id, 'evt_limits');
    ok('Stripe signature verifies on the raw bytes (multi-byte UTF-8, pretty-printed, chunked)');
    r = await send('POST', '/webhook', [Buffer.from(payload + ' ')], { 'content-type': 'application/json', 'stripe-signature': signature });
    assert.equal(r.status, 400);
    ok('one extra byte breaks the signature (no re-serialisation)');
    r = await send('POST', '/webhook', [Buffer.alloc(LIMIT * 3, 0x20)], { 'content-type': 'application/json', 'stripe-signature': signature });
    assert.equal(r.status, 413);
    ok('oversized webhook → 413 before any signature check');
  }

  console.log('\n[4] streamed upload');
  {
    const body = Buffer.alloc(900, 7);
    let r = await send('PUT', '/stream', [body.subarray(0, 300), body.subarray(300)]);
    assert.equal(r.status, 200); assert.equal((r.json?.data as { bytes: number }).bytes, 900);
    assert.equal((r.json?.data as { sha256: string }).sha256, sha(body));
    ok('chunked upload within the limit → written as sent');

    r = await send('PUT', '/stream', [], { 'content-length': String(LIMIT + 1) });
    assert.equal(r.status, 413); assert.equal(r.json?.code, 'payload_too_large');
    ok('declared Content-Length above the limit → 413 before reading');

    lastStream = null;
    r = await send('PUT', '/stream', [Buffer.alloc(400), Buffer.alloc(400), Buffer.alloc(400), Buffer.alloc(400)]);
    assert.equal(r.status, 413); assert.equal(r.json?.code, 'payload_too_large'); assert.equal(r.headers.connection, 'close');
    assert.deepEqual(lastStream, { outcome: 'too_large', fileLeft: false });
    ok('chunked upload crossing the limit → 413 answered (socket not reset), partial file removed');

    lastStream = null;
    await new Promise<void>((resolve) => {
      const req = http.request({ host: '127.0.0.1', port, method: 'PUT', path: '/stream', headers: { 'content-type': 'video/mp4' } });
      req.on('error', () => {});
      req.write(Buffer.alloc(300));
      setTimeout(() => { req.destroy(); resolve(); }, 100);
    });
    await waitFor(() => lastStream !== null, 'the handler noticed the disconnect');
    assert.deepEqual(lastStream, { outcome: 'interrupted', fileLeft: false });
    ok('client disconnect mid-upload → interruption, partial file removed');

    // Disconnect before the copy starts: the request is already closed when the
    // handler reaches streamWithLimit, so no further event will ever fire on it.
    lastStream = null;
    await new Promise<void>((resolve) => {
      const req = http.request({ host: '127.0.0.1', port, method: 'PUT', path: '/stream-held', headers: { 'content-type': 'video/mp4' } });
      req.on('error', () => {});
      req.write(Buffer.alloc(300));
      waitFor(() => held.length === 1, 'the handler is held before the copy').then(() => { req.destroy(); resolve(); });
    });
    const early = held.shift()!;
    await waitFor(() => early.raw.destroyed, 'the server saw the request close');
    assert.equal(early.raw.readableEnded, false);
    early.release();
    await waitFor(() => lastStream !== null, 'the copy of an already closed request settles');
    assert.deepEqual(lastStream, { outcome: 'interrupted', fileLeft: false, fdClosed: true });
    ok('client disconnect before the copy starts → rejected, file closed and removed');

    // Disconnect while the held route is copying
    lastStream = null;
    await new Promise<void>((resolve) => {
      const req = http.request({ host: '127.0.0.1', port, method: 'PUT', path: '/stream-held', headers: { 'content-type': 'video/mp4' } });
      req.on('error', () => {});
      req.write(Buffer.alloc(200));
      waitFor(() => held.length === 1, 'the handler is held before the copy').then(async () => {
        held.shift()!.release();
        await new Promise((r) => setTimeout(r, 50));
        req.write(Buffer.alloc(200));
        await new Promise((r) => setTimeout(r, 50));
        req.destroy();
        resolve();
      });
    });
    await waitFor(() => lastStream !== null, 'the handler noticed the disconnect');
    assert.deepEqual(lastStream, { outcome: 'interrupted', fileLeft: false, fdClosed: true });
    ok('client disconnect during the copy → rejected, file closed and removed');

    // A complete body read after a delay is still copied in full
    lastStream = null;
    const late = send('PUT', '/stream-held', [Buffer.alloc(500, 3)], { 'content-length': '500' });
    await waitFor(() => held.length === 1, 'the handler is held before the copy');
    held.shift()!.release();
    r = await late;
    assert.equal(r.status, 200); assert.equal((r.json?.data as { bytes: number }).bytes, 500);
    assert.deepEqual(lastStream, { outcome: 'ok', fileLeft: true, fdClosed: true, bytes: 500 });
    ok('body fully received before the copy starts → copied in full');

    // No body at all (nothing for the parser to hand over)
    const missingFile = path.join(tmp, 'missing-body.bin');
    const missingDest = createWriteStream(missingFile);
    await assert.rejects(streamWithLimit(undefined, LIMIT, missingDest), /missing/);
    assert.equal(missingDest.closed, true);
    await rm(missingFile, { force: true });
    ok('missing body → rejected with the destination closed');
  }
} finally {
  await app.close();
  await rm(tmp, { recursive: true, force: true });
}

console.log(`\n${passed} checks passed`);
