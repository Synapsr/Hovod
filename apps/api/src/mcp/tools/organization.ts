import { z } from 'zod';
import { ENTITLEMENT_MODE, ORG_ROLE } from '@hovod/db';
import { ACCESS, oauthBridge } from '../bridge.js';
import { links } from '../config.js';
import { ToolError } from '../errors.js';
import { fetchRemoteImage } from '../remote-image.js';
import { isManager, type McpPrincipal } from '../principal.js';
import { NOTICE } from '../untrusted.js';
import { type ApiData, CONFIRM_STATUS, assertWritable, clean, confirmableShape, confirmationTokenArg, noticeSchema } from './shared.js';
import { defineTool, type AnyToolDef, type ToolContext } from './types.js';

const orgPath = (principal: McpPrincipal, suffix = '') => `/v1/orgs/${encodeURIComponent(principal.org.id)}${suffix}`;

interface ApiSettings {
  primaryColor: string;
  theme: string;
  logoUrl: string | null;
  aiAutoTranscribe: boolean;
  aiAutoChapter: boolean;
}

interface ApiConfig {
  aiAvailable: boolean;
  chaptersAvailable: boolean;
}

interface ApiMember {
  id: string;
  userId: string;
  role: string;
  email: string;
  name: string | null;
  joinedAt: string;
}

interface ApiInvitation {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
  createdAt: string;
}

interface ApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[] | null;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
}

const brandingSchema = z.object({
  accentColor: z.string().describe('Player accent color, #RRGGBB.'),
  publicTheme: z.string().describe('Theme of the public watch page: light or dark.'),
  logoUrl: z.string().nullable(),
});

const aiSchema = z.object({
  available: z.boolean().describe('Captions can be generated on this server.'),
  chaptersAvailable: z.boolean().describe('Chapters can be generated on this server.'),
  autoCaptions: z.boolean().describe('New uploads get captions by default.'),
  autoChapters: z.boolean().describe('New uploads get chapters by default.'),
});

async function readSettings(ctx: ToolContext) {
  const [settings, config] = await Promise.all([
    ctx.api<ApiData<ApiSettings>>('GET', '/v1/settings'),
    ctx.api<ApiData<ApiConfig>>('GET', '/v1/config'),
  ]);
  return {
    branding: { accentColor: settings.data.primaryColor, publicTheme: settings.data.theme, logoUrl: settings.data.logoUrl },
    ai: {
      available: config.data.aiAvailable,
      chaptersAvailable: config.data.chaptersAvailable,
      autoCaptions: settings.data.aiAutoTranscribe,
      autoChapters: settings.data.aiAutoChapter,
    },
  };
}

async function listMembersOf(ctx: ToolContext): Promise<ApiMember[]> {
  return (await ctx.api<ApiData<ApiMember[]>>('GET', orgPath(ctx.principal, '/members'))).data;
}

async function memberOrFail(ctx: ToolContext, memberId: string): Promise<ApiMember> {
  const member = (await listMembersOf(ctx)).find((m) => m.id === memberId);
  if (!member) {
    throw new ToolError({ status: 404, code: 'not_found', message: `No member "${memberId}" in the active organization.`, hint: 'Use list_members to get member ids.' });
  }
  return member;
}

const memberLabel = (m: ApiMember) => (m.name ? `${clean(m.name)} (${m.email})` : m.email);

/** Only the owner grants the admin role (REST refuses it too): say so before asking the user to confirm. */
function assertMayGrantAdmin(ctx: ToolContext, role: string | undefined): void {
  if (role === ORG_ROLE.ADMIN && ctx.principal.user?.role !== ORG_ROLE.OWNER) {
    throw new ToolError({
      status: 403,
      code: 'owner_required',
      message: 'Only the owner of the organization can give someone the admin role.',
      hint: 'Use the member role, or ask the owner to do it. Do not retry.',
    });
  }
}

function ownerUntouchable(action: string): ToolError {
  return new ToolError({ status: 403, code: 'owner_protected', message: `The owner of the organization cannot be ${action}.`, hint: 'Tell the user; do not retry.' });
}

