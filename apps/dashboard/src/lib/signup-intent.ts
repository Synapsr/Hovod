import { isLocale, type Locale } from './i18n/locales.js';
import { toPlanId } from './plans.js';
import type { PlanId, PlanInfo } from './types.js';

/*
 * What the site's signup link asks for, e.g.
 * `/signup?plan=pro&cur=EUR&lang=fr&src=pricing&placement=card`.
 *
 * Read once on arrival and kept for the browser tab (all but `lang`), so a
 * detour through /login, a canceled Checkout or the paywall still knows the
 * plan and the currency the visitor came for. `lang` is applied only from the
 * address it arrives with: the language picker's later choice is the one kept.
 * Pure helpers first, so the tests can import them.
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

/** Whether the plan's price can be charged in `code` (lowercase). */
function supportsCurrency(plan: PlanInfo, code: string): boolean {
  return code === plan.currency.toLowerCase() || typeof plan.currencies?.[code] === 'number';
}

/**
 * The one currency every plan on the page is shown and charged in: the asked
 * one, lowercase, when every plan's price supports it. Otherwise `undefined`:
 * each plan in its price's own currency, never a mix of the asked one and others.
 * Also the currency passed to Checkout.
 */
export function offerCurrency(plans: readonly PlanInfo[], currency: string | null | undefined): string | undefined {
  if (!currency || plans.length === 0) return undefined;
  const code = currency.toLowerCase();
  return plans.every((plan) => supportsCurrency(plan, code)) ? code : undefined;
}

/** The plans as the page shows them: all in the asked currency, or all in their own (see `offerCurrency`). */
export function plansInCurrency(plans: readonly PlanInfo[], currency: string | null | undefined): PlanInfo[] {
  const code = offerCurrency(plans, currency);
  return code ? plans.map((plan) => planInCurrency(plan, code)) : [...plans];
}

/**
 * The currency to name in a "billed in" note: the one the shown plans are in,
 * when the link asked for another and they all share one. `null` otherwise.
 */
export function billedInCurrency(shownPlans: readonly PlanInfo[], currency: string | null | undefined): string | null {
  if (!currency || shownPlans.length === 0) return null;
  const codes = new Set(shownPlans.map((plan) => plan.currency.toLowerCase()));
  if (codes.size !== 1) return null;
  const [code] = [...codes];
  return code && code !== currency.toLowerCase() ? code.toUpperCase() : null;
}

/** What a plan picker shows, and the currency it asks Checkout for. */
export interface Offer {
  plans: PlanInfo[];
  /** Passed to Checkout; `undefined` lets it use each price's own currency. */
  currency: string | undefined;
  /** For the "Prices are in {currency}" note, or `null`. */
  billedIn: string | null;
}

/**
 * The offer for an organization whose billing account Stripe may have locked to
 * a currency (`locked`, from `/v1/auth/me`). Checkout can charge such an account
 * in no other currency, so the locked one wins over the link's `cur`: each plan
 * is shown in it when its price supports it, otherwise in its own, exactly as
 * the server picks the Checkout currency. Without a lock, as `plansInCurrency`.
 */
export function resolveOffer(
  plans: readonly PlanInfo[],
  requested: string | null | undefined,
  locked: string | null | undefined,
): Offer {
  const lockedCode = locked?.trim().toLowerCase();
  if (!lockedCode) {
    const shown = plansInCurrency(plans, requested);
    return { plans: shown, currency: offerCurrency(plans, requested), billedIn: billedInCurrency(shown, requested) };
  }
  const shown = plans.map((plan) => planInCurrency(plan, lockedCode));
  // Named when it is not what the link asked for (without a link: not the prices' own currency).
  const expected = requested ?? plans[0]?.currency;
  return { plans: shown, currency: lockedCode, billedIn: billedInCurrency(shown, expected) };
}

/** Longest organization name the API accepts. */
export const ORG_NAME_MAX = 255;

/**
 * The organization name used when the field is left empty: the localized
 * template (`{name}'s workspace`) filled with the name as typed (no `$`
 * substitution), cut to what the API accepts without splitting a character.
 */
export function defaultOrgName(template: string, name: string, anonymous: string): string {
  const trimmed = name.trim();
  if (!trimmed) return anonymous;
  let value = template.replace('{name}', () => trimmed);
  if (value.length > ORG_NAME_MAX) {
    value = value.slice(0, ORG_NAME_MAX);
    // Do not leave half of a surrogate pair at the end.
    if (/[\uD800-\uDBFF]$/.test(value)) value = value.slice(0, -1);
    value = value.trimEnd();
  }
  return value;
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

/** What the tab kept: everything but `lang`, which only the incoming address applies. */
export type StoredSignupIntent = Omit<SignupIntent, 'lang'>;

function withoutLang({ lang: _lang, ...rest }: SignupIntent): StoredSignupIntent {
  return rest;
}

export function readSignupIntent(): StoredSignupIntent {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return withoutLang(parseSignupIntent(new URLSearchParams(JSON.parse(raw) as Record<string, string>)));
  } catch {
    return {};
  }
}

/**
 * Stores what the current address carries (merged over what the tab already
 * knows) and returns the result, without `lang`: read that one from the
 * address itself (`parseSignupIntent(search).lang`), so a later visit without
 * it never overrides the language the visitor picked meanwhile.
 */
export function rememberSignupIntent(search: string): StoredSignupIntent {
  const merged = withoutLang(mergeSignupIntent(readSignupIntent(), parseSignupIntent(search)));
  try {
    const flat: Record<string, string> = {};
    if (merged.plan) flat.plan = merged.plan;
    if (merged.currency) flat.cur = merged.currency;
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
