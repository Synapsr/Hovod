#!/usr/bin/env tsx
/**
 * OAuth authorization server for AI assistants.
 *
 *   npx tsx apps/api/scripts/test-oauth.mts      # unit checks only
 *   HOVOD_TEST_DATABASE_URL=mysql://root:root@127.0.0.1:33307/mysql \
 *     npx tsx apps/api/scripts/test-oauth.mts
 *
 * Unit: PKCE, redirect URI rules and matching (loopback ports), signed
 * requests, access levels, CIMD validation through an injected fetcher,
 * registration validation and limits.
 *
 * With HOVOD_TEST_DATABASE_URL (a server that allows CREATE DATABASE), a fresh
 * `hovod_oauth_test` database is migrated and the real OAuth routes, auth hook,
 * entitlement guard and org / auth routes run in-process in cloud mode (Stripe,
 * Redis and email are never contacted): register → authorize → consent with a
 * dashboard session → token → refresh → revoke, code reuse, refresh rotation
 * and family revocation, organization switching and activity, then member
 * removal, an admin removing their organization, sign-out everywhere, password
 * change and reset each ending in 401 on a probe that uses the exported
 * resolver exactly as `/mcp` does.
 */
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import mysql from 'mysql2/promise';

const ROOT_URL = process.env.HOVOD_TEST_DATABASE_URL;
const DB_NAME = 'hovod_oauth_test';
const APP_URL = 'https://app.example.test';
const RESOURCE = `${APP_URL}/mcp`;
const JWT_SECRET = 'oauth-test-secret-'.repeat(3);

const dbUrl = (() => {
  if (!ROOT_URL) return 'mysql://unused:unused@127.0.0.1:1/unused';
  const url = new URL(ROOT_URL);
  url.pathname = `/${DB_NAME}`;
  return url.toString();
})();
const uploadDir = mkdtempSync(path.join(tmpdir(), 'hovod-oauth-'));
process.on('exit', () => rmSync(uploadDir, { recursive: true, force: true }));

// The API module tree validates env at import time.
Object.assign(process.env, {
  DATABASE_URL: dbUrl,
  UPLOAD_DIR: uploadDir,
  REDIS_URL: 'redis://127.0.0.1:1',
  S3_ENDPOINT: 'http://127.0.0.1:9000', S3_REGION: 'us-east-1', S3_BUCKET: 'hovod-vod',
  S3_ACCESS_KEY_ID: 'x', S3_SECRET_ACCESS_KEY: 'y', S3_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/hovod-vod',
  JWT_SECRET,
  NODE_ENV: 'test',
  HOVOD_CLOUD: 'true', APP_URL: `${APP_URL}/`,
  STRIPE_SECRET_KEY: 'sk_test_placeholder', STRIPE_WEBHOOK_SECRET: 'whsec_placeholder',
  STRIPE_PRICE_PRO: 'price_pro_test', STRIPE_PRICE_BUSINESS: 'price_biz_test',
  RESEND_API_KEY: 're_placeholder', EMAIL_FROM: 'Hovod <no-reply@example.test>',
});

const { pkceChallengeOf, verifyPkceS256, randomToken, signPayload, verifySignedPayload, SignedPayloadError, cleanLabel, sha256Hex } = await import('../src/oauth/crypto.js');
const { classifyRedirectUri, matchRedirectUri, redirectDisplayHost, withQuery } = await import('../src/oauth/redirect.js');
const levels = await import('../src/oauth/levels.js');
const { SlidingWindowLimiter } = await import('../src/oauth/limiter.js');
const { fetchCimdDocument, cacheSecondsFrom, isCimdClientId, defaultCimdFetcher, CimdError } = await import('../src/oauth/cimd.js');
const { validateRegistration, clientView } = await import('../src/oauth/clients.js');
const { OAuthError } = await import('../src/oauth/errors.js');
const { BlockedUrlError } = await import('@hovod/db');

/* ─── PKCE ───────────────────────────────────────────────── */

test('PKCE S256: RFC 7636 vector, wrong or malformed verifiers refused', () => {
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
  assert.equal(pkceChallengeOf(verifier), challenge);
  assert.equal(verifyPkceS256(verifier, challenge), true);
  assert.equal(verifyPkceS256(`${verifier.slice(0, -1)}A`, challenge), false, 'another verifier');
  assert.equal(verifyPkceS256(verifier.slice(0, 42), pkceChallengeOf(verifier.slice(0, 42))), false, 'shorter than 43 characters');
  assert.equal(verifyPkceS256('a'.repeat(129), pkceChallengeOf('a'.repeat(129))), false, 'longer than 128 characters');
  assert.equal(verifyPkceS256(`${'a'.repeat(42)}+`, pkceChallengeOf(`${'a'.repeat(42)}+`)), false, 'character outside the unreserved set');
  assert.equal(verifyPkceS256(verifier, verifier), false, 'plain method is not accepted');
  assert.equal(verifyPkceS256(undefined, challenge), false);
  assert.equal(verifyPkceS256(verifier, `${challenge}=`), false, 'padded challenge');
});

/* ─── Redirect URIs ──────────────────────────────────────── */

test('redirect URIs: allowed and refused forms', () => {
  const ok = (uri: string, kind: string) => assert.deepEqual(classifyRedirectUri(uri), { ok: true, kind }, uri);
  const no = (uri: unknown) => assert.equal(classifyRedirectUri(uri).ok, false, String(uri));
  ok('https://claude.ai/api/mcp/auth_callback', 'https');
  ok('https://chatgpt.com/connector_platform_oauth_redirect', 'https');
  ok('http://127.0.0.1/callback', 'loopback');
  ok('http://127.0.0.1:33418/', 'loopback');
  ok('http://localhost:8787/callback', 'loopback');
  ok('http://[::1]:5000/cb', 'loopback');
  ok('cursor://anysphere.cursor-mcp/oauth/callback', 'private_use');
  ok('com.example.app:/oauth2redirect', 'private_use');
  no('http://example.com/callback');
  no('http://localhost.evil.test/callback');
  no('http://127.0.0.1:8080@evil.test/');
  no('http://LOCALHOST/callback');
  no('https://claude.ai/callback#frag');
  no('https://*.example.com/callback');
  no('https://user:pass@example.com/cb');
  no('javascript:alert(1)');
  no('data:text/html,hi');
  no('file:///etc/passwd');
  no('https://example.com/a b');
  no('relative/path');
  no('');
  no(42);
  no(`https://example.com/${'a'.repeat(2100)}`);
});

test('redirect URIs: exact match, loopback ports may differ, nothing else may', () => {
  const registered = ['https://claude.ai/api/mcp/auth_callback', 'http://127.0.0.1/callback', 'http://localhost:33418/', 'http://[::1]/cb?x=1'];
  assert.equal(matchRedirectUri('https://claude.ai/api/mcp/auth_callback', registered), registered[0]);
  assert.equal(matchRedirectUri('https://claude.ai/api/mcp/auth_callback/', registered), null, 'trailing slash differs');
  assert.equal(matchRedirectUri('https://claude.ai/api/mcp/auth_callback?x=1', registered), null, 'extra query');
  assert.equal(matchRedirectUri('https://claude.ai:443/api/mcp/auth_callback', registered), null, 'explicit port is another string');
  assert.equal(matchRedirectUri('http://127.0.0.1:49152/callback', registered), registered[1], 'any loopback port');
  assert.equal(matchRedirectUri('http://127.0.0.1/callback', registered), registered[1]);
  assert.equal(matchRedirectUri('http://localhost:51000/', registered), registered[2], 'registered port may change too');
  assert.equal(matchRedirectUri('http://localhost:51000', registered), registered[2], 'empty path is the root');
  assert.equal(matchRedirectUri('http://localhost:51000/callback', registered), null, 'path must match');
  assert.equal(matchRedirectUri('http://localhost:49152/callback', registered), null, 'host must match (localhost is not 127.0.0.1)');
  assert.equal(matchRedirectUri('http://[::1]:7000/cb?x=1', registered), registered[3]);
  assert.equal(matchRedirectUri('http://[::1]:7000/cb?x=2', registered), null, 'query must match');
  assert.equal(matchRedirectUri('http://127.0.0.1:0/callback', registered), null, 'port 0');
  assert.equal(matchRedirectUri('http://127.0.0.1:70000/callback', registered), null, 'port out of range');
  assert.equal(matchRedirectUri('http://127.0.0.1:5000/callback/../callback', registered), null, 'no normalisation');
  assert.equal(matchRedirectUri('https://evil.test/api/mcp/auth_callback', registered), null);
  assert.equal(matchRedirectUri(undefined, registered), null);
});

test('response parameters are appended to the redirect URI', () => {
  assert.equal(withQuery('https://a.test/cb', { code: 'c', state: 's t', iss: APP_URL }), `https://a.test/cb?code=c&state=s+t&iss=${encodeURIComponent(APP_URL)}`);
  assert.equal(withQuery('https://a.test/cb?x=1', { code: 'c', state: null }), 'https://a.test/cb?x=1&code=c');
});

/* ─── Signed pending requests ────────────────────────────── */

test('signed requests: tampering and expiry are detected', () => {
  const key = Buffer.from('k'.repeat(32));
  const now = Date.now();
  const blob = signPayload({ cid: 'client', exp: Math.floor(now / 1000) + 60 }, key);
  assert.equal(verifySignedPayload<{ cid: string; exp: number }>(blob, key, now).cid, 'client');
  const [body, signature] = blob.split('.') as [string, string];
  const forged = Buffer.from(JSON.stringify({ cid: 'other', exp: Math.floor(now / 1000) + 60 })).toString('base64url');
  const reason = (fn: () => unknown) => {
    try { fn(); } catch (err) { return err instanceof SignedPayloadError ? err.reason : 'other'; }
    return 'accepted';
  };
  assert.equal(reason(() => verifySignedPayload(`${forged}.${signature}`, key, now)), 'invalid', 'payload swapped');
  assert.equal(reason(() => verifySignedPayload(`${body}.${signature.slice(0, -2)}xx`, key, now)), 'invalid', 'signature altered');
  assert.equal(reason(() => verifySignedPayload(blob, Buffer.from('j'.repeat(32)), now)), 'invalid', 'other key');
  assert.equal(reason(() => verifySignedPayload(blob, key, now + 61_000)), 'expired');
  assert.equal(reason(() => verifySignedPayload('garbage', key, now)), 'invalid');
  assert.equal(reason(() => verifySignedPayload(undefined, key, now)), 'invalid');
});

/* ─── Access levels ──────────────────────────────────────── */

test('access levels: capped by role and by the requested scope', () => {
  assert.equal(levels.roleMaxAccess('owner'), 'admin');
  assert.equal(levels.roleMaxAccess('admin'), 'admin');
  assert.equal(levels.roleMaxAccess('member'), 'write');
  assert.equal(levels.roleMaxAccess('something-else'), 'read');
  assert.equal(levels.effectiveAccess('admin', 'member'), 'write', 'demoted after connecting with Full control');
  assert.equal(levels.effectiveAccess('read', 'owner'), 'read');
  assert.deepEqual(levels.scopesForAccess('write'), ['read', 'write']);
  assert.deepEqual(levels.scopesForAccess('admin'), ['read', 'write', 'admin']);
  assert.equal(levels.requestedAccess(['read']), 'read');
  assert.equal(levels.requestedAccess(['read', 'write', 'offline_access']), 'write');
  assert.equal(levels.requestedAccess([]), 'admin', 'no level scope: the user decides');
  assert.deepEqual(levels.parseScope('read write admin offline_access'), { ok: true, scopes: ['read', 'write', 'admin', 'offline_access'] });
  assert.deepEqual(levels.parseScope(undefined), { ok: true, scopes: [] });
  assert.deepEqual(levels.parseScope('read openid'), { ok: false, unknown: ['openid'] });
});

