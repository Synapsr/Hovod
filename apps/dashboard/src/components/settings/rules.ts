/**
 * The Settings page's pure rules (no React, no network), shared by the tabs
 * and tested in scripts/test-settings.mts.
 */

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

/** Only owners and admins may rename the organization (the API checks it too). */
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
