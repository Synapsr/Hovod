import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  activeOrganization, allowedAccess, assistantClient, connectionAction, decision, decisionProblem, initialSelection, requestUnusable,
  type Activity, type Grant, type Preview,
} from './client.js';
import { address, configuration, connection, detectClient, installLinks, isPrivate } from './setup.js';

/*
 * The fixtures are responses recorded from the OAuth server (consent preview,
 * decision, connection lists, activity and error bodies) during a real
 * sign-in with the MCP SDK client, so these tests break if either side drifts.
 */
type Body<T> = { data: T };
const fixture = <T,>(name: string): T => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'));
const data = <T,>(name: string) => fixture<Body<T>>(name).data;

const claudeCode = data<Preview>('preview-claude-code');
const privateUse = data<Preview>('preview-private-use');
const existing = data<Preview>('preview-existing');
const mine = data<Grant[]>('grants-mine');
const orgOwn = data<Grant[]>('grants-org-own');
const orgColleague = data<Grant[]>('grants-org-colleague');
const activity = data<Activity[]>('activity');
const url = 'https://video.example/mcp';

/** The client as the dashboard builds it, answering from recorded bodies (`api()` unwraps `data`, errors carry `status` and `code`). */
function recorded(...responses: unknown[]) {
  const calls: unknown[] = [];
  const client = assistantClient(async <T,>(path: string, init?: RequestInit) => {
    calls.push([init?.method ?? 'GET', path, ...(init?.body ? [JSON.parse(String(init.body))] : [])]);
    const response = responses.shift() as { data?: unknown; error?: string; code?: string; status?: number };
    if (response.error) throw Object.assign(new Error(response.error), { status: response.status ?? 400, code: response.code ?? null });
    return response.data as T;
  });
  return { calls, client };
}

test('consent preview: a CLI vouched for by its metadata document returns to this computer', () => {
  assert.equal(claudeCode.client.verified, true);
  assert.equal(claudeCode.client.domain, 'claude.ai');
  assert.equal(claudeCode.redirect.kind, 'loopback');
  // Members of two organizations: the session's one is preselected, View and edit by default.
  assert.deepEqual(initialSelection(claudeCode), [claudeCode.currentOrgId]);
  assert.equal(claudeCode.defaultAccess, 'write');
  assert.equal(claudeCode.user.email, 'alice@example.test');
});

test('consent preview: a custom scheme stays unverified and is shown by its scheme only', () => {
  assert.equal(privateUse.client.verified, false);
  assert.equal(privateUse.redirect.kind, 'private_use');
  assert.equal(privateUse.redirect.host, 'evilapp://');
  assert.equal(privateUse.client.domain, 'evilapp://');
  assert.ok(!privateUse.redirect.host.includes('claude.ai'));
});

test('consent preview: an existing connection preselects its organizations and active one', () => {
  assert.ok(existing.existingGrant);
  assert.deepEqual(initialSelection(existing), existing.existingGrant.orgIds);
  // The session's organization is selected, so it becomes the active one.
  assert.equal(activeOrganization(existing, existing.existingGrant.orgIds), existing.currentOrgId);
  const others = existing.existingGrant.orgIds.filter(id => id !== existing.currentOrgId);
  assert.equal(activeOrganization(existing, others), existing.existingGrant.activeOrgId);
});

test('access levels: capped by the request and by every selected organization', () => {
  const orgs = claudeCode.organizations;
  const owner = orgs.find(org => org.maxAccess === 'admin')!.id;
  const member = orgs.find(org => org.maxAccess === 'write')!.id;
  assert.equal(allowedAccess('admin', orgs, [owner], claudeCode.requestedAccess), 'admin');
  assert.equal(allowedAccess('admin', orgs, [owner, member], claudeCode.requestedAccess), 'write', 'a member organization caps Full control');
  assert.equal(allowedAccess('admin', orgs, [], 'admin'), 'write');
  assert.equal(allowedAccess('admin', orgs, [owner], privateUse.requestedAccess), 'write', 'never above what the app asked for');
  assert.equal(allowedAccess('write', orgs, [owner], 'read'), 'read');
});

test('decisions: allowing names organizations in list order, refusing sends only the request', async () => {
  const orgs = claudeCode.organizations.map(org => org.id);
  const { client, calls } = recorded(fixture('preview-claude-code'), { data: { redirectTo: 'http://127.0.0.1:34797/callback?code=x' } }, fixture('decision-deny'));
  const preview = await client.preview('signed');
  const allow = decision('signed', true, preview, [...orgs].reverse(), 'write');
  assert.deepEqual(allow, { request: 'signed', allow: true, orgIds: orgs, activeOrgId: preview.currentOrgId, access: 'write' });
  await client.decide(allow);
  // Nothing selected: the refusal still goes through, without organizations or level.
  const deny = decision('signed', false, preview, [], 'write');
  assert.deepEqual(deny, { request: 'signed', allow: false });
  const { redirectTo } = await client.decide(deny);
  assert.equal(new URL(redirectTo).searchParams.get('error'), 'access_denied');
  assert.deepEqual(calls, [
    ['POST', '/v1/oauth/consent/preview', { request: 'signed' }],
    ['POST', '/v1/oauth/consent/decision', allow],
    ['POST', '/v1/oauth/consent/decision', { request: 'signed', allow: false }],
  ]);
});

