/** Asset lifecycle statuses */
export const ASSET_STATUS = {
  CREATED: 'created',
  UPLOADED: 'uploaded',
  QUEUED: 'queued',
  PROCESSING: 'processing',
  READY: 'ready',
  ERROR: 'error',
  DELETED: 'deleted',
} as const;

export type AssetStatus = (typeof ASSET_STATUS)[keyof typeof ASSET_STATUS];

/** Public status of a direct upload awaiting source archival. */
export const SOURCE_ARCHIVE = {
  PENDING: 'pending',
  ATTENTION: 'attention',
} as const;

/** Source type for assets */
export const SOURCE_TYPE = {
  UPLOAD: 'upload',
  URL: 'url',
} as const;

export type SourceType = (typeof SOURCE_TYPE)[keyof typeof SOURCE_TYPE];

/** Job statuses */
export const JOB_STATUS = {
  QUEUED: 'queued',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  FAILED: 'failed',
} as const;

export type JobStatus = (typeof JOB_STATUS)[keyof typeof JOB_STATUS];

/** Processing steps for progress tracking */
export const PROCESSING_STEP = {
  DOWNLOADING: 'downloading',
  PROBING: 'probing',
  TRANSCODING_360P: 'transcoding_360p',
  TRANSCODING_480P: 'transcoding_480p',
  TRANSCODING_720P: 'transcoding_720p',
  TRANSCODING_1080P: 'transcoding_1080p',
  TRANSCODING_1440P: 'transcoding_1440p',
  TRANSCODING_2160P: 'transcoding_2160p',
  TRANSCODING_4320P: 'transcoding_4320p',
  THUMBNAILS: 'thumbnails',
  UPLOADING: 'uploading',
  AI_PROCESSING: 'ai_processing',
  FINALIZING: 'finalizing',
} as const;

export type ProcessingStep = (typeof PROCESSING_STEP)[keyof typeof PROCESSING_STEP];

/** Job types */
export const JOB_TYPE = {
  TRANSCODE: 'transcode',
  AI_PROCESS: 'ai_process',
} as const;

export type JobType = (typeof JOB_TYPE)[keyof typeof JOB_TYPE];

/** S3 path conventions */
export const S3_PATHS = {
  SOURCES_PREFIX: 'sources',
  /**
   * Presigned single-PUT uploads land here (`uploads/{assetId}/{attempt}.mp4`) and
   * are copied to an immutable key under `sources/{assetId}/` once confirmed.
   * Anything left here past the upload TTL is abandoned and swept.
   */
  UPLOADS_PREFIX: 'uploads',
  PLAYBACK_PREFIX: 'playback',
  MASTER_PLAYLIST: 'master.m3u8',
  THUMBNAIL: 'thumbnail.jpg',
  THUMBNAILS_DIR: 'thumbnails',
  THUMBNAILS_VTT: 'thumbnails/thumbnails.vtt',
  AI_DIR: 'ai',
  AI_TRANSCRIPT: 'ai/transcript.json',
  AI_SUBTITLES: 'ai/subtitles.vtt',
  AI_CHAPTERS: 'ai/chapters.json',
  SETTINGS_PREFIX: 'settings',
} as const;

/** Analytics event types sent from the player */
export const ANALYTICS_EVENT = {
  VIEW_START: 'view_start',
  HEARTBEAT: 'heartbeat',
  PAUSE: 'pause',
  SEEK: 'seek',
  QUALITY_CHANGE: 'quality_change',
  BUFFER_START: 'buffer_start',
  BUFFER_END: 'buffer_end',
  ERROR: 'error',
  VIEW_END: 'view_end',
} as const;

export type AnalyticsEvent = (typeof ANALYTICS_EVENT)[keyof typeof ANALYTICS_EVENT];

/**
 * Analytics tunables shared by the API and the worker. The player-side timings
 * (10 s heartbeat, 15 s batch flush, 30 min session idle) live in
 * apps/dashboard/src/lib/analytics.ts — the browser bundle does not import this package.
 */