/* ─── Settings ────────────────────────────────────────────── */

const getSettings = defineTool({
  name: 'get_settings',
  title: 'Get settings',
  description: 'The organization\'s branding (player accent color, public page theme, logo), its name, and the captions and chapters defaults for new uploads, with whether AI is available on this server.',
  access: ACCESS.READ,
  annotations: { readOnlyHint: true, idempotentHint: true },
  input: {},
  output: { branding: brandingSchema, ai: aiSchema, notice: noticeSchema },
  async run(_args, ctx) {
    const settings = await readSettings(ctx);
    return {
      data: { ...settings, notice: NOTICE.organization },
      text: `Settings of ${clean(ctx.principal.org.name)}: accent ${settings.branding.accentColor}, ${settings.branding.publicTheme} theme, AI ${settings.ai.available ? 'available' : 'not available'}.`,
    };
  },
});

const updateSettings = defineTool({
  name: 'update_settings',
  title: 'Update settings',
  description: 'Change the player accent color (#RRGGBB), the public page theme, the logo (public image URL, or "none" to remove it), the organization name (owners and admins), or whether new uploads get captions and chapters automatically. Only the fields you pass change.',
  access: ACCESS.WRITE,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  input: {
    accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use #RRGGBB').optional(),
    publicTheme: z.enum(['light', 'dark']).optional(),
    logoImageUrl: z.union([z.literal('none'), z.string().trim().url().max(2048)]).optional()
      .describe('Public URL of a JPG, PNG or WebP logo (at most 10 MB), or "none".'),
    organizationName: z.string().trim().min(1).max(255).optional(),
    autoCaptions: z.boolean().optional(),
    autoChapters: z.boolean().optional(),
  },
  output: { branding: brandingSchema, ai: aiSchema, organizationName: z.string(), notice: noticeSchema },
  async run(args, ctx) {
    const settingsBody = {
      ...(args.accentColor !== undefined ? { primaryColor: args.accentColor } : {}),
      ...(args.publicTheme !== undefined ? { theme: args.publicTheme } : {}),
      ...(args.autoCaptions !== undefined ? { aiAutoTranscribe: args.autoCaptions } : {}),
      ...(args.autoChapters !== undefined ? { aiAutoChapter: args.autoChapters } : {}),
    };
    if (Object.keys(settingsBody).length === 0 && args.logoImageUrl === undefined && args.organizationName === undefined) {
      throw new ToolError({ status: 400, code: 'nothing_to_update', message: 'Nothing to update.', hint: 'Pass at least one setting.' });
    }
    if (args.organizationName !== undefined && !ctx.principal.user) {
      throw new ToolError({
        status: 403,
        code: 'user_required',
        message: 'Renaming the organization needs a signed-in owner or admin, not an API key.',
        hint: 'Ask the user to rename it in the dashboard, or to connect Hovod with sign-in.',
      });
    }
    // Checked before anything changes, so a refused rename leaves every other setting as it was.
    if (args.organizationName !== undefined && !isManager(ctx.principal)) {
      throw new ToolError({
        status: 403,
        code: 'admin_required',
        message: 'Only the owner or an admin can rename the organization: nothing was changed.',
        hint: 'This needs the owner or an admin. Call again without organizationName to change the other settings.',
      });
    }
    // Download first: a refused image changes nothing. A read-only organization downloads nothing.
    let logo: Buffer | null = null;
    if (args.logoImageUrl && args.logoImageUrl !== 'none') {
      await assertWritable(ctx);
      logo = await fetchRemoteImage(args.logoImageUrl);
    }

    if (Object.keys(settingsBody).length > 0) await ctx.api('PATCH', '/v1/settings', { body: settingsBody });
    if (logo) await ctx.api('PUT', '/v1/settings/logo', { raw: { data: logo, contentType: 'application/octet-stream' } });
    if (args.logoImageUrl === 'none') await ctx.api('DELETE', '/v1/settings/logo');
    let organizationName = ctx.principal.org.name;
    if (args.organizationName !== undefined) {
      const res = await ctx.api<ApiData<{ name: string }>>('PATCH', orgPath(ctx.principal), { body: { name: args.organizationName } });
      organizationName = res.data.name;
    }
    const settings = await readSettings(ctx);
    return {
      data: { ...settings, organizationName: clean(organizationName), notice: NOTICE.members },
      text: 'Settings updated.',
      target: { id: ctx.principal.org.id, title: clean(organizationName) },
      organization: { id: ctx.principal.org.id, name: clean(organizationName) },
    };
  },
});

