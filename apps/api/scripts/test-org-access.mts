#!/usr/bin/env tsx
/**
 * Organization access: what a member keeps after leaving an org (and after
 * joining it again), which org a mutation is checked against, who may grant
 * the admin role, how stored API-key scopes are read, and how the session
 * cache behaves around concurrent removals.
 *
 *   npx tsx apps/api/scripts/test-org-access.mts      # scope decoding only
 *   HOVOD_TEST_DATABASE_URL=mysql://root:root@127.0.0.1:33307/mysql \
 *     npx tsx apps/api/scripts/test-org-access.mts
 *
 * With HOVOD_TEST_DATABASE_URL (a server that allows CREATE DATABASE), a fresh
 * `hovod_org_access_test` database is migrated and the real auth hook,
 * entitlement guard and asset / playback / org / auth routes run in-process in
 * cloud mode (Stripe and Redis are never contacted) against two users' worth of
 * organizations.
 */
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import mysql from 'mysql2/promise';
import { decodeScopes, scopesAllowWrite } from '../src/services/cloud.js';

/* ─── Scope decoding (no database) ───────────────────────── */

test('API key scopes: only a SQL NULL is a legacy full-access key', () => {
  assert.equal(decodeScopes(null), null);
  assert.equal(decodeScopes(undefined), null);
  assert.equal(scopesAllowWrite(null), true);
  assert.equal(scopesAllowWrite(undefined), true);
});

test('API key scopes: MySQL (parsed) and MariaDB (text) values decode the same way', () => {
  for (const raw of [['read', 'write'], '["read","write"]', Buffer.from('["read","write"]'), ['write']]) {
    assert.equal(scopesAllowWrite(raw), true, `${String(raw)} may write`);
  }
  assert.deepEqual(decodeScopes('["read","write"]'), ['read', 'write']);
  for (const raw of [['read'], '["read"]', Buffer.from('["read"]')]) {
    assert.deepEqual(decodeScopes(raw), ['read']);
    assert.equal(scopesAllowWrite(raw), false, `${String(raw)} is read-only`);
  }
});

test('API key scopes: empty or unreadable values never grant write', () => {
  const invalid: unknown[] = [
    [], '[]', '', '   ', 'not json', 'write', '"write"', 'null', '{}', '{"write":true}', {}, { 0: 'write' },
    ['write', 1], '["write",null]', [['write']], 42, true, 'WRITE', '["WRITE"]',
  ];
  for (const raw of invalid) {
    assert.equal(scopesAllowWrite(raw), false, `${JSON.stringify(raw)} must not write`);
    assert.notEqual(decodeScopes(raw), null, `${JSON.stringify(raw)} is not a legacy key`);
  }
  assert.deepEqual(decodeScopes('not json'), []);
  assert.deepEqual(decodeScopes('{}'), []);
  assert.deepEqual(decodeScopes(['write', 1]), []);
});

/* ─── HTTP behaviour against a real database ─────────────── */

const ROOT_URL = process.env.HOVOD_TEST_DATABASE_URL;
const DB_NAME = 'hovod_org_access_test';
const JWT_SECRET = 'org-access-secret-'.repeat(3);