export const ANALYTICS = {
  /** BullMQ queue carrying the analytics maintenance jobs (session cleanup). */
  QUEUE_NAME: 'analytics',
  /** Legacy queue (v0.x hourly/daily aggregation) whose schedulers are removed at boot. */
  LEGACY_QUEUE_NAME: 'analytics-aggregation',
  /** Sessions older than this are deleted by the daily cleanup job (env ANALYTICS_RETENTION_DAYS). */
  RETENTION_DAYS_DEFAULT: 400,
  /** Rows deleted per DELETE statement by the cleanup job. */
  CLEANUP_BATCH_SIZE: 10_000,
  /** Max events accepted per ingestion request. */
  MAX_BATCH_SIZE: 50,
  /** A session is "completed" once max_position_sec >= this share of duration_sec. */
  COMPLETION_THRESHOLD: 0.9,
  /** Ingestion: watchedMs carried by a single heartbeat is clamped to this (bogus clients). */
  MAX_WATCHED_MS_PER_EVENT: 60_000,
  /** Ingestion: playbackId → asset/org resolution cache TTL. */
  PLAYBACK_CACHE_TTL_MS: 60_000,
} as const;

/** Analytics reporting periods accepted by the read endpoints. */
export const ANALYTICS_PERIODS = ['7d', '30d', '90d', 'all'] as const;

export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number];

/** ID lengths for nanoid generation */
export const ID_LENGTH = {
  ASSET: 12,
  /** One upload attempt of an asset (`uploads/{asset}/{attempt}.mp4`, `sources/{asset}/input.{attempt}.mp4`). */
  UPLOAD_ATTEMPT: 12,
  PLAYBACK: 16,
  JOB: 12,
  AI_JOB: 12,
  ANALYTICS_SESSION: 20,
  ANALYTICS_VIEWER: 20,
  USER: 12,
  ORG: 12,
  API_KEY: 32,
  MEMBER: 12,
  SETTINGS: 12,
  COMMENT: 16,
  REACTION: 12,
  INVITATION: 12,
  PASSWORD_RESET: 12,
} as const;

/** Custom metadata limits */
export const METADATA_LIMITS = {
  MAX_KEYS: 10,
  MAX_KEY_LENGTH: 255,
  MAX_VALUE_LENGTH: 255,
} as const;

/** Available reaction emojis */
export const REACTION_EMOJIS = ['fire', 'heart', 'laugh', 'clap', 'mindblown', 'sad'] as const;

export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

/* ─── Cloud Mode constants ─────────────────────────────── */

/** Paid plans (cloud mode only — self-host has no plan and no limits). */
export const PLAN = {
  PRO: 'pro',
  BUSINESS: 'business',
} as const;

export type Plan = (typeof PLAN)[keyof typeof PLAN];

/** Organization member roles */
export const ORG_ROLE = {
  OWNER: 'owner',
  ADMIN: 'admin',
  MEMBER: 'member',
} as const;

export type OrgRole = (typeof ORG_ROLE)[keyof typeof ORG_ROLE];

/** A quota ceiling: a number, or `null` when the plan sets no limit on it. */
export type PlanLimit = number | null;

/**
 * What a plan allows (cloud mode). `null` applies to the quota ceilings only
 * (minutes, storage, API keys, members) and means no limit. `rateLimitPerMin`
 * is a request rate, not a quota: it is always a number.
 */
export interface PlanLimits {
  /** Encoding minutes per UTC month (per trial while trialing). */
  readonly encodingMinutes: PlanLimit;
  /** AI transcription minutes per UTC month (per trial while trialing). */
  readonly aiMinutes: PlanLimit;
  readonly storageGb: PlanLimit;
  readonly apiKeys: PlanLimit;
  /** Members, pending invitations included. */
  readonly members: PlanLimit;
  /** Requests per minute for the organization. Always a number, never `null`. */
  readonly rateLimitPerMin: number;
}

/** Key of the reduced limits applied while a subscription is `trialing`. */
export const TRIAL = 'trial' as const;

/** Free-trial length used when `STRIPE_TRIAL_DAYS` is unset (`0` disables the trial). */
export const TRIAL_DAYS_DEFAULT = 14;

/**
 * Per-plan limits (cloud mode). Self-host is unlimited and never consults this table.
 * `null` on a quota ceiling means the plan sets no limit on it; `rateLimitPerMin`
 * is always a number.
 */
