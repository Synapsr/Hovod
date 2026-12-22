import { bigint, char, customType, int, mysqlTable, primaryKey, text, timestamp, tinyint, varchar, index, uniqueIndex } from 'drizzle-orm/mysql-core';
import { decodeJsonArray, decodeJsonObject } from './json-columns.js';

// Every JSON column is declared with one of the types below. mysql2 decodes
// native MySQL JSON but returns MariaDB's LONGTEXT alias as text, and older
// releases double-encoded some rows: the column decodes all of these, so
// rows read through Drizzle carry objects and arrays on both engines. SQL NULL
// never reaches `fromDriver` (Drizzle maps it to null itself).

/** A JSON object column. A stored value that is not an object (or fails `accept`) reads as `null`. */
const jsonObject = <T extends Record<string, unknown>>(
  name: string,
  accept: (value: Record<string, unknown>) => boolean = () => true,
) => customType<{ data: T | null; driverData: unknown }>({
  dataType: () => 'json',
  toDriver: (value) => JSON.stringify(value),
  fromDriver: (value) => {
    const parsed = decodeJsonObject(value);
    return parsed && accept(parsed) ? (parsed as T) : null;
  },
})(name);

const onlyStrings = (value: Record<string, unknown>) => Object.values(value).every((entry) => typeof entry === 'string');

const keyScopes = customType<{ data: string[] | null; driverData: unknown }>({
  dataType: () => 'json',
  // Never a JSON null: a missing list is SQL NULL, and anything that is not a
  // list is stored as an empty one (no access to writes), never as NULL.
  toDriver: (value) => (value === null ? null : JSON.stringify(Array.isArray(value) ? value : [])),
  fromDriver: (value) => {
    // Malformed scopes, including a list with any non-string entry, read as an
    // empty list, which never grants access to writes: only SQL NULL is a
    // legacy full-access key. MySQL returns a stored JSON null as a JS null,
    // which skips this decoder: the API tells it apart in SQL (`IS NULL`).
    const parsed = decodeJsonArray(value);
    return parsed && parsed.every((scope) => typeof scope === 'string') ? (parsed as string[]) : [];
  },
});

