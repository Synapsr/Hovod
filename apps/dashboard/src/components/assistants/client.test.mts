import assert from 'node:assert/strict';
import test from 'node:test';
import { assistantClient, allowedAccess, type Grant, type Membership } from './client.js';
import { address, configuration, connection, detectClient, installLinks, isPrivate } from './setup.js';

const orgs: Membership[] = [
  { id: 'one', name: 'Acme', role: 'owner', entitlement: 'selfhost' },
  { id: 'two', name: 'Studio', role: 'member', entitlement: 'pending' },
  { id: 'three', name: 'Office', role: 'admin', entitlement: 'active' },
];
const grant: Grant = {
  id: 'g', client: { name: 'Claude Code', verified: false, domain: 'localhost', claimsToBe: null }, userId: 'u', userName: 'Alex',
  orgs, access: 'write', activeOrgId: 'two', createdAt: '2026-01-02T00:00:00Z', lastUsedAt: null, firstUsedAt: null,
};
const url = 'https://video.example/mcp';

function mock(...responses: unknown[]) {
  const calls: unknown[] = [];
  const client = assistantClient(async <T,>(path: string, init?: RequestInit) => {
    calls.push([init?.method ?? 'GET', path, ...(init?.body ? [JSON.parse(String(init.body))] : [])]);
    const response = responses.shift();
    if (response instanceof Error) throw response;
    return response as T;
  });
  return { calls, client };
}

test('polling distinguishes authorization from first use and shows the active organization', async () => {
  const { client, calls } = mock([], [grant], [{ ...grant, firstUsedAt: grant.createdAt }]);
  assert.equal(connection(await client.grants(), 'claude-code'), undefined);
  const pending = await client.grants();
  assert.equal(connection(pending, 'claude'), undefined);
  assert.deepEqual(connection(pending, 'claude-code'), { name: grant.client.name, org: undefined, access: 'write' });
  assert.equal(connection(await client.grants(), 'claude-code')?.org, 'Studio');
  assert.deepEqual(calls, Array(3).fill(['GET', '/v1/oauth/grants']));
  assert.equal(detectClient('Cursor'), 'grok-build');
  assert.equal(detectClient('Visual Studio Code'), 'vscode');
  assert.equal(detectClient('Gemini CLI'), 'other');
});

test('the organization list, activity and disconnect have separate scopes', async () => {
  const { client, calls } = mock([grant], [{ tool: 'update_video' }], {}, new Error('expired'));
  assert.equal((await client.grants(true))[0]?.userName, 'Alex');
  assert.equal((await client.activity('g'))[0]?.tool, 'update_video');
  await client.disconnect('g');
  assert.deepEqual(calls, [
    ['GET', '/v1/oauth/grants?org=current'], ['GET', '/v1/oauth/grants/g/activity'], ['DELETE', '/v1/oauth/grants/g'],
  ]);
  await assert.rejects(client.preview('invalid'), /expired/);
});

test('consent sends the signed request, ordered organizations and explicit decision', async () => {
  const { client, calls } = mock({ orgs }, { redirectTo: 'https://example.org' }, { redirectTo: 'https://example.org?error=access_denied' });
  const selected = ['three', 'one'];
  const preview = await client.preview('signed');
  const access = allowedAccess('admin', preview.orgs, selected, 'admin');
  assert.equal(access, 'admin');
  for (const allow of [true, false]) {
    const body: Parameters<typeof client.decide>[0] = { request: 'signed', allow, orgIds: selected, activeOrgId: selected[0], access };
    const result = await client.decide(body);
    assert.equal(result.redirectTo.includes('access_denied'), !allow);
    assert.deepEqual(calls.at(-1), ['POST', '/v1/oauth/consent/decision', body]);
  }
  assert.deepEqual(calls[0], ['POST', '/v1/oauth/consent/preview', { request: 'signed' }]);
  for (const ids of [[], ['one', 'two'], ['unknown']]) assert.equal(allowedAccess('admin', orgs, ids, 'admin'), 'write');
  assert.equal(allowedAccess('admin', orgs, selected, 'write'), 'write');
  assert.equal(allowedAccess('write', orgs, selected, 'read'), 'read');
});

test('headless keys are read-only for 90 days and configurations use the selected transport', async () => {
  const { client, calls } = mock({ key: 'example', id: 'k' }, [{ id: 'k', lastUsedAt: grant.createdAt }]);
  const start = Date.now();
  const result = await client.createKey('one', 'Example');
  const expiry = (calls[0] as [string, string, { expiresAt: string }])[2].expiresAt;
  const created = Date.parse(expiry) - 90 * 86400000;
  assert.ok(created >= start && created <= Date.now());
  assert.deepEqual(calls[0], ['POST', '/v1/orgs/one/api-keys', { name: 'Example', scopes: ['read'], expiresAt: expiry }]);
  assert.equal((await client.keys('one'))[0]?.lastUsedAt, grant.createdAt);
  assert.match(configuration('claude-code', url, result.key), /--header "Authorization: Bearer example"/);
  assert.match(configuration('codex', url, result.key), /bearer_token_env_var = "HOVOD_API_KEY"/);
  assert.equal(JSON.parse(configuration('vscode', url, result.key)).servers.hovod.headers.Authorization, 'Bearer example');
  assert.equal(JSON.parse(configuration('grok-build', url, result.key)).mcpServers.hovod.url, url);
});

test('install links round-trip the canonical address, without credentials', () => {
  const links = installLinks(url);
  assert.deepEqual(JSON.parse(atob(new URL(links.grok).searchParams.get('config')!)), { url });
  for (const link of [links.vscode, links.insiders]) {
    assert.deepEqual(JSON.parse(decodeURIComponent(link.split('?')[1]!)), { name: 'hovod', type: 'http', url });
  }
  assert.equal(new URL(links.browser).searchParams.get('url'), links.vscode);
  assert.equal(address(url)?.href, url);
  for (const invalid of ['bad', 'https://user:pass@host/mcp', 'https://host/mcp?token=example']) assert.equal(address(invalid), undefined);
  for (const host of ['localhost', 'server', 'example.local', '10.0.0.1', '172.31.0.1', '192.168.1.1', '[::1]', '[fd00::1]']) assert.ok(isPrivate(host));
  assert.equal(isPrivate('172.32.0.1'), false);
  assert.equal(isPrivate('video.example'), false);
});
