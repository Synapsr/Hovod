/**
 * Test-only preload (`node --import ./apps/api/scripts/mcp-oauth-stub.mjs`) used by
 * test-mcp.mjs: plugs a stand-in authorization server into the MCP endpoint, so
 * assistant connections at every access level, role and organization set can be
 * exercised before the real OAuth server is merged. It implements the same
 * bridge contract (`setOAuthBridge`) the real one plugs in.
 *
 * HOVOD_TEST_OAUTH_FILE (JSON, read on every call) maps access tokens to
 * connections: { "<token>": { grantId, userId, orgIds: [...], activeOrgId, access, tv?, client? } }.
 * A token resolves like a real one: the user must still exist with the same
 * token_version (when `tv` is given) and still be a member of the active
 * organization; the level is min(access, role). Write actions are appended as
 * JSON lines to HOVOD_TEST_ACTIVITY_FILE. Nothing is plugged in without the
 * first variable.
 */
import fs from 'node:fs';

const file = process.env.HOVOD_TEST_OAUTH_FILE;

if (file) {
  const { setOAuthBridge } = await import('../dist/mcp/bridge.js');
  const { pool } = await import('../dist/db.js');

  const grants = () => {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; }
  };
  /** Active organization per grant, once switched (the file gives the initial one). */
  const active = new Map();
  const RANK = { read: 0, write: 1, admin: 2 };
  const roleMax = (role) => (role === 'owner' || role === 'admin' ? 'admin' : role === 'member' ? 'write' : 'read');
  const min = (a, b) => (RANK[a] <= RANK[b] ? a : b);

  async function membership(userId, orgId) {
    const [rows] = await pool.query(
      `SELECT u.token_version AS tv, m.id AS memberId, m.role, o.name
         FROM users u JOIN org_members m ON m.user_id = u.id AND m.org_id = ? JOIN organizations o ON o.id = m.org_id
        WHERE u.id = ?`,
      [orgId, userId],
    );
    return rows[0] ?? null;
  }

  const grantById = (grantId) => Object.values(grants()).find((g) => g.grantId === grantId);

  setOAuthBridge({
    async resolveAccessToken(raw) {
      const grant = grants()[raw];
      if (!grant) return null;
      const orgId = active.get(grant.grantId) ?? grant.activeOrgId;
      const m = await membership(grant.userId, orgId);
      if (!m) return null;
      if (grant.tv !== undefined && Number(m.tv) !== grant.tv) return null;
      return {
        grantId: grant.grantId,
        userId: grant.userId,
        tokenVersion: Number(m.tv),
        memberId: m.memberId,
        role: m.role,
        effectiveAccess: min(grant.access, roleMax(m.role)),
        activeOrg: { id: orgId, name: m.name },
        client: { id: grant.client ?? 'https://client.example.test/metadata.json', name: grant.client ?? 'Test assistant' },
      };
    },
    async recordActivity(entry) {
      if (process.env.HOVOD_TEST_ACTIVITY_FILE) fs.appendFileSync(process.env.HOVOD_TEST_ACTIVITY_FILE, `${JSON.stringify(entry)}\n`);
    },
    async organizations(grantId) {
      const grant = grantById(grantId);
      if (!grant) return null;
      const activeOrgId = active.get(grantId) ?? grant.activeOrgId;
      const organizations = [];
      for (const orgId of grant.orgIds) {
        const m = await membership(grant.userId, orgId);
        if (m) organizations.push({ id: orgId, name: m.name, role: m.role, active: orgId === activeOrgId });
      }
      return { activeOrgId, organizations };
    },
    async switchActiveOrg(grantId, orgId) {
      const grant = grantById(grantId);
      if (!grant || !grant.orgIds.includes(orgId)) return null;
      const m = await membership(grant.userId, orgId);
      if (!m) return null;
      active.set(grantId, orgId);
      return { id: orgId, name: m.name };
    },
  });
}