export const assets = mysqlTable('assets', {
  id: varchar('id', { length: 36 }).primaryKey(),
  orgId: varchar('org_id', { length: 36 }).notNull(),
  status: varchar('status', { length: 32 }).notNull().default('created'),
  sourceType: varchar('source_type', { length: 32 }).notNull().default('upload'),
  sourceKey: varchar('source_key', { length: 512 }),
  sourceUrl: varchar('source_url', { length: 2048 }),
  title: varchar('title', { length: 255 }).notNull(),
  playbackId: varchar('playback_id', { length: 64 }).notNull().unique(),
  metadata: jsonObject<Record<string, unknown>>('metadata'),
  customMetadata: jsonObject<Record<string, string>>('custom_metadata', onlyStrings),
  description: text('description'),
  publicSettings: jsonObject<Record<string, unknown>>('public_settings'),
  customThumbnailKey: varchar('custom_thumbnail_key', { length: 512 }),
  durationSec: int('duration_sec'),
  /** Source + every rendition + thumbnails + AI outputs, in bytes. Written by the worker at job end. */
  storageBytes: bigint('storage_bytes', { mode: 'number' }).notNull().default(0),
  errorMessage: varchar('error_message', { length: 1024 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
}, (table) => ({
  statusIdx: index('idx_assets_status').on(table.status),
  orgIdIdx: index('idx_assets_org_id').on(table.orgId),
  orgStatusIdx: index('idx_assets_org_status').on(table.orgId, table.status),
}));

export const renditions = mysqlTable('renditions', {
  id: varchar('id', { length: 36 }).primaryKey(),
  assetId: varchar('asset_id', { length: 36 }).notNull().references(() => assets.id, { onDelete: 'cascade' }),
  quality: varchar('quality', { length: 32 }).notNull(),
  width: int('width').notNull(),
  height: int('height').notNull(),
  bitrateKbps: int('bitrate_kbps').notNull(),
  fileSizeBytes: bigint('file_size_bytes', { mode: 'number' }),
  codec: varchar('codec', { length: 32 }).notNull().default('h264'),
  /** FFmpeg encoder that produced it (`libx264`, `libsvtav1`, `h264_nvenc`…); null before 0014. */
  encoder: varchar('encoder', { length: 32 }),
  playlistPath: varchar('playlist_path', { length: 1024 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  assetIdIdx: index('idx_renditions_asset_id').on(table.assetId),
  // One row per quality and codec — re-processing replaces rather than appends.
  assetQualityCodecUnique: uniqueIndex('uq_renditions_asset_quality_codec').on(table.assetId, table.quality, table.codec),
}));

export const jobs = mysqlTable('jobs', {
  id: varchar('id', { length: 36 }).primaryKey(),
  assetId: varchar('asset_id', { length: 36 }).notNull().references(() => assets.id, { onDelete: 'cascade' }),
  type: varchar('type', { length: 32 }).notNull(),
  status: varchar('status', { length: 32 }).notNull(),
  currentStep: varchar('current_step', { length: 64 }),
  /** Percent of the running job (0–100); null when unknown. */
  progress: tinyint('progress', { unsigned: true }),
  attempts: int('attempts').notNull().default(0),
  errorMessage: varchar('error_message', { length: 1024 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
}, (table) => ({
  assetIdIdx: index('idx_jobs_asset_id').on(table.assetId),
  statusIdx: index('idx_jobs_status').on(table.status),
}));

/* ─── AI Processing tables ───────────────────────────────── */

export const aiJobs = mysqlTable('ai_jobs', {
  id: varchar('id', { length: 36 }).primaryKey(),
  assetId: varchar('asset_id', { length: 36 }).notNull().references(() => assets.id, { onDelete: 'cascade' }),
  status: varchar('status', { length: 32 }).notNull().default('queued'),
  transcriptionStatus: varchar('transcription_status', { length: 32 }).notNull().default('pending'),
  subtitlesStatus: varchar('subtitles_status', { length: 32 }).notNull().default('pending'),
  chaptersStatus: varchar('chapters_status', { length: 32 }).notNull().default('pending'),
  transcriptPath: varchar('transcript_path', { length: 1024 }),
  subtitlesPath: varchar('subtitles_path', { length: 1024 }),
  chaptersPath: varchar('chapters_path', { length: 1024 }),
  language: varchar('language', { length: 16 }),
  errorMessage: varchar('error_message', { length: 1024 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
}, (table) => ({
  assetIdIdx: index('idx_ai_jobs_asset_id').on(table.assetId),
}));

/* ─── Analytics tables ───────────────────────────────────── */

/**
 * One row per playback session (the client session id is the primary key).
 * Written exclusively by the ingestion upsert in apps/api/src/services/analytics.ts;
 * every analytics number is derived from this table over the requested period.
 * Timestamps are stored in UTC (the mysql2 pool is pinned to `timezone: 'Z'`).
 */
export const playbackSessions = mysqlTable('playback_sessions', {
  id: varchar('id', { length: 40 }).primaryKey(),
  assetId: varchar('asset_id', { length: 36 }).notNull().references(() => assets.id, { onDelete: 'cascade' }),
  orgId: varchar('org_id', { length: 36 }).notNull(),
  playbackId: varchar('playback_id', { length: 64 }).notNull(),
  /** Per-browser id (localStorage) — distinct viewers are counted on it. */
  viewerId: varchar('viewer_id', { length: 40 }),
  playerType: varchar('player_type', { length: 16 }),
  deviceType: varchar('device_type', { length: 16 }),
  country: varchar('country', { length: 8 }),
  referrer: varchar('referrer', { length: 512 }),
  userAgent: varchar('user_agent', { length: 256 }),
  startedAt: timestamp('started_at').notNull().defaultNow(),
  lastSeenAt: timestamp('last_seen_at').notNull().defaultNow(),
  /** Seconds actually played (wall-clock while playing, paused/hidden time excluded). */
  watchedSec: int('watched_sec').notNull().default(0),
  /** Furthest playhead position reached, in seconds. */
  maxPositionSec: int('max_position_sec').notNull().default(0),
  durationSec: int('duration_sec'),
  /** Last known rendition height (e.g. 720). */
  qualityHeight: int('quality_height'),
  qualityChanges: int('quality_changes').notNull().default(0),
  bufferCount: int('buffer_count').notNull().default(0),
  bufferMs: int('buffer_ms').notNull().default(0),
  errorCount: int('error_count').notNull().default(0),
  seekCount: int('seek_count').notNull().default(0),
  pauseCount: int('pause_count').notNull().default(0),
  /** 1 once max_position_sec >= 90% of duration_sec. */
  completed: tinyint('completed').notNull().default(0),
  lastError: varchar('last_error', { length: 255 }),
}, (table) => ({
  assetStartedIdx: index('idx_playback_sessions_asset_started').on(table.assetId, table.startedAt),
  orgStartedIdx: index('idx_playback_sessions_org_started').on(table.orgId, table.startedAt),
  viewerIdx: index('idx_playback_sessions_viewer').on(table.viewerId),
}));

/* ─── Platform Settings table ────────────────────────────── */

export const settings = mysqlTable('settings', {
  id: varchar('id', { length: 36 }).primaryKey(),
  orgId: varchar('org_id', { length: 36 }).references(() => organizations.id, { onDelete: 'cascade' }),
  primaryColor: varchar('primary_color', { length: 7 }).notNull().default('#4f46e5'),
  theme: varchar('theme', { length: 8 }).notNull().default('dark'),
  logoKey: varchar('logo_key', { length: 512 }),
  aiAutoTranscribe: varchar('ai_auto_transcribe', { length: 5 }).notNull().default('true'),
  aiAutoChapter: varchar('ai_auto_chapter', { length: 5 }).notNull().default('true'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
}, (table) => ({
  orgIdIdx: index('idx_settings_org_id').on(table.orgId),
}));

/* ─── Comments table ────────────────────────────────────── */

export const comments = mysqlTable('comments', {
  id: varchar('id', { length: 36 }).primaryKey(),
  assetId: varchar('asset_id', { length: 36 }).notNull().references(() => assets.id, { onDelete: 'cascade' }),
  playbackId: varchar('playback_id', { length: 64 }).notNull(),
  authorName: varchar('author_name', { length: 100 }).notNull(),
  authorEmail: varchar('author_email', { length: 255 }).notNull(),
  body: varchar('body', { length: 2000 }).notNull(),
  timestampSec: int('timestamp_sec'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  playbackIdIdx: index('idx_comments_playback_id').on(table.playbackId),
  assetIdIdx: index('idx_comments_asset_id').on(table.assetId),
  createdAtIdx: index('idx_comments_created_at').on(table.createdAt),
}));

/* ─── Reactions table ──────────────────────────────────── */

export const reactions = mysqlTable('reactions', {
  id: varchar('id', { length: 36 }).primaryKey(),
  assetId: varchar('asset_id', { length: 36 }).notNull().references(() => assets.id, { onDelete: 'cascade' }),
  playbackId: varchar('playback_id', { length: 64 }).notNull(),
  emoji: varchar('emoji', { length: 20 }).notNull(),
  sessionId: varchar('session_id', { length: 64 }).notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  playbackEmojiIdx: index('idx_reactions_playback_emoji').on(table.playbackId, table.emoji),
  assetIdIdx: index('idx_reactions_asset_id').on(table.assetId),
  /** One reaction per viewer and emoji (migration 0011). */
  viewerEmojiUnique: uniqueIndex('uq_reactions_playback_session_emoji').on(table.playbackId, table.sessionId, table.emoji),
}));

/* ─── Auth & Organization tables ─────────────────────────── */

export const users = mysqlTable('users', {
  id: varchar('id', { length: 36 }).primaryKey(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  /** Bumped on password change / "sign out everywhere" — access tokens carrying an older value are rejected. */
  tokenVersion: int('token_version').notNull().default(0),
  /** Set at subscription activation (cloud) — no separate verification email. */
  emailVerifiedAt: timestamp('email_verified_at'),
  name: varchar('name', { length: 255 }),
  /** Interface language (one of `APP_LOCALES`); NULL until the user picks one. */
  locale: varchar('locale', { length: 16 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});

export const organizations = mysqlTable('organizations', {
  id: varchar('id', { length: 36 }).primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  slug: varchar('slug', { length: 100 }).notNull().unique(),
  ownerId: varchar('owner_id', { length: 36 }).notNull().references(() => users.id),
  /** `pro` | `business` (cloud) — NULL for self-host installs. */
  plan: varchar('plan', { length: 32 }),
  /** Stripe subscription status, verbatim (`active`, `trialing`, `past_due`, `canceled`, …). NULL = no subscription. */
  subscriptionStatus: varchar('subscription_status', { length: 32 }),
  stripeCustomerId: varchar('stripe_customer_id', { length: 255 }),
  stripeSubscriptionId: varchar('stripe_subscription_id', { length: 255 }),
  stripePriceId: varchar('stripe_price_id', { length: 255 }),
  currentPeriodEnd: timestamp('current_period_end'),
  cancelAtPeriodEnd: tinyint('cancel_at_period_end').notNull().default(0),
  /** Set the first time `past_due` is seen (now + GRACE_DAYS); cleared once the subscription recovers. */
  graceUntil: timestamp('grace_until'),
  /** First time the subscription became active / trialing. */
  activatedAt: timestamp('activated_at'),
  webhookUrl: varchar('webhook_url', { length: 2048 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});

export const orgMembers = mysqlTable('org_members', {
  id: varchar('id', { length: 36 }).primaryKey(),
  orgId: varchar('org_id', { length: 36 }).notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  userId: varchar('user_id', { length: 36 }).notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: varchar('role', { length: 32 }).notNull().default('member'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  orgIdIdx: index('idx_org_members_org_id').on(table.orgId),
  userIdIdx: index('idx_org_members_user_id').on(table.userId),
}));

export const apiKeys = mysqlTable('api_keys', {
  id: varchar('id', { length: 36 }).primaryKey(),
  orgId: varchar('org_id', { length: 36 }).notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 255 }).notNull(),
  keyHash: varchar('key_hash', { length: 64 }).notNull().unique(),
  keyPrefix: varchar('key_prefix', { length: 12 }).notNull(),
  /** User who created the key — their keys are revoked when they leave the org. */
  createdBy: varchar('created_by', { length: 36 }),
  /** NULL = never expires. */
  expiresAt: timestamp('expires_at'),
  /** NULL = full access. `["read"]` = GET only, `["read","write"]` = full access. */
  scopes: keyScopes('scopes'),
  lastUsedAt: timestamp('last_used_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  orgIdIdx: index('idx_api_keys_org_id').on(table.orgId),
  createdByIdx: index('idx_ak_created_by').on(table.createdBy),
}));

/* ─── Cloud: billing, usage, invitations, password resets ── */

/** Processed Stripe webhook events — `INSERT IGNORE` on the event id dedupes retries. */
export const stripeEvents = mysqlTable('stripe_events', {
  id: varchar('id', { length: 255 }).primaryKey(),
  type: varchar('type', { length: 64 }).notNull(),
  processedAt: timestamp('processed_at').notNull().defaultNow(),
});

/**
 * Confirmations of high-impact assistant actions already redeemed (MCP), kept
 * until they expire: inserting the nonce is what makes each one work once.
 * `id` is ASCII with a binary collation (case-sensitive base64url).
 */
export const mcpConfirmations = mysqlTable('mcp_confirmations', {
  id: varchar('id', { length: 32 }).primaryKey(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at').notNull().defaultNow(),
}, (table) => ({
  expiresAtIdx: index('idx_mcp_confirmations_expires_at').on(table.expiresAt),
}));

/**
 * Per-organization monthly counters (UTC `YYYY-MM`), written by the worker with
 * `INSERT ... ON DUPLICATE KEY UPDATE`. Storage is not here: it is the live
 * `SUM(assets.storage_bytes)` of the org.
 */
export const usageMonthly = mysqlTable('usage_monthly', {
  orgId: varchar('org_id', { length: 36 }).notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  month: char('month', { length: 7 }).notNull(),
  encodingSec: bigint('encoding_sec', { mode: 'number' }).notNull().default(0),
  aiSec: bigint('ai_sec', { mode: 'number' }).notNull().default(0),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
}, (table) => ({
  pk: primaryKey({ columns: [table.orgId, table.month] }),
}));

export const orgInvitations = mysqlTable('org_invitations', {
  id: varchar('id', { length: 36 }).primaryKey(),
  orgId: varchar('org_id', { length: 36 }).notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  email: varchar('email', { length: 255 }).notNull(),
  role: varchar('role', { length: 32 }).notNull().default('member'),
  /** sha256 of the raw token that is emailed / shown to the inviter. */
  tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
  invitedBy: varchar('invited_by', { length: 36 }),
  expiresAt: timestamp('expires_at').notNull(),
  acceptedAt: timestamp('accepted_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  orgIdIdx: index('idx_org_invitations_org_id').on(table.orgId),
  emailIdx: index('idx_org_invitations_email').on(table.email),
}));

export const passwordResets = mysqlTable('password_resets', {
  id: varchar('id', { length: 36 }).primaryKey(),
  userId: varchar('user_id', { length: 36 }).notNull().references(() => users.id, { onDelete: 'cascade' }),
  /** sha256 of the raw token in the reset link. */
  tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  userIdIdx: index('idx_password_resets_user_id').on(table.userId),
}));

/**
 * One free trial per owner, ever (migration 0009). Reserved when a Checkout with
 * a trial opens (with that session's id and expiry), released only once Stripe
 * says that session expired, consumed when a trialing subscription is mirrored.
 * Outlives the org and its customer.
 */
export const trialClaims = mysqlTable('trial_claims', {
  ownerId: varchar('owner_id', { length: 36 }).primaryKey(),
  orgId: varchar('org_id', { length: 36 }).notNull(),
  checkoutSessionId: varchar('checkout_session_id', { length: 255 }),
  expiresAt: timestamp('expires_at'),
  consumedAt: timestamp('consumed_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  orgIdIdx: index('idx_trial_claims_org_id').on(table.orgId),
}));

/**
 * The last Checkout session an org authorized (one row per org, `CHECKOUT_STATUS`):
 * `open` while its URL may be paid, `completing` once Stripe reports it complete
 * with `subscriptionId`, `mirrored` once that subscription is tracked.
 */
export const checkoutReservations = mysqlTable('checkout_reservations', {
  orgId: varchar('org_id', { length: 36 }).primaryKey().references(() => organizations.id, { onDelete: 'cascade' }),
  sessionId: varchar('session_id', { length: 255 }).notNull(),
  plan: varchar('plan', { length: 32 }).notNull(),
  trial: tinyint('trial').notNull().default(0),
  status: varchar('status', { length: 16 }).notNull().default('open'),
  subscriptionId: varchar('subscription_id', { length: 255 }),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

/**
 * Seconds admitted by the worker but not yet recorded in `usage_monthly`
 * (`kind`: `encoding` | `ai`). Counted with the recorded usage when a new job is
 * admitted, so parallel jobs cannot overbook the same remaining minutes.
 */
export const usageReservations = mysqlTable('usage_reservations', {
  id: varchar('id', { length: 64 }).primaryKey(),
  orgId: varchar('org_id', { length: 36 }).notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  kind: varchar('kind', { length: 16 }).notNull(),
  month: char('month', { length: 7 }).notNull(),
  seconds: bigint('seconds', { mode: 'number' }).notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  orgKindIdx: index('idx_usage_reservations_org_kind').on(table.orgId, table.kind),
}));

/* ─── OAuth for AI assistants (MCP clients) ──────────────── */

const stringList = customType<{ data: string[] }>({
  dataType: () => 'json',
  toDriver: (value) => JSON.stringify(value),
  fromDriver: (value) => {
    const parsed = decodeJsonArray(value);
    return parsed ? parsed.filter((entry): entry is string => typeof entry === 'string') : [];
  },
});

/** Client applications: cached Client ID Metadata Documents (`cimd`) and dynamic registrations (`dcr`). */
export const oauthClients = mysqlTable('oauth_clients', {
  id: varchar('id', { length: 36 }).primaryKey(),
  /** The OAuth `client_id`: an https URL (CIMD) or `hvd_dcr_…` (DCR). */
  clientId: varchar('client_id', { length: 2048 }).notNull(),
  /** sha256 hex of `client_id` — the unique lookup key (the id itself is too long to index). */
  clientIdHash: varchar('client_id_hash', { length: 64 }).notNull(),
  kind: varchar('kind', { length: 16 }).notNull(),
  name: varchar('name', { length: 255 }),
  redirectUris: stringList('redirect_uris').notNull(),
  metadata: jsonObject('metadata'),
  /** CIMD: last successful fetch of the document. */
  fetchedAt: timestamp('fetched_at'),
  /** CIMD: the cached document is used without refetching until then. */
  cacheUntil: timestamp('cache_until'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  lastUsedAt: timestamp('last_used_at'),
}, (table) => ({
  clientIdHashIdx: uniqueIndex('uq_oauth_clients_client_id_hash').on(table.clientIdHash),
  kindCreatedIdx: index('idx_oauth_clients_kind_created').on(table.kind, table.createdAt),
}));

/** One assistant connection per user and client. */
export const oauthGrants = mysqlTable('oauth_grants', {
  id: varchar('id', { length: 36 }).primaryKey(),
  userId: varchar('user_id', { length: 36 }).notNull().references(() => users.id, { onDelete: 'cascade' }),
  clientPk: varchar('client_pk', { length: 36 }).notNull().references(() => oauthClients.id, { onDelete: 'cascade' }),
  /** `read` | `write` | `admin` (OAUTH_ACCESS). */
  access: varchar('access', { length: 16 }).notNull(),
  /** Organization every tool acts on; one of the grant's organizations. */
  activeOrgId: varchar('active_org_id', { length: 36 }).notNull(),
  /** `users.token_version` at consent: a bump (sign out everywhere, password change) ends the connection. */
  tokenVersion: int('token_version').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  firstUsedAt: timestamp('first_used_at'),
  lastUsedAt: timestamp('last_used_at'),
  revokedAt: timestamp('revoked_at'),
}, (table) => ({
  userClientIdx: uniqueIndex('uq_oauth_grants_user_client').on(table.userId, table.clientPk),
  clientIdx: index('idx_oauth_grants_client').on(table.clientPk),
}));

/** Organizations a connection may act on, each through the membership it was granted with. */
export const oauthGrantOrgs = mysqlTable('oauth_grant_orgs', {
  grantId: varchar('grant_id', { length: 36 }).notNull().references(() => oauthGrants.id, { onDelete: 'cascade' }),
  orgId: varchar('org_id', { length: 36 }).notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  /** Removing the member deletes the row, so a later membership never revives it. */
  memberId: varchar('member_id', { length: 36 }).notNull().references(() => orgMembers.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  pk: primaryKey({ columns: [table.grantId, table.orgId] }),
  orgIdx: index('idx_oauth_grant_orgs_org').on(table.orgId),
  memberIdx: index('idx_oauth_grant_orgs_member').on(table.memberId),
}));

/** Single-use authorization codes (hash only). */
export const oauthCodes = mysqlTable('oauth_codes', {
  codeHash: varchar('code_hash', { length: 64 }).primaryKey(),
  grantId: varchar('grant_id', { length: 36 }).notNull().references(() => oauthGrants.id, { onDelete: 'cascade' }),
  clientPk: varchar('client_pk', { length: 36 }).notNull().references(() => oauthClients.id, { onDelete: 'cascade' }),
  redirectUri: varchar('redirect_uri', { length: 2048 }).notNull(),
  /** PKCE S256 challenge. */
  codeChallenge: varchar('code_challenge', { length: 128 }).notNull(),
  resource: varchar('resource', { length: 2048 }).notNull(),
  scope: varchar('scope', { length: 255 }).notNull(),
  /** Token family issued from this code, revoked if the code is presented again. */
  familyId: varchar('family_id', { length: 36 }),
  expiresAt: timestamp('expires_at').notNull(),
  consumedAt: timestamp('consumed_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  grantIdx: index('idx_oauth_codes_grant').on(table.grantId),
  expiresIdx: index('idx_oauth_codes_expires').on(table.expiresAt),
}));

/** Opaque access and refresh tokens (HMAC only). Refresh tokens rotate inside a family. */
export const oauthTokens = mysqlTable('oauth_tokens', {
  id: varchar('id', { length: 36 }).primaryKey(),
  grantId: varchar('grant_id', { length: 36 }).notNull().references(() => oauthGrants.id, { onDelete: 'cascade' }),
  /** `access` | `refresh` (OAUTH_TOKEN_KIND). */
  kind: varchar('kind', { length: 16 }).notNull(),
  tokenHash: varchar('token_hash', { length: 64 }).notNull(),
  familyId: varchar('family_id', { length: 36 }).notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  /** Refresh tokens: set when exchanged for a new pair. */
  rotatedAt: timestamp('rotated_at'),
  revokedAt: timestamp('revoked_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  tokenHashIdx: uniqueIndex('uq_oauth_tokens_hash').on(table.tokenHash),
  grantIdx: index('idx_oauth_tokens_grant').on(table.grantId),
  familyIdx: index('idx_oauth_tokens_family').on(table.familyId),
  expiresIdx: index('idx_oauth_tokens_expires').on(table.expiresAt),
}));

/** What assistants changed, per connection (kept MCP_ACTIVITY_RETENTION_DAYS). */
export const mcpActivity = mysqlTable('mcp_activity', {
  id: bigint('id', { mode: 'number' }).autoincrement().primaryKey(),
  grantId: varchar('grant_id', { length: 36 }).notNull().references(() => oauthGrants.id, { onDelete: 'cascade' }),
  orgId: varchar('org_id', { length: 36 }).notNull().references(() => organizations.id, { onDelete: 'cascade' }),
  tool: varchar('tool', { length: 64 }).notNull(),
  targetId: varchar('target_id', { length: 64 }),
  targetTitle: varchar('target_title', { length: 255 }),
  /** MCP_ACTIVITY_OUTCOME. */
  outcome: varchar('outcome', { length: 16 }).notNull(),
  errorCode: varchar('error_code', { length: 64 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (table) => ({
  grantIdx: index('idx_mcp_activity_grant').on(table.grantId, table.id),
  orgIdx: index('idx_mcp_activity_org').on(table.orgId, table.id),
  createdIdx: index('idx_mcp_activity_created').on(table.createdAt),
}));