/* ─── Members ─────────────────────────────────────────────── */

const roleArg = z.enum([ORG_ROLE.MEMBER, ORG_ROLE.ADMIN]);

const listMembers = defineTool({
  name: 'list_members',
  title: 'List members',
  description: 'Members of the organization with their roles; owners and admins also see pending invitations.',
  access: ACCESS.READ,
  userOnly: true,
  annotations: { readOnlyHint: true, idempotentHint: true },
  input: {},
  output: {
    members: z.array(z.object({ id: z.string(), name: z.string().nullable(), email: z.string(), role: z.string(), joinedAt: z.string() })),
    invitations: z.array(z.object({ id: z.string(), email: z.string(), role: z.string(), expiresAt: z.string() })).optional(),
    notice: noticeSchema,
  },
  async run(_args, ctx) {
    const members = (await listMembersOf(ctx)).map((m) => ({
      id: m.id, name: m.name === null ? null : clean(m.name), email: m.email, role: m.role, joinedAt: m.joinedAt,
    }));
    const invitations = isManager(ctx.principal)
      ? (await ctx.api<ApiData<ApiInvitation[]>>('GET', orgPath(ctx.principal, '/invitations'))).data
        .map((i) => ({ id: i.id, email: i.email, role: i.role, expiresAt: i.expiresAt }))
      : undefined;
    return {
      data: { members, ...(invitations ? { invitations } : {}), notice: NOTICE.members },
      text: `${members.length} member(s)${invitations ? ` and ${invitations.length} pending invitation(s)` : ''} in ${clean(ctx.principal.org.name)}.`,
    };
  },
});

const inviteMember = defineTool({
  name: 'invite_member',
  title: 'Invite a member',
  description: 'Invite someone by email as a member or an admin (only the owner can invite admins). They receive an email with a link to join; the user must confirm first.',
  access: ACCESS.ADMIN,
  userOnly: true,
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
  input: {
    email: z.string().trim().email().max(255),
    role: roleArg.optional().describe('member (default) or admin.'),
    confirmationToken: confirmationTokenArg,
  },
  output: confirmableShape({
    invitation: z.object({
      id: z.string(),
      email: z.string(),
      role: z.string(),
      expiresAt: z.string(),
      emailSent: z.boolean(),
      inviteUrl: z.string().optional().describe('Only when no email could be sent: give it to the user.'),
    }),
  }),
  target: (args) => ({ title: args.email }),
  async confirm(args, ctx) {
    const role = args.role ?? ORG_ROLE.MEMBER;
    assertMayGrantAdmin(ctx, role);
    return `Invite ${args.email} to ${clean(ctx.principal.org.name)} as ${role === ORG_ROLE.ADMIN ? 'an admin' : 'a member'}? They will get an invitation to join.`;
  },
  async run(args, ctx) {
    const res = await ctx.api<ApiData<{ id: string; email: string; role: string; expiresAt: string; emailSent: boolean; inviteUrl: string }>>(
      'POST', orgPath(ctx.principal, '/members/invite'), { body: { email: args.email, role: args.role ?? ORG_ROLE.MEMBER } },
    );
    const i = res.data;
    const invitation = {
      id: i.id,
      email: i.email,
      role: i.role,
      expiresAt: i.expiresAt,
      emailSent: i.emailSent,
      // The link is a bearer secret: only when the email could not carry it.
      ...(i.emailSent ? {} : { inviteUrl: i.inviteUrl }),
    };
    return {
      data: { status: CONFIRM_STATUS.COMPLETED, invitation },
      text: i.emailSent ? `Invitation sent to ${i.email}.` : `Invitation created for ${i.email}; no email could be sent, so give the user the inviteUrl.`,
      target: { id: i.id, title: i.email },
    };
  },
});