test('decision errors are told apart by their code', async () => {
  const cases: [string, number, ReturnType<typeof decisionProblem>][] = [
    ['error-request-invalid', 400, 'expired'],
    ['error-org-forbidden', 403, 'changed'],
    ['error-access-exceeds-role', 403, 'changed'],
    ['error-invalid-input', 400, 'failed'],
  ];
  for (const [name, status, problem] of cases) {
    const { client } = recorded({ ...fixture<object>(name), status });
    const error = await client.decide({ request: 'signed', allow: false }).then(() => null, (e: unknown) => e);
    assert.equal(decisionProblem(error), problem, name);
  }
  assert.equal(decisionProblem(new TypeError('Failed to fetch')), 'failed', 'a network failure');
  assert.equal(decisionProblem(Object.assign(new Error('x'), { code: 'oauth_grant_limit' })), 'limit');
  assert.equal(decisionProblem(Object.assign(new Error('x'), { code: 'oauth_conflict' })), 'conflict');
  const invalid = Object.assign(new Error('x'), { code: 'oauth_invalid_input' });
  assert.equal(requestUnusable(invalid), true, 'a preview refused as malformed cannot be used');
});

test('my connections: live detection reads the active organization once the assistant has made a request', () => {
  const [grant] = mine;
  assert.ok(grant);
  assert.equal(detectClient(grant.client.name), 'claude-code');
  const active = grant.organizations.find(org => org.active)!;
  assert.deepEqual(connection(mine, 'claude-code'), { name: 'Claude Code', org: active.name, access: 'write' });
  const authorized = mine.map(g => ({ ...g, firstUsedAt: null, lastUsedAt: null }));
  assert.deepEqual(connection(authorized, 'claude-code'), { name: 'Claude Code', org: undefined, access: 'write' }, 'allowed, not used yet');
  assert.equal(connection(mine, 'claude'), undefined, 'another assistant tab waits');
  assert.equal(connectionAction(grant, 'anyone', false), 'disconnect', 'my own list always ends the whole connection');
});

test('organization view: whose connection it is decides what Disconnect does', () => {
  const [own] = orgOwn;
  const [colleague] = orgColleague;
  assert.ok(own?.user && colleague?.user);
  // Another organization is active: the organization view does not name it.
  assert.equal(own.activeOrgId, null);
  assert.equal(own.organizations.length, 1);
  assert.equal(own.organizations[0]!.active, false);
  assert.equal(connectionAction(own, own.user.id, true), 'disconnectEverywhere');
  assert.equal(connectionAction(colleague, 'another-admin', true), 'remove');
  assert.equal(connection(orgColleague, 'claude-code')?.org, colleague.organizations[0]!.name, 'falls back to the listed organization');
});

test('Other only reports apps connected or used during this setup', () => {
  const other = mine.map(g => ({ ...g, client: { ...g.client, name: 'Gemini CLI' } }));
  const created = Date.parse(other[0]!.createdAt);
  assert.equal(detectClient('Gemini CLI'), 'other');
  assert.equal(connection(other, 'other', created + 60_000), undefined, 'an older connection is not the one being set up');
  assert.equal(connection(other, 'other', created - 60_000)?.name, 'Gemini CLI');
});

test('activity, list scopes and disconnect use the recorded shapes', async () => {
  const { client, calls } = recorded(fixture('grants-org-colleague'), fixture('activity'), { data: { id: 'g', revoked: false, removedOrgId: 'o' } });
  assert.equal((await client.grants(true))[0]?.user?.name, orgColleague[0]!.user!.name);
  const [entry] = await client.activity('g');
  assert.deepEqual(entry, activity[0]);
  assert.equal(entry?.organization.name, 'Northwind Films');
  assert.deepEqual(await client.disconnect('g'), { id: 'g', revoked: false, removedOrgId: 'o' });
  assert.deepEqual(calls, [
    ['GET', '/v1/oauth/grants?org=current'], ['GET', '/v1/oauth/grants/g/activity'], ['DELETE', '/v1/oauth/grants/g'],
  ]);
});

test('headless keys are read-only for 90 days and configurations use the selected transport', async () => {
  const { client, calls } = recorded({ data: { key: 'example', id: 'k' } }, { data: [{ id: 'k', lastUsedAt: mine[0]!.createdAt }] });
  const start = Date.now();
  const result = await client.createKey('one', 'Example');
  const expiry = (calls[0] as [string, string, { expiresAt: string }])[2].expiresAt;
  const created = Date.parse(expiry) - 90 * 86400000;
  assert.ok(created >= start && created <= Date.now());
  assert.deepEqual(calls[0], ['POST', '/v1/orgs/one/api-keys', { name: 'Example', scopes: ['read'], expiresAt: expiry }]);
  assert.equal((await client.keys('one'))[0]?.lastUsedAt, mine[0]!.createdAt);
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
  assert.equal(detectClient('Cursor'), 'grok-build');
  assert.equal(detectClient('Visual Studio Code'), 'vscode');
});