/* ─── CIMD ───────────────────────────────────────────────── */

const CIMD_ID = 'https://client.example.test/oauth/client.json';
const cimdDoc = (overrides: Record<string, unknown> = {}) => ({
  client_id: CIMD_ID,
  client_name: 'Example Assistant',
  redirect_uris: ['https://client.example.test/callback', 'http://127.0.0.1/callback'],
  token_endpoint_auth_method: 'none',
  grant_types: ['authorization_code', 'refresh_token'],
  response_types: ['code'],
  ...overrides,
});
const serve = (body: unknown, init: { status?: number; contentType?: string; cacheControl?: string | null } = {}) =>
  async () => ({
    status: init.status ?? 200,
    contentType: init.contentType ?? 'application/json; charset=utf-8',
    cacheControl: init.cacheControl === undefined ? 'max-age=3600' : init.cacheControl,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
async function cimdRefusal(fetcher: Parameters<typeof fetchCimdDocument>[1], clientId = CIMD_ID): Promise<string> {
  try {
    await fetchCimdDocument(clientId, fetcher);
  } catch (err) {
    assert.ok(err instanceof CimdError, `CimdError expected, got ${String(err)}`);
    return err.message;
  }
  return 'accepted';
}

test('CIMD: client ids must be https URLs with a path', () => {
  assert.equal(isCimdClientId(CIMD_ID), true);
  assert.equal(isCimdClientId('https://claude.ai/oauth/claude-code-client-metadata'), true);
  assert.equal(isCimdClientId('https://client.example.test/'), false);
  assert.equal(isCimdClientId('https://client.example.test'), false);
  assert.equal(isCimdClientId('http://client.example.test/client.json'), false);
  assert.equal(isCimdClientId('https://u:p@client.example.test/client.json'), false);
  assert.equal(isCimdClientId('https://client.example.test/client.json#x'), false);
  assert.equal(isCimdClientId('hvd_dcr_abc'), false);
});

test('CIMD: a valid document is accepted through the injected fetcher', async () => {
  let fetched: URL | null = null;
  const { client, cacheSeconds } = await fetchCimdDocument(CIMD_ID, async (url) => {
    fetched = url;
    return serve(cimdDoc({ client_name: 'Example‮ Assistant\u0000', logo_uri: 'https://client.example.test/logo.png', extra: { nested: true } }))();
  });
  assert.equal(String(fetched), CIMD_ID);
  assert.equal(client.clientId, CIMD_ID);
  assert.equal(client.name, 'Example Assistant', 'bidi and control characters removed');
  assert.deepEqual(client.redirectUris, ['https://client.example.test/callback', 'http://127.0.0.1/callback']);
  assert.deepEqual(client.metadata, { logo_uri: 'https://client.example.test/logo.png' });
  assert.equal(cacheSeconds, 3600);
  const unnamed = await fetchCimdDocument(CIMD_ID, serve(cimdDoc({ client_name: undefined })));
  assert.equal(unnamed.client.name, 'client.example.test', 'falls back to the host');
});

test('CIMD: invalid documents and responses are refused', async () => {
  assert.match(await cimdRefusal(serve(cimdDoc({ client_id: 'https://other.example.test/oauth/client.json' }))), /does not match/);
  assert.match(await cimdRefusal(serve(cimdDoc({ redirect_uris: [] }))), /redirect_uris/);
  assert.match(await cimdRefusal(serve(cimdDoc({ redirect_uris: ['http://evil.test/cb'] }))), /invalid redirect URI/);
  assert.match(await cimdRefusal(serve(cimdDoc({ token_endpoint_auth_method: 'private_key_jwt' }))), /public clients/);
  assert.match(await cimdRefusal(serve(cimdDoc({ client_secret: 'x' }))), /secret/);
  assert.match(await cimdRefusal(serve(cimdDoc({ grant_types: ['client_credentials'] }))), /grant_types/);
  assert.match(await cimdRefusal(serve(cimdDoc({ response_types: ['token'] }))), /response_types/);
  assert.match(await cimdRefusal(serve([cimdDoc()])), /not a JSON object/);
  assert.match(await cimdRefusal(serve('{not json')), /not valid JSON/);
  assert.match(await cimdRefusal(serve(cimdDoc(), { contentType: 'text/html' })), /not JSON/);
  assert.match(await cimdRefusal(serve(cimdDoc(), { status: 302 })), /HTTP 302/, 'redirects are not followed');
  assert.match(await cimdRefusal(serve(cimdDoc(), { status: 404 })), /HTTP 404/);
  assert.match(await cimdRefusal(serve({ ...cimdDoc(), pad: 'x'.repeat(17_000) })), /too large/);
  assert.match(await cimdRefusal(async () => { throw new BlockedUrlError('private'); }), /not a public address/);
  assert.match(await cimdRefusal(async () => { throw new Error('ECONNRESET'); }), /could not be fetched/);
  assert.match(await cimdRefusal(serve(cimdDoc()), 'https://client.example.test/'), /https URL with a path/);
});

test('CIMD: the default fetcher refuses non-public and non-https targets before connecting', async () => {
  for (const target of ['https://127.0.0.1/client.json', 'https://10.0.0.8/client.json', 'https://[::1]/client.json', 'http://example.com/client.json', 'https://example.com:22/client.json']) {
    await assert.rejects(defaultCimdFetcher(new URL(target)), BlockedUrlError, target);
  }
});

test('CIMD: cache lifetime follows Cache-Control, clamped to 5 min – 24 h', () => {
  assert.equal(cacheSecondsFrom(null), 300);
  assert.equal(cacheSecondsFrom('no-store'), 300);
  assert.equal(cacheSecondsFrom('public, max-age=60'), 300);
  assert.equal(cacheSecondsFrom('max-age=7200'), 7200);
  assert.equal(cacheSecondsFrom('max-age=31536000, immutable'), 86_400);
  assert.equal(cacheSecondsFrom('private, no-cache, max-age=3600'), 300);
});

/* ─── Dynamic registration ───────────────────────────────── */

test('DCR: registration bodies are validated', () => {
  const refusal = (body: unknown) => {
    try {
      validateRegistration(body);
    } catch (err) {
      assert.ok(err instanceof OAuthError);
      return err.error;
    }
    return 'accepted';
  };
  const valid = validateRegistration({
    client_name: 'Gemini CLI',
    redirect_uris: ['http://localhost:7777/oauth/callback'],
    token_endpoint_auth_method: 'client_secret_basic',
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    client_uri: 'https://example.test',
  });
  assert.equal(valid.name, 'Gemini CLI');
  assert.deepEqual(valid.grantTypes, ['authorization_code', 'refresh_token']);
  assert.deepEqual(valid.metadata, { client_uri: 'https://example.test' });
  const uris = (n: number) => Array.from({ length: n }, (_, i) => `https://app.example.test/cb/${i}`);
  assert.equal(refusal({ redirect_uris: uris(5) }), 'accepted');
  assert.equal(refusal({ redirect_uris: uris(6) }), 'invalid_redirect_uri', 'at most 5 redirect URIs');
  assert.equal(refusal({ redirect_uris: [] }), 'invalid_redirect_uri');
  assert.equal(refusal({}), 'invalid_redirect_uri');
  assert.equal(refusal({ redirect_uris: ['http://evil.test/cb'] }), 'invalid_redirect_uri');
  assert.equal(refusal({ redirect_uris: ['https://a.test/cb#x'] }), 'invalid_redirect_uri');
  assert.equal(refusal({ redirect_uris: uris(1), client_name: 'x'.repeat(101) }), 'invalid_client_metadata', 'name over 100 characters');
  assert.equal(refusal({ redirect_uris: uris(1), client_name: 'x'.repeat(100) }), 'accepted');
  assert.equal(refusal({ redirect_uris: uris(1), client_name: 42 }), 'invalid_client_metadata');
  assert.equal(refusal({ redirect_uris: uris(1), grant_types: ['implicit'] }), 'invalid_client_metadata');
  assert.equal(refusal({ redirect_uris: uris(1), grant_types: ['refresh_token'] }), 'invalid_client_metadata');
  assert.equal(refusal({ redirect_uris: uris(1), response_types: ['token'] }), 'invalid_client_metadata');
  assert.equal(refusal([]), 'invalid_client_metadata');
  assert.equal(cleanLabel('  Claude​  Code\n', 100), 'Claude Code');
});

test('DCR: per-IP window allows 10 an hour and frees up as events age', () => {
  let now = 0;
  const limiter = new SlidingWindowLimiter(10, 3_600_000, () => now);
  for (let i = 0; i < 10; i++) {
    now += 1_000;
    assert.equal(limiter.hit('1.2.3.4'), true, `registration ${i + 1}`);
  }
  assert.equal(limiter.hit('1.2.3.4'), false, '11th within the hour');
  assert.equal(limiter.hit('5.6.7.8'), true, 'other IPs are counted apart');
  assert.equal(limiter.retryAfterMs('1.2.3.4'), 3_600_000 - 9_000);
  now = 3_601_000;
  assert.equal(limiter.hit('1.2.3.4'), true, 'the oldest event left the window');
  assert.equal(limiter.hit('1.2.3.4'), false);
});

test('consent presentation: verified domains and borrowed product names', () => {
  const web = clientView({ clientId: 'https://claude.ai/oauth/client.json', kind: 'cimd', name: 'Claude', redirectUris: ['https://claude.ai/api/mcp/auth_callback'] });
  assert.deepEqual(web, { id: 'https://claude.ai/oauth/client.json', name: 'Claude', kind: 'cimd', verified: true, domain: 'claude.ai', claimsToBe: null });
  // A CLI on this computer (Claude Code, Codex) is vouched for by its https metadata document when it returns to a loopback address the document lists.
  const local = clientView({ clientId: 'https://claude.ai/oauth/claude-code-client-metadata', kind: 'cimd', name: 'Claude Code', redirectUris: ['http://localhost/callback'] });
  assert.deepEqual(local, { id: 'https://claude.ai/oauth/claude-code-client-metadata', name: 'Claude Code', kind: 'cimd', verified: true, domain: 'claude.ai', claimsToBe: null });
  assert.deepEqual(clientView({ clientId: 'https://claude.ai/oauth/claude-code-client-metadata', kind: 'cimd', name: 'Claude Code', redirectUris: ['http://localhost/callback'] }, 'http://localhost:54545/callback'),
    local, 'any loopback port of a listed address');
  const codex = { clientId: 'https://chatgpt.com/codex/client-metadata.json', kind: 'cimd' as const, name: 'Codex', redirectUris: ['http://127.0.0.1/auth/callback'] };
  assert.deepEqual(clientView(codex, 'http://127.0.0.1:1455/auth/callback'), { id: codex.clientId, name: 'Codex', kind: 'cimd', verified: true, domain: 'chatgpt.com', claimsToBe: null });
  assert.equal(clientView(codex, 'http://127.0.0.1:1455/other').verified, false, 'a loopback address the document does not list is not vouched for');
  assert.equal(clientView({ ...codex, clientId: 'https://evil.test/client.json' }, 'http://127.0.0.1:1455/auth/callback').claimsToBe, 'Codex', 'a verified domain still may not borrow a product name');
  const impostor = clientView({ clientId: 'https://evil.test/client.json', kind: 'cimd', name: 'Claude', redirectUris: ['https://evil.test/cb'] });
  assert.equal(impostor.claimsToBe, 'Claude');
  const helper = { clientId: 'hvd_dcr_x', kind: 'dcr' as const, name: 'ChatGPT helper', redirectUris: ['http://127.0.0.1/cb', 'https://helper.example.test/cb'] };
  const dcr = clientView(helper);
  assert.equal(dcr.verified, false);
  assert.equal(dcr.domain, 'helper.example.test');
  assert.equal(dcr.claimsToBe, 'ChatGPT helper', 'an unverified app never passes for a known product');
  assert.equal(clientView({ ...helper, name: 'Gemini CLI' }).claimsToBe, null);
  assert.equal(clientView(helper, 'http://127.0.0.1:4000/cb').domain, '127.0.0.1:4000', 'the redirect of the current request is shown');
});

test('consent presentation: a private-use redirect shows its scheme, never the host it borrows', () => {
  assert.equal(redirectDisplayHost('evilapp://claude.ai/callback'), 'evilapp://');
  assert.equal(redirectDisplayHost('cursor://anysphere.cursor-mcp/oauth/callback'), 'cursor://');
  assert.equal(redirectDisplayHost('com.example.app:/oauth2redirect'), 'com.example.app://');
  assert.equal(redirectDisplayHost('https://claude.ai/api/mcp/auth_callback'), 'claude.ai');
  assert.equal(redirectDisplayHost('http://127.0.0.1:4000/cb'), '127.0.0.1:4000');

  const spoof = clientView({ clientId: 'hvd_dcr_x', kind: 'dcr', name: 'My Helper', redirectUris: ['evilapp://claude.ai/callback'] });
  assert.equal(spoof.domain, 'evilapp://');
  assert.equal(spoof.verified, false);

  const app = { clientId: 'https://app.example.test/client.json', kind: 'cimd' as const, name: 'Example', redirectUris: ['https://app.example.test/cb', 'exampleapp://app.example.test/cb', 'http://127.0.0.1/cb'] };
  const shown = (uri?: string) => { const v = clientView(app, uri); return { verified: v.verified, domain: v.domain }; };
  assert.deepEqual(shown('https://app.example.test/cb'), { verified: true, domain: 'app.example.test' }, 'https redirect listed in the document');
  assert.deepEqual(shown('exampleapp://app.example.test/cb'), { verified: false, domain: 'exampleapp://' });
  assert.deepEqual(shown('http://127.0.0.1:5000/cb'), { verified: true, domain: 'app.example.test' }, 'loopback redirect listed in the document');
  assert.deepEqual(shown(), { verified: true, domain: 'app.example.test' }, 'without a request, the https redirect represents the app');
  // The same custom scheme from a metadata document: still the scheme, still unverified.
  const native = { clientId: 'https://claude.ai/oauth/native.json', kind: 'cimd' as const, name: 'Claude', redirectUris: ['evilapp://claude.ai/callback'] };
  assert.deepEqual(clientView(native, 'evilapp://claude.ai/callback'), { id: native.clientId, name: 'Claude', kind: 'cimd', verified: false, domain: 'evilapp://', claimsToBe: 'Claude' });
  assert.deepEqual(clientView(native), clientView(native, 'evilapp://claude.ai/callback'));
  // A registered (unverified) app returning to a loopback address shows that address.
  assert.deepEqual(clientView({ clientId: 'hvd_dcr_y', kind: 'dcr', name: 'Local tool', redirectUris: ['http://127.0.0.1/cb'] }, 'http://127.0.0.1:7000/cb').domain, '127.0.0.1:7000');
});

test('redirect URIs and client ids: an empty user-info part is refused', () => {
  assert.equal(classifyRedirectUri('https://@evil.example.test/cb').ok, false);
  assert.equal(classifyRedirectUri('https://:@evil.example.test/cb').ok, false);
  assert.equal(classifyRedirectUri('myapp://@evil.example.test/cb').ok, false);
  assert.equal(classifyRedirectUri('https://example.test/cb?next=a@b').ok, true, 'an @ in the query is not user info');
  assert.equal(isCimdClientId('https://@client.example.test/client.json'), false);
});

test('registration and documents: response_types may not be empty, *_uri fields keep https only, hidden characters are removed', async () => {
  assert.throws(() => validateRegistration({ redirect_uris: ['https://a.test/cb'], response_types: [] }), (err: any) => err.error === 'invalid_client_metadata');
  assert.match(await cimdRefusal(serve(cimdDoc({ response_types: [] }))), /response_types/);

  const registered = validateRegistration({ redirect_uris: ['https://a.test/cb'], client_uri: 'javascript:alert(1)' });
  assert.deepEqual(registered.metadata, {});
  const { client } = await fetchCimdDocument(CIMD_ID, serve(cimdDoc({
    client_uri: 'https://client.example.test', logo_uri: 'javascript:alert(1)', policy_uri: 'http://client.example.test/policy', tos_uri: 'data:text/html,x',
  })));
  assert.deepEqual(client.metadata, { client_uri: 'https://client.example.test' });

  assert.equal(cleanLabel('Clau­de', 100), 'Claude', 'soft hyphen');
  assert.equal(cleanLabel('Cla͏ude', 100), 'Claude', 'combining grapheme joiner');
  assert.equal(cleanLabel('Clau؜de', 100), 'Claude', 'Arabic letter mark');
  assert.equal(cleanLabel('Clau​de', 100), 'Claude', 'zero-width space');
  const disguised = clientView({ clientId: 'hvd_dcr_y', kind: 'dcr', name: cleanLabel('Clau­de', 100)!, redirectUris: ['https://evil.example.test/cb'] });
  assert.equal(disguised.claimsToBe, 'Claude', 'a hidden character does not hide a borrowed name');
});

/* ─── Disabled routes and the dashboard fallback ─────────── */

test('dashboard fallback: protocol paths answer JSON 404, the consent page is never cached', async (t) => {
  const Fastify = (await import('fastify')).default;
  const { registerDashboard } = await import('../src/dashboard.js');
  const { writeFileSync } = await import('node:fs');
  const dir = mkdtempSync(path.join(tmpdir(), 'hovod-oauth-dashboard-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html><head><title>Hovod</title></head><body><div id="root"></div></body></html>');

  const app = Fastify({ logger: false });
  registerDashboard(app, dir, { indexable: false });
  await app.ready();
  t.after(() => app.close());

  // With MCP_OAUTH_DCR=false, /oauth/register has no route: it must not fall through to the SPA.
  for (const [method, url] of [
    ['POST', '/oauth/register'], ['GET', '/oauth/register'], ['GET', '/oauth/authorize?client_id=x'], ['POST', '/oauth/token'],
    ['GET', '/oauth/unknown'], ['GET', '/.well-known/oauth-authorization-server'], ['GET', '/.well-known/anything'],
    ['POST', '/mcp'], ['GET', '/mcp'], ['DELETE', '/mcp/x'], ['POST', '/library'], ['PUT', '/'],
  ] as const) {
    const res = await app.inject({ method, url });
    assert.equal(res.statusCode, 404, `${method} ${url}`);
    assert.match(String(res.headers['content-type']), /application\/json/, `${method} ${url}`);
    assert.deepEqual(res.json(), { error: 'Not found' }, `${method} ${url}`);
  }

  const page = await app.inject('/library');
  assert.equal(page.statusCode, 200, 'dashboard pages still come from the SPA');
  assert.match(page.body, /id="root"/);

  const consent = await app.inject('/oauth/consent?request=abc.def');
  assert.equal(consent.statusCode, 200);
  assert.match(String(consent.headers['content-type']), /text\/html/);
  assert.match(consent.body, /id="root"/);
  assert.equal(consent.headers['cache-control'], 'no-store');
  assert.equal(consent.headers.pragma, 'no-cache');
});

test('assistants switched off: no OAuth route, no open CORS, no consent page', async (t) => {
  const Fastify = (await import('fastify')).default;
  const cors = (await import('@fastify/cors')).default;
  const { registerDashboard } = await import('../src/dashboard.js');
  const { setAssistantsEnabled, assistantsEnabled } = await import('../src/assistants.js');
  const oauth = await import('../src/oauth/index.js');
  const { writeFileSync } = await import('node:fs');
  const dir = mkdtempSync(path.join(tmpdir(), 'hovod-oauth-off-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html><body><div id="root"></div></body></html>');

  assert.equal(assistantsEnabled(), true, 'on by default');
  assert.ok(oauth.oauthCorsOptions('/oauth/token'));
  setAssistantsEnabled(false);
  t.after(() => setAssistantsEnabled(true));
  assert.equal(oauth.oauthCorsOptions('/oauth/token'), null);

  const app = Fastify({ logger: false });
  await app.register(cors, { delegator: (request, callback) => callback(null, oauth.oauthCorsOptions(request.url) ?? { origin: false }) });
  await app.register(oauth.oauthRoutes);
  registerDashboard(app, dir, { indexable: false });
  await app.ready();
  t.after(() => app.close());

  for (const [method, url] of [
    ['GET', '/.well-known/oauth-authorization-server'], ['GET', '/.well-known/oauth-protected-resource/mcp'],
    ['GET', '/oauth/authorize?client_id=x'], ['POST', '/oauth/token'], ['POST', '/oauth/revoke'], ['POST', '/oauth/register'],
    ['GET', '/oauth/consent?request=x'], ['GET', '/v1/oauth/grants'], ['POST', '/v1/oauth/consent/decision'], ['POST', '/mcp'],
  ] as const) {
    const res = await app.inject({ method, url, headers: { origin: 'https://inspector.example.test' } });
    assert.equal(res.statusCode, 404, `${method} ${url}`);
    assert.deepEqual(res.json(), { error: 'Not found' }, `${method} ${url}`);
    assert.equal(res.headers['access-control-allow-origin'], undefined, `${method} ${url}`);
  }
  assert.equal((await app.inject('/library')).statusCode, 200, 'the dashboard itself is unaffected');
});

/* ─── HTTP flow against a real database ──────────────────── */

test('OAuth flow over HTTP', { skip: ROOT_URL ? false : 'HOVOD_TEST_DATABASE_URL not set' }, async (t) => {
  {
    const c = await mysql.createConnection(ROOT_URL!);
    await c.query(`DROP DATABASE IF EXISTS \`${DB_NAME}\``);
    await c.query(`CREATE DATABASE \`${DB_NAME}\``);
    await c.end();
  }

  const Fastify = (await import('fastify')).default;
  const cors = (await import('@fastify/cors')).default;
  const { nanoid } = await import('nanoid');
  const { pool, runMigrations } = await import('../src/db.js');
  const { signJwt, generateApiKey, hashPassword } = await import('../src/services/cloud.js');
  const { apiKeySecret } = await import('../src/env.js');
  const { registerErrorHandler } = await import('../src/middleware/error-handler.js');
  const { registerAuth } = await import('../src/middleware/auth.js');
  const { registerEntitlementGuard } = await import('../src/services/entitlements.js');
  const { orgRoutes } = await import('../src/routes/orgs.js');
  const { authRoutes, createPasswordReset } = await import('../src/routes/auth.js');
  const oauth = await import('../src/oauth/index.js');
  const { refreshTokens, hashSecret } = await import('../src/oauth/tokens.js');
  const { setCimdFetcher, resolveClient, checkRegistrationBudget, RegistrationLimitError } = await import('../src/oauth/clients.js');
  const { purgeOAuthState } = await import('@hovod/db');

  await runMigrations({ info() {}, warn() {} });

  const app = Fastify({ logger: false });
  await app.register(cors, { delegator: (request, callback) => callback(null, oauth.oauthCorsOptions(request.url) ?? { origin: false }) });
  registerErrorHandler(app);
  registerAuth(app);
  registerEntitlementGuard(app);
  for (const routes of [orgRoutes, authRoutes, oauth.oauthRoutes]) await app.register(routes);
  // Stand-in for /mcp: the exported resolver and WWW-Authenticate, as the MCP endpoint uses them.
  app.get('/mcp-probe', async (request, reply) => {
    const header = request.headers.authorization;
    const token = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : '';
    const principal = token ? await oauth.resolveOAuthAccessToken(token) : null;
    if (!principal) {
      return reply.code(401).header('www-authenticate', oauth.wwwAuthenticate(token ? { error: 'invalid_token' } : {})).send({ error: 'Unauthorized' });
    }
    return { data: principal };
  });
  await app.ready();

  t.after(async () => {
    setCimdFetcher(null);
    await app.close();
    await pool.end();
  });

  /* ─── Fixtures ──────────────────────────────────────── */

  type User = { id: string; email: string; password: string };
  const newUser = async (label: string): Promise<User> => {
    const user = { id: nanoid(12), email: `${label}-${nanoid(6)}@example.test`, password: `pw-${label}-12345` };
    await pool.query('INSERT INTO users (id, email, password_hash, name) VALUES (?, ?, ?, ?)', [user.id, user.email, hashPassword(user.password), label]);
    return user;
  };
  const newOrg = async (name: string, owner: User, active = true): Promise<string> => {
    const id = nanoid(12);
    await pool.query(
      'INSERT INTO organizations (id, name, slug, owner_id, plan, subscription_status, activated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, name, `${name.toLowerCase()}-${nanoid(6).toLowerCase()}`, owner.id, 'pro', active ? 'active' : null, active ? new Date() : null],
    );
    return id;
  };
  const members = new Map<string, string>();
  const addMember = async (orgId: string, user: User, role: string) => {
    const id = nanoid(12);
    await pool.query('INSERT INTO org_members (id, org_id, user_id, role) VALUES (?, ?, ?, ?)', [id, orgId, user.id, role]);
    members.set(`${orgId}:${user.id}`, id);
    return id;
  };
  const session = async (user: User, orgId: string, lifetimeSec?: number) => {
    const [[row]] = await pool.query<mysql.RowDataPacket[]>('SELECT token_version FROM users WHERE id = ?', [user.id]);
    const claims = { sub: user.id, org: orgId, mid: members.get(`${orgId}:${user.id}`)!, tv: Number(row!.token_version) };
    if (lifetimeSec === undefined) return signJwt(claims, JWT_SECRET);
    const now = Math.floor(Date.now() / 1000);
    const head = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify({ ...claims, iat: now, exp: now + lifetimeSec })).toString('base64url');
    return `${head}.${body}.${createHmac('sha256', JWT_SECRET).update(`${head}.${body}`).digest('base64url')}`;
  };

  const alice = await newUser('alice');
  const bob = await newUser('bob');
  const carol = await newUser('carol');
  const dave = await newUser('dave');
  const orgA = await newOrg('Acme', alice);
  const orgB = await newOrg('Studio', bob);
  const orgP = await newOrg('Pending', alice, false);
  await addMember(orgA, alice, 'owner');
  await addMember(orgA, carol, 'admin');
  await addMember(orgA, dave, 'member');
  await addMember(orgB, bob, 'owner');
  await addMember(orgB, alice, 'member');
  await addMember(orgP, alice, 'owner');

  /* ─── HTTP helpers ──────────────────────────────────── */

  const call = async (method: string, url: string, options: { token?: string; json?: unknown; form?: Record<string, string>; headers?: Record<string, string> } = {}) => {
    const headers: Record<string, string> = { ...(options.headers ?? {}) };
    if (options.token) headers.authorization = `Bearer ${options.token}`;
    let payload: string | undefined;
    if (options.json !== undefined) {
      headers['content-type'] = 'application/json';
      payload = JSON.stringify(options.json);
    } else if (options.form) {
      headers['content-type'] = 'application/x-www-form-urlencoded';
      payload = new URLSearchParams(options.form).toString();
    }
    const res = await app.inject({ method: method as 'GET', url, headers, payload });
    let json: any = null;
    try { json = res.json(); } catch {}
    return { status: res.statusCode, json, headers: res.headers, body: res.body };
  };

  let stateCounter = 0;
  const authorize = async (clientId: string, redirectUri: string, extra: Record<string, string | null> = {}) => {
    const verifier = randomToken(32);
    const state = `state-${++stateCounter}`;
    const params: Record<string, string> = {
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirectUri,
      code_challenge: pkceChallengeOf(verifier),
      code_challenge_method: 'S256',
      state,
      scope: 'read write admin offline_access',
      resource: RESOURCE,
    };
    for (const [key, value] of Object.entries(extra)) {
      if (value === null) delete params[key];
      else params[key] = value;
    }
    const res = await call('GET', `/oauth/authorize?${new URLSearchParams(params)}`);
    return { res, verifier, state, location: typeof res.headers.location === 'string' ? res.headers.location : '' };
  };
  const requestOf = (location: string) => new URL(location).searchParams.get('request') ?? '';

  const connect = async (user: User, sessionOrg: string, clientId: string, redirectUri: string, decision: { orgIds: string[]; access: string; activeOrgId?: string }) => {
    const auth = await authorize(clientId, redirectUri);
    assert.equal(auth.res.status, 302, auth.res.body);
    const token = await session(user, sessionOrg);
    const decided = await call('POST', '/v1/oauth/consent/decision', { token, json: { request: requestOf(auth.location), allow: true, ...decision } });
    assert.equal(decided.status, 200, decided.body);
    const back = new URL(decided.json.data.redirectTo);
    const code = back.searchParams.get('code')!;
    const tokens = await call('POST', '/oauth/token', {
      form: { grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: clientId, code_verifier: auth.verifier, resource: RESOURCE },
    });
    assert.equal(tokens.status, 200, tokens.body);
    return { tokens: tokens.json as { access_token: string; refresh_token: string; expires_in: number; scope: string }, auth, code, back };
  };
  const probe = (accessToken: string) => call('GET', '/mcp-probe', { token: accessToken });
  const refresh = (clientId: string, refreshToken: string) => call('POST', '/oauth/token', {
    form: { grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId },
  });
  const grantsOf = async (user: User, orgId: string, query = '') => (await call('GET', `/v1/oauth/grants${query}`, { token: await session(user, orgId) })).json.data;

  /* ─── Discovery ─────────────────────────────────────── */

  await t.test('discovery documents derive from APP_URL and allow any origin', async () => {
    const prm = await call('GET', '/.well-known/oauth-protected-resource/mcp', { headers: { origin: 'https://vscode.dev' } });
    assert.equal(prm.status, 200);
    assert.equal(prm.json.resource, RESOURCE);
    assert.deepEqual(prm.json.authorization_servers, [APP_URL]);
    assert.deepEqual(prm.json.scopes_supported, ['read', 'write', 'admin', 'offline_access']);
    assert.equal(prm.headers['access-control-allow-origin'], '*');
    assert.equal(prm.headers['access-control-allow-credentials'], undefined);
    const root = await call('GET', '/.well-known/oauth-protected-resource');
    assert.equal(root.json.resource, RESOURCE);
    const as = await call('GET', '/.well-known/oauth-authorization-server');
    assert.equal(as.json.issuer, APP_URL);
    assert.equal(as.json.authorization_endpoint, `${APP_URL}/oauth/authorize`);
    assert.equal(as.json.token_endpoint, `${APP_URL}/oauth/token`);
    assert.equal(as.json.registration_endpoint, `${APP_URL}/oauth/register`);
    assert.equal(as.json.revocation_endpoint, `${APP_URL}/oauth/revoke`);
    assert.deepEqual(as.json.code_challenge_methods_supported, ['S256']);
    assert.deepEqual(as.json.token_endpoint_auth_methods_supported, ['none']);
    assert.equal(as.json.client_id_metadata_document_supported, true);
    assert.equal(as.json.authorization_response_iss_parameter_supported, true);
    const preflight = await call('OPTIONS', '/oauth/token', { headers: { origin: 'https://inspector.example.test', 'access-control-request-method': 'POST' } });
    assert.equal(preflight.headers['access-control-allow-origin'], '*');
    const dashboardApi = await call('GET', '/v1/oauth/grants', { headers: { origin: 'https://evil.test' } });
    assert.equal(dashboardApi.headers['access-control-allow-origin'], undefined, 'the dashboard API keeps its own CORS');
    const unauth = await probe('hvd_at_unknown');
    assert.equal(unauth.status, 401);
    assert.equal(unauth.headers['www-authenticate'], `Bearer resource_metadata="${APP_URL}/.well-known/oauth-protected-resource/mcp", scope="read write admin offline_access", error="invalid_token"`);
  });

  /* ─── Registration and authorization ────────────────── */

  const REDIRECT = 'https://assistant.example.test/oauth/callback';
  let clientId = '';

  await t.test('dynamic registration', async () => {
    const bad = await call('POST', '/oauth/register', { json: { redirect_uris: ['http://assistant.example.test/cb'] } });
    assert.equal(bad.status, 400);
    assert.equal(bad.json.error, 'invalid_redirect_uri');
    const registered = await call('POST', '/oauth/register', {
      json: { client_name: 'Assistant CLI', redirect_uris: [REDIRECT, 'http://127.0.0.1/callback'], token_endpoint_auth_method: 'client_secret_post' },
    });
    assert.equal(registered.status, 201, registered.body);
    assert.match(registered.json.client_id, /^hvd_dcr_[A-Za-z0-9_-]{24}$/);
    assert.equal(registered.json.token_endpoint_auth_method, 'none', 'no secret is ever issued');
    assert.equal(registered.json.client_secret, undefined);
    clientId = registered.json.client_id;
    const huge = await call('POST', '/oauth/register', { json: { client_name: 'x', redirect_uris: [REDIRECT], pad: 'x'.repeat(9_000) } });
    assert.equal(huge.status, 413, 'body over 8 KB');
  });

  await t.test('authorize: untrusted client or redirect gets an error page, never a redirect', async () => {
    const unknown = await authorize('hvd_dcr_doesnotexist', REDIRECT);
    assert.equal(unknown.res.status, 400);
    assert.equal(unknown.res.headers.location, undefined);
    assert.match(String(unknown.res.headers['content-type']), /text\/html/);
    const foreign = await authorize(clientId, 'https://evil.test/oauth/callback');
    assert.equal(foreign.res.status, 400);
    assert.equal(foreign.res.headers.location, undefined);
    assert.match(foreign.res.body, /did not register this return address/);
    const missingClient = await authorize('', REDIRECT);
    assert.equal(missingClient.res.status, 400);
    const escaped = await authorize(clientId, 'https://evil.test/<script>');
    assert.ok(!escaped.res.body.includes('<script>'), 'nothing from the request is echoed unescaped');
  });

  await t.test('authorize: later errors go back to the app with state and iss', async () => {
    const expectError = async (extra: Record<string, string | null>, error: string) => {
      const { location, state, res } = await authorize(clientId, REDIRECT, extra);
      assert.equal(res.status, 302, JSON.stringify(extra));
      const back = new URL(location);
      assert.equal(`${back.origin}${back.pathname}`, REDIRECT);
      assert.equal(back.searchParams.get('error'), error, JSON.stringify(extra));
      assert.equal(back.searchParams.get('state'), state);
      assert.equal(back.searchParams.get('iss'), APP_URL);
    };
    await expectError({ response_type: 'token' }, 'unsupported_response_type');
    await expectError({ code_challenge: null }, 'invalid_request');
    await expectError({ code_challenge_method: 'plain' }, 'invalid_request');
    await expectError({ code_challenge_method: null }, 'invalid_request');
    await expectError({ scope: 'read openid' }, 'invalid_scope');
    await expectError({ resource: 'https://other.example.test/mcp' }, 'invalid_target');
    const ok = await authorize(clientId, REDIRECT, { resource: null });
    assert.ok(ok.location.startsWith(`${APP_URL}/oauth/consent?request=`), 'a missing resource defaults to the MCP endpoint');
    const loopback = await authorize(clientId, 'http://127.0.0.1:49999/callback');
    assert.equal(loopback.res.status, 302, 'loopback port chosen at run time');
    assert.ok(loopback.location.startsWith(`${APP_URL}/oauth/consent?request=`));
  });

  await t.test('authorize: redirects are never cached, a refused state is not echoed, redirect_uri is required', async () => {
    const failed = await authorize(clientId, REDIRECT, { response_type: 'token' });
    assert.equal(failed.res.status, 302);
    assert.equal(failed.res.headers['cache-control'], 'no-store', 'an error redirect');
    const ok = await authorize(clientId, REDIRECT);
    assert.equal(ok.res.headers['cache-control'], 'no-store', 'the redirect to the consent page');

    const big = await authorize(clientId, REDIRECT, { state: 'x'.repeat(3_000) });
    assert.equal(big.res.status, 302);
    const back = new URL(big.location);
    assert.equal(back.searchParams.get('error'), 'invalid_request');
    assert.equal(back.searchParams.get('state'), null, 'the refused state is not sent back');
    assert.ok(big.location.length < 1_000, `short Location header (${big.location.length})`);

    const single = await call('POST', '/oauth/register', { json: { client_name: 'Single', redirect_uris: ['https://single.example.test/cb'] } });
    assert.equal(single.status, 201, single.body);
    const missing = await authorize(single.json.client_id, 'https://single.example.test/cb', { redirect_uri: null });
    assert.equal(missing.res.status, 400, 'redirect_uri is required, as the token endpoint requires it');
    assert.equal(missing.res.headers.location, undefined);
  });

  /* ─── Consent ───────────────────────────────────────── */

  await t.test('consent API: dashboard sessions only', async () => {
    const { location } = await authorize(clientId, REDIRECT);
    const request = requestOf(location);
    const key = generateApiKey(apiKeySecret);
    await pool.query('INSERT INTO api_keys (id, org_id, name, key_hash, key_prefix, created_by) VALUES (?, ?, ?, ?, ?, ?)', [nanoid(12), orgA, 'k', key.hash, key.prefix, alice.id]);
    const withKey = await call('POST', '/v1/oauth/consent/preview', { json: { request }, headers: { 'x-api-key': key.raw } });
    assert.equal(withKey.status, 403);
    assert.equal(withKey.json.code, 'oauth_dashboard_only');
    const shortLived = await call('POST', '/v1/oauth/consent/preview', { token: await session(alice, orgA, 60), json: { request } });
    assert.equal(shortLived.status, 403, 'a short-lived internal session cannot approve');
    const internal = await call('POST', '/v1/oauth/consent/decision', {
      token: await session(alice, orgA), json: { request, allow: true, orgIds: [orgA], access: 'write' }, headers: { 'x-hovod-internal': 'x' },
    });
    assert.equal(internal.status, 403);
    const anonymous = await call('POST', '/v1/oauth/consent/preview', { json: { request } });
    assert.equal(anonymous.status, 401);
    const asAccessToken = await call('POST', '/v1/oauth/consent/preview', { token: 'hvd_at_whatever', json: { request } });
    assert.equal(asAccessToken.status, 401, 'OAuth access tokens are never accepted on /v1');
  });

  await t.test('consent preview', async () => {
    const { location } = await authorize(clientId, REDIRECT, { scope: 'read write offline_access' });
    const preview = await call('POST', '/v1/oauth/consent/preview', { token: await session(alice, orgA), json: { request: requestOf(location) } });
    assert.equal(preview.status, 200, preview.body);
    const data = preview.json.data;
    assert.deepEqual(data.client, { id: clientId, name: 'Assistant CLI', kind: 'dcr', verified: false, domain: 'assistant.example.test', claimsToBe: null });
    assert.deepEqual(data.redirect, { uri: REDIRECT, host: 'assistant.example.test', kind: 'https' });
    assert.equal(data.requestedAccess, 'write');
    assert.equal(data.defaultAccess, 'write');
    assert.equal(data.currentOrgId, orgA);
    assert.equal(data.user.id, alice.id);
    const byId = Object.fromEntries(data.organizations.map((o: any) => [o.id, o]));
    assert.deepEqual(byId[orgA], { id: orgA, name: 'Acme', role: 'owner', entitlement: 'active', maxAccess: 'admin' });
    assert.deepEqual(byId[orgB], { id: orgB, name: 'Studio', role: 'member', entitlement: 'active', maxAccess: 'write' });
    assert.equal(byId[orgP].entitlement, 'pending');
    assert.equal(data.existingGrant, null);
    const tampered = await call('POST', '/v1/oauth/consent/preview', { token: await session(alice, orgA), json: { request: `${requestOf(location)}x` } });
    assert.equal(tampered.status, 400);
    assert.equal(tampered.json.code, 'oauth_request_invalid');
  });

  await t.test('consent preview: a private-use redirect is shown as its scheme', async () => {
    const spoof = await call('POST', '/oauth/register', { json: { client_name: 'My Helper', redirect_uris: ['evilapp://claude.ai/callback'] } });
    assert.equal(spoof.status, 201, spoof.body);
    const { location } = await authorize(spoof.json.client_id, 'evilapp://claude.ai/callback');
    const preview = await call('POST', '/v1/oauth/consent/preview', { token: await session(alice, orgA), json: { request: requestOf(location) } });
    assert.equal(preview.status, 200, preview.body);
    assert.deepEqual(preview.json.data.redirect, { uri: 'evilapp://claude.ai/callback', host: 'evilapp://', kind: 'private_use' });
    assert.equal(preview.json.data.client.domain, 'evilapp://');
    assert.equal(preview.json.data.client.verified, false);
  });

  await t.test('consent decision: refusal, role cap, membership', async () => {
    const { location, state } = await authorize(clientId, REDIRECT);
    const token = await session(alice, orgA);
    const request = requestOf(location);
    const tooHigh = await call('POST', '/v1/oauth/consent/decision', { token, json: { request, allow: true, orgIds: [orgA, orgB], access: 'admin' } });
    assert.equal(tooHigh.status, 403);
    assert.equal(tooHigh.json.code, 'oauth_access_exceeds_role', 'Full control needs owner or admin everywhere');
    const notMine = await call('POST', '/v1/oauth/consent/decision', { token: await session(dave, orgA), json: { request, allow: true, orgIds: [orgB], access: 'read' } });
    assert.equal(notMine.status, 403);
    assert.equal(notMine.json.code, 'oauth_org_forbidden');
    const empty = await call('POST', '/v1/oauth/consent/decision', { token, json: { request, allow: true, orgIds: [], access: 'read' } });
    assert.equal(empty.status, 400);
    assert.equal(empty.json.code, 'oauth_orgs_required');
    // A refusal needs no organization, whatever the screen still holds.
    for (const extra of [{}, { orgIds: [] }, { orgIds: [], activeOrgId: orgA, access: 'write' }]) {
      const denied = await call('POST', '/v1/oauth/consent/decision', { token, json: { request, allow: false, ...extra } });
      assert.equal(denied.status, 200, `${JSON.stringify(extra)}: ${denied.body}`);
      const back = new URL(denied.json.data.redirectTo);
      assert.equal(back.searchParams.get('error'), 'access_denied');
      assert.equal(back.searchParams.get('state'), state);
      assert.equal(back.searchParams.get('iss'), APP_URL);
      assert.equal(back.searchParams.get('code'), null);
    }
  });

  await t.test('dashboard API: invalid input is a 400 with a code, never a 500', async () => {
    const { location } = await authorize(clientId, REDIRECT);
    const token = await session(alice, orgA);
    const request = requestOf(location);
    const cases: [string, string, Record<string, unknown> | undefined][] = [
      ['POST', '/v1/oauth/consent/preview', {}],
      ['POST', '/v1/oauth/consent/preview', { request: 42 }],
      ['POST', '/v1/oauth/consent/decision', { request }],
      ['POST', '/v1/oauth/consent/decision', { request, allow: 'yes' }],
      ['POST', '/v1/oauth/consent/decision', { request, allow: false, orgIds: 'all' }],
      ['POST', '/v1/oauth/consent/decision', { request, allow: true, orgIds: [orgA], access: 'owner' }],
      ['POST', '/v1/oauth/consent/decision', { request, allow: true, orgIds: [''], access: 'read' }],
      ['GET', '/v1/oauth/grants?org=all', undefined],
      ['DELETE', `/v1/oauth/grants/${'x'.repeat(40)}`, undefined],
      ['GET', '/v1/oauth/grants/abc/activity?limit=0', undefined],
      ['GET', '/v1/oauth/grants/abc/activity?limit=many', undefined],
      ['GET', `/v1/oauth/grants/abc/activity?cursor=${'9'.repeat(30)}`, undefined],
    ];
    for (const [method, path, json] of cases) {
      const res = await call(method, path, { token, json });
      assert.equal(res.status, 400, `${method} ${path} ${JSON.stringify(json)}: ${res.body}`);
      assert.equal(res.json.code, 'oauth_invalid_input', `${method} ${path}`);
      assert.equal(typeof res.json.error, 'string');
    }
    // Protocol endpoints answer in the OAuth format.
    const token400 = await app.inject({ method: 'POST', url: '/oauth/token', headers: { 'content-type': 'application/x-www-form-urlencoded' }, payload: 'grant_type=authorization_code&code=a&code=b' });
    assert.equal(token400.statusCode, 400);
    assert.equal(token400.json().error, 'invalid_request');
    const register400 = await call('POST', '/oauth/register', { json: { redirect_uris: 'https://x.test/cb' } });
    assert.equal(register400.status, 400);
    assert.equal(register400.json.error, 'invalid_redirect_uri');
    const revoke400 = await call('POST', '/oauth/revoke', { json: ['token'] });
    assert.equal(revoke400.status, 400);
    assert.equal(revoke400.json.error, 'invalid_request');
  });

  await t.test('consent and connection responses are never cached', async () => {
    const noStore = (res: { headers: Record<string, unknown>; status: number }, what: string) => {
      assert.equal(res.headers['cache-control'], 'no-store', what);
      assert.equal(res.headers.pragma, 'no-cache', what);
    };
    const { location } = await authorize(clientId, REDIRECT);
    const token = await session(alice, orgA);
    noStore(await call('POST', '/v1/oauth/consent/preview', { token, json: { request: requestOf(location) } }), 'preview');
    const decided = await call('POST', '/v1/oauth/consent/decision', { token, json: { request: requestOf(location), allow: true, orgIds: [orgA], access: 'write' } });
    assert.equal(decided.status, 200, decided.body);
    assert.ok(new URL(decided.json.data.redirectTo).searchParams.get('code'));
    noStore(decided, 'the decision carrying a code');
    noStore(await call('POST', '/v1/oauth/consent/decision', { token, json: { request: 'x', allow: true } }), 'a refused decision');
    noStore(await call('GET', '/v1/oauth/grants', { token }), 'my connections');
    noStore(await call('GET', '/v1/oauth/grants?org=current', { token }), 'the organization view');
    noStore(await call('GET', '/v1/oauth/grants/missing/activity', { token }), 'activity');
    noStore(await call('DELETE', '/v1/oauth/grants/missing', { token }), 'disconnect');
    const discovery = await call('GET', '/.well-known/oauth-authorization-server');
    assert.equal(discovery.headers['cache-control'], 'public, max-age=300', 'discovery documents stay cacheable');
  });

  /* ─── Codes ─────────────────────────────────────────── */

  await t.test('codes: single use, bound to client, redirect and verifier; reuse revokes what they issued', async () => {
    const issue = async () => {
      const auth = await authorize(clientId, REDIRECT);
      const decided = await call('POST', '/v1/oauth/consent/decision', {
        token: await session(alice, orgA), json: { request: requestOf(auth.location), allow: true, orgIds: [orgA], access: 'write' },
      });
      const back = new URL(decided.json.data.redirectTo);
      assert.equal(back.searchParams.get('iss'), APP_URL);
      assert.equal(back.searchParams.get('state'), auth.state);
      return { code: back.searchParams.get('code')!, verifier: auth.verifier };
    };
    const exchange = (code: string, overrides: Record<string, string> = {}, verifier = '') => call('POST', '/oauth/token', {
      form: { grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: clientId, code_verifier: verifier, ...overrides },
    });

    const first = await issue();
    const wrongVerifier = await exchange(first.code, {}, randomToken(32));
    assert.equal(wrongVerifier.status, 400);
    assert.equal(wrongVerifier.json.error, 'invalid_grant');
    assert.equal(wrongVerifier.headers['cache-control'], 'no-store');
    const afterFailure = await exchange(first.code, {}, first.verifier);
    assert.equal(afterFailure.json.error, 'invalid_grant', 'a code that failed a check is spent');

    const second = await issue();
    assert.equal((await exchange(second.code, { redirect_uri: 'http://127.0.0.1/callback' }, second.verifier)).json.error, 'invalid_grant', 'redirect_uri must match');
    const third = await issue();
    assert.equal((await exchange(third.code, { resource: 'https://other.test/mcp' }, third.verifier)).json.error, 'invalid_target');
    const emptyResource = await issue();
    assert.equal((await exchange(emptyResource.code, { resource: '' }, emptyResource.verifier)).json.error, 'invalid_target', 'an empty resource is not the MCP endpoint');

    const fourth = await issue();
    const missing = await call('POST', '/oauth/token', { form: { grant_type: 'authorization_code', code: fourth.code, redirect_uri: REDIRECT, client_id: clientId } });
    assert.equal(missing.json.error, 'invalid_request', 'PKCE verifier is mandatory');

    const good = await issue();
    const tokens = await exchange(good.code, { resource: RESOURCE }, good.verifier);
    assert.equal(tokens.status, 200, tokens.body);
    assert.match(tokens.json.access_token, /^hvd_at_[A-Za-z0-9_-]{43}$/);
    assert.match(tokens.json.refresh_token, /^hvd_rt_[A-Za-z0-9_-]{43}$/);
    assert.equal(tokens.json.token_type, 'Bearer');
    assert.equal(tokens.json.expires_in, 3600);
    assert.equal(tokens.json.scope, 'read write');
    assert.equal((await probe(tokens.json.access_token)).status, 200);

    const [[stored]] = await pool.query<mysql.RowDataPacket[]>('SELECT COUNT(*) AS n FROM oauth_tokens WHERE token_hash IN (?, ?)', [hashSecret(tokens.json.access_token), hashSecret(tokens.json.refresh_token)]);
    assert.equal(Number(stored!.n), 2, 'only hashes are stored');
    const [[plain]] = await pool.query<mysql.RowDataPacket[]>('SELECT COUNT(*) AS n FROM oauth_tokens WHERE token_hash = ?', [tokens.json.access_token]);
    assert.equal(Number(plain!.n), 0);

    const reused = await exchange(good.code, {}, good.verifier);
    assert.equal(reused.json.error, 'invalid_grant');
    assert.equal((await probe(tokens.json.access_token)).status, 401, 'tokens issued from a reused code are revoked');
    assert.equal((await refresh(clientId, tokens.json.refresh_token)).json.error, 'invalid_grant');
    assert.deepEqual(await grantsOf(alice, orgA), [], 'a reused code ends the connection: it is no longer listed');
    const [[ended]] = await pool.query<mysql.RowDataPacket[]>('SELECT g.revoked_at FROM oauth_grants g JOIN oauth_tokens t ON t.grant_id = g.id WHERE t.token_hash = ?', [hashSecret(tokens.json.access_token)]);
    assert.ok(ended!.revoked_at, 'the connection itself is revoked, not only its tokens');

    const otherClient = await call('POST', '/oauth/register', { json: { redirect_uris: [REDIRECT] } });
    const fifth = await issue();
    assert.equal((await exchange(fifth.code, { client_id: otherClient.json.client_id }, fifth.verifier)).json.error, 'invalid_grant', 'issued to another client');

    const expired = await issue();
    await pool.query('UPDATE oauth_codes SET expires_at = ? WHERE code_hash = ?', [new Date(Date.now() - 1_000), hashSecret(expired.code)]);
    assert.equal((await exchange(expired.code, {}, expired.verifier)).json.error, 'invalid_grant', 'codes live 60 s');

    const raced = await issue();
    const both = await Promise.all([exchange(raced.code, {}, raced.verifier), exchange(raced.code, {}, raced.verifier)]);
    assert.deepEqual(both.map((r) => r.status).sort(), [200, 400], 'two exchanges of one code: one wins');
    const winner = both.find((r) => r.status === 200)!;
    assert.equal((await probe(winner.json.access_token)).status, 401, '…and the second presentation revokes what the first obtained');
    assert.deepEqual(await grantsOf(alice, orgA), []);

    assert.equal((await call('POST', '/oauth/token', { form: { grant_type: 'password', client_id: clientId } })).json.error, 'unsupported_grant_type');
    const repeated = await app.inject({ method: 'POST', url: '/oauth/token', headers: { 'content-type': 'application/x-www-form-urlencoded' }, payload: `grant_type=refresh_token&refresh_token=a&refresh_token=b&client_id=${clientId}` });
    assert.equal(repeated.json().error, 'invalid_request', 'repeated parameters are refused');
  });

  /* ─── Main connection ───────────────────────────────── */

  let main = await connect(alice, orgA, clientId, REDIRECT, { orgIds: [orgA, orgB, orgP], access: 'write', activeOrgId: orgA });
  let grantId = '';

  await t.test('principal: organizations, level, role', async () => {
    const res = await probe(main.tokens.access_token);
    assert.equal(res.status, 200);
    const p = res.json.data;
    grantId = p.grantId;
    assert.equal(p.kind, 'oauth');
    assert.equal(p.userId, alice.id);
    assert.equal(p.activeOrg.id, orgA);
    assert.equal(p.activeOrg.name, 'Acme');
    assert.equal(p.role, 'owner');
    assert.equal(p.access, 'write');
    assert.equal(p.effectiveAccess, 'write');
    assert.deepEqual(p.scopes, ['read', 'write']);
    assert.deepEqual([...p.orgIds].sort(), [orgA, orgB, orgP].sort());
    assert.equal(p.memberId, members.get(`${orgA}:${alice.id}`));
    assert.equal(p.client.id, clientId);
    const onApi = await call('GET', '/v1/orgs', { token: main.tokens.access_token });
    assert.equal(onApi.status, 401, 'access tokens only work on /mcp');

    let mine = await grantsOf(alice, orgA);
    for (let i = 0; i < 20 && !mine[0]?.firstUsedAt; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50)); // the usage bump is fire-and-forget
      mine = await grantsOf(alice, orgA);
    }
    assert.equal(mine.length, 1);
    assert.equal(mine[0].id, grantId);
    assert.equal(mine[0].access, 'write');
    assert.equal(mine[0].activeOrgId, orgA);
    assert.deepEqual(mine[0].organizations.map((o: any) => o.id).sort(), [orgA, orgB, orgP].sort());
    assert.ok(mine[0].firstUsedAt, 'first use recorded: "connected"');
    assert.equal(mine[0].user, undefined);

    const preview = await call('POST', '/v1/oauth/consent/preview', { token: await session(alice, orgA), json: { request: requestOf((await authorize(clientId, REDIRECT)).location) } });
    assert.equal(preview.json.data.existingGrant.id, grantId, 'reconnecting shows the existing connection');
    assert.deepEqual([...preview.json.data.existingGrant.orgIds].sort(), [orgA, orgB, orgP].sort());
  });

  await t.test('refresh: rotation, the race window, then family revocation', async () => {
    const first = await refresh(clientId, main.tokens.refresh_token);
    assert.equal(first.status, 200, first.body);
    assert.notEqual(first.json.refresh_token, main.tokens.refresh_token);
    assert.equal((await probe(first.json.access_token)).status, 200);
    assert.equal((await probe(main.tokens.access_token)).status, 200, 'earlier access tokens live until they expire');

    const racing = await refresh(clientId, main.tokens.refresh_token);
    assert.equal(racing.json.error, 'invalid_grant', 'a spent refresh token is refused');
    assert.equal((await probe(first.json.access_token)).status, 200, '…without revoking the family within 30 s');
    assert.equal((await refresh('hvd_dcr_someoneelse', first.json.refresh_token)).json.error, 'invalid_grant', 'bound to its client');

    const parallel = await Promise.all([refresh(clientId, first.json.refresh_token), refresh(clientId, first.json.refresh_token)]);
    assert.deepEqual(parallel.map((r) => r.status).sort(), [200, 400], 'two refreshes racing: one rotates, the other is refused');
    const second = parallel.find((r) => r.status === 200)!;
    assert.equal((await probe(second.json.access_token)).status, 200, 'the race does not revoke the family');
    const otherSignIn = await connect(alice, orgA, clientId, REDIRECT, { orgIds: [orgA, orgB, orgP], access: 'write', activeOrgId: orgA });
    assert.equal((await probe(otherSignIn.tokens.access_token)).status, 200);
    await assert.rejects(
      refreshTokens({ refreshToken: main.tokens.refresh_token, clientId }, new Date(Date.now() + 31_000)),
      (err: any) => err.error === 'invalid_grant',
    );
    assert.equal((await probe(second.json.access_token)).status, 401, 'reuse after 30 s revokes the whole family');
    assert.equal((await refresh(clientId, second.json.refresh_token)).json.error, 'invalid_grant');
    assert.equal((await probe(otherSignIn.tokens.access_token)).status, 401, 'a replayed refresh token ends the whole connection, every sign-in included');
    assert.equal((await refresh(clientId, otherSignIn.tokens.refresh_token)).json.error, 'invalid_grant');
    assert.deepEqual(await grantsOf(alice, orgA), [], '…and it leaves the list of connected assistants');

    const [[row]] = await pool.query<mysql.RowDataPacket[]>('SELECT expires_at FROM oauth_tokens WHERE token_hash = ?', [hashSecret(second.json.refresh_token)]);
    const idleDays = (new Date(row!.expires_at).getTime() - Date.now()) / 86_400_000;
    // TIMESTAMP keeps whole seconds (MySQL rounds the fraction), hence the tolerance.
    assert.ok(idleDays > 89.99 && idleDays < 90.0001, `refresh tokens live 90 days idle (${idleDays})`);

    main = await connect(alice, orgA, clientId, REDIRECT, { orgIds: [orgA, orgB, orgP], access: 'write', activeOrgId: orgA });
    const expiredRefresh = await connect(alice, orgA, clientId, REDIRECT, { orgIds: [orgA, orgB, orgP], access: 'write', activeOrgId: orgA });
    await pool.query('UPDATE oauth_tokens SET expires_at = ? WHERE token_hash = ?', [new Date(Date.now() - 1_000), hashSecret(expiredRefresh.tokens.refresh_token)]);
    assert.equal((await refresh(clientId, expiredRefresh.tokens.refresh_token)).json.error, 'invalid_grant', 'idle for 90 days');
    await pool.query('UPDATE oauth_tokens SET expires_at = ? WHERE token_hash = ?', [new Date(Date.now() - 1_000), hashSecret(expiredRefresh.tokens.access_token)]);
    assert.equal((await probe(expiredRefresh.tokens.access_token)).status, 401, 'access tokens live one hour');
    assert.equal((await probe(main.tokens.access_token)).status, 200, 'other sign-ins of the same connection are untouched');
  });

  await t.test('racing presentations never end in a server error (deadlocks are retried)', async () => {
    for (let i = 0; i < 15; i++) {
      const pair = await connect(alice, orgA, clientId, REDIRECT, { orgIds: [orgA, orgB, orgP], access: 'write', activeOrgId: orgA });
      const statuses = (await Promise.all([refresh(clientId, pair.tokens.refresh_token), refresh(clientId, pair.tokens.refresh_token), refresh(clientId, pair.tokens.refresh_token)]))
        .map((r) => r.status).sort();
      assert.deepEqual(statuses, [200, 400, 400], `refresh race ${i + 1}`);
    }
    main = await connect(alice, orgA, clientId, REDIRECT, { orgIds: [orgA, orgB, orgP], access: 'write', activeOrgId: orgA });
  });

  await t.test('revocation endpoint', async () => {
    const extra = await connect(alice, orgA, clientId, REDIRECT, { orgIds: [orgA, orgB, orgP], access: 'write', activeOrgId: orgA });
    const unknown = await call('POST', '/oauth/revoke', { form: { token: 'hvd_rt_nothing', client_id: clientId } });
    assert.equal(unknown.status, 200, 'always 200');
    const otherClient = await call('POST', '/oauth/revoke', { form: { token: extra.tokens.access_token, client_id: 'hvd_dcr_other' } });
    assert.equal(otherClient.status, 200);
    assert.equal((await probe(extra.tokens.access_token)).status, 200, 'a token of another client is not revoked');
    await call('POST', '/oauth/revoke', { form: { token: extra.tokens.access_token, token_type_hint: 'access_token', client_id: clientId } });
    assert.equal((await probe(extra.tokens.access_token)).status, 401);
    await call('POST', '/oauth/revoke', { form: { token: extra.tokens.refresh_token } });
    assert.equal((await refresh(clientId, extra.tokens.refresh_token)).json.error, 'invalid_grant');
    assert.equal((await probe(main.tokens.access_token)).status, 200, 'the other sign-in keeps the connection alive');
    assert.equal((await call('POST', '/oauth/revoke', { form: {} })).json.error, 'invalid_request');
  });

  await t.test('organization switching and activity', async () => {
    assert.equal(await oauth.switchActiveOrg(grantId, 'not-an-org'), null);
    const outsider = await newOrg('Outside', dave);
    assert.equal(await oauth.switchActiveOrg(grantId, outsider), null, 'only organizations of the connection');
    assert.deepEqual(await oauth.switchActiveOrg(grantId, orgB), { id: orgB, name: 'Studio' });
    const p = (await probe(main.tokens.access_token)).json.data;
    assert.equal(p.activeOrg.id, orgB);
    assert.equal(p.role, 'member');
    assert.equal(p.memberId, members.get(`${orgB}:${alice.id}`));
    const listed = await oauth.grantOrganizations(grantId);
    assert.equal(listed!.activeOrgId, orgB);
    assert.equal(listed!.organizations.length, 3);

    await oauth.recordActivity({ grantId, orgId: orgA, tool: 'delete_video', targetId: 'abcdefghijkl', targetTitle: 'Q4‮ launch', outcome: 'success' });
    await oauth.recordActivity({ grantId, orgId: orgB, tool: 'update_video', targetId: 'mnopqrstuvwx', targetTitle: 'Teaser', outcome: 'error', errorCode: 'storage_limit' });
    await oauth.recordActivity({ grantId, orgId: orgB, tool: 'update_video', outcome: 'declined' });
    await oauth.recordActivity({ grantId: 'missing', orgId: orgB, tool: 'x', outcome: 'success' });

    const all = await call('GET', `/v1/oauth/grants/${grantId}/activity?limit=2`, { token: await session(alice, orgA) });
    assert.equal(all.status, 200);
    assert.equal(all.json.data.length, 2);
    assert.equal(all.json.data[0].outcome, 'declined', 'newest first');
    assert.equal(all.json.pagination.hasMore, true);
    const next = await call('GET', `/v1/oauth/grants/${grantId}/activity?limit=2&cursor=${all.json.pagination.nextCursor}`, { token: await session(alice, orgA) });
    assert.equal(next.json.data.length, 1);
    assert.equal(next.json.data[0].tool, 'delete_video');
    assert.equal(next.json.data[0].targetTitle, 'Q4 launch');
    assert.deepEqual(next.json.data[0].organization, { id: orgA, name: 'Acme' });
    assert.equal(next.json.pagination.hasMore, false);

    const admin = await call('GET', `/v1/oauth/grants/${grantId}/activity`, { token: await session(carol, orgA) });
    assert.deepEqual(admin.json.data.map((a: any) => a.organization.id), [orgA], 'an admin sees what happened in their organization');
    const otherOwner = await call('GET', `/v1/oauth/grants/${grantId}/activity`, { token: await session(bob, orgB) });
    assert.deepEqual(otherOwner.json.data.map((a: any) => a.organization.id), [orgB, orgB]);
    const member = await call('GET', `/v1/oauth/grants/${grantId}/activity`, { token: await session(dave, orgA) });
    assert.equal(member.status, 404, 'members do not see other people’s connections');

    const eve = await newUser('eve');
    const orgE = await newOrg('Elsewhere', eve);
    await addMember(orgE, eve, 'owner');
    const unrelated = await call('GET', `/v1/oauth/grants/${grantId}/activity`, { token: await session(eve, orgE) });
    const missing = await call('GET', '/v1/oauth/grants/doesnotexist/activity', { token: await session(eve, orgE) });
    assert.equal(unrelated.status, 404, 'an owner of an unrelated organization cannot tell the connection exists');
    assert.equal(missing.status, 404);
    assert.deepEqual(unrelated.json, missing.json, 'same answer as for a connection that does not exist');
  });

  await t.test('organization view for owners and admins', async () => {
    const forAdmin = await grantsOf(carol, orgA, '?org=current');
    assert.equal(forAdmin.length, 1);
    assert.equal(forAdmin[0].id, grantId);
    assert.deepEqual(forAdmin[0].user, { id: alice.id, name: 'alice', email: alice.email });
    assert.deepEqual(forAdmin[0].organizations.map((o: any) => o.id), [orgA], 'other organizations of the connection stay private');
    const forMember = await call('GET', '/v1/oauth/grants?org=current', { token: await session(dave, orgA) });
    assert.equal(forMember.status, 403);
    assert.deepEqual(await grantsOf(carol, orgA), [], 'carol has no connection of her own');
  });

  await t.test('organization view: nothing about the other organizations of a connection', async () => {
    const REDIRECT2 = 'https://second.example.test/oauth/callback';
    const registered = await call('POST', '/oauth/register', { json: { client_name: 'Second Assistant', redirect_uris: [REDIRECT2] } });
    assert.equal(registered.status, 201, registered.body);
    const secondId = registered.json.client_id;
    await connect(alice, orgA, secondId, REDIRECT2, { orgIds: [orgA, orgP], access: 'write', activeOrgId: orgP });

    const res = await call('GET', '/v1/oauth/grants?org=current', { token: await session(carol, orgA) });
    assert.equal(res.status, 200, res.body);
    const view = res.json.data.find((g: any) => g.client.id === secondId);
    assert.ok(view, 'the connection covers the organization');
    assert.equal(view.activeOrgId, null, 'another organization is active: its id is not shown');
    assert.deepEqual(view.organizations, [{ id: orgA, name: 'Acme', role: 'owner', active: false }]);
    const mainView = res.json.data.find((g: any) => g.id === grantId);
    assert.equal(mainView.activeOrgId, null, 'the main connection is active in Studio');
    assert.ok(!res.body.includes(orgP) && !res.body.includes(orgB), 'no other organization is named anywhere');

    const own = (await grantsOf(alice, orgA)).find((g: any) => g.client.id === secondId);
    assert.equal(own.activeOrgId, orgP, 'the connection’s owner still sees which organization is active');
    assert.deepEqual(await oauth.switchActiveOrg(own.id, orgA), { id: orgA, name: 'Acme' });
    const nowActive = (await grantsOf(carol, orgA, '?org=current')).find((g: any) => g.id === own.id);
    assert.equal(nowActive.activeOrgId, orgA, 'shown when it is the current organization');

    const removed = await call('DELETE', `/v1/oauth/grants/${own.id}`, { token: await session(alice, orgA) });
    assert.equal(removed.status, 200, removed.body);
  });

  /* ─── Ending connections ────────────────────────────── */

  await t.test('member removal: 401 at once, refresh moves to an organization still granted', async () => {
    assert.equal((await probe(main.tokens.access_token)).json.data.activeOrg.id, orgB);
    const removed = await call('DELETE', `/v1/orgs/${orgB}/members/${members.get(`${orgB}:${alice.id}`)}`, { token: await session(bob, orgB) });
    assert.equal(removed.status, 200, removed.body);
    assert.equal((await probe(main.tokens.access_token)).status, 401, 'removed from the active organization');
    const [[left]] = await pool.query<mysql.RowDataPacket[]>('SELECT COUNT(*) AS n FROM oauth_grant_orgs WHERE grant_id = ? AND org_id = ?', [grantId, orgB]);
    assert.equal(Number(left!.n), 0, 'the grant loses the organization with the membership');
    const refreshed = await refresh(clientId, main.tokens.refresh_token);
    assert.equal(refreshed.status, 200, refreshed.body);
    main = { ...main, tokens: refreshed.json };
    const p = (await probe(main.tokens.access_token)).json.data;
    assert.equal(p.activeOrg.id, orgA, 'the next granted organization becomes active');
    assert.deepEqual([...p.orgIds].sort(), [orgA, orgP].sort());

    await addMember(orgB, alice, 'member');
    assert.equal(await oauth.switchActiveOrg(grantId, orgB), null, 'joining again does not revive the old grant');
  });

  await t.test('an admin removes their organization from someone else’s connection', async () => {
    const res = await call('DELETE', `/v1/oauth/grants/${grantId}`, { token: await session(carol, orgA) });
    assert.equal(res.status, 200, res.body);
    assert.deepEqual(res.json.data, { id: grantId, revoked: false, removedOrgId: orgA });
    assert.equal((await probe(main.tokens.access_token)).status, 401);
    const refreshed = await refresh(clientId, main.tokens.refresh_token);
    assert.equal(refreshed.status, 200);
    main = { ...main, tokens: refreshed.json };
    const p = (await probe(main.tokens.access_token)).json.data;
    assert.equal(p.activeOrg.id, orgP, 'a pending organization can still be read');
    assert.equal(p.effectiveAccess, 'write');
    const notAdmin = await call('DELETE', `/v1/oauth/grants/${grantId}`, { token: await session(dave, orgA) });
    assert.equal(notAdmin.status, 404);
  });

  await t.test('sign out everywhere disconnects assistants', async () => {
    const res = await call('POST', '/v1/auth/logout-all', { token: await session(alice, orgA) });
    assert.equal(res.status, 200);
    assert.equal((await probe(main.tokens.access_token)).status, 401);
    assert.equal((await refresh(clientId, main.tokens.refresh_token)).json.error, 'invalid_grant');
    assert.deepEqual(await grantsOf(alice, orgA), []);
  });

  await t.test('reconnecting after sign-out starts fresh: old tokens stay dead', async () => {
    const stale = main.tokens;
    const fresh = await connect(alice, orgA, clientId, REDIRECT, { orgIds: [orgA], access: 'read' });
    assert.equal((await probe(fresh.tokens.access_token)).status, 200);
    assert.equal(fresh.tokens.scope, 'read');
    assert.equal((await probe(stale.access_token)).status, 401);
    assert.equal((await refresh(clientId, stale.refresh_token)).json.error, 'invalid_grant');
    const mine = await grantsOf(alice, orgA);
    assert.equal(mine.length, 1);
    assert.equal(mine[0].id, grantId, 'same connection row (one per user and app)');
    assert.equal(mine[0].access, 'read');

    const changed = await call('POST', '/v1/auth/change-password', { token: await session(alice, orgA), json: { currentPassword: alice.password, newPassword: 'another-password-1' } });
    assert.equal(changed.status, 200, changed.body);
    alice.password = 'another-password-1';
    assert.equal((await probe(fresh.tokens.access_token)).status, 401, 'a password change disconnects assistants');

    const again = await connect(alice, orgA, clientId, REDIRECT, { orgIds: [orgA], access: 'write' });
    const { resetUrl } = await createPasswordReset(alice.id);
    const reset = await call('POST', '/v1/auth/reset-password', { json: { token: resetUrl.split('/').pop(), password: 'third-password-1' } });
    assert.equal(reset.status, 200, reset.body);
    assert.equal((await probe(again.tokens.access_token)).status, 401, 'a password reset disconnects assistants');
  });

  await t.test('the owner disconnects (from a pending organization: consent and disconnection need no subscription)', async () => {
    const live = await connect(alice, orgP, clientId, REDIRECT, { orgIds: [orgA, orgP], access: 'write' });
    const someoneElse = await call('DELETE', `/v1/oauth/grants/${grantId}`, { token: await session(bob, orgB) });
    assert.equal(someoneElse.status, 404, 'bob is not an admin of any organization of this connection');
    const res = await call('DELETE', `/v1/oauth/grants/${grantId}`, { token: await session(alice, orgP) });
    assert.deepEqual(res.json.data, { id: grantId, revoked: true, removedOrgId: null });
    assert.equal((await probe(live.tokens.access_token)).status, 401);
    assert.equal((await refresh(clientId, live.tokens.refresh_token)).json.error, 'invalid_grant');
    assert.deepEqual(await grantsOf(alice, orgA), []);
    assert.equal((await call('DELETE', `/v1/oauth/grants/${grantId}`, { token: await session(alice, orgA) })).status, 404);
  });

  await t.test('removal from the only organization ends in 401 and invalid_grant', async () => {
    const only = await connect(dave, orgA, clientId, REDIRECT, { orgIds: [orgA], access: 'write' });
    assert.equal((await probe(only.tokens.access_token)).status, 200);
    const removed = await call('DELETE', `/v1/orgs/${orgA}/members/${members.get(`${orgA}:${dave.id}`)}`, { token: await session(alice, orgA) });
    assert.equal(removed.status, 200, removed.body);
    assert.equal((await probe(only.tokens.access_token)).status, 401);
    assert.equal((await refresh(clientId, only.tokens.refresh_token)).json.error, 'invalid_grant');
  });

  await t.test('a connection left without any organization stays dead when its user connects again', async () => {
    const frank = await newUser('frank');
    const own = await newOrg('Frankly', frank);
    await addMember(own, frank, 'owner');
    await addMember(orgB, frank, 'admin');
    const old = await connect(frank, orgB, clientId, REDIRECT, { orgIds: [orgB], access: 'admin' });
    assert.equal((await probe(old.tokens.access_token)).status, 200);
    const removed = await call('DELETE', `/v1/orgs/${orgB}/members/${members.get(`${orgB}:${frank.id}`)}`, { token: await session(bob, orgB) });
    assert.equal(removed.status, 200, removed.body);
    assert.equal((await probe(old.tokens.access_token)).status, 401);

    // Neither a refresh nor the nightly cleanup has touched the connection: connecting again must not revive it.
    const fresh = await connect(frank, own, clientId, REDIRECT, { orgIds: [own], access: 'admin' });
    assert.equal((await probe(fresh.tokens.access_token)).status, 200);
    assert.equal((await probe(old.tokens.access_token)).status, 401, 'the old access token does not come back on the new organization');
    assert.equal((await refresh(clientId, old.tokens.refresh_token)).json.error, 'invalid_grant', 'nor does the old refresh token');
    assert.equal((await probe(fresh.tokens.access_token)).status, 200, 'the new sign-in is unaffected');
    const [[row]] = await pool.query<mysql.RowDataPacket[]>(
      'SELECT COUNT(*) AS n FROM oauth_tokens t JOIN oauth_grants g ON g.id = t.grant_id WHERE g.user_id = ? AND t.revoked_at IS NULL AND t.token_hash IN (?, ?)',
      [frank.id, hashSecret(old.tokens.access_token), hashSecret(old.tokens.refresh_token)],
    );
    assert.equal(Number(row!.n), 0, 'the old tokens are revoked in the database');

    // Re-invited to the organization: same rule.
    await addMember(orgB, frank, 'admin');
    const again = await connect(frank, orgB, clientId, REDIRECT, { orgIds: [orgB], access: 'admin' });
    await call('DELETE', `/v1/orgs/${orgB}/members/${members.get(`${orgB}:${frank.id}`)}`, { token: await session(bob, orgB) });
    await addMember(orgB, frank, 'admin');
    const third = await connect(frank, orgB, clientId, REDIRECT, { orgIds: [orgB], access: 'admin' });
    assert.equal((await probe(third.tokens.access_token)).status, 200);
    assert.equal((await probe(again.tokens.access_token)).status, 401, 'tokens of the removed membership stay dead after a new invitation');
    assert.equal((await refresh(clientId, again.tokens.refresh_token)).json.error, 'invalid_grant');

    // A code issued before the removal does not mint tokens afterwards.
    const auth = await authorize(clientId, REDIRECT);
    const decided = await call('POST', '/v1/oauth/consent/decision', {
      token: await session(frank, orgB), json: { request: requestOf(auth.location), allow: true, orgIds: [orgB], access: 'write' },
    });
    const code = new URL(decided.json.data.redirectTo).searchParams.get('code')!;
    await call('DELETE', `/v1/orgs/${orgB}/members/${members.get(`${orgB}:${frank.id}`)}`, { token: await session(bob, orgB) });
    const late = await call('POST', '/oauth/token', {
      form: { grant_type: 'authorization_code', code, redirect_uri: REDIRECT, client_id: clientId, code_verifier: auth.verifier },
    });
    assert.equal(late.json.error, 'invalid_grant', 'the connection lost its only organization before the exchange');
    assert.deepEqual(await grantsOf(frank, own), [], 'and it is over');
  });

  await t.test('demotion lowers the effective level at once', async () => {
    const conn = await connect(carol, orgA, clientId, REDIRECT, { orgIds: [orgA], access: 'admin' });
    assert.equal((await probe(conn.tokens.access_token)).json.data.effectiveAccess, 'admin');
    await pool.query('UPDATE org_members SET role = ? WHERE id = ?', ['member', members.get(`${orgA}:${carol.id}`)]);
    oauth.clearPrincipalCache();
    const p = (await probe(conn.tokens.access_token)).json.data;
    assert.equal(p.access, 'admin');
    assert.equal(p.effectiveAccess, 'write');
    assert.deepEqual(p.scopes, ['read', 'write']);
  });

  /* ─── CIMD clients ──────────────────────────────────── */

  await t.test('CIMD client: fetched, verified, cached, then stale for up to 7 days', async () => {
    const cimdId = 'https://claude.ai/oauth/claude-code-client-metadata';
    let fetches = 0;
    let failing = false;
    setCimdFetcher(async (url) => {
      fetches++;
      if (failing) throw new Error('down');
      assert.equal(String(url), cimdId);
      return serve({ client_id: cimdId, client_name: 'Claude Code', redirect_uris: ['http://localhost/callback', 'http://127.0.0.1/callback'], token_endpoint_auth_method: 'none' })();
    });
    const conn = await connect(alice, orgA, cimdId, 'http://localhost:54545/callback', { orgIds: [orgA], access: 'write' });
    assert.equal(fetches, 1);
    assert.equal((await probe(conn.tokens.access_token)).json.data.client.kind, 'cimd');
    const preview = await call('POST', '/v1/oauth/consent/preview', { token: await session(alice, orgA), json: { request: requestOf((await authorize(cimdId, 'http://127.0.0.1:1234/callback')).location) } });
    // A loopback address listed in the https document: verified by the document's domain, returning to this computer.
    assert.deepEqual(preview.json.data.client, { id: cimdId, name: 'Claude Code', kind: 'cimd', verified: true, domain: 'claude.ai', claimsToBe: null });
    assert.deepEqual(preview.json.data.redirect, { uri: 'http://127.0.0.1:1234/callback', host: '127.0.0.1:1234', kind: 'loopback' });
    assert.equal(fetches, 1, 'served from the cache');

    failing = true;
    const inAnHour = new Date(Date.now() + 3_700_000);
    assert.equal((await resolveClient(cimdId, inAnHour)).clientId, cimdId, 'refresh failed: the cached copy is used');
    assert.equal(fetches, 2);
    await assert.rejects(resolveClient(cimdId, new Date(Date.now() + 8 * 86_400_000)), (err: any) => err.error === 'invalid_client', 'after 7 days a failing document is refused');

    const neverFetched = await authorize('https://new.example.test/client.json', 'https://new.example.test/cb');
    assert.equal(neverFetched.res.status, 400, 'a client never fetched is refused');
    assert.match(neverFetched.res.body, /could not be fetched/);
    setCimdFetcher(null);
    const privateTarget = await authorize('https://localhost/client.json', 'https://localhost/cb');
    assert.equal(privateTarget.res.status, 400);
    assert.match(privateTarget.res.body, /not a public address|could not be fetched/);
  });

  /* ─── Limits and cleanup ────────────────────────────── */

  await t.test('DCR limits: 10 per IP per hour, 500 per day overall', async () => {
    const limiter = new SlidingWindowLimiter(10, 3_600_000);
    for (let i = 0; i < 10; i++) await checkRegistrationBudget('198.51.100.7', limiter);
    await assert.rejects(checkRegistrationBudget('198.51.100.7', limiter), (err: any) => err instanceof RegistrationLimitError && err.status === 429);

    const [[count]] = await pool.query<mysql.RowDataPacket[]>("SELECT COUNT(*) AS n FROM oauth_clients WHERE kind = 'dcr'");
    const rows = Array.from({ length: 500 - Number(count!.n) }, (_, i) => {
      const id = `hvd_dcr_bulk${i}`;
      return [nanoid(16), id, sha256Hex(id), 'dcr', '["https://x.test/cb"]'];
    });
    await pool.query('INSERT INTO oauth_clients (id, client_id, client_id_hash, kind, redirect_uris) VALUES ?', [rows]);
    const blocked = await call('POST', '/oauth/register', { json: { redirect_uris: [REDIRECT] }, headers: { 'x-forwarded-for': '203.0.113.9' } });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.json.error, 'temporarily_unavailable');
    assert.ok(blocked.headers['retry-after']);
  });

  await t.test('daily cleanup purges unused registrations, dead tokens and old activity', async () => {
    const tomorrow = new Date(Date.now() + 25 * 3_600_000);
    const summary = await purgeOAuthState(pool, tomorrow);
    // Two registrations led to a connection (the main assistant and the second one); the rest go.
    assert.ok(summary.clients >= 498, `unused registrations purged (${summary.clients})`);
    const [[kept]] = await pool.query<mysql.RowDataPacket[]>('SELECT COUNT(*) AS n FROM oauth_clients WHERE client_id = ?', [clientId]);
    assert.equal(Number(kept!.n), 1, 'a registration with connections is kept');
    await pool.query('UPDATE mcp_activity SET created_at = ? WHERE tool = ?', [new Date(Date.now() - 31 * 86_400_000), 'delete_video']);
    const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000);
    const idle = 'https://idle.example.test/oauth/client.json';
    await pool.query(
      'INSERT INTO oauth_clients (id, client_id, client_id_hash, kind, redirect_uris, fetched_at, cache_until, created_at, last_used_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [nanoid(16), idle, sha256Hex(idle), 'cimd', '["https://idle.example.test/cb"]', twoDaysAgo, twoDaysAgo, twoDaysAgo, twoDaysAgo],
    );
    const later = await purgeOAuthState(pool);
    assert.equal(later.activity, 1, 'activity is kept 30 days');
    const [[idleLeft]] = await pool.query<mysql.RowDataPacket[]>('SELECT COUNT(*) AS n FROM oauth_clients WHERE client_id_hash = ?', [sha256Hex(idle)]);
    assert.equal(Number(idleLeft!.n), 0, 'a metadata document nobody connected with is dropped after a day');
    const [[cimdKept]] = await pool.query<mysql.RowDataPacket[]>("SELECT COUNT(*) AS n FROM oauth_clients WHERE kind = 'cimd' AND client_id = ?", ['https://claude.ai/oauth/claude-code-client-metadata']);
    assert.equal(Number(cimdKept!.n), 1, 'a document with connections is kept');
  });
});