const updateMemberRole = defineTool({
  name: 'update_member_role',
  title: 'Change a member\'s role',
  description: 'Change a member\'s role between member and admin (only the owner can make admins; the owner\'s role cannot change). Promoting needs the user\'s confirmation.',
  access: ACCESS.ADMIN,
  userOnly: true,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  input: {
    memberId: z.string().trim().min(1).max(64).describe('Member id from list_members.'),
    role: roleArg,
    confirmationToken: confirmationTokenArg,
  },
  output: confirmableShape({ id: z.string(), role: z.string() }),
  target: (args) => ({ id: args.memberId }),
  async confirm(args, ctx) {
    if (args.role !== ORG_ROLE.ADMIN) return null;
    assertMayGrantAdmin(ctx, args.role);
    const member = await memberOrFail(ctx, args.memberId);
    if (member.role === ORG_ROLE.OWNER) throw ownerUntouchable('changed');
    return `Make ${memberLabel(member)} an admin of ${clean(ctx.principal.org.name)}? Admins can manage members, invitations, API keys and settings.`;
  },
  async run(args, ctx) {
    const res = await ctx.api<ApiData<{ id: string; role: string }>>(
      'PATCH', orgPath(ctx.principal, `/members/${encodeURIComponent(args.memberId)}`), { body: { role: args.role } },
    );
    return {
      data: { status: CONFIRM_STATUS.COMPLETED, id: res.data.id, role: res.data.role },
      text: `Member ${res.data.id} is now ${res.data.role}.`,
      target: { id: res.data.id },
    };
  },
});

function exactlyOne(args: { memberId?: string; invitationId?: string }) {
  if ((args.memberId === undefined) === (args.invitationId === undefined)) {
    throw new ToolError({ status: 400, code: 'invalid_arguments', message: 'Pass either memberId or invitationId.', hint: 'Use list_members to find the id.' });
  }
}

const removeMember = defineTool({
  name: 'remove_member',
  title: 'Remove a member',
  description: 'Remove a member from the organization (the API keys they created are revoked too), or cancel a pending invitation. The user must confirm first.',
  access: ACCESS.ADMIN,
  userOnly: true,
  annotations: { readOnlyHint: false, destructiveHint: true },
  input: {
    memberId: z.string().trim().min(1).max(64).optional().describe('Member id from list_members.'),
    invitationId: z.string().trim().min(1).max(64).optional().describe('Pending invitation id from list_members.'),
    confirmationToken: confirmationTokenArg,
  },
  output: confirmableShape({
    removed: z.boolean(),
    memberId: z.string().optional(),
    invitationId: z.string().optional(),
    revokedApiKeys: z.number().optional(),
  }),
  target: (args) => ({ id: args.memberId ?? args.invitationId }),
  async confirm(args, ctx) {
    exactlyOne(args);
    if (args.memberId) {
      const member = await memberOrFail(ctx, args.memberId);
      if (member.role === ORG_ROLE.OWNER) throw ownerUntouchable('removed');
      return `Remove ${memberLabel(member)} from ${clean(ctx.principal.org.name)}? They lose access at once, and the API keys they created are revoked.`;
    }
    const invitations = (await ctx.api<ApiData<ApiInvitation[]>>('GET', orgPath(ctx.principal, '/invitations'))).data;
    const invitation = invitations.find((i) => i.id === args.invitationId);
    if (!invitation) {
      throw new ToolError({ status: 404, code: 'not_found', message: `No pending invitation "${args.invitationId}".`, hint: 'Use list_members to see pending invitations.' });
    }
    return `Cancel the pending invitation of ${invitation.email} to ${clean(ctx.principal.org.name)}?`;
  },
  async run(args, ctx) {
    exactlyOne(args);
    if (args.memberId) {
      // Who it was, for the connection's activity (the member is gone afterwards).
      const member = (await listMembersOf(ctx)).find((m) => m.id === args.memberId);
      const res = await ctx.api<ApiData<{ id: string; removed: boolean; revokedApiKeys: number }>>(
        'DELETE', orgPath(ctx.principal, `/members/${encodeURIComponent(args.memberId)}`),
      );
      return {
        data: { status: CONFIRM_STATUS.COMPLETED, removed: true, memberId: res.data.id, revokedApiKeys: res.data.revokedApiKeys },
        text: `Member ${res.data.id} removed (${res.data.revokedApiKeys} API key(s) revoked).`,
        target: { id: res.data.id, title: member ? memberLabel(member) : null },
      };
    }
    const invitations = (await ctx.api<ApiData<ApiInvitation[]>>('GET', orgPath(ctx.principal, '/invitations'))).data;
    const email = invitations.find((i) => i.id === args.invitationId)?.email ?? null;
    const res = await ctx.api<ApiData<{ id: string }>>('DELETE', orgPath(ctx.principal, `/invitations/${encodeURIComponent(args.invitationId!)}`));
    return {
      data: { status: CONFIRM_STATUS.COMPLETED, removed: true, invitationId: res.data.id },
      text: `Invitation ${res.data.id} cancelled.`,
      target: { id: res.data.id, title: email },
    };
  },
});

