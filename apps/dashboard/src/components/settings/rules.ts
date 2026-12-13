/**
 * The Settings page's pure rules (no React, no network), shared by the tabs
 * and tested in scripts/test-settings.mts.
 */
import { DEFAULT_ORG_ACCENT } from '../../lib/accent.js';

/* ─── Tabs ─────────────────────────────────────────────────── */

export const SETTINGS_TABS = ['branding', 'organization', 'billing', 'account'] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];
export const DEFAULT_SETTINGS_TAB: SettingsTab = 'branding';

/** The tab named in `?tab=`, if it exists here (Billing only on Hovod Cloud); Branding otherwise. */
export function resolveSettingsTab(raw: string | null, cloud: boolean): SettingsTab {
  const available: readonly string[] = cloud ? SETTINGS_TABS : SETTINGS_TABS.filter((tab) => tab !== 'billing');
  return raw !== null && available.includes(raw) ? (raw as SettingsTab) : DEFAULT_SETTINGS_TAB;
}

/* ─── Accent colour ────────────────────────────────────────── */

/** A complete `#rrggbb` value. */
export const HEX_RE = /^#[0-9a-fA-F]{6}$/;

/**
 * What the hex field keeps while typing: `#` and up to six hex digits (a
 * missing `#` is added). Null for anything else, which the field ignores.
 */
export function normalizeHexInput(value: string): string | null {
  const v = value.trim();
  const withHash = v.startsWith('#') ? v : `#${v}`;
  return /^#[0-9a-fA-F]{0,6}$/.test(withHash) ? withHash : null;
}

/** What the hex field shows for a complete colour: the stored default shows empty (it stands for the Hovod accent). */
export function hexFieldText(color: string): string {
  const c = color.toLowerCase();
  return c === DEFAULT_ORG_ACCENT ? '' : c;
}

/* ─── Drafts ───────────────────────────────────────────────── */

/**
 * After a save, drops from the draft the fields that still hold the value that
 * was sent. A field edited again while the request ran keeps its new value and
 * stays unsaved.
 */
export function settleDraft<T extends object>(draft: T, submitted: Partial<T>): T {
  const next = { ...draft };
  for (const key of Object.keys(submitted) as (keyof T)[]) {
    if (Object.is(next[key], submitted[key])) delete next[key];
  }
  return next;
}

export type PublicTheme = 'dark' | 'light';

/**
 * The Branding tab's draft. `primaryColor` is always a complete colour (what
 * the preview and the swatches show); `hexText` is the hex field's own text
 * when the user typed in it, partial values included.
 */
export interface BrandingDraft {
  primaryColor?: string;
  theme?: PublicTheme;
  hexText?: string;
}

export interface BrandingValues {
  primaryColor: string;
  theme: PublicTheme;
}

export interface BrandingForm extends BrandingValues {
  /** The hex field's text. */
  hexText: string;
  /** The hex field holds an incomplete colour: nothing can be saved until it is fixed or reverted. */
  hexInvalid: boolean;
  /** What Save sends. */
  changes: Partial<BrandingValues>;
  dirty: boolean;
  canSave: boolean;
}

export function brandingForm(saved: BrandingValues, draft: BrandingDraft): BrandingForm {
  const primaryColor = (draft.primaryColor ?? saved.primaryColor).toLowerCase();
  const theme = draft.theme ?? saved.theme;
  const hexText = draft.hexText ?? hexFieldText(primaryColor);
  const hexInvalid = hexText !== '' && !HEX_RE.test(hexText);
  const changes: Partial<BrandingValues> = {};
  if (primaryColor !== saved.primaryColor.toLowerCase()) changes.primaryColor = primaryColor;
  if (theme !== saved.theme) changes.theme = theme;
  // A complete or empty text already moved the colour; an incomplete one is an unsaved edit of its own.
  const dirty = Object.keys(changes).length > 0 || hexInvalid;
  return { primaryColor, theme, hexText, hexInvalid, changes, dirty, canSave: dirty && !hexInvalid };
}

/**
 * The user typed in the hex field. An empty field means the Hovod default; a
 * complete value becomes the colour; a partial one stays in the field only.
 * Null when the input is not a hex colour in progress (the field ignores it).
 */
export function withHexText(draft: BrandingDraft, raw: string): BrandingDraft | null {
  if (raw.trim() === '') return { ...draft, hexText: '', primaryColor: DEFAULT_ORG_ACCENT };
  const text = normalizeHexInput(raw);
  if (text === null) return null;
  return HEX_RE.test(text) ? { ...draft, hexText: text, primaryColor: text.toLowerCase() } : { ...draft, hexText: text };
}

/** A swatch or the colour picker chose a complete colour: the field follows it. */
export function withPickedColor(draft: BrandingDraft, hex: string): BrandingDraft {
  const { hexText: _text, ...rest } = draft;
  return { ...rest, primaryColor: hex.toLowerCase() };
}

/** After `submitted` was saved: drops what was sent, keeps what changed meanwhile. */
export function settleBranding(draft: BrandingDraft, submitted: Partial<BrandingValues>): BrandingDraft {
  const next = settleDraft(draft, submitted);
  // The field's text only matters while it differs from the colour it would show.
  const color = next.primaryColor ?? submitted.primaryColor;
  if (next.hexText !== undefined && color !== undefined && next.hexText.toLowerCase() === hexFieldText(color)) delete next.hexText;
  return next;
}

/* ─── Organization logo ────────────────────────────────────── */

/** What `PUT /v1/settings/logo` accepts: the image types it can verify, never SVG. */
export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
/** The API's body limit for a logo (5 MiB). */
export const LOGO_MAX_BYTES = 5 * 1024 * 1024;

/** Why a file cannot be sent, checked before uploading; null when it can. */
export function logoProblem(file: { type: string; size: number }): 'type' | 'size' | null {
  if (!(LOGO_TYPES as readonly string[]).includes(file.type)) return 'type';
  if (file.size > LOGO_MAX_BYTES) return 'size';
  return null;
}

/* ─── Organization and account ─────────────────────────────── */

/**
 * Only owners and admins may rename the organization or change its branding,
 * logo and AI defaults (the API checks it too).
 */
export function canManageOrg(role: string | undefined): boolean {
  return role === 'owner' || role === 'admin';
}

/** The API's bounds for a new password (`POST /v1/auth/change-password`). */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

/** Problems with a new password and its confirmation, checked before sending. */
export function passwordProblems(next: string, confirm: string): { next?: 'short' | 'long'; confirm?: 'mismatch' } {
  const problems: { next?: 'short' | 'long'; confirm?: 'mismatch' } = {};
  if (next.length < PASSWORD_MIN) problems.next = 'short';
  else if (next.length > PASSWORD_MAX) problems.next = 'long';
  if (confirm !== next) problems.confirm = 'mismatch';
  return problems;
}
