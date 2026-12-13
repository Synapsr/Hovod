import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api.js';
import { isLoggedIn, setToken } from '../lib/auth.js';
import { DEFAULT_PLAN, formatPlanPrice, resolvePlans } from '../lib/plans.js';
import { useServerConfig } from '../lib/server-config.js';
import { useLanguageChoice } from '../lib/account-locale.js';
import { useT } from '../lib/i18n/index.js';
import {
  billedInCurrency,
  defaultOrgName,
  offerCurrency,
  parseSignupIntent,
  plansInCurrency,
  rememberSignupIntent,
  signupAttribution,
  type StoredSignupIntent,
} from '../lib/signup-intent.js';
import { AuthError, AuthField, AuthShell, AuthSubmit, IconLock, PasswordField, authLinkClass } from './AuthShell.js';
import { PlanCards } from './PlanCards.js';
import { safeRedirect, type LoginState } from './LoginPage.js';
import type { PlanId } from '../lib/types.js';

interface SignupResponse {
  token: string;
  /** Cloud only — Stripe Checkout for the subscription that was just created. */
  checkoutUrl?: string;
}

/** `code` of the 409 answered when the email already has an account. */
const EMAIL_TAKEN = 'email_taken';

/**
 * `/signup`. Self-host keeps the short form. Cloud adds the plan selector, the
 * price beside the button, and hands the browser to Stripe once the account
 * exists (the token is stored first, so the user comes back signed in).
 *
 * The site's signup link (`?plan=&cur=&lang=&src=&placement=`) preselects the
 * plan, shows the prices in the asked currency when Stripe can charge every
 * plan in it, sets the interface language and is kept for the tab (see
 * lib/signup-intent).
 */