/* ─── API keys ────────────────────────────────────────────── */

const listApiKeys = defineTool({
  name: 'list_api_keys',
  title: 'List API keys',
  description: 'API keys of the organization: name, prefix, access, expiry and last use. Secrets are never shown again, and assistants cannot create keys: to create one, send the user to createKeyUrl.',
  access: ACCESS.READ,
  userOnly: true,
  annotations: { readOnlyHint: true, idempotentHint: true },
  input: {},
  output: {
    keys: z.array(z.object({
      id: z.string(),
      name: z.string(),
      prefix: z.string(),
      access: z.string().describe('read or read_write.'),
      expiresAt: z.string().nullable(),
      lastUsedAt: z.string().nullable(),
      createdAt: z.string(),
    })),
    createKeyUrl: z.string(),
    notice: noticeSchema,
  },
  async run(_args, ctx) {
    const keys = (await ctx.api<ApiData<ApiKey[]>>('GET', orgPath(ctx.principal, '/api-keys'))).data.map((k) => ({
      id: k.id,
      name: clean(k.name),
      prefix: k.keyPrefix,
      access: k.scopes === null || k.scopes.includes('write') ? 'read_write' : 'read',
      expiresAt: k.expiresAt,
      lastUsedAt: k.lastUsedAt,
      createdAt: k.createdAt,
    }));
    return { data: { keys, createKeyUrl: links.apiKeys, notice: NOTICE.members }, text: `${keys.length} API key(s) in ${clean(ctx.principal.org.name)}.` };
  },
});

const revokeApiKey = defineTool({
  name: 'revoke_api_key',
  title: 'Revoke an API key',
  description: 'Revoke an API key now: anything using it stops working. The user must confirm first.',
  access: ACCESS.ADMIN,
  userOnly: true,
  annotations: { readOnlyHint: false, destructiveHint: true },
  input: {
    keyId: z.string().trim().min(1).max(64).describe('Key id from list_api_keys.'),
    confirmationToken: confirmationTokenArg,
  },
  output: confirmableShape({ id: z.string(), revoked: z.boolean() }),
  target: (args) => ({ id: args.keyId }),
  async confirm(args, ctx) {
    const keys = (await ctx.api<ApiData<ApiKey[]>>('GET', orgPath(ctx.principal, '/api-keys'))).data;
    const key = keys.find((k) => k.id === args.keyId);
    if (!key) {
      throw new ToolError({ status: 404, code: 'not_found', message: `No API key "${args.keyId}" in the active organization.`, hint: 'Use list_api_keys to get key ids.' });
    }
    return `Revoke the API key "${clean(key.name)}" (${key.keyPrefix}…)? Anything using it stops working immediately.`;
  },
  async run(args, ctx) {
    // Its name, for the connection's activity (the key is gone afterwards).
    const keys = (await ctx.api<ApiData<ApiKey[]>>('GET', orgPath(ctx.principal, '/api-keys'))).data;
    const name = keys.find((k) => k.id === args.keyId)?.name;
    const res = await ctx.api<ApiData<{ id: string }>>('DELETE', orgPath(ctx.principal, `/api-keys/${encodeURIComponent(args.keyId)}`));
    return {
      data: { status: CONFIRM_STATUS.COMPLETED, id: res.data.id, revoked: true },
      text: `API key ${res.data.id} revoked.`,
      target: { id: res.data.id, title: name === undefined ? null : clean(name) },
    };
  },
});