export const PLAN_LIMITS = {
  [PLAN.PRO]: {
    encodingMinutes: 500,
    aiMinutes: 500,
    storageGb: 500,
    apiKeys: 5,
    members: 3,
    rateLimitPerMin: 300,
  },
  [PLAN.BUSINESS]: {
    encodingMinutes: 2_000,
    aiMinutes: 2_000,
    storageGb: 2_000,
    apiKeys: 20,
    members: null,
    rateLimitPerMin: 600,
  },
  /**
   * Free trial, whatever plan was picked, capped by that plan's own limits.
   * Encoding and AI minutes count over the whole trial, not per month. When the
   * trial converts, the plan's limits apply on the next sync.
   */
  [TRIAL]: {
    encodingMinutes: 120,
    aiMinutes: 60,
    storageGb: 25,
    apiKeys: 2,
    members: 2,
    rateLimitPerMin: 300,
  },
} as const satisfies Record<Plan | typeof TRIAL, PlanLimits>;

/** Days an org keeps full access after its first `past_due` before becoming read-only. */
export const GRACE_DAYS = 7;

/** Stripe subscription statuses, stored verbatim in `organizations.subscription_status`. */
export const SUBSCRIPTION_STATUS = {
  ACTIVE: 'active',
  TRIALING: 'trialing',
  PAST_DUE: 'past_due',
  CANCELED: 'canceled',
  UNPAID: 'unpaid',
  INCOMPLETE: 'incomplete',
  INCOMPLETE_EXPIRED: 'incomplete_expired',
  PAUSED: 'paused',
} as const;

export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUS)[keyof typeof SUBSCRIPTION_STATUS];

/**
 * State of an organization's last authorized Checkout session
 * (`checkout_reservations.status`, see docs/cloud.md "Checkout state machine").
 */
export const CHECKOUT_STATUS = {
  /** The session's URL was handed out and may still be paid. */
  OPEN: 'open',
  /** Stripe reports the session complete; its subscription is not mirrored yet. */
  COMPLETING: 'completing',
  /** The subscription it produced is mirrored (or ended before it could be). */
  MIRRORED: 'mirrored',
} as const;

export type CheckoutStatus = (typeof CHECKOUT_STATUS)[keyof typeof CHECKOUT_STATUS];

/** What an organization is currently allowed to do (see apps/api/src/services/entitlements.ts). */
export const ENTITLEMENT_MODE = {
  /** No cloud mode: unlimited, never blocks. */
  SELFHOST: 'selfhost',
  /** Subscription active or trialing. */
  ACTIVE: 'active',
  /** Payment failed, still inside the grace window. */
  GRACE: 'grace',
  /** Subscription lapsed: GET only. */
  READONLY: 'readonly',
  /** No subscription yet (checkout not completed): GET only. */
  PENDING: 'pending',
} as const;

export type EntitlementMode = (typeof ENTITLEMENT_MODE)[keyof typeof ENTITLEMENT_MODE];

/**
 * Interface languages a user can save on their account (`users.locale`).
 * Same list as the dashboard's `LOCALES` (apps/dashboard/src/lib/i18n/locales.ts).
 */
export const APP_LOCALES = [
  'bg', 'cs', 'da', 'de', 'el', 'en', 'es', 'et', 'fi', 'fr', 'ga', 'hr', 'hu',
  'it', 'lt', 'lv', 'mt', 'nb', 'nl', 'pl', 'pt', 'ro', 'sk', 'sl', 'sv',
] as const;

export type AppLocale = (typeof APP_LOCALES)[number];

/** Invitation / password-reset token lifetimes. */
export const TOKEN_TTL = {
  INVITATION_DAYS: 7,
  PASSWORD_RESET_HOURS: 1,
} as const;

/** Webhook event types */
export const WEBHOOK_EVENT = {
  ASSET_READY: 'asset.ready',
  ASSET_ERROR: 'asset.error',
  ASSET_DELETED: 'asset.deleted',
  AI_COMPLETED: 'ai.completed',
  AI_FAILED: 'ai.failed',
} as const;

export type WebhookEvent = (typeof WEBHOOK_EVENT)[keyof typeof WEBHOOK_EVENT];

/* ─── AI Processing constants ─────────────────────────── */

/** AI job statuses */
export const AI_JOB_STATUS = {
  QUEUED: 'queued',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  FAILED: 'failed',
  SKIPPED: 'skipped',
} as const;

export type AiJobStatus = (typeof AI_JOB_STATUS)[keyof typeof AI_JOB_STATUS];

/** AI sub-step statuses */
export const AI_STEP_STATUS = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  FAILED: 'failed',
  SKIPPED: 'skipped',
} as const;

export type AiStepStatus = (typeof AI_STEP_STATUS)[keyof typeof AI_STEP_STATUS];

/* ─── Platform Settings defaults ─────────────────────── */

