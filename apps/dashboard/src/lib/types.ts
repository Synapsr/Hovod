export interface Asset {
  id: string;
  title: string;
  description?: string | null;
  status: string;
  playbackId: string;
  sourceType: string;
  /** Storage key of the uploaded original, once the upload completed. */
  sourceKey?: string | null;
  /** Original address of an imported video. */
  sourceUrl?: string | null;
  createdAt: string;
  durationSec: number | null;
  errorMessage: string | null;
  thumbnailUrl: string | null;
  hasCustomThumbnail?: boolean;
  customMetadata?: Record<string, string> | null;
}

export interface Rendition {
  id: string;
  quality: string;
  width: number;
  height: number;
  bitrateKbps: number;
  fileSizeBytes: number | null;
  codec: string;
  /** What encoded it (`libsvtav1`, `h264_nvenc`…); null for videos encoded before 2.2. */
  encoder?: string | null;
}

export interface AiJobInfo {
  status: string;
  transcriptionStatus: string;
  subtitlesStatus: string;
  chaptersStatus: string;
  language: string | null;
}

export interface AssetPublicSettings {
  allowDownload: boolean;
  showTranscript: boolean;
  showChapters: boolean;
  showComments: boolean;
}

export interface AssetDetail extends Asset {
  /** Bytes the video occupies on the storage (source and outputs), once known. */
  storageBytes?: number;
  renditions: Rendition[];
  currentStep?: string | null;
  /** Percent of the job done while it is processed. */
  progress?: number | null;
  aiJob?: AiJobInfo | null;
  publicSettings?: AssetPublicSettings | null;
}

