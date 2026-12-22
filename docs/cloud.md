# Hovod Cloud — operator guide

Cloud mode (`HOVOD_CLOUD=true`) adds Stripe subscriptions, optional trials and per-plan limits: signup starts a Stripe Checkout, and every organization needs an active subscription. This is how [hovod.dev](https://hovod.dev) runs. Self-hosting has no subscription quotas and never contacts Stripe: leave `HOVOD_CLOUD` unset. File-size and API rate limits still apply.

**Contents**: [what changes](#1-what-cloud-mode-changes) · [environment](#2-environment) · [Stripe setup](#3-stripe-setup-once-in-the-stripe-dashboard) · [plans & limits](#4-plans-and-limits) · [free trial](#45-free-trial) · [subscription lifecycle](#5-subscription-lifecycle) · [data model](#6-data-model-migration-0004_cloud) · [email (Resend)](#7-email-resend) · [storage & CDN](#8-storage-and-cdn-cloudflare-r2) · [DNS & hosting](#9-dns-and-hosting) · [go-live checklist](#10-go-live-checklist) · [operations](#11-operations-cheat-sheet)

## 1. What cloud mode changes

| | Self-host (default) | Cloud (`HOVOD_CLOUD=true`) |
|---|---|---|
| Signup | open (`REGISTRATION_*` respected), org active immediately | creates the user + a **pending** org + a Stripe Checkout (with a 14-day free trial, card required, by default); the org becomes active when the subscription is active or trialing |
| Plans / limits | no subscription quotas (file-size and API rate limits still apply) | `pro` / `business` (see [§4](#4-plans-and-limits)) |
| Stripe | never loaded | required (`STRIPE_*`) |
| Email | optional (`RESEND_API_KEY`); without it invitations are link-only and password reset is CLI-only | required (`RESEND_API_KEY`, `EMAIL_FROM`) |
| Entitlement check | none | every mutating `/v1` request needs an active (or in-grace) subscription, except sign-in and account, billing, invitations, AI-assistant consent, organization listing and creation, read-only export keys and key revocation |

## 2. Environment

| Variable | Notes |
|---|---|
| `HOVOD_CLOUD` | `true` — API **and** worker |
| `APP_URL` | public base URL, e.g. `https://app.hovod.dev` (Checkout return URLs, portal return URL, email links) |
| `STRIPE_SECRET_KEY` | `sk_live_…` (or `sk_test_…` on a test deployment) |
| `STRIPE_WEBHOOK_SECRET` | signing secret of the webhook endpoint (§3.3) |
| `STRIPE_PRICE_PRO`, `STRIPE_PRICE_BUSINESS` | recurring price ids (§3.1) |
| `STRIPE_TRIAL_DAYS` | *optional*, default `14` — free-trial days offered at Checkout (§4.5). `0` disables the trial; a value outside 0–730 aborts the boot |
| `STRIPE_PORTAL_CONFIGURATION_ID` | *optional* — customer-portal configuration (`bpc_…`). Required when the Stripe account also serves another product, whose default portal configuration would not list Hovod's prices (§3.2) |
| `RESEND_API_KEY`, `EMAIL_FROM` | [Resend](https://resend.com) key + verified sender (`Hovod <no-reply@hovod.dev>`) |
| `REDIS_URL` | already required — also used for the reconcile lock |

The API validates the whole group at boot: with `HOVOD_CLOUD=true` and any of the six variables missing it exits with `HOVOD_CLOUD=true requires STRIPE_PRICE_BUSINESS, … to be set`. The worker only needs `HOVOD_CLOUD` (it reads plans and usage from the database).

## 3. Stripe setup (once, in the Stripe dashboard)

**Shortcut.** `scripts/setup-stripe.mjs` creates the products, the multi-currency
prices, the portal configuration and the webhook endpoint, then prints the
environment block. It is idempotent (objects are matched on
`metadata.hovod_plan`), so it is safe to re-run.

```bash
STRIPE_SECRET_KEY=sk_test_… APP_URL=https://app.hovod.dev node scripts/setup-stripe.mjs --dry-run
STRIPE_SECRET_KEY=sk_test_… APP_URL=https://app.hovod.dev node scripts/setup-stripe.mjs
# live mode refuses to run without --yes:
STRIPE_SECRET_KEY=sk_live_… APP_URL=https://app.hovod.dev node scripts/setup-stripe.mjs --yes
```

Options: `--currency=usd --also=eur --pro=29 --business=99`. Two things it
cannot do for you: declaring your Stripe Tax registrations, and setting dunning
to *cancel after all retries fail* (§5) — both are dashboard-only.

**When `PLAN_LIMITS` changes (release step).** Re-running the setup reuses the
existing products as they are, so the description Checkout shows keeps the old
limits. Refresh it once per Stripe account (test, then live) when the release
that changes the limits is deployed:

```bash
# prints old → new for each product, changes nothing:
STRIPE_SECRET_KEY=sk_live_… node scripts/setup-stripe.mjs --refresh-descriptions
# applies it: only the product descriptions change, ids and prices stay
STRIPE_SECRET_KEY=sk_live_… node scripts/setup-stripe.mjs --refresh-descriptions --confirm
```

**Signup link.** The site links to `/signup?plan=pro&cur=EUR&lang=fr&src=pricing&placement=card`.
`plan` preselects the plan, `lang` sets the interface language, and `cur` shows
the prices in that currency and is passed to Checkout, but only when every plan's
price has that currency among its `currency_options` (the `--also` currencies
above); otherwise every plan is shown, and charged, in its price's own currency,
never a mix. Hovod never converts prices. A Stripe customer that already had a
subscription is locked to that currency: its next Checkout uses it, whatever the
link asked for. `src` and `placement` are stored on the new Stripe customer as
`signup_src` / `signup_placement` metadata. The dashboard keeps `plan`, `cur`,
`src` and `placement` for the browser tab, so a detour through sign-in, a
canceled Checkout or the paywall still uses them; `lang` applies only when the
address carries it, so a language picked afterwards is kept.

**Enable plan switching in the Stripe dashboard.** The API accepts the `products` list for
`subscription_update` (it rejects unknown ids) but does not store it, so the
portal shows no "Change plan" link until you tick it by hand:
Settings → Billing → Customer portal → *Customers can switch plans*, adding both
products. Hovod itself handles the change correctly once Stripe emits it: the
webhook updates `plan` and the quotas within seconds.

The rest of this section documents what the script does, for anyone configuring
it by hand.


### 3.1 Products and prices

Create two products with one **recurring** price each (monthly, or monthly + yearly if you add more price ids later — only one price per plan is mapped today):

- **Hovod Pro** → copy its price id into `STRIPE_PRICE_PRO`
- **Hovod Business** → `STRIPE_PRICE_BUSINESS`

Tax: enable **Stripe Tax** (Checkout is created with `automatic_tax` and `tax_id_collection`; the billing address is collected). Promotion codes are allowed at Checkout.

### 3.2 Customer portal

Settings → Billing → **Customer portal**. Enable:

- **Subscriptions → Customers can switch plans**: add both prices, proration *on*.
- **Cancel subscriptions**: *at end of billing period* (Hovod keeps the org active until `current_period_end`, then Stripe sends `customer.subscription.deleted`).
- **Payment methods**: allow updating.
- **Invoice history**: on.
- Default return URL: `https://<APP_URL>/settings` (Hovod passes `return_url` explicitly as well).

If the account is **shared with another product**, its default portal configuration belongs to that product and will not offer Hovod's plans. Create a dedicated configuration and put its `bpc_…` id in `STRIPE_PORTAL_CONFIGURATION_ID`; `is_default` cannot be set through the API, so leaving it unset would silently open the wrong portal.

The dashboard's "Manage billing" / "Change plan" buttons both open the portal (`POST /v1/billing/portal`).

### 3.3 Webhook endpoint

Developers → Webhooks → **Add endpoint**: `https://<APP_URL>/v1/billing/webhook`, latest API version, events:

```
checkout.session.completed
customer.subscription.created
customer.subscription.updated
customer.subscription.deleted
customer.subscription.paused
customer.subscription.resumed
invoice.paid
invoice.payment_failed
invoice.payment_action_required
```

Copy the signing secret into `STRIPE_WEBHOOK_SECRET`. The endpoint verifies the signature on the raw body, records every event id in `stripe_events` (`INSERT IGNORE` — a retry of an already-processed event answers `{ received: true, duplicate: true }`), then re-reads the subscription from Stripe. On an internal error it answers **500** and forgets the event id, so Stripe's retry is processed.

Local testing without the Stripe CLI: sign a payload with `stripe.webhooks.generateTestHeaderString({ payload, secret })` — see `apps/api/scripts/test-cloud-integration.mjs`.

### 3.4 Checkout settings

Nothing to configure: Hovod creates each session with `mode: 'subscription'`, the org's customer, `client_reference_id = orgId`, `subscription_data.metadata.orgId`, address + tax id collection, `payment_method_collection: 'always'`, and an idempotency key unique to that session. Double clicks are handled by Hovod itself: each org has at most one authorized session (`checkout_reservations`, see the [state machine](#checkout-state-machine)), returned again for the same plan and expired at Stripe — confirmed — before another plan is offered, so an organization can never pay two subscriptions.

When the organization is eligible for the free trial (§4.5), the session also carries `subscription_data.trial_period_days = STRIPE_TRIAL_DAYS`, `subscription_data.trial_settings.end_behavior.missing_payment_method = cancel` and `payment_method_types: ['card']`. The card is always collected at Checkout (`payment_method_collection: 'always'`, and no dynamic payment method can stand in for it); nothing is charged until the trial ends.

### 3.5 Free-trial reminder emails

Stripe can email the customer before the trial converts into a paid subscription, and card-network rules expect it for trials that require a card. Hovod does not send this email itself. In the Stripe dashboard: Settings → Billing → **Subscriptions and emails** → *Manage free trial messaging*, turn on the reminder email sent 7 days before a trial ends, and check that the public business details and the customer-portal link it includes are filled in. Nothing changes in the webhook list: the trial's end reaches Hovod as `customer.subscription.updated` (or `.deleted` when it is canceled).

## 4. Plans and limits

Defined in `packages/db/src/constants.ts` (`PLAN_LIMITS`):

| | Pro | Business | Free trial (`PLAN_LIMITS.trial`) |
|---|---|---|---|
| Encoding | 500 min / month | 2 000 min / month | 120 min for the whole trial |
| AI (transcription) | 500 min / month | 2 000 min / month | 60 min for the whole trial |
| Storage | 500 GB | 2 000 GB | 25 GB |
| API keys | 5 | 20 | 2 |
| Members (incl. pending invitations) | 3 | no limit | 2 |
| API rate limit | 300 req / min | 600 req / min | 300 req / min |

The trial column applies while the subscription is `trialing`, whatever plan was picked, capped by that plan's own limits (`limitsForSubscription()` in `packages/db/src/usage.ts`, shared by the API and the worker). A ceiling is `null` in `PLAN_LIMITS` when the plan sets no limit on it (Business members): nothing is counted against it, `/v1/config`, `/v1/auth/me` and `/v1/orgs/:id/usage` return `null` for it, and the dashboard shows the use alone ("12 seats used · no seat limit"). The trial still caps it: a Business trial has 2 seats.

Where they are enforced:

- **API, cheap pre-checks** — `POST /v1/assets` and `POST /v1/assets/:id/process` answer `402 { code: 'storage_limit' | 'encoding_limit' }`; API key / invitation creation answer `402 { code: 'api_keys_limit' | 'members_limit' }`.
- **Worker, authoritative** — after probing the source it fails the job with `Monthly encoding quota reached (500 min). Resets on YYYY-MM-01.` when the duration would cross the ceiling; the AI phase is skipped (asset stays ready) with the same kind of message when the AI budget is exhausted.
- **Counters** — `usage_monthly` (UTC `YYYY-MM`, seconds) is written by the worker; storage is `SUM(assets.storage_bytes)` per org. `GET /v1/auth/me` and `GET /v1/orgs/:id/usage` expose them.
- **Atomic under concurrency** — every admission locks the organization row. The worker reserves a job's seconds (`usage_reservations`) after probing, counting recorded usage *and* other jobs' reservations, settles them once on success (in the month the job was admitted) and releases them on failure; a reservation stops counting after 24 h, and the worker's hourly maintenance deletes it a week later (never an admission, so organizations never contend for the same index gap). Storage is claimed the same way: an uploaded source counts as soon as the upload completes (`upload-complete`, `multipart/complete`, direct `PUT`), in one transaction that locks the org and the asset, checks the asset is still `created`, measures the stored object and moves it to `uploaded` — refused with `402 storage_limit` and deleted when it does not fit, `409` and unchanged when it already has a source. A presigned `PUT` lands in a staging object that is copied to a key no URL can write; unconfirmed staging objects (6 h) and unfinished multipart uploads (7 days) are removed by the same maintenance. The renditions, then the AI outputs, are checked against the limit before anything is published. API keys and invitations are counted and inserted under the same lock (reads under the lock, writes by primary key), against the plan read from the locked organization row rather than the 30-second entitlement cache, so a plan change made through another API process applies at once; accepting an invitation revalidates it under the lock — an invitation that expired meanwhile is refused and nothing is created — and checks the member limit again. A transaction that touches only the database is retried a few times when InnoDB picks it as a deadlock victim.
- **Subscription state in the worker** — before downloading a source and again when reserving minutes, the worker applies the API's state machine: a `pending`, `readonly` or canceled organization gets no new processing, including jobs queued while it was still active.

Months roll over automatically: a new `YYYY-MM` row starts at zero. While an org is trialing, every month counts instead (an org only trials before its first paid period, so all of its usage is trial usage); `usage.period` says which one `/me` reports.

### 4.5 Free trial

Eligible owners get a **14-day free trial, once per owner, card required** (`STRIPE_TRIAL_DAYS`, `0` disables it):

- **Eligibility** — one trial per owner, ever, so one per organization too. Every checkout decision of an owner (signup, new organization, paywall, plan change) runs under a lock on the owner's user row. A Checkout with a trial reserves it in `trial_claims` (one row per owner, with the session's id and expiry): while Stripe says that session is open, no other organization of the owner gets a trial; the reservation is released only once Stripe says the session expired, and it is marked consumed as soon as a trialing subscription is mirrored. The marker survives the deletion of the organization or of its Stripe customer. On top of that, `startCheckout()` refuses the trial when the database remembers a subscription for the organization or any organization of its owner (or of the user starting the checkout), or when Stripe reports a subscription, whatever its status, on any customer recorded for those organizations. `GET /v1/auth/me` exposes `org.trialAvailable` (database check only: a claim of another org whose session is past its expiry no longer counts); the paywall sends `expectTrial: true` and gets `409 trial_unavailable` rather than a paid Checkout when Stripe's history refuses the trial, so the offer is re-worded before the user pays.
- **During the trial** — the entitlement is `active` with the trial limits above; `/me` and the org endpoints expose `trial: { endsAt }` (Stripe's period end, which is the trial end). A limit hit answers the usual `402` code with a message saying it is the trial's limit and that subscribing lifts it. The sidebar shows the days left.
- **Start paying early** — `POST /v1/billing/orgs/:orgId/end-trial { plan }` (owner or admin of that org, also offered in the dashboard's limit dialog, which names the organization and plan before charging) sets `trial_end = now`: Stripe invoices the plan immediately, and the plan's limits apply once the subscription is confirmed active. The organization comes from the path, never from the session token, and the subscription is re-read from Stripe: it must belong to that organization, still be trialing, and its current price must be the confirmed `plan`'s. Otherwise the mirror is refreshed and the answer is `409 not_trialing` / `409 plan_changed`, with nothing billed. The answer's `paymentPending` says when the first payment failed or needs authentication. The customer portal cannot do this.
- **Usage at conversion** — the trial's minutes stay counted in the month they were used: converting mid-month starts the plan with that month's trial usage already counted against the monthly quota.
- **End of the trial** — Stripe charges the card and the subscription turns `active`; `syncSubscription()` mirrors it and the plan's limits replace the trial's. A trial that ends without a usable payment method is canceled (`missing_payment_method = cancel`) → `readonly`. A failed first charge takes the usual `past_due` → grace path (§5).
- **Emails** — the welcome email says the trial has started and when the card will be charged. Configure Stripe's trial reminder (§3.5).

## 5. Subscription lifecycle

Stripe is the single source of truth. Every path — Checkout return, webhook, nightly reconcile — calls `syncSubscription(id)` which retrieves the subscription and mirrors it into `organizations` (`plan`, `subscription_status`, `stripe_price_id`, `current_period_end`, `cancel_at_period_end`, `grace_until`, `activated_at`).

- **Ordering** — the owner's user row and the organization row are locked (always in that order) and the subscription re-read from Stripe under those locks, so concurrent syncs apply Stripe's state in the order they read it: an old event or a slow refresh never overwrites a newer state.
- **One tracked subscription** — once an organization tracks a subscription, another one replaces it only when it was produced by the organization's **current authorized Checkout session** (below), or when Stripe reports the tracked one as `canceled` / `incomplete_expired` (a resubscription). A canceled subscription never displaces anything, so a delayed deletion of a predecessor is ignored.
- **Missed trial end** — a mirror still `trialing` after its trial end triggers a re-read from Stripe when the API next computes the entitlement; two days past the end it stops granting writes until Stripe confirms the conversion.

### Checkout state machine

Each organization has at most one row in `checkout_reservations`: the last Checkout session it authorized. Every transition below runs under the owner's user row lock and the organization row lock.

```
  (none) ──issue──► open(S) ──Stripe: S complete──► completing(S, X) ──X mirrored──► mirrored(S, X)
                    │  ▲                                                                   │
                    │  └──issue (S confirmed expired, or another offer) ◄── X ended ───────┘
                    └── same offer: S's URL is returned again
```

| State | Meaning | `POST /v1/billing/checkout` |
|---|---|---|
| none | no session was ever authorized | issue |
| `open(S, plan, trial, expires_at)` | S's URL was handed out; S is the only session that may complete | same plan and offer, nothing live at Stripe: return S's URL. Another plan, or a free trial that became available: expire S at Stripe and issue, **only once Stripe confirms S `expired`** (a transient error answers `502 stripe_unavailable` and keeps S and its trial claim). S found `complete`: → `completing` |
| `completing(S, X)` | Stripe says S completed and produced subscription X, not mirrored yet | `409 already_subscribed`, X is synced again (a failed sync keeps the state, so it is retried, never bypassed; the nightly reconcile retries it too). When Stripe no longer knows X (e.g. a test-mode id after going live) → `mirrored` and the call goes on |
| `mirrored(S, X)` | X was mirrored on the org (or ended before it could be) | Stripe decides (below): live → `409 already_subscribed`; ended → issue |

- **Issue** — re-read the locked organization: an `active`, `trialing` or `past_due` mirror answers `409 already_subscribed`. Then ask Stripe, whatever the mirror says: the subscription the org tracks and every subscription of its customer that can still bill (`trialing`, `active`, `past_due`, `unpaid`, `incomplete`, `paused`). If there is one, no URL is handed out: an `open` S is expired, that subscription is mirrored and the answer is `409 already_subscribed`. Otherwise decide the trial (below), create the session, record `open(S)` and write the chosen `plan` in the same transaction. The URL is returned only after that commit, so a session nobody recorded cannot be completed.
- **Customer** — resolved under the same locks, from the locked row. The id read before the locks is trusted only if the row still holds it, so a request that waited never acts on an id another request already replaced. A customer Stripe no longer knows (deleted, or recorded in the other mode) is replaced with a compare-and-set on the stale id, only when a session is about to be issued; the subscription mirror and the plan are never cleared by a replacement (whether a subscription can still bill is Stripe's answer above).
- **Completion** — the Checkout return (`POST /v1/billing/sync`) and `checkout.session.completed` carry the session id. When it is the org's current S, the transaction records `completing(S, X)`, mirrors X (which may replace a live subscription, see above) and moves to `mirrored`. Any other session is superseded: its return or event is handled like a plain subscription event (it binds only when the org tracks nothing live) and never touches the row.
- **Expiry** — a session that is never paid expires at Stripe after 24 h; the next checkout reads it, releases its trial claim and issues a new one.
- **Cancellation** — X `canceled` → mirror `canceled` → read-only → the paywall issues a new session (`mirrored` → `open`).
- **Plan change** — while `open`, a different plan expires S first (as above). With a live subscription the plan changes in the customer portal and reaches Hovod through the sync.
- **Free trial (per owner, `trial_claims`)** — reserved with a trial session (its id and expiry), consumed when a subscription that trialed is mirrored or its session is found complete, released only when Stripe says its session expired. A paid session is not reused while the owner's trial became available again (for example, another org's trial session expired): it is expired and a trial session issued instead.
- **Conversion** (`end-trial`) — the owner confirms a plan; the subscription is re-read from Stripe and its current price must be that plan's. A changed or unknown price refreshes the mirror and answers `409 plan_changed` without updating Stripe, so the owner confirms again; nothing is billed.

| Stripe status | Entitlement | What the org can do |
|---|---|---|
| `active` | `active` | everything |
| `trialing` | `active` | everything, within the free-trial limits (§4.5) |
| `past_due` (first 7 days) | `grace` | everything; dashboard shows "Payment failed — update your card before …" |
| `past_due` after the grace deadline, `unpaid`, `canceled`, `incomplete`, `incomplete_expired`, `paused` | `readonly` | Read access and export keys. Videos keep playing, dashboard read-only, uploads / processing / settings changes answer 402 |
| no subscription yet | `pending` | Read access and export keys. The dashboard shows the paywall ("Finish setting up your subscription" → `POST /v1/billing/checkout`) |

Owners and admins of `readonly` and `pending` organizations can still [export the library](export.md). With a user session, send `{"name":"Export","scopes":["read"]}` to `POST /v1/orgs/:orgId/api-keys`. The plan’s key limit still applies. Omitted scopes or a write scope return 402. Set `expiresAt` for a temporary key; revoking a key (`DELETE /v1/orgs/:orgId/api-keys/:keyId`) stays possible in read-only mode.

The guard checks the organization a request acts on: the session's current org, or for `/v1/orgs/:orgId/…` the org in the path once the caller's membership in it is confirmed — a member of several orgs cannot change a read-only org from a session opened on an active one, and is not blocked on an active org by a read-only session.

### Dunning policy

What Hovod does, and what you must configure in Stripe so the two agree:

| Day | Stripe | Hovod | The customer sees |
|-----|--------|-------|-------------------|
| 0 | `invoice.payment_failed`, subscription → `past_due` | `grace_until = now + 7 d`, entitlement `grace`, "payment failed" email to the owner | Full access, a sticky banner with the deadline and a **Manage billing** button |
| 1–6 | Smart Retries (configure 3–4 attempts over ~7 days) | nothing new — one email per transition, not per retry | Same banner |
| 7 | still `past_due` | entitlement → `readonly` | Videos keep playing and the dashboard still renders; uploads, processing and settings changes answer `402` |
| — | `invoice.paid` / back to `active` | `grace_until` cleared, entitlement `active` | Banner gone, no data lost |
| End of retries | your Stripe setting: **cancel the subscription** | `canceled` → `readonly`, "subscription ended" email | Read-only + export; resubscribing from the paywall opens a new Checkout on the same customer |

Set Stripe → Settings → Billing → **Subscriptions and emails**: Smart Retries on, "cancel subscription" when all retries fail, and Stripe's own dunning emails on (Hovod's emails are about access, Stripe's are about the card). Data is retained for **30 days after cancellation** before deletion — say so in your terms, and keep the export path working for that whole window.

**Payment fails** → Stripe retries per your dunning settings; Hovod emails the owner (link to the portal, grace deadline), keeps full access for 7 days (`grace_until = first past_due + 7 d`), then drops to read-only until an `invoice.paid` / `active` sync clears it.

**Cancel** → with "cancel at period end" the org stays `active` (with `cancel_at_period_end = 1`, the dashboard shows "cancels on …") until the period ends; Stripe then deletes the subscription → `canceled` → read-only + "subscription ended" email. Resubscribing from the paywall creates a new Checkout on the same customer.

**Emails** sent by `syncSubscription` (best effort, once per transition): welcome (first activation, also marks the owner's email as verified; worded for the trial when the subscription starts trialing), payment failed, subscription canceled.

### Reconcile

`apps/api/src/services/billing-reconcile.ts` re-syncs every org with a `stripe_subscription_id` every 24 h (± 1 h jitter, first run 5 min after boot) under a Redis lock (`SET hovod:reconcile NX EX 3600`) so only one replica does it. Orgs that started a Checkout but never activated stay pending (the paywall is their recovery path) and are only counted. Look for `[reconcile] N subscription(s) checked …` in the API log.

## 6. Data model (migration `0004_cloud`)

- `organizations`: `plan`, `subscription_status`, `stripe_customer_id`, `stripe_subscription_id`, `stripe_price_id`, `current_period_end`, `cancel_at_period_end`, `grace_until`, `activated_at` (the old `tier` column is migrated — `pro`/`business` → `plan`, `free` → `NULL` — and dropped).
- `users.email_verified_at`, `assets.storage_bytes`.
- `stripe_events` (webhook idempotency), `usage_monthly`, `org_invitations`, `password_resets`.
- Migration `0009_billing_guards`: `trial_claims` (one free trial per owner: reserved with its session's id and expiry, released after Stripe confirms the session expired, consumed), `checkout_reservations` (the last Checkout session an org authorized, with its `status` — `open`, `completing`, `mirrored` — and the `subscription_id` it produced, see the [state machine](#checkout-state-machine)), `usage_reservations` (seconds admitted by the worker but not yet recorded).

Self-host installs run the same migration; the columns simply stay `NULL` / `0`.

## 7. Email (Resend)

Cloud mode **requires** a working mail provider: invitations, password resets and the payment-failure notice are how customers keep their access.

1. Create a [Resend](https://resend.com) account and add your sending domain (e.g. `hovod.dev`).
2. Publish the DKIM, SPF and DMARC records Resend gives you and wait for the domain to verify. A `MAIL FROM` subdomain such as `send.hovod.dev` keeps the alignment clean.
3. Create an API key with **Sending access** only → `RESEND_API_KEY`.
4. Set `EMAIL_FROM` to a verified sender, formatted as `Hovod <no-reply@hovod.dev>`. Use an address that accepts replies, or set a reply-to alias you actually read.

| Email | Trigger |
|-------|---------|
| Welcome | first activation of a subscription (also marks the owner's email verified); announces the trial end date when the subscription starts on a free trial |
| Invitation | `POST /v1/orgs/:orgId/members/invite` — 7-day link |
| Password reset | `POST /v1/auth/forgot-password` — one-time, 1-hour link |
| Payment failed | first `past_due`, with the grace deadline and a portal link |
| Subscription canceled | subscription deleted at Stripe |

Delivery is best effort and never fails the request that triggered it: `services/email.ts` logs and returns `{ sent: false }` when Resend is unreachable. Watch the Resend dashboard for bounces, and keep an eye on the API log for `email send failed`.

Quota emails (80 % / 100 % of a plan limit) are **not** implemented yet — customers discover a quota through the 402 and the usage bars. Monitor `usage_monthly` yourself until that lands.

## 8. Storage and CDN (Cloudflare R2)

R2 charges nothing for egress, so delivery adds no bandwidth bill from the storage provider. The setup:

1. **Bucket** — create `hovod-cloud` in R2 with **jurisdiction EU** (it cannot be changed later). Set `S3_ENDPOINT` to the S3 API endpoint shown for that jurisdiction.
2. **Credentials** — an R2 API token scoped to that bucket, Object Read & Write → `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY`. `S3_REGION=auto`, `S3_FORCE_PATH_STYLE=true`.
3. **`S3_PUBLIC_ACL=false`** — **mandatory**. R2 has no per-object ACLs, so the worker's `ACL: public-read` would fail every upload. See [R2 storage](storage/cloudflare-r2.md) for the API’s ACL limitations.
4. **Custom domain** — serve only `playback/*` and `settings/*` publicly through the CDN. Keep the bucket private so originals and staged uploads cannot be fetched anonymously. Set `S3_PUBLIC_BASE_URL=https://cdn.hovod.dev`.
5. **Cache rules** on `cdn.hovod.dev`:

   | Path | Edge TTL | Why |
   |------|----------|-----|
   | `*/segment*.ts`, `*.m4s`, `*/init.mp4`, `*.jpg`, `*.webp` | 1 year, immutable | long-lived media |
   | `*/master.m3u8`, `*/index.m3u8` | 60 s | short so a re-encode is picked up quickly |
   | `*/ai/*` | 5 min | transcripts and chapters are editable |

   The worker sets [cache headers per extension](../apps/worker/src/s3.ts). Reprocessing gives segments new names, so they never need purging. The poster and the scrubber preview keep theirs: purge `playback/{assetId}/*.jpg` and `playback/{assetId}/thumbnails/*` after reprocessing a video.
6. **CORS** on the bucket: allow `GET`, `HEAD` from your app origin and `*` for the embeddable player (segments are fetched by hls.js from arbitrary parent pages). Allow `PUT` from `APP_URL` and expose `ETag` for multipart uploads. If you manage CORS yourself, prevent the API from [replacing the bucket rules at startup](configuration.md#s3-storage).
7. **Lifecycle** — abort incomplete multipart uploads after 7 days, and expire objects under `uploads/` after 1 day (unconfirmed presigned uploads). See [hourly upload cleanup](configuration.md#upload-cleanup) for the worker’s own retention windows.

Uploads go browser → R2 directly (presigned single `PUT` or multipart), so `S3_PUBLIC_ENDPOINT` must be the endpoint the browser can reach; leave it unset when it equals `S3_ENDPOINT`.

## 9. DNS and hosting

| Record | Points at | Purpose |
|--------|-----------|---------|
| `app.hovod.dev` | the API load balancer / reverse proxy | dashboard + API. This is `APP_URL` |
| `cloud.hovod.dev` | CNAME → `app.hovod.dev` | alias kept for older links |
| `cdn.hovod.dev` | R2 custom domain | HLS, posters, sprites, AI outputs |
| `hovod.dev`, `www` | the marketing site | separate repository |
| DKIM / SPF / DMARC | Resend | transactional email |

Deployment shape (no Kubernetes):

- `HOVOD_ROLE=api`, 2+ replicas behind the proxy, all sharing the same `JWT_SECRET`, `DATABASE_URL`, `REDIS_URL` and S3 variables. TLS terminates at the proxy; raise its body-size limit for direct uploads (or rely on presigned uploads, which bypass it).
- `HOVOD_ROLE=worker`, on a CPU-heavy machine, scaled with the encoding backlog. Give it disk: `WORK_DIR` needs roughly 5× the largest source for each concurrent job.
- Every codec adds encoding time and storage, and the renditions count toward the customer's storage quota. The default, H.264 and AV1, cuts the bandwidth of most viewers by up to half for about 1.5 times the storage of H.264 alone. Choose with `VIDEO_CODECS` and the other [encoding settings](encoding.md). Customers cannot change them through the API unless you set `ENCODING_OVERRIDES=true`.
- Managed MySQL 8.4 and Redis, or containers with daily backups shipped to R2.
- Only one process runs migrations at a time — the runner takes `GET_LOCK('hovod_migrations')`, so rolling deploys are safe.
- Point uptime monitoring at `GET /health/ready` (it answers 503 when the database is down) and alert on queue depth and worker disk usage.

## 10. Go-live checklist

Run through this in Stripe **test mode** first, then repeat the Stripe half in live mode.

**Configuration**
- [ ] `HOVOD_CLOUD=true` on the API **and** every worker
- [ ] `APP_URL=https://app.hovod.dev`, `CORS_ORIGIN` set to your real origins (never `*` in cloud)
- [ ] `JWT_SECRET` and `API_KEY_SECRET` generated (`openssl rand -hex 32`) and identical on every API replica
- [ ] `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_BUSINESS`, `RESEND_API_KEY`, `EMAIL_FROM` all set — the API refuses to boot otherwise
- [ ] `S3_PUBLIC_ACL=false` with the R2 custom domain live and cache rules applied
- [ ] `REGISTRATION_ENABLED=true` (cloud signup goes through Checkout anyway) and `REGISTRATION_ALLOWED_DOMAINS` unset

**Stripe**
- [ ] Pro and Business products, one recurring price each, in every currency you advertise
- [ ] Stripe Tax enabled, tax registrations declared, `automatic_tax` verified on a real Checkout
- [ ] Customer portal: plan switching (both prices, proration on), cancel at period end, payment-method update, invoice history, return URL `https://app.hovod.dev/settings`
- [ ] Webhook endpoint `https://app.hovod.dev/v1/billing/webhook` with the nine events of §3.3, signing secret deployed
- [ ] Dunning: Smart Retries on, "cancel after all retries fail", Stripe emails on
- [ ] Terms of service and refund policy linked from Checkout

**Verify end to end (test mode)**
- [ ] Signup → Checkout → return → the dashboard is usable within a couple of seconds (`POST /v1/billing/sync` beats the webhook)
- [ ] Upload a 10-bit / HDR clip, watch it transcode, play the embed on a **third-party** page, check analytics appear and the owner preview is not counted
- [ ] Invite a teammate, accept from a different browser; request a password reset and complete it
- [ ] Change plan in the portal → `plan` and `limits` change without signing out
- [ ] Force `past_due` (a failing test card) → grace banner and email; move `grace_until` into the past → read-only and 402 on upload
- [ ] Cancel → access until `current_period_end`, then read-only; resubscribe from the paywall
- [ ] Replay a webhook from the Stripe dashboard → `{ received: true, duplicate: true }`
- [ ] Exceed a quota deliberately → clear 402 with the right `code`, and the worker's message names the reset date

**Operations**
- [ ] Database backup runs and a **restore has been tested** on a scratch instance
- [ ] Uptime check on `/health/ready`, error alerting, queue-depth and disk alerts
- [ ] `[reconcile] N subscription(s) checked` appears in the API log within a day
- [ ] A support address that reaches a human, and a documented "delete my account and data" path

## 11. Operations cheat sheet

- **Rotate the webhook secret**: create a new endpoint (or roll the secret), update `STRIPE_WEBHOOK_SECRET`, restart the API.
- **Force a re-sync of one org**: from a Stripe dashboard, "Resend" any subscription event of that customer; or wait for the nightly reconcile.
- **Password reset without email**: `node apps/api/dist/cli.js reset-password <email>` prints a one-time link (also `npm run hovod-cli -w @hovod/api -- reset-password <email>`).
- **A user cannot upload**: check `GET /v1/auth/me` → `org.entitlement` and `usage` vs `limits`; 402 responses carry a `code` telling which limit was hit.
- **Tests**: `npm test -w @hovod/db` (migration 0004 fresh + tier upgrade, quota arithmetic) and `npm test -w @hovod/api` (entitlement state machine; with `HOVOD_TEST_DATABASE_URL` also `syncSubscription` against a fake Stripe client; with `HOVOD_TEST_STACK=1` the full self-host / cloud boot including the signed-webhook dedupe).