test('organization access over HTTP', { skip: ROOT_URL ? false : 'HOVOD_TEST_DATABASE_URL not set' }, async (t) => {
  const dbUrl = new URL(ROOT_URL!);
  dbUrl.pathname = `/${DB_NAME}`;
  {
    const c = await mysql.createConnection(ROOT_URL!);
    await c.query(`DROP DATABASE IF EXISTS \`${DB_NAME}\``);
    await c.query(`CREATE DATABASE \`${DB_NAME}\``);
    await c.end();
  }

  // The API module tree validates env at import time.
  Object.assign(process.env, {
    DATABASE_URL: dbUrl.toString(),
    REDIS_URL: 'redis://127.0.0.1:1', // never used: no request below reaches a queue
    S3_ENDPOINT: 'http://127.0.0.1:9000', S3_REGION: 'us-east-1', S3_BUCKET: 'hovod-vod',
    S3_ACCESS_KEY_ID: 'x', S3_SECRET_ACCESS_KEY: 'y', S3_PUBLIC_BASE_URL: 'http://127.0.0.1:9000/hovod-vod',
    JWT_SECRET,
    NODE_ENV: 'test',
    HOVOD_CLOUD: 'true', APP_URL: 'https://app.example.test',
    STRIPE_SECRET_KEY: 'sk_test_placeholder', STRIPE_WEBHOOK_SECRET: 'whsec_placeholder',
    STRIPE_PRICE_PRO: 'price_pro_test', STRIPE_PRICE_BUSINESS: 'price_biz_test',
    RESEND_API_KEY: 're_placeholder', EMAIL_FROM: 'Hovod <no-reply@example.test>',
  });

  const { transcodeQueue, analyticsQueue } = await import('../src/queue.js');
  for (const queue of [transcodeQueue, analyticsQueue]) queue.on('error', () => {});
  const Fastify = (await import('fastify')).default;
  const { pool, runMigrations } = await import('../src/db.js');
  const { apiKeySecret } = await import('../src/env.js');
  const { signJwt, generateApiKey, hashPassword } = await import('../src/services/cloud.js');
  const { registerErrorHandler } = await import('../src/middleware/error-handler.js');
  const { registerAuth, SESSION_CACHE_TTL_MS } = await import('../src/middleware/auth.js');
  const { registerEntitlementGuard } = await import('../src/services/entitlements.js');
  const { assetRoutes } = await import('../src/routes/assets.js');
  const { playbackRoutes } = await import('../src/routes/playback.js');
  const { orgRoutes } = await import('../src/routes/orgs.js');
  const { authRoutes } = await import('../src/routes/auth.js');
  const { invitationRoutes } = await import('../src/routes/invitations.js');

  await runMigrations({ info() {}, warn() {} });

  const app = Fastify({ logger: false });
  registerErrorHandler(app);
  registerAuth(app);
  registerEntitlementGuard(app);
  for (const routes of [assetRoutes, playbackRoutes, orgRoutes, authRoutes, invitationRoutes]) await app.register(routes);
  await app.ready();

  // Invitation emails go to Resend: answer locally instead.
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.startsWith('https://api.resend.com/')) {
      return new Response(JSON.stringify({ id: 'email_test' }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return realFetch(input, init);
  }) as typeof fetch;

  t.after(async () => {
    globalThis.fetch = realFetch;
    await app.close();
    await Promise.allSettled([transcodeQueue.close(), analyticsQueue.close()]);
    await pool.end();
  });

  /* ─── Fixtures ─── */

  const q = (sql: string, params: unknown[] = []) => pool.query(sql, params);
  const one = async (sql: string, params: unknown[] = []) => {
    const [rows] = await pool.query(sql, params) as unknown as [Record<string, unknown>[]];
    return rows[0];
  };

  const INVITEE_PASSWORD = 'invitee password';
  for (const id of [
    'u_owner', 'u_member', 'u_multi', 'u_out', 'u_temp', 'u_plain', 'u_replica',
    'u_inv', 'u_rejoin', 'u_race', 'u_case', 'u_tgt',
  ]) {
    await q('INSERT INTO users (id, email, password_hash, name) VALUES (?, ?, ?, ?)',
      [id, `${id}@example.test`, id === 'u_inv' ? hashPassword(INVITEE_PASSWORD) : 'x', id]);
  }
  // A, B, J and X are paid up; RO's subscription was canceled (read-only).
  for (const [id, owner, status] of [
    ['org_a', 'u_owner', 'active'], ['org_b', 'u_member', 'active'],
    ['org_ro', 'u_multi', 'canceled'], ['org_x', 'u_out', 'active'], ['org_j', 'u_owner', 'active'],
  ] as const) {
    await q("INSERT INTO organizations (id, name, slug, owner_id, plan, subscription_status) VALUES (?, ?, ?, ?, 'business', ?)",
      [id, id, id, owner, status]);
  }
  const memberIds = new Map<string, string>();
  for (const [org, user, role] of [
    ['org_a', 'u_owner', 'owner'], ['org_a', 'u_member', 'admin'], ['org_a', 'u_multi', 'admin'],
    ['org_a', 'u_temp', 'admin'], ['org_a', 'u_plain', 'member'], ['org_a', 'u_replica', 'member'],
    ['org_a', 'u_tgt', 'admin'],
    ['org_b', 'u_member', 'owner'], ['org_ro', 'u_multi', 'owner'], ['org_x', 'u_out', 'owner'],
    ['org_x', 'u_inv', 'member'], ['org_x', 'u_rejoin', 'member'],
    ['org_j', 'u_owner', 'owner'], ['org_j', 'u_inv', 'member'], ['org_j', 'u_rejoin', 'admin'],
    ['org_j', 'u_race', 'member'], ['org_j', 'u_case', 'member'],
  ] as const) {
    const id = `m_${org}_${user}`;
    memberIds.set(`${org}/${user}`, id);
    await q('INSERT INTO org_members (id, org_id, user_id, role) VALUES (?, ?, ?, ?)', [id, org, user, role]);
  }
  // Joined an hour ago: older-format tokens issued since then belong to this membership.
  await q("UPDATE org_members SET created_at = UTC_TIMESTAMP() - INTERVAL 1 HOUR WHERE id = 'm_org_j_u_rejoin'");
  const PLAYBACK_ID = 'pbOrgAccessAsset';
  await q("INSERT INTO assets (id, org_id, title, status, playback_id) VALUES ('asset_a', 'org_a', 'Asset A', 'ready', ?)", [PLAYBACK_ID]);

  /** A token as the API issues it: bound to the user's membership of the org. */
  const jwt = (userId: string, orgId: string, tv = 0) =>
    signJwt({ sub: userId, org: orgId, mid: memberIds.get(`${orgId}/${userId}`) ?? 'none', tv }, JWT_SECRET);
  /** A token in the format issued before tokens named their membership (no `mid`). */
  const legacyJwt = (userId: string, orgId: string, issuedSecondsAgo: number) => {
    const now = Math.floor(Date.now() / 1000);
    const enc = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const data = `${enc({ alg: 'HS256', typ: 'JWT' })}.${enc({ sub: userId, org: orgId, tv: 0, iat: now - issuedSecondsAgo, exp: now + 3600 })}`;
    return `${data}.${createHmac('sha256', JWT_SECRET).update(data).digest('base64url')}`;
  };
  const claimsOf = (token: string) => JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()) as Record<string, unknown>;

  /**
   * Hold the result of the first pool query matching `match` until `release()`:
   * the query has already read the database, its caller sees the answer late —
   * as when a request is overtaken by a concurrent one between a read and the
   * write (or cache fill) that depends on it.
   */
  function holdQuery(match: (sql: string, params: unknown[]) => boolean) {
    let armed = true;
    let signal!: () => void;
    let release!: () => void;
    const reached = new Promise<void>((resolve) => { signal = resolve; });
    const released = new Promise<void>((resolve) => { release = resolve; });
    const target = pool as unknown as { query: (...args: unknown[]) => Promise<unknown> };
    const original = target.query;
    target.query = async (...args: unknown[]) => {
      const result = await original.apply(pool, args);
      const [query, params] = args as [string | { sql?: string }, unknown];
      const sqlText = typeof query === 'string' ? query : query?.sql ?? '';
      if (armed && match(sqlText, Array.isArray(params) ? params : [])) {
        armed = false;
        signal();
        await released;
      }
      return result;
    };
    return {
      /** Resolves with true once the query was held, false when `pending` settled first. */
      async heldDuring(pending: Promise<unknown>): Promise<boolean> {
        const held = await Promise.race([reached.then(() => true), pending.then(() => false, () => false)]);
        if (!held) armed = false;
        return held;
      },
      release() {
        armed = false;
        release();
        target.query = original;
      },
    };
  }

  async function invite(orgId: string, email: string): Promise<string> {
    const r = await call('POST', `/v1/orgs/${orgId}/members/invite`, { token: ownerOf(orgId) }, { email, role: 'member' });
    assert.equal(r.status, 201, `invite ${email} to ${orgId}`);
    return (r.json.data.inviteUrl as string).split('/invite/')[1]!;
  }
  const accept = (inviteToken: string, auth: { token?: string } = {}, body: object = {}) =>
    call('POST', `/v1/invitations/${inviteToken}/accept`, auth, body);
  const memberIdOf = async (orgId: string, userId: string) =>
    (await one('SELECT id FROM org_members WHERE org_id = ? AND user_id = ?', [orgId, userId]))?.id as string | undefined;
  const removeMember = async (orgId: string, memberId: string, pathOrgId = orgId) => {
    const r = await call('DELETE', `/v1/orgs/${pathOrgId}/members/${memberId}`, { token: ownerOf(orgId) });
    assert.equal(r.status, 200, `remove ${memberId}`);
    return r;
  };

  /** Insert an API key directly (bypasses the route, so any stored value can be tested). */
  async function insertKey(name: string, createdBy: string | null, scopesSql: string | null): Promise<string> {
    const { raw, hash, prefix } = generateApiKey(apiKeySecret);
    await q(`INSERT INTO api_keys (id, org_id, name, key_hash, key_prefix, created_by, scopes)
             VALUES (?, 'org_a', ?, ?, ?, ?, ${scopesSql === null ? 'NULL' : '?'})`,
    [`k_${name}`, name, hash, prefix, createdBy, ...(scopesSql === null ? [] : [scopesSql])]);
    return raw;
  }

  async function call(method: string, url: string, auth: { token?: string; key?: string } = {}, body?: unknown) {
    const headers: Record<string, string> = {};
    if (auth.token) headers.authorization = `Bearer ${auth.token}`;
    if (auth.key) headers['x-api-key'] = auth.key;
    const res = await app.inject({ method: method as 'GET', url, headers, ...(body !== undefined ? { payload: body as object } : {}) });
    let json: any = null;
    try { json = res.json(); } catch { /* empty body */ }
    return { status: res.statusCode, json };
  }
  const canEdit = async (token: string) => {
    const r = await call('GET', `/v1/playback/${PLAYBACK_ID}`, { token });
    assert.equal(r.status, 200);
    return r.json.data.canEdit as boolean;
  };

  let ownerToken = jwt('u_owner', 'org_a');
  const ownerOf = (orgId: string) => (orgId === 'org_a' ? ownerToken : jwt('u_owner', orgId));

  /* ─── Scenarios ─── */

  await t.test('stored scopes on this database: only NULL means write', async () => {
    const cases: [string, string | null, boolean][] = [
      ['legacy', null, true],
      ['readwrite', '["read","write"]', true],
      ['readonly', '["read"]', false],
      ['empty', '[]', false],
      ['object', '{}', false],
      ['string', '"write"', false],
      ['jsonnull', 'null', false],
    ];
    for (const [name, scopes, canWrite] of cases) {
      const key = await insertKey(`scope_${name}`, null, scopes);
      assert.equal((await call('GET', '/v1/assets', { key })).status, 200, `${name}: GET`);
      const patch = await call('PATCH', '/v1/assets/asset_a', { key }, { title: `by ${name}` });
      assert.equal(patch.status, canWrite ? 200 : 403, `${name}: PATCH`);
    }
    const list = await call('GET', '/v1/orgs/org_a/api-keys', { token: ownerToken });
    const byName = new Map<string, unknown>(list.json.data.map((k: { name: string; scopes: unknown }) => [k.name, k.scopes]));
    assert.equal(byName.get('scope_legacy'), null);
    assert.deepEqual(byName.get('scope_readwrite'), ['read', 'write']);
    assert.deepEqual(byName.get('scope_readonly'), ['read']);
    assert.deepEqual(byName.get('scope_object'), []);
  });

  await t.test('a key whose creator is no longer a member is refused; creator-less legacy keys work', async () => {
    const orphan = await insertKey('orphan', 'u_out', null);
    const r = await call('GET', '/v1/assets', { key: orphan });
    assert.equal(r.status, 401);
    const legacy = await insertKey('no_creator', null, null);
    assert.equal((await call('GET', '/v1/assets', { key: legacy })).status, 200);
  });

  await t.test('a removed member loses their session, their API keys and canEdit at once', async () => {
    const memberToken = jwt('u_member', 'org_a');
    // Works before removal (and warms the session cache of this process).
    let r = await call('GET', '/v1/assets', { token: memberToken });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.length, 1);
    assert.equal((await call('PATCH', '/v1/assets/asset_a', { token: memberToken }, { title: 'Edited' })).status, 200);
    assert.equal(await canEdit(memberToken), true);
    r = await call('POST', '/v1/orgs/org_a/api-keys', { token: memberToken }, { name: 'member key' });
    assert.equal(r.status, 201);
    const memberKey = r.json.data.key as string;
    r = await call('POST', '/v1/orgs/org_a/api-keys', { token: ownerToken }, { name: 'owner key' });
    const ownerKey = r.json.data.key as string;
    assert.equal((await call('GET', '/v1/assets', { key: memberKey })).status, 200);

    r = await call('DELETE', `/v1/orgs/org_a/members/${memberIds.get('org_a/u_member')}`, { token: ownerToken });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.revokedApiKeys, 1);

    for (const [method, url, body] of [
      ['GET', '/v1/assets'], ['PATCH', '/v1/assets/asset_a', { title: 'After removal' }],
      ['GET', '/v1/assets/asset_a'], ['GET', '/v1/assets/asset_a/playback'], ['GET', '/v1/orgs/org_a'],
    ] as const) {
      r = await call(method, url, { token: memberToken }, body);
      assert.equal(r.status, 401, `${method} ${url} with the removed member's session`);
    }
    assert.equal((await call('GET', '/v1/assets', { key: memberKey })).status, 401, "removed member's API key");
    assert.equal(await canEdit(memberToken), false);

    // Nobody else is affected, nor the removed user's other orgs.
    assert.equal((await call('GET', '/v1/assets', { key: ownerKey })).status, 200);
    assert.equal((await call('GET', '/v1/assets', { token: ownerToken })).status, 200);
    assert.equal((await call('GET', '/v1/assets', { token: jwt('u_member', 'org_b') })).status, 200);
    const left = await one("SELECT COUNT(*) AS n FROM api_keys WHERE org_id = 'org_a' AND created_by = 'u_member'");
    assert.equal(Number(left?.n), 0);
  });

  await t.test('removal is all-or-nothing: a failure while revoking keys keeps the membership', async () => {
    const tempToken = jwt('u_temp', 'org_a');
    let r = await call('POST', '/v1/orgs/org_a/api-keys', { token: tempToken }, { name: 'undeletable' });
    assert.equal(r.status, 201);
    await q(`CREATE TRIGGER org_access_block_key_delete BEFORE DELETE ON api_keys FOR EACH ROW
             BEGIN
               IF OLD.name = 'undeletable' THEN
                 SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'key delete blocked by test';
               END IF;
             END`);
    try {
      r = await call('DELETE', `/v1/orgs/org_a/members/${memberIds.get('org_a/u_temp')}`, { token: ownerToken });
      assert.equal(r.status, 500);
      const member = await one("SELECT COUNT(*) AS n FROM org_members WHERE org_id = 'org_a' AND user_id = 'u_temp'");
      assert.equal(Number(member?.n), 1, 'membership rolled back with the failed key revocation');
      const keys = await one("SELECT COUNT(*) AS n FROM api_keys WHERE org_id = 'org_a' AND created_by = 'u_temp'");
      assert.equal(Number(keys?.n), 1);
    } finally {
      await q('DROP TRIGGER IF EXISTS org_access_block_key_delete');
    }
    r = await call('DELETE', `/v1/orgs/org_a/members/${memberIds.get('org_a/u_temp')}`, { token: ownerToken });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.revokedApiKeys, 1);
    assert.equal((await call('GET', '/v1/assets', { token: tempToken })).status, 401);
  });

  await t.test('a removal made by another replica is enforced within the session cache window', async () => {
    const replicaToken = jwt('u_replica', 'org_a');
    assert.equal((await call('GET', '/v1/assets', { token: replicaToken })).status, 200);
    // Another API process removes the member: this process's cache is not told.
    await q("DELETE FROM org_members WHERE org_id = 'org_a' AND user_id = 'u_replica'");
    await new Promise((resolve) => setTimeout(resolve, SESSION_CACHE_TTL_MS + 250));
    assert.equal((await call('GET', '/v1/assets', { token: replicaToken })).status, 401);
    assert.equal(await canEdit(replicaToken), false);
  });

  await t.test('a member of two orgs is checked against the org they act on', async () => {
    const onActive = jwt('u_multi', 'org_a');
    const onReadonly = jwt('u_multi', 'org_ro');

    // Session on the active org, mutation on the read-only one → 402.
    let r = await call('PATCH', '/v1/orgs/org_ro', { token: onActive }, { name: 'Renamed RO' });
    assert.equal(r.status, 402);
    assert.equal(r.json.code, 'subscription_required');
    // However the path spells that org.
    r = await call('PATCH', '/v1/orgs/ORG_RO', { token: onActive }, { name: 'Renamed RO' });
    assert.equal(r.status, 402);
    r = await call('POST', '/v1/orgs/org_ro/api-keys', { token: onActive }, { name: 'k' });
    assert.equal(r.status, 402);

    // Session on the read-only org, mutation on the active one → allowed.
    r = await call('PATCH', '/v1/orgs/org_a', { token: onReadonly }, { name: 'Renamed A' });
    assert.equal(r.status, 200);
    assert.equal(r.json.data.name, 'Renamed A');
    // Routes without an org in the path keep using the session org.
    assert.equal((await call('POST', '/v1/assets', { token: onReadonly }, { title: 'x' })).status, 402);

    // A non-member learns nothing about the target org's subscription.
    r = await call('PATCH', '/v1/orgs/org_ro', { token: jwt('u_out', 'org_x') }, { name: 'nope' });
    assert.equal(r.status, 404);
  });

  await t.test('only the owner can grant the admin role (as for invitations)', async () => {
    const adminToken = jwt('u_multi', 'org_a');
    const plain = memberIds.get('org_a/u_plain');
    let r = await call('PATCH', `/v1/orgs/org_a/members/${plain}`, { token: adminToken }, { role: 'admin' });
    assert.equal(r.status, 403);
    r = await call('POST', '/v1/orgs/org_a/members/invite', { token: adminToken }, { email: 'new-admin@example.test', role: 'admin' });
    assert.equal(r.status, 403);
    r = await call('PATCH', `/v1/orgs/org_a/members/${plain}`, { token: ownerToken }, { role: 'admin' });
    assert.equal(r.status, 200);
    r = await call('PATCH', `/v1/orgs/org_a/members/${plain}`, { token: adminToken }, { role: 'member' });
    assert.equal(r.status, 200, 'admins may still demote');
  });

  await t.test('an admin cannot write the admin role, even back over a concurrent demotion', async () => {
    const adminToken = jwt('u_multi', 'org_a');
    const target = memberIds.get('org_a/u_tgt')!;
    const roleOfTarget = async () => (await one('SELECT role FROM org_members WHERE id = ?', [target]))?.role;

    // Asking for the role the target already holds is still a grant.
    let r = await call('PATCH', `/v1/orgs/org_a/members/${target}`, { token: adminToken }, { role: 'admin' });
    assert.equal(r.status, 403);

    // The admin's request reads the target as an admin; the owner demotes the
    // target before that request writes anything.
    const gate = holdQuery((sqlText, params) => sqlText.startsWith('select `role` from `org_members`') && params.includes(target));
    const pending = call('PATCH', `/v1/orgs/org_a/members/${target}`, { token: adminToken }, { role: 'admin' });
    await gate.heldDuring(pending);
    r = await call('PATCH', `/v1/orgs/org_a/members/${target}`, { token: ownerToken }, { role: 'member' });
    assert.equal(r.status, 200);
    gate.release();
    assert.equal((await pending).status, 403);
    assert.equal(await roleOfTarget(), 'member', 'the demotion stands');

    // The owner can still grant it, and admins can still demote.
    r = await call('PATCH', `/v1/orgs/ORG_A/members/${target}`, { token: ownerToken }, { role: 'admin' });
    assert.equal(r.status, 200);
    assert.equal(await roleOfTarget(), 'admin');
    r = await call('PATCH', `/v1/orgs/org_a/members/${target}`, { token: adminToken }, { role: 'member' });
    assert.equal(r.status, 200);
    assert.equal(await roleOfTarget(), 'member');
  });

  await t.test('a lookup that read the membership before its removal is not cached', async () => {
    const token = jwt('u_race', 'org_j');
    // The request's session lookup reads the membership, then the removal
    // commits (and clears this process's cache) before the lookup returns.
    const gate = holdQuery((sqlText, params) => sqlText.includes('`token_version`') && params.includes('u_race'));
    const pending = call('GET', '/v1/assets', { token });
    assert.equal(await gate.heldDuring(pending), true, 'the session lookup was held');
    await removeMember('org_j', memberIds.get('org_j/u_race')!);
    gate.release();
    await pending; // started before the removal: may still be served

    assert.equal((await call('GET', '/v1/assets', { token })).status, 401, 'the next request sees the removal');
    assert.equal(await canEdit(token), false);
  });

  await t.test('session ids are compared as stored, whatever spelling the database also matches', async () => {
    const member = memberIds.get('org_j/u_case')!;
    const token = jwt('u_case', 'org_j');
    let r = await call('POST', '/v1/auth/switch-org', { token }, { orgId: 'Org_J' });
    assert.equal(r.status, 200);
    const switched = r.json.data.token as string;
    assert.equal(claimsOf(switched).org, 'org_j', 'switch-org signs the stored org id');
    assert.equal(claimsOf(switched).mid, member);
    assert.equal((await call('GET', '/v1/assets', { token: switched })).status, 200);

    for (const [sub, org] of [['u_case', 'Org_J'], ['U_CASE', 'org_j'], ['u_case', 'org_j ']]) {
      const other = signJwt({ sub, org, mid: member, tv: 0 }, JWT_SECRET);
      r = await call('GET', '/v1/assets', { token: other });
      assert.equal(r.status, 401, `${sub} / ${JSON.stringify(org)} is not a stored spelling`);
      assert.equal(await canEdit(other), false);
    }

    // Removed through yet another spelling of the org: every session stops at once.
    await removeMember('org_j', member, 'ORG_J');
    assert.equal((await call('GET', '/v1/assets', { token: switched })).status, 401);
    assert.equal((await call('GET', '/v1/assets', { token })).status, 401);
  });

  await t.test('an invitation is accepted with a valid session (of any org) or the password, never a revoked session', async () => {
    const inJ = jwt('u_inv', 'org_j');
    const inX = jwt('u_inv', 'org_x');
    assert.equal((await call('GET', '/v1/assets', { token: inJ })).status, 200);
    await removeMember('org_j', memberIds.get('org_j/u_inv')!);
    assert.equal((await call('GET', '/v1/assets', { token: inJ })).status, 401);
    assert.equal((await call('POST', '/v1/auth/switch-org', { token: inJ }, { orgId: 'org_x' })).status, 401);

    const first = await invite('org_j', 'u_inv@example.test');
    let r = await accept(first, { token: inJ });
    assert.equal(r.status, 401, 'the session revoked by the removal does not accept');
    assert.equal(r.json.code, 'password_required');
    r = await accept(first, {}, { password: 'wrong password' });
    assert.equal(r.status, 401);
    r = await accept(first, { token: inX });
    assert.equal(r.status, 200, 'a valid session on another org accepts');
    assert.equal(claimsOf(r.json.data.token).mid, await memberIdOf('org_j', 'u_inv'));
    assert.equal((await call('GET', '/v1/assets', { token: r.json.data.token })).status, 200);

    // Signed out everywhere by another replica: this process may still hold the
    // session in its cache, the acceptance reads it fresh.
    await removeMember('org_j', (await memberIdOf('org_j', 'u_inv'))!);
    const second = await invite('org_j', 'u_inv@example.test');
    assert.equal((await call('GET', '/v1/assets', { token: inX })).status, 200);
    await q("UPDATE users SET token_version = token_version + 1 WHERE id = 'u_inv'");
    r = await accept(second, { token: inX });
    assert.equal(r.status, 401);
    r = await accept(second, {}, { password: INVITEE_PASSWORD });
    assert.equal(r.status, 200, 'the password still accepts');
  });

  await t.test('joining an org again revives no session or API key from the earlier membership', async () => {
    const oldMember = memberIds.get('org_j/u_rejoin')!;
    const oldSession = jwt('u_rejoin', 'org_j');
    const oldLegacySession = legacyJwt('u_rejoin', 'org_j', 60);
    const elsewhere = jwt('u_rejoin', 'org_x');
    assert.equal((await call('GET', '/v1/assets', { token: oldSession })).status, 200);
    assert.equal((await call('GET', '/v1/assets', { token: oldLegacySession })).status, 200, 'older-format tokens still work');

    let r = await call('POST', '/v1/orgs/org_j/api-keys', { token: oldSession }, { name: 'before removal' });
    assert.equal(r.status, 201);
    const oldKey = r.json.data.key as string;
    r = await call('POST', '/v1/orgs/org_j/api-keys', { token: ownerOf('org_j') }, { name: 'owner key j' });
    const ownerKey = r.json.data.key as string;

    // A key request already past its role check when the removal commits.
    const gate = holdQuery((sqlText, params) => sqlText.startsWith('select `role` from `org_members`') && params.includes('u_rejoin'));
    const raced = call('POST', '/v1/orgs/org_j/api-keys', { token: oldSession }, { name: 'raced' });
    assert.equal(await gate.heldDuring(raced), true, 'the role check was held');
    await removeMember('org_j', oldMember);
    gate.release();
    const racedResult = await raced;
    assert.notEqual(racedResult.status, 201, 'no key is stored for a membership that has ended');

    // A key left behind by a removal made before keys were revoked with it.
    const { raw: strayKey, hash, prefix } = generateApiKey(apiKeySecret);
    await q("INSERT INTO api_keys (id, org_id, name, key_hash, key_prefix, created_by) VALUES ('k_stray', 'org_j', 'stray', ?, ?, 'u_rejoin')", [hash, prefix]);
    for (const key of [oldKey, strayKey]) assert.equal((await call('GET', '/v1/assets', { key })).status, 401);
    assert.equal((await call('GET', '/v1/assets', { token: oldSession })).status, 401);

    // Invited again as a plain member, accepted from a session on another org.
    r = await accept(await invite('org_j', 'u_rejoin@example.test'), { token: elsewhere });
    assert.equal(r.status, 200);
    const newSession = r.json.data.token as string;
    const newMember = await memberIdOf('org_j', 'u_rejoin');
    assert.notEqual(newMember, oldMember);
    assert.equal(claimsOf(newSession).mid, newMember);

    for (const [label, auth] of [
      ['session of the earlier membership', { token: oldSession }],
      ['older-format session issued before the new membership', { token: oldLegacySession }],
      ['key created before the removal', { key: oldKey }],
      ['key left behind by an older removal', { key: strayKey }],
      ...(racedResult.status === 201 ? [['key stored during the removal', { key: racedResult.json.data.key as string }]] : []),
    ] as [string, { token?: string; key?: string }][]) {
      assert.equal((await call('GET', '/v1/assets', auth)).status, 401, label);
    }
    assert.equal(await canEdit(oldSession), false);
    const left = await one("SELECT COUNT(*) AS n FROM api_keys WHERE org_id = 'org_j' AND created_by = 'u_rejoin'");
    assert.equal(Number(left?.n), 0);

    // The new membership, the user's other org and other members' keys work.
    assert.equal((await call('GET', '/v1/assets', { token: newSession })).status, 200);
    assert.equal((await call('POST', '/v1/orgs/org_j/api-keys', { token: newSession }, { name: 'as member' })).status, 403);
    assert.equal((await call('GET', '/v1/assets', { token: elsewhere })).status, 200);
    assert.equal((await call('GET', '/v1/assets', { key: ownerKey })).status, 200);
  });

  await t.test('canEdit follows token_version', async () => {
    assert.equal(await canEdit(ownerToken), true);
    const r = await call('POST', '/v1/auth/logout-all', { token: ownerToken }, {});
    assert.equal(r.status, 200);
    assert.equal(await canEdit(ownerToken), false);
    ownerToken = r.json.data.token;
    assert.equal(await canEdit(ownerToken), true);
  });
});