export function SignupPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const target = safeRedirect(searchParams.get('from'));
  const { t, locale, fmt } = useT();
  const chooseLanguage = useLanguageChoice();
  const { config, cloud, isLoading: configLoading } = useServerConfig();

  // Read once: the link's values, merged over what this tab already knew.
  const [intent] = useState<StoredSignupIntent>(() => rememberSignupIntent(location.search));

  // `lang` sets the interface language once, and only from the address this
  // page was opened with: never from the tab's memory, which would undo a
  // language picked since.
  const langApplied = useRef(false);
  useEffect(() => {
    if (langApplied.current) return;
    langApplied.current = true;
    const lang = parseSignupIntent(location.search).lang;
    if (lang && lang !== locale) void chooseLanguage(lang);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const plans = useMemo(() => resolvePlans(config?.plans), [config]);
  // One currency for every plan: the asked one only when all of them support it.
  const shownPlans = useMemo(() => plansInCurrency(plans, intent.currency), [plans, intent.currency]);
  const [plan, setPlan] = useState<PlanId>(() => intent.plan ?? DEFAULT_PLAN);
  const selectedPlan = shownPlans.find((p) => p.id === plan) ?? shownPlans[0];
  const trialDays = config?.trial?.days && config.trial.days > 0 ? config.trial.days : null;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [error, setError] = useState('');
  const [emailTaken, setEmailTaken] = useState(false);
  const [loading, setLoading] = useState(false);
  const [redirecting, setRedirecting] = useState(false);

  const orgDefault = defaultOrgName(t.auth.orgNameDefault, name, t.auth.orgNameDefaultAnonymous);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setEmailTaken(false);
    setLoading(true);
    try {
      const body: Record<string, unknown> = { email, password, name, locale, orgName: orgName.trim() || orgDefault };
      if (cloud) {
        body.plan = plan;
        const currency = offerCurrency(plans, intent.currency);
        if (currency) body.currency = currency;
        const attribution = signupAttribution(intent);
        if (attribution) body.attribution = attribution;
      }

      const data = await api<SignupResponse>('/v1/auth/signup', { method: 'POST', body: JSON.stringify(body) });
      setToken(data.token);

      if (data.checkoutUrl) {
        // Leave the SPA: Stripe Checkout is a full page redirect, and coming back
        // lands on /billing/success where the subscription is confirmed.
        setRedirecting(true);
        window.location.href = data.checkoutUrl;
        return;
      }
      navigate(target, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.code === EMAIL_TAKEN) {
        setEmailTaken(true);
      } else {
        setError(err instanceof Error ? err.message : t.common.somethingWentWrong);
      }
    } finally {
      setLoading(false);
    }
  };

  // While the browser is on its way to Stripe the token already exists — bouncing to
  // /videos here would mount (and immediately unmount) the whole dashboard.
  if (isLoggedIn() && !redirecting) return <Navigate to={target} replace />;

  const busy = loading || redirecting;
  const submitLabel = redirecting
    ? t.auth.redirectingToPayment
    : loading
      ? t.auth.creatingAccount
      : cloud
        ? t.auth.continueToPayment
        : t.auth.createAccount;

  const loginState: LoginState = { email, finishCheckout: cloud };
  const loginPath = `/login${searchParams.get('from') ? `?from=${encodeURIComponent(target)}` : ''}`;
  const price = selectedPlan ? formatPlanPrice(selectedPlan, locale) : '';
  const planName = selectedPlan?.id === 'business' ? t.plans.business : t.plans.pro;
  // Asked for a currency the plans cannot all be charged in: say which one this plan is billed in.
  const billedIn = selectedPlan ? billedInCurrency([selectedPlan], intent.currency) : null;

  const form = (
    <form onSubmit={handleSubmit} className="space-y-4" aria-describedby={cloud ? 'signup-summary' : undefined}>
      <AuthField
        id="name"
        label={t.auth.name}
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
        maxLength={255}
        autoComplete="name"
        placeholder={t.auth.yourName}
      />
      <AuthField
        id="email"
        label={t.auth.email}
        type="email"
        value={email}
        onChange={(e) => { setEmail(e.target.value); setEmailTaken(false); }}
        required
        maxLength={255}
        autoComplete="email"
        inputMode="email"
        placeholder={t.auth.emailPlaceholder}
      />
      <PasswordField
        id="password"
        label={t.auth.password}
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        required
        minLength={8}
        maxLength={128}
        autoComplete="new-password"
        hint={t.auth.passwordHint}
      />
      <AuthField
        id="orgName"
        label={t.auth.orgName}
        tag={t.auth.optional}
        type="text"
        value={orgName}
        onChange={(e) => setOrgName(e.target.value)}
        maxLength={255}
        autoComplete="organization"
        placeholder={orgDefault}
        // The default carries the typed name, which may be one long unbroken word.
        hint={<span className="[overflow-wrap:anywhere]">{t.auth.orgNameHint.replace('{default}', () => orgDefault)}</span>}
      />

      {emailTaken && (
        <AuthError message={cloud ? t.auth.emailTakenCheckout : t.auth.emailTaken}>
          <Link to={loginPath} state={loginState} className={`${authLinkClass} mt-1 inline-block`} data-testid="signup-email-taken">
            {t.auth.signInInstead}
          </Link>
        </AuthError>
      )}
      {error && <AuthError message={error} />}

      {cloud && selectedPlan && (
        <div id="signup-summary" className="rounded-lg border border-border bg-surface-raised px-3.5 py-3" data-testid="signup-summary">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm font-semibold text-fg">{t.auth.summaryPlan.replace('{plan}', () => planName)}</span>
            <span className="text-sm font-semibold text-fg tabular-nums whitespace-nowrap">
              {t.auth.summaryPrice.replace('{price}', () => price)}
            </span>
          </div>
          <p className="mt-1 text-[13px] text-fg-muted">
            {trialDays
              ? fmt.plural(trialDays, t.auth.summaryTrial).replace('{price}', () => price)
              : t.auth.summaryPaid}
          </p>
          {billedIn && (
            <p className="mt-1 text-[13px] text-fg-muted" data-testid="signup-currency-note">
              {t.auth.billedIn.replace('{currency}', billedIn)}
            </p>
          )}
        </div>
      )}

      <AuthSubmit loading={busy} icon={cloud ? <IconLock /> : undefined}>{submitLabel}</AuthSubmit>
      {cloud && <p className="text-center text-xs text-fg-subtle">{t.auth.securePayment}</p>}
    </form>
  );

  const footer = (
    <>
      {t.auth.haveAccount}{' '}
      <Link to={loginPath} className={authLinkClass}>
        {t.auth.signIn}
      </Link>
    </>
  );

  // Self-host (and the moment before /v1/config answers): the narrow card.
  if (!cloud) {
    return (
      <AuthShell title={t.auth.createYourAccount} subtitle={t.auth.startManaging} footer={footer}>
        {form}
      </AuthShell>
    );
  }

  return (
    <AuthShell title={t.auth.createYourAccount} subtitle={t.auth.signupCloudSubtitle} footer={footer} width="lg">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]" data-testid="signup-cloud">
        <div aria-busy={configLoading}>
          <PlanCards plans={shownPlans} selected={plan} onSelect={setPlan} disabled={busy} trialDays={trialDays} />
        </div>
        <div className="lg:border-l lg:border-border lg:pl-6">{form}</div>
      </div>
    </AuthShell>
  );
}