export const DEFAULT_SETTINGS = {
  PRIMARY_COLOR: '#4f46e5',
  THEME: 'dark',
  AI_AUTO_TRANSCRIBE: true,
  AI_AUTO_CHAPTER: true,
} as const;

/* ─── OAuth for AI assistants (MCP clients) ──────────── */

/** Access level of an assistant connection. The effective level is never above the user's role. */
export const OAUTH_ACCESS = {
  /** View only: videos, captions, comments and statistics. */
  READ: 'read',
  /** View and edit: also upload, edit, process and delete. */
  WRITE: 'write',
  /** Full control: also members, invitations and API keys (owners and admins). */
  ADMIN: 'admin',
} as const;

export type OAuthAccess = (typeof OAUTH_ACCESS)[keyof typeof OAUTH_ACCESS];

/** How a client application is known: a Client ID Metadata Document, or a dynamic registration. */
export const OAUTH_CLIENT_KIND = {
  CIMD: 'cimd',
  DCR: 'dcr',
} as const;

export type OAuthClientKind = (typeof OAUTH_CLIENT_KIND)[keyof typeof OAUTH_CLIENT_KIND];

export const OAUTH_TOKEN_KIND = {
  ACCESS: 'access',
  REFRESH: 'refresh',
} as const;

export type OAuthTokenKind = (typeof OAUTH_TOKEN_KIND)[keyof typeof OAUTH_TOKEN_KIND];

/** Scopes a client may request. The level scopes are an upper bound; the user picks the level at consent. */
export const OAUTH_SCOPES = ['read', 'write', 'admin', 'offline_access'] as const;

export type OAuthScope = (typeof OAUTH_SCOPES)[number];

/** Lifetimes of the OAuth artefacts. */
export const OAUTH_TTL = {
  ACCESS_TOKEN_SECONDS: 3_600,
  /** Idle lifetime: every rotation starts a new period. */
  REFRESH_TOKEN_IDLE_DAYS: 90,
  AUTHORIZATION_CODE_SECONDS: 60,
  /** The signed authorization request carried by the consent screen. */
  PENDING_REQUEST_SECONDS: 600,
  /** A rotated refresh token presented again within this window is refused without revoking its family. */
  REFRESH_REUSE_GRACE_SECONDS: 30,
  /** CIMD documents are cached for their Cache-Control max-age, clamped to this range. */
  CIMD_CACHE_MIN_SECONDS: 300,
  CIMD_CACHE_MAX_SECONDS: 86_400,
  /** A CIMD document that cannot be refreshed is still used for this long after its last fetch. */
  CIMD_STALE_DAYS: 7,
  /** Dynamic registrations that never led to a connection are purged after this. */
  DCR_UNUSED_HOURS: 24,
} as const;

export const OAUTH_ID_LENGTH = {
  CLIENT: 16,
  DCR_CLIENT_ID: 24,
  GRANT: 16,
  TOKEN: 16,
  FAMILY: 16,
} as const;

export const OAUTH_LIMITS = {
  /** Dynamic registrations per IP per hour. */
  DCR_PER_IP_PER_HOUR: 10,
  /** Dynamic registrations per day, all IPs together. */
  DCR_PER_DAY: 500,
  DCR_MAX_REDIRECT_URIS: 5,
  DCR_MAX_BODY_BYTES: 8_192,
  CLIENT_NAME_MAX_LENGTH: 100,
  /** CIMD document fetches per client host per minute. */
  CIMD_FETCHES_PER_HOST_PER_MINUTE: 10,
  CIMD_MAX_BYTES: 16_384,
  CIMD_TIMEOUT_MS: 5_000,
  CIMD_MAX_REDIRECT_URIS: 20,
  /** Active assistant connections per user. */
  GRANTS_PER_USER: 50,
  REDIRECT_URI_MAX_LENGTH: 2_048,
} as const;

/** Outcome of an assistant action recorded in `mcp_activity`. */
export const MCP_ACTIVITY_OUTCOME = {
  SUCCESS: 'success',
  ERROR: 'error',
  /** The user refused the confirmation. */
  DECLINED: 'declined',
} as const;

export type McpActivityOutcome = (typeof MCP_ACTIVITY_OUTCOME)[keyof typeof MCP_ACTIVITY_OUTCOME];

/** Days an assistant action stays in `mcp_activity`. */
export const MCP_ACTIVITY_RETENTION_DAYS = 30;