/* ─── Plan and organizations ──────────────────────────────── */

const getUsageAndBilling = defineTool({
  name: 'get_usage_and_billing',
  title: 'Usage and plan',
  description: 'Plan, subscription state and usage against the plan limits: this month\'s, or since the free trial started while the organization is on a trial. Self-hosted servers have no plan and no limits. Billing changes are made in the dashboard: give the user billingUrl.',
  access: ACCESS.READ,
  userOnly: true,
  annotations: { readOnlyHint: true, idempotentHint: true },
  input: {},
  output: {
    mode: z.string().describe('selfhost (unlimited) · active · grace (payment failed, still writable) · readonly · pending (no subscription yet).'),
    canWrite: z.boolean(),
    plan: z.string().nullable(),
    subscriptionStatus: z.string().nullable(),
    periodEnd: z.string().nullable(),
    cancelAtPeriodEnd: z.boolean(),
    graceUntil: z.string().nullable(),
    usage: z.record(z.string(), z.number()).describe('Encoding and AI minutes, storage bytes, API keys, members and pending invitations.'),
    usagePeriod: z.string().describe('month: minutes counted this calendar month (UTC) · trial: since the free trial started.'),
    trialEndsAt: z.string().nullable().describe('End of the free trial (ISO 8601), null when the organization is not on a trial.'),
    limits: z.record(z.string(), z.number().nullable()).nullable().describe('null: self-hosted, nothing is limited. A null ceiling inside (members on some plans): the plan sets no limit on it.'),
    billingUrl: z.string(),
    notice: noticeSchema,
  },
  async run(_args, ctx) {
    const [org, usage] = await Promise.all([
      ctx.api<ApiData<{
        plan: string | null;
        subscriptionStatus: string | null;
        currentPeriodEnd: string | null;
        cancelAtPeriodEnd: boolean;
        graceUntil: string | null;
        entitlement: string;
      }>>('GET', orgPath(ctx.principal)),
      ctx.api<ApiData<{
        usage: Record<string, unknown>;
        limits: Record<string, number | null> | null;
        trial?: { endsAt: string } | null;
      }>>('GET', orgPath(ctx.principal, '/usage')),
    ]);
    // `usage.period` says what the minutes count (`month` or `trial`); everything else is a number.
    const { period, ...counters } = usage.data.usage;
    const amounts = Object.fromEntries(Object.entries(counters).filter((entry): entry is [string, number] => typeof entry[1] === 'number'));
    const mode = org.data.entitlement;
    const canWrite = ([ENTITLEMENT_MODE.SELFHOST, ENTITLEMENT_MODE.ACTIVE, ENTITLEMENT_MODE.GRACE] as string[]).includes(mode);
    return {
      data: {
        mode,
        canWrite,
        plan: org.data.plan,
        subscriptionStatus: org.data.subscriptionStatus,
        periodEnd: org.data.currentPeriodEnd,
        cancelAtPeriodEnd: !!org.data.cancelAtPeriodEnd,
        graceUntil: org.data.graceUntil,
        usage: amounts,
        usagePeriod: typeof period === 'string' ? period : 'month',
        trialEndsAt: usage.data.trial?.endsAt ?? null,
        limits: usage.data.limits,
        billingUrl: links.billing,
        notice: NOTICE.organization,
      },
      text: mode === ENTITLEMENT_MODE.SELFHOST
        ? `Self-hosted server: no plan and no limits for ${clean(ctx.principal.org.name)}.`
        : `Plan of ${clean(ctx.principal.org.name)}: ${org.data.plan ?? 'none'}, ${mode}${canWrite ? '' : ' (read-only)'}.`,
    };
  },
});