export interface ThumbnailCue {
  start: number;
  end: number;
  url: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export type UploadPhase = 'idle' | 'creating' | 'uploading' | 'processing' | 'done' | 'error';

/* ─── AI / Public Watch Page ─────────────────────────────── */

export interface AiData {
  status: string;
  language: string | null;
  subtitlesUrl: string | null;
  transcriptUrl: string | null;
  chaptersUrl: string | null;
}

export interface TranscriptSegment {
  id: number;
  start: number;
  end: number;
  text: string;
  words?: Array<{ word: string; start: number; end: number }>;
}

export interface Transcript {
  language: string;
  duration: number;
  text: string;
  segments: TranscriptSegment[];
}

export interface Chapter {
  title: string;
  startTime: number;
  endTime: number;
}

export interface PlaybackSettings {
  primaryColor: string;
  theme: 'light' | 'dark';
  logoUrl: string | null;
}

export interface PlaybackData {
  assetId: string;
  playbackId: string;
  manifestUrl: string;
  thumbnailVttUrl: string;
  thumbnailUrl: string | null;
  playerUrl: string;
  title?: string;
  description?: string | null;
  durationSec?: number;
  canEdit?: boolean;
  publicSettings?: AssetPublicSettings;
  settings?: PlaybackSettings | null;
  ai?: AiData | null;
  /** Publishing organization, shown on the watch page when the API includes it. */
  organization?: { name: string } | null;
  /** Upload date (ISO 8601), shown on the watch page when the API includes it. */
  createdAt?: string | null;
}

/* ─── Server Config / AI Options ───────────────────────── */

/** The two Hovod Cloud plans. Self-host has no plan at all. */
export type PlanId = 'pro' | 'business';

/**
 * Entitlement state machine (API `services/entitlements.ts`).
 * `selfhost` is what a self-hosted install always reports — unlimited, never blocks.
 */
export type Entitlement = 'selfhost' | 'active' | 'grace' | 'readonly' | 'pending';

/**
 * A plan's limits. A quota ceiling is `null` when the plan sets no limit on it
 * (members on Business); `rateLimitPerMin` is a request rate and always a number.
 */
export interface PlanLimits {
  encodingMinutes: number | null;
  aiMinutes: number | null;
  storageGb: number | null;
  apiKeys: number | null;
  members: number | null;
  rateLimitPerMin: number;
}

/** A plan as advertised by `GET /v1/config` in cloud mode. */
export interface PlanInfo {
  id: PlanId;
  name: string;
  /** Monthly price excluding tax, in whole units of {@link currency}. */
  amount: number;
  /** ISO 4217 code as Stripe reports it, e.g. `usd`. */
  currency: string;
  /** Every currency the plan's Stripe price can be charged in (lowercase code → monthly amount). */
  currencies?: Record<string, number>;
  limits: PlanLimits;
}

export interface ServerConfig {
  /** AI assistants: `url` is null when MCP_ENABLED is false; `privateStorage` when signed upload URLs point at a private host. */
  mcp?: { enabled: boolean; url: string | null; privateStorage?: boolean };
  aiAvailable: boolean;
  chaptersAvailable: boolean;
  /** `true` on Hovod Cloud, `false`/absent on every self-hosted install. */
  cloud?: boolean;
  /** Only populated in cloud mode. */
  plans?: PlanInfo[];
  /** Whether the server can actually send email (Resend configured). */
  emailEnabled?: boolean;
  /** Free trial offered at Checkout (cloud only), `null`/absent when there is none. */
  trial?: { days: number; limits: PlanLimits } | null;
}

export interface AiOptions {
  transcription: boolean;
  subtitles: boolean;
  chapters: boolean;
}

/* ─── Platform Settings ─────────────────────────────────── */

export interface PlatformSettings {
  primaryColor: string;
  theme: 'light' | 'dark';
  logoUrl: string | null;
  aiAutoTranscribe: boolean;
  aiAutoChapter: boolean;
}

/* ─── Organization ───────────────────────────────────────── */

export interface Organization {
  id: string;
  name: string;
  slug: string;
  role: string;
  logoUrl?: string | null;
  /** Cloud only — `null` while the subscription has never been active. */
  plan?: PlanId | null;
  subscriptionStatus?: string | null;
  entitlement?: Entitlement;
}

/* ─── Current session (`GET /v1/auth/me`) ───────────────── */

export interface MeUser {
  id: string;
  email: string;
  name: string;
  /** Interface language saved on the account (`null` until the user picks one). */
  locale: string | null;
}

export interface MeOrg {
  id: string;
  name: string;
  slug: string;
  role: string;
  plan: PlanId | null;
  /** Stripe status verbatim (active, past_due, canceled…), `null` in self-host. */
  subscriptionStatus: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  graceUntil: string | null;
  entitlement: Entitlement;
  /** Set while the subscription is on its free trial (reduced limits until `endsAt`). */
  trial?: { endsAt: string | null } | null;
  /** The paywall's checkout would start with the free trial (pending orgs only). */
  trialAvailable?: boolean;
  /** Currency Stripe locked the billing account to (lowercase): Checkout charges no other. */
  billingCurrency?: string | null;
}

export interface MeUsage {
  /** `trial`: minutes counted since the trial started; `month`: the current UTC month. */
  period?: 'month' | 'trial';
  encodingMinutes: number;
  aiMinutes: number;
  storageBytes: number;
}

export interface MeData {
  user: MeUser;
  org: MeOrg;
  cloud: boolean;
  /** `null` in self-host (unlimited). */
  limits: PlanLimits | null;
  usage: MeUsage;
}

/* ─── Members ───────────────────────────────────────────── */

export interface OrgMember {
  id: string;
  userId: string;
  email: string;
  name: string | null;
  role: string;
  joinedAt: string;
}

/* ─── Invitations ───────────────────────────────────────── */

export interface OrgInvitation {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
  createdAt: string;
  /** Present when the API echoes the link back on creation. */
  inviteUrl?: string;
}

/** `POST /v1/orgs/:orgId/members/invite` */
export interface InviteResult {
  inviteUrl: string;
  /** `false` when no email provider is configured — the link is the only channel. */
  emailSent?: boolean;
  invitation?: OrgInvitation;
}

/** `GET /v1/invitations/:token` (public) */
export interface InvitePreview {
  orgName: string;
  email: string;
  /** `true` when no Hovod account exists yet for that email. */
  requiresSignup: boolean;
}

/* ─── Comments ──────────────────────────────────────────── */

export interface Comment {
  id: string;
  authorName: string;
  emailHash: string;
  body: string;
  timestampSec: number | null;
  createdAt: string;
}

export interface CommentsResponse {
  comments: Comment[];
  total: number;
}

/* ─── Reactions ─────────────────────────────────────────── */

export interface ReactionsData {
  counts: Record<string, number>;
  userReactions: string[];
}

/* ─── Analytics ──────────────────────────────────────────── */

export type AnalyticsPeriod = '7d' | '30d' | '90d' | 'all';

export interface AnalyticsTimeSeries {
  /** `YYYY-MM-DD` (day buckets) or `YYYY-MM-DDTHH:00:00Z` (hour buckets, 7d period). */
  date: string;
  views: number;
  uniqueViewers: number;
  watchTimeSec: number;
}

export interface AnalyticsHourly {
  /** UTC hour 0–23 */
  hour: number;
  views: number;
}

export interface AnalyticsUtcHourBucket {
  /** UTC hour bucket `YYYY-MM-DDTHH:00:00Z` */
  bucket: string;
  views: number;
}

/** Same shape for an asset and for the whole organization — every number covers the selected period. */
export interface AnalyticsSummary {
  /** Playback sessions that actually started */
  views: number;
  /** Distinct browsers */
  uniqueViewers: number;
  watchTimeSec: number;
  /** 0–100 */
  avgWatchPercent: number;
  /** 0–100, share of views that reached 90 % of the duration */
  completionRate: number;
  /** 0–100 */
  engagementScore: number;
  errorSessions: number;
  errorCount: number;
  /** Rebuffering time / watch time, 0–100 */
  bufferRatio: number;
  bufferCount: number;
  peakHour: number | null;
}

export interface AssetAnalytics {
  period: AnalyticsPeriod;
  granularity: 'hour' | 'day';
  summary: AnalyticsSummary;
  timeSeries: AnalyticsTimeSeries[];
  /** 10 deciles, 0–100 */
  retentionCurve: number[];
  peakHours: AnalyticsHourly[];
  peakHourBuckets?: AnalyticsUtcHourBucket[];
  devices: Record<string, number>;
  qualityDistribution: Record<string, number>;
  topReferrers: Array<{ referrer: string; views: number }>;
}

export interface AnalyticsDeltas {
  views: number | null;
  uniqueViewers: number | null;
  watchTimeSec: number | null;
  avgWatchPercent: number | null;
  completionRate: number | null;
  engagementScore: number | null;
  bufferRatio: number | null;
  errorCount: number | null;
}

export interface OverviewAnalytics {
  period: AnalyticsPeriod;
  granularity: 'hour' | 'day';
  summary: AnalyticsSummary & { totalAssets: number };
  deltas?: AnalyticsDeltas | null;
  timeSeries: AnalyticsTimeSeries[];
  topAssets: Array<{
    assetId: string;
    title: string;
    views: number;
    uniqueViewers: number;
    watchTimeSec: number;
    avgWatchPercent: number;
    completionRate: number;
    engagementScore: number;
  }>;
  topReferrers?: Array<{ referrer: string; views: number }>;
  peakHours: AnalyticsHourly[];
  peakHourBuckets?: AnalyticsUtcHourBucket[];
  devices: Record<string, number>;
}

