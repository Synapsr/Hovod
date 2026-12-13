import { isLocale, type Locale } from './i18n/locales.js';
import { toPlanId } from './plans.js';
import type { PlanId, PlanInfo } from './types.js';

/*
 * What the site's signup link asks for, e.g.
 * `/signup?plan=pro&cur=EUR&lang=fr&src=pricing&placement=card`.
 *
 * Read once on arrival and kept for the browser tab, so a detour through
 * /login, a canceled Checkout or the paywall still knows the plan and the
 * currency the visitor came for. Pure helpers first, so the tests can import them.
 */

export interface SignupIntent {
  /** Plan to preselect. */
  plan?: PlanId;
  /** ISO 4217 code, lowercase. Used only where the plan's price supports it. */
  currency?: string;
  /** Interface language to switch to. */
  lang?: Locale;
  /** Attribution: which page and which element of the site sent the visitor. */
  src?: string;
  placement?: string;
}

const TAG_RE = /^[\w.-]{1,64}$/;
const CURRENCY_RE = /^[a-z]{3}$/i;

/** The intent carried by a query string; anything malformed is dropped. */
export function parseSignupIntent(search: string | URLSearchParams): SignupIntent {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const intent: SignupIntent = {};
  const plan = toPlanId(params.get('plan'));
  if (plan) intent.plan = plan;
  const cur = params.get('cur')?.trim();
  if (cur && CURRENCY_RE.test(cur)) intent.currency = cur.toLowerCase();
  const lang = params.get('lang')?.trim().toLowerCase();
  if (isLocale(lang)) intent.lang = lang;
  const src = params.get('src')?.trim();
  if (src && TAG_RE.test(src)) intent.src = src;
  const placement = params.get('placement')?.trim();
  if (placement && TAG_RE.test(placement)) intent.placement = placement;
  return intent;
}

/** A newer link wins key by key; keys it does not carry keep their stored value. */
export function mergeSignupIntent(stored: SignupIntent, incoming: SignupIntent): SignupIntent {
  return { ...stored, ...incoming };
}

/**
 * The plan as the visitor should see it: in the currency they asked for when
 * Stripe can charge the plan's price in it, otherwise unchanged (the price's
 * own currency). Never converts anything.
 */
export function planInCurrency(plan: PlanInfo, currency: string | null | undefined): PlanInfo {
  if (!currency) return plan;
  const code = currency.toLowerCase();
  if (code === plan.currency.toLowerCase()) return plan;
  const amount = plan.currencies?.[code];
  return typeof amount === 'number' ? { ...plan, amount, currency: code } : plan;
}

/** The currency to ask Checkout for: only one the plan's price supports. */
export function checkoutCurrencyFor(plan: PlanInfo | undefined, currency: string | null | undefined): string | undefined {
  if (!plan || !currency) return undefined;
  const code = currency.toLowerCase();
  if (code === plan.currency.toLowerCase()) return code;
  return typeof plan.currencies?.[code] === 'number' ? code : undefined;
}

/** `src` / `placement` for the signup request, or nothing. */
export function signupAttribution(intent: SignupIntent): { src?: string; placement?: string } | undefined {
  if (!intent.src && !intent.placement) return undefined;
  return { ...(intent.src ? { src: intent.src } : {}), ...(intent.placement ? { placement: intent.placement } : {}) };
}

/** The query string that carries the intent along (between /signup and /login). */
export function intentQuery(intent: SignupIntent): string {
  const params = new URLSearchParams();
  if (intent.plan) params.set('plan', intent.plan);
  if (intent.currency) params.set('cur', intent.currency.toUpperCase());
  if (intent.src) params.set('src', intent.src);
  if (intent.placement) params.set('placement', intent.placement);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/* ─── Tab storage ────────────────────────────────────────── */

const STORAGE_KEY = 'hovod_signup_intent';

export function readSignupIntent(): SignupIntent {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return parseSignupIntent(new URLSearchParams(JSON.parse(raw) as Record<string, string>));
  } catch {
    return {};
  }
}

/** Stores what the current address carries (merged over what the tab already knows) and returns the result. */
export function rememberSignupIntent(search: string): SignupIntent {
  const merged = mergeSignupIntent(readSignupIntent(), parseSignupIntent(search));
  try {
    const flat: Record<string, string> = {};
    if (merged.plan) flat.plan = merged.plan;
    if (merged.currency) flat.cur = merged.currency;
    if (merged.lang) flat.lang = merged.lang;
    if (merged.src) flat.src = merged.src;
    if (merged.placement) flat.placement = merged.placement;
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(flat));
  } catch { /* storage unavailable: the URL still carries it for this page */ }
  return merged;
}

/** Once the subscription is active the intent has done its job. */
export function clearSignupIntent(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch { /* ignore */ }
}