const listOrganizations = defineTool({
  name: 'list_organizations',
  title: 'List organizations',
  description: 'Organizations this connection may act on, your role in each, and which one is active: every tool acts on the active one.',
  access: ACCESS.READ,
  annotations: { readOnlyHint: true, idempotentHint: true },
  input: {},
  output: {
    active: z.object({ id: z.string(), name: z.string() }),
    organizations: z.array(z.object({
      id: z.string(),
      name: z.string(),
      role: z.string().nullable(),
      active: z.boolean(),
      subscription: z.string().nullable().describe('selfhost · active · grace · readonly · pending'),
    })),
    notice: noticeSchema,
  },
  async run(_args, ctx) {
    const { principal } = ctx;
    const bridge = oauthBridge();
    if (principal.kind === 'api_key' || !bridge) {
      return {
        data: {
          active: { id: principal.org.id, name: clean(principal.org.name) },
          organizations: [{ id: principal.org.id, name: clean(principal.org.name), role: null, active: true, subscription: null }],
          notice: NOTICE.members,
        },
        text: `This API key acts on ${clean(principal.org.name)} only.`,
      };
    }
    const [granted, mine] = await Promise.all([
      bridge.organizations(principal.connectionId),
      ctx.api<ApiData<Array<{ id: string; entitlement: string }>>>('GET', '/v1/orgs'),
    ]);
    const entitlement = new Map(mine.data.map((o) => [o.id, o.entitlement]));
    const organizations = (granted?.organizations ?? [])
      .filter((o) => entitlement.has(o.id))
      .map((o) => ({ id: o.id, name: clean(o.name), role: o.role, active: o.id === principal.org.id, subscription: entitlement.get(o.id) ?? null }));
    return {
      data: { active: { id: principal.org.id, name: clean(principal.org.name) }, organizations, notice: NOTICE.members },
      text: `${organizations.length} organization(s); active: ${clean(principal.org.name)}.`,
    };
  },
});

const switchOrganization = defineTool({
  name: 'switch_organization',
  title: 'Switch organization',
  description: 'Make another organization from list_organizations the active one. It applies to every chat using this connection.',
  access: ACCESS.READ,
  userOnly: true,
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  input: { organizationId: z.string().trim().min(1).max(64).describe('Organization id from list_organizations.') },
  output: { active: z.object({ id: z.string(), name: z.string() }), notice: noticeSchema },
  target: (args) => ({ id: args.organizationId }),
  async run(args, ctx) {
    const bridge = oauthBridge();
    const switched = bridge ? await bridge.switchActiveOrg(ctx.principal.connectionId, args.organizationId) : null;
    if (!switched) {
      throw new ToolError({
        status: 404,
        code: 'not_found',
        message: `"${args.organizationId}" is not one of this connection's organizations.`,
        hint: 'Use list_organizations. To reach another organization, the user reconnects Hovod and selects it.',
      });
    }
    const active = { id: switched.id, name: clean(switched.name) };
    return {
      data: { active, notice: NOTICE.members },
      text: `Active organization is now ${active.name} (${active.id}).`,
      organization: active,
      target: { id: active.id, title: active.name },
    };
  },
});

export const organizationTools: AnyToolDef[] = [
  getSettings,
  updateSettings,
  listMembers,
  inviteMember,
  updateMemberRole,
  removeMember,
  listApiKeys,
  revokeApiKey,
  getUsageAndBilling,
  listOrganizations,
  switchOrganization,
];
