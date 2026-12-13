# API Reference

Hovod exposes a RESTful API over HTTP. Most endpoints use the `/v1/` prefix and return JSON.

**Base URL:** the API's public origin — `http://localhost:3000` for the all-in-one image and local dev, `http://localhost:3002` for the Compose development stack.

## Response format

Successful responses wrap the payload in `data`:

```json
{ "data": { } }
```

Errors return an `error` string, plus a machine-readable `code` when the error carries one:

```json
{ "error": "Storage limit reached (50 GB on the pro plan).", "code": "storage_limit" }
```

List endpoints add a `pagination` block next to `data`:

```json
{
  "data": [],
  "pagination": { "limit": 50, "hasMore": true, "nextCursor": "WyIyMDI2…", "total": 128 }
}
```

## HTTP status codes

| Code | Meaning |
|------|---------|
| `200` | Success |
| `201` | Resource created |
| `202` | Accepted (analytics ingestion) |
| `400` | Validation error (missing or invalid fields) |
| `401` | Missing, invalid or expired credentials |
| `402` | Payment required — cloud mode only, see [error codes](#402-error-codes) |
| `403` | Not allowed (insufficient role, read-only API key, registration closed, comments turned off on the video) |
| `404` | Not found — also returned for a resource owned by another organization |
| `409` | Conflict with the resource's current state |
| `410` | Gone (invitation expired or already accepted) |
| `413` | Request body too large — `code: payload_too_large`, see [upload errors](#upload-errors) |
| `415` | Unsupported image type — see [upload errors](#upload-errors) |
| `422` | Image dimensions above the pixel cap — see [upload errors](#upload-errors) |
| `429` | Rate limit exceeded (see `Retry-After`) |
| `500` | Internal server error |
| `502` | Storage operation failed |

### 402 error codes

Only ever returned when the server runs in cloud mode (`HOVOD_CLOUD=true`). A self-hosted install never answers 402.

| `code` | Meaning |
|--------|---------|
| `subscription_required` | The organization has no active subscription (or it lapsed). `GET` still works; every mutating request is refused. The response also carries `status` (the Stripe status) and `entitlement`. |
| `storage_limit` | The plan's storage ceiling is reached |
| `encoding_limit` | The plan's monthly encoding minutes are exhausted |
| `ai_limit` | The plan's monthly AI minutes are exhausted |
| `api_keys_limit` | The plan's API-key ceiling is reached |
| `members_limit` | The plan's member ceiling (members + open invitations) is reached |

During the free trial the same codes apply to the trial's reduced limits, and `error` says so: it starts with `Free-trial …` and ends with `This is a free-trial limit: start your paid subscription now to lift it.` (see [`POST /v1/billing/orgs/:orgId/end-trial`](#billing-cloud-mode-only)).

### Upload errors

Raw-body endpoints enforce their size limit while the body is read, whether or not the client sends `Content-Length`: the request is answered as soon as the limit is crossed and the connection is closed.

| Endpoint | Limit |
|----------|-------|
| `PUT /v1/assets/:id/upload` | 5 GiB (5,368,709,120 bytes) |
| `PUT /v1/assets/:id/thumbnail` | 10 MiB |
| `PUT /v1/settings/logo` | 5 MiB |
| `POST /v1/billing/webhook` | 2 MiB |

Images (thumbnail, logo) are identified from their content, not from the `Content-Type` header, and stored with the detected type. Every replacement is stored under a new object key, so the public URL changes with each upload. Accepted: PNG, JPEG and WebP, at most 16,384 px per side and 50 megapixels. SVG and any other format are refused.

| Status | `code` | Meaning |
|--------|--------|---------|
| `413` | `payload_too_large` | The body exceeds the endpoint's limit |
| `415` | `unsupported_image_type` | The file is not a PNG, JPEG or WebP image (SVG included) |
| `400` | `invalid_image` | The image is empty or its header is unreadable |
| `422` | `image_too_large` | The image dimensions exceed the pixel cap |
| `409` | — | Logo: the logo kept changing while this one was being saved; retry |

---

## Authentication

Every `/v1/` endpoint requires a credential except the public ones listed below.

| Header | Credential |
|--------|------------|
| `Authorization: Bearer <jwt>` | Access token from `POST /v1/auth/login`, `/v1/auth/signup`, `/v1/auth/switch-org` or an invitation acceptance. Valid **24 hours**. |
| `X-Api-Key: mk_live_…` | Organization API key (`POST /v1/orgs/:orgId/api-keys`). |

The JWT payload is `{ sub, org, mid, tv }` (user id, current organization id, the `org_members.id` of the membership the token was issued for, `users.token_version`), signed HS256 with `JWT_SECRET`. It carries no plan or tier — entitlements are read from the database on every request (30 s cache), so a plan change takes effect immediately.

Changing the password (`POST /v1/auth/change-password`), resetting it, or calling `POST /v1/auth/logout-all` increments `token_version` and invalidates every token issued earlier; the first two return a fresh token so the current device stays signed in.

Every request made with a token also checks that the membership it was issued for still exists. A removed member's sessions for that organization answer `401` from their next request (within 5 seconds on the other replicas of a multi-replica deployment); their other organizations are unaffected, and joining the organization again does not revive them. A request whose body was still arriving when the member was removed is refused as well: every request that can write is checked again once its body is in (an upload, once the file is complete). A token issued before tokens carried `mid` is accepted only if it was issued at least one minute after the user joined that organization; otherwise its user signs in again.

### API key scopes

| `scopes` | Effect |
|----------|--------|
| omitted at creation, or `["read","write"]` | Full access |
| `["read"]` | `GET`/`HEAD` only — any other method answers `403` |

Only a key stored without scopes (created before scopes existed, or with `scopes` omitted) has full access; a stored value without `write` — an empty or unreadable list included — is read-only.

A key past its `expiresAt` answers `401`. Keys are revoked automatically, in the same transaction, when the member who created them is removed from the organization (a key being created at that moment is either revoked with them or refused); a key whose creator is no longer a member answers `401`, and is deleted — not restored — if they join the organization again.

Endpoints reserved to owners and admins that accept API keys (the settings writes below) judge a key by the user who created it: a read+write key works while its creator is an owner or admin of the organization, and answers `403` once the creator is a member. A key with no known creator (one created through another API key) answers `403` there.

### Public endpoints (no credential)

`GET /health/*`, `GET /v1/config`, `GET /v1/settings/public`, everything under `/v1/playback/`, `POST /v1/analytics/events`, `POST /v1/auth/{signup,login,forgot-password,reset-password}`, `POST /v1/billing/webhook`, and everything under `/v1/invitations/`.

### Rate limits

| Scope | Limit |
|-------|-------|
| Per IP, no credentials | 300 requests / minute |
| Per IP, with credentials | 1200 requests / minute |
| Rejected credentials, per IP | 10 / minute, then `429` instead of `401` |
| Per organization (after authentication) | 600 / minute self-host; the plan's `rateLimitPerMin` in cloud |
| `POST /v1/auth/{signup,login,change-password}`, `POST /v1/invitations/:token/accept` | 10 / minute / IP |
| `POST /v1/auth/{forgot-password,reset-password}` | 5 / minute / IP |
| `POST /v1/analytics/events` | 300 / minute / IP (its own bucket) |
| `POST /v1/playback/:playbackId/reactions` | 60 / minute per IP and video (its own bucket) |

Exceeding a limit returns `429` with a `Retry-After` header.

---

## Health & capabilities

### `GET /health/live`

Liveness probe. Always `200 { "ok": true }` while the process is up.

### `GET /health/ready`

Readiness probe. `200 { "ok": true }` when the database answers, `503 { "ok": false, "error": "Database connection failed" }` otherwise. This is what the image's `HEALTHCHECK` and your load balancer should poll.

### `GET /v1/config`

Public. What this deployment can do — used by the dashboard to decide which UI to render.

```json
{
  "data": {
    "aiAvailable": true,
    "chaptersAvailable": true,
    "cloud": false,
    "plans": [],
    "emailEnabled": false,
    "registrationEnabled": true,
    "trial": null,
    "mcp": { "enabled": true, "url": "https://app.hovod.dev/mcp", "privateStorage": false }
  }
}
```

In cloud mode `plans` lists `{ id, name, limits }` for `pro` and `business`, priced from Stripe when it answers (`amount`, `currency`, and `currencies`: every currency the price can be charged in, from its `currency_options`, with the monthly amount in each), and `trial` is `{ "days": 14, "limits": { … } }` when Checkout offers a free trial (`STRIPE_TRIAL_DAYS > 0`), `null` otherwise. The trial limits are capped by the chosen plan's own, and their minutes count over the whole trial. `mcp` is the address AI assistants connect to (`POST /mcp`, the Model Context Protocol endpoint); `url` is `null` when `MCP_ENABLED` is `false`. `privateStorage` is `true` when signed upload URLs point at a loopback, private or single-label host (`S3_PUBLIC_ENDPOINT`, else `S3_ENDPOINT`): assistants on another network can then import from a URL but not upload a local file.

---

## Auth

### `POST /v1/auth/signup`

Creates a user, an organization and the owner membership in one transaction.

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `email` | string | yes | ≤ 255 characters |
| `password` | string | yes | 8–128 characters |
| `name` | string | yes | 1–255 characters |
| `orgName` | string | no | Defaults to `name` |
| `plan` | `pro` \| `business` | cloud only | **Required in cloud mode**, ignored in self-host |
| `locale` | string | no | Interface language saved on the account (see `PATCH /v1/auth/me`) |
| `currency` | string | no | Cloud only. ISO 4217 code asked for by the signup link. Passed to Checkout only when the plan's Stripe price supports it (one of its `currency_options`); otherwise Checkout uses the price's own currency. A malformed value is ignored |
| `attribution` | `{ src?, placement? }` | no | Cloud only. Where the signup came from (letters, digits, `_`, `.`, `-`, up to 64 characters each), stored as `signup_src` / `signup_placement` metadata on the new Stripe customer. A malformed value is ignored |

**Response** `201`

```json
{ "data": { "token": "eyJ…", "user": { "id": "u1…", "email": "me@example.com", "name": "Me" },
            "org": { "id": "o1…", "slug": "me", "name": "Me" } } }
```

In cloud mode the response also carries `checkoutUrl`: the organization stays `pending` until the Stripe subscription is active (or trialing), and the client should redirect there. The Checkout starts with the free trial when one is configured and the owner never used or reserved one (one trial per owner, across all their organizations). The response's `trial` says whether it does.

**Errors**: `400` (no plan in cloud mode), `403` (`REGISTRATION_ENABLED=false`, or the email domain is not in `REGISTRATION_ALLOWED_DOMAINS`), `409` `email_taken` (email already registered, including when two signups for the same address race: the dashboard offers to sign in instead, which is also how a pending account finishes its checkout).

### `POST /v1/auth/login`

`{ email, password }` → `{ data: { token, user: { id, email, name, locale } } }`. The token targets the most recently joined organization; `locale` is the language saved on the account, so the dashboard switches to it on a new device. `401` on bad credentials.

### `GET /v1/auth/me`

The signed-in user, their current organization, and the server's mode.

```json
{
  "data": {
    "user": { "id": "u1…", "email": "me@example.com", "name": "Me", "locale": "fr", "emailVerified": false },
    "org": {
      "id": "o1…", "name": "Acme", "slug": "acme", "role": "owner",
      "plan": null, "subscriptionStatus": null, "currentPeriodEnd": null,
      "cancelAtPeriodEnd": false, "graceUntil": null, "entitlement": "selfhost",
      "trial": null, "trialAvailable": false
    },
    "cloud": false,
    "limits": null,
    "usage": { "period": "month", "encodingMinutes": 0, "aiMinutes": 0, "storageBytes": 0 }
  }
}
```

`entitlement` is one of `selfhost`, `active`, `grace`, `readonly`, `pending`. `limits` is `null` in self-host and the plan's `PLAN_LIMITS` entry in cloud. `user.locale` is the interface language saved on the account, `null` until the user picks one (the dashboard then follows the browser's language).

### `PATCH /v1/auth/me`

Updates the signed-in user's profile: the display name, the interface language, or both. Send at least one field.

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `name` | string | no | Display name, 1 to 255 characters after trimming |
| `locale` | string \| null | no | One of `bg`, `cs`, `da`, `de`, `el`, `en`, `es`, `et`, `fi`, `fr`, `ga`, `hr`, `hu`, `it`, `lt`, `lv`, `mt`, `nb`, `nl`, `pl`, `pt`, `ro`, `sk`, `sl`, `sv`; `null` clears it |

**Response** `200`: `{ "data": { "user": { "id": "u1…", "name": "Alex Martin", "locale": "pl" } } }`. The dashboard calls it from Settings → Account and when the language is changed from the account menu, and applies the saved language at sign-in on any device. Renaming does not sign other devices out. Allowed whatever the organization's entitlement (like every `/v1/auth/*` route). **Errors**: `400` (empty body, empty name, unknown language or field), `401`.

Free trial (cloud): while the subscription is `trialing`, `entitlement` is `active`, `org.trial` is `{ "endsAt": "2026-12-27T14:51:22.000Z" }`, `limits` are the trial's, and `usage.period` is `trial` (encoding and AI minutes counted since the trial started instead of over the current month). Otherwise `org.trial` is `null` and `usage.period` is `month`. `org.trialAvailable` is `true` for a `pending` organization whose checkout would start with the free trial (database check only: Stripe may still refuse it when a customer of the owner already had a subscription — the paywall then gets `409` `trial_unavailable` instead of a paid Checkout).

### `POST /v1/auth/switch-org`

`{ orgId }` → `{ data: { token } }` — a new token scoped to another organization you are a member of. `403` when you are not.

### `POST /v1/auth/change-password`

`{ currentPassword, newPassword }` → `{ data: { success: true, token } }`. Increments `token_version`, so every other session is signed out. `401 { error, code: "invalid_password" }` when the current password is wrong (the session itself stays valid).

### `POST /v1/auth/logout-all`

No body. Increments `token_version` and returns a fresh token for this device: `{ data: { success: true, token } }`.

### `POST /v1/auth/forgot-password`

Public. `{ email }` → always `200 { data: { sent: true, emailEnabled } }`, whether or not the account exists (no enumeration). With `RESEND_API_KEY` configured a one-time link is emailed; without it the operator issues one from the CLI:

```bash
docker exec hovod hovod-cli reset-password user@example.com    # all-in-one image
node apps/api/dist/cli.js reset-password user@example.com      # from a checkout
```

### `POST /v1/auth/reset-password`

Public. `{ token, password }` → `{ data: { success: true, token } }` (a signed-in session on the user's most recent org, or `null` when they have none). Tokens are single-use, hashed at rest and expire after **1 hour**; using one invalidates every other session. `400` when the link is invalid, expired or already used.

---

## Organizations

### `GET /v1/orgs`

Organizations the caller belongs to: `{ id, name, slug, plan, subscriptionStatus, role, entitlement }[]`.

### `POST /v1/orgs`

`{ name, plan? }` → `201 { data: { id, name, slug, token } }`. The returned token is already scoped to the new organization. In cloud mode `plan` is required and the response also carries `checkoutUrl` and `trial` — one organization, one subscription. A second organization of the same owner gets no free trial.

### `GET /v1/orgs/:orgId`

Membership required. Returns the organization plus `usage`, `limits`, `entitlement` and `trial` (same meaning as in `GET /v1/auth/me`). Stripe ids are never exposed.

### `PATCH /v1/orgs/:orgId`

Owner or admin. `{ name?, webhookUrl? }`. The webhook URL must be **https** and pass the same SSRF checks as an imported source; `null` clears it.

### `GET /v1/orgs/:orgId/usage`

```json
{
  "data": {
    "usage": { "encodingMinutes": 210, "aiMinutes": 15, "storageBytes": 8123456789,
               "apiKeys": 2, "members": 3, "pendingInvitations": 1 },
    "limits": { "encodingMinutes": 500, "aiMinutes": 50, "storageGb": 50,
                "apiKeys": 5, "members": 3, "rateLimitPerMin": 300 },
    "plan": "pro",
    "entitlement": "active",
    "trial": null
  }
}
```

`limits` and `plan` are `null` in self-host. While trialing, `trial` is `{ endsAt }`, `limits` are the trial's and `usage.period` is `trial`.

### API keys

| Endpoint | Method | Who |
|----------|--------|-----|
| `/v1/orgs/:orgId/api-keys` | `GET` | any member |
| `/v1/orgs/:orgId/api-keys` | `POST` | owner, admin |
| `/v1/orgs/:orgId/api-keys/:keyId` | `DELETE` | owner, admin |

**Create** — `{ name, scopes?, expiresAt? }`:

```json
{ "data": { "id": "k1…", "name": "CI", "key": "mk_live_…", "prefix": "mk_live_a1b2",
            "scopes": ["read"], "expiresAt": "2027-01-01T00:00:00.000Z" } }
```

`key` is shown **once**. `scopes` is `["read"]` or `["read","write"]` (a key that can write can always read); omitting it grants full access. `expiresAt` must be in the future.

**List** returns `id`, `name`, `keyPrefix`, `createdBy`, `expiresAt`, `scopes` (an array, or `null` for a legacy full-access key created without scopes; stored scopes that cannot be read, including a JSON `null` or a list with a non-string entry, come back as `[]` and never allow writes), `lastUsedAt`, `createdAt` — never the key itself.

### Members

| Endpoint | Method | Who | Description |
|----------|--------|-----|-------------|
| `/v1/orgs/:orgId/members` | `GET` | any member | `id`, `userId`, `role`, `email`, `name`, `joinedAt` |
| `/v1/orgs/:orgId/members/:memberId` | `PATCH` | owner, admin | `{ role: "admin" \| "member" }` — only an owner may grant `admin` (same rule as invitations), even to a member who already holds it; the owner's role cannot change. `409` when the member's role changed in the meantime |
| `/v1/orgs/:orgId/members/:memberId` | `DELETE` | owner, admin | Removes the member **and revokes the API keys they created** in one transaction (`revokedApiKeys` in the response); their sessions for the organization stop working at once. The owner cannot be removed |

### Invitations (organization side)

| Endpoint | Method | Who |
|----------|--------|-----|
| `/v1/orgs/:orgId/members/invite` | `POST` | owner, admin (only an owner may invite an `admin`) |
| `/v1/orgs/:orgId/invitations` | `GET` | owner, admin |
| `/v1/orgs/:orgId/invitations/:invitationId` | `DELETE` | owner, admin |

**Invite** — `{ email, role? }` (`role` defaults to `member`):

```json
{ "data": { "id": "i1…", "email": "new@example.com", "role": "member",
            "inviteUrl": "https://app.example.com/invite/6Yx…",
            "expiresAt": "2026-09-11T…", "emailSent": true } }
```

The invitation lasts 7 days and replaces any open invitation for the same address. `emailSent` is `false` when no mail provider is configured — hand `inviteUrl` to the person yourself. `409` when they are already a member; `402 members_limit` in cloud when members + open invitations would exceed the plan.

---

## Invitations (public)

### `GET /v1/invitations/:token`

```json
{ "data": { "orgName": "Acme", "email": "new@example.com", "role": "member",
            "requiresSignup": true, "expiresAt": "2026-09-11T…" } }
```

`404` when the token is unknown, `410` when it has expired or was already accepted.

### `POST /v1/invitations/:token/accept`

`{ password?, name?, locale? }`.

- **New account** (`requiresSignup: true`): `password` is required, at least 8 characters (`400` `password_too_short`); the account is created with the invited address, already marked verified, and with `locale` as its interface language when given. → `201`
- **Existing account**: possessing the link is not enough — send either a valid `Authorization: Bearer` token of that account (on any of its organizations; checked like any authenticated request, so a token revoked by a removal or a sign-out does not count) or its `password`. → `200`, `401` with `code: "password_required"` otherwise (also for a wrong password of any length).

```json
{ "data": { "token": "eyJ…", "created": true,
            "org": { "id": "o1…", "name": "Acme", "slug": "acme", "role": "member" } } }
```

---

## Assets

### `POST /v1/assets` — create

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `title` | string | yes | 1–255 characters |
| `metadata` | object | no | Custom string metadata, ≤ 10 keys, key and value ≤ 255 characters |

**Response** `201`

```json
{ "data": { "id": "a1b2c3d4e5f6", "playbackId": "p1b2c3d4e5f6g7h8", "status": "created" } }
```

In cloud mode this is where the storage / encoding pre-checks run (`402`).

### `GET /v1/assets` — list

One keyset-paginated page of the organization's assets, newest first by default.

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `q` | string | — | Case-insensitive substring match on the title. `%` and `_` are matched literally |
| `status` | string | — | One or more comma-separated statuses: `created`, `uploaded`, `queued`, `processing`, `ready` or `error`. Matches any listed status; surrounding whitespace and duplicates are ignored |
| `sourceType` | string | — | `upload` or `url` |
| `metadata.<key>` | string | — | Exact, case-sensitive match on a custom metadata key/value. Up to 10 filters, nonempty keys ≤255 characters, values ≤255 characters. Multiple keys must all match |
| `limit` | number | `50` | 1–200 |
| `sort` | string | `-created_at` | `created_at`, `title` or `duration` in ascending order. Prefix with `-` for descending order |
| `include` | string | — | `counts`, `views` or both as a comma-separated list |
| `cursor` | string | — | Opaque `nextCursor` from the previous page. An empty value requests the first page |
| `fields` | string | `default` | `full` also returns `description`, `metadata`, `customMetadata` and `publicSettings` (the JSON fields as objects or `null`, as on the asset detail) |

```bash
curl "http://localhost:3000/v1/assets?include=counts,views&sort=-duration&status=ready" -H "Authorization: Bearer $TOKEN"
curl "http://localhost:3000/v1/assets?limit=50&q=launch" -H "Authorization: Bearer $TOKEN"
curl "http://localhost:3000/v1/assets?limit=50&q=launch&cursor=WyIyMDI2…" -H "Authorization: Bearer $TOKEN"
curl "http://localhost:3000/v1/assets?status=ready,error&metadata.genre=documentary" -H "Authorization: Bearer $TOKEN"
```

Filters combine with AND, except the statuses within `status`, which combine with OR. `metadata.<key>` queries the `customMetadata` supplied at asset creation or update; it does not filter the system `metadata` field. Keys containing dots are literal keys, not nested JSON paths. URL-encode keys and values as needed. Use `fields=full` to include custom metadata in the response.

Repeat the same filters and sort when requesting the next page with `cursor`. Ties use the asset ID in the same direction. Unknown durations come last in both directions. Title order follows the database collation and can differ between MySQL and MariaDB. Digits in titles sort as text, so “Episode 10” can precede “Episode 2”. Sorting by title or duration requires sorting the matching rows on each request. Results reflect live data, so changes to a sort key between requests can move an asset across the page boundary.

**Response** `200`

```json
{
  "data": [
    {
      "id": "a1b2c3d4e5f6",
      "orgId": "o1b2c3d4e5f6",
      "title": "My Video",
      "status": "ready",
      "playbackId": "p1b2c3d4e5f6g7h8",
      "sourceType": "upload",
      "sourceKey": "sources/a1b2c3d4e5f6/input.mp4",
      "sourceUrl": null,
      "customThumbnailKey": null,
      "durationSec": 128,
      "errorMessage": null,
      "sourceArchive": null,
      "createdAt": "2026-06-01T12:00:00.000Z",
      "updatedAt": "2026-06-01T12:05:30.000Z",
      "thumbnailUrl": "https://cdn.example.com/playback/a1b2c3d4e5f6/thumbnail.jpg",
      "hasCustomThumbnail": false
    }
  ],
  "pagination": { "limit": 50, "hasMore": true, "nextCursor": "WyIyMDI2…", "total": 128 }
}
```

`pagination.total` is present only when no filter (`q`, `status`, `sourceType`, `metadata.<key>`) is applied. `nextCursor` is `null` on the last page. A request with no pagination parameter still returns a page — it never dumps the whole library.

With `include=counts`, the response also contains a top-level object such as `"counts": {"all":128,"ready":109,"processing":12,"error":2,"waiting":5}`. Counts cover the organization and respect `q`, `sourceType` and metadata filters. They ignore `status`, the cursor and the page size. Processing combines `uploaded`, `queued` and `processing`. Waiting counts `created`. Legacy rows with status `deleted` count only toward `counts.all`, so it can exceed the sum of the four buckets. Migration `0010_assets_org_status` adds a covering index on `(org_id, status)` for the grouped count without additional filters.

With `include=views`, each asset also has a numeric `views30d`, including zero. A view is a session started within the last 30 days with at least one second watched or a playback position of at least one second. Views are computed only for the current page and cannot be used for sorting.

**Errors**: `400` for an unknown `sort` or `include` value, an invalid cursor or one from a different sort, a `limit` outside 1–200, an empty or unknown `status` / unknown `sourceType`, or metadata filters exceeding the write limits. Repeating `status` or a metadata parameter (for example `metadata.genre=a&metadata.genre=b`) is also invalid; use comma-separated values for `status` and `include`.

### `GET /v1/assets/:id` — detail

Both the list (default and full) and detail responses include `sourceArchive`. A ready video remains playable with `errorMessage: null` while the worker archives its original.

| `sourceArchive` | Meaning |
|---|---|
| `null` | No outstanding archive task. This also applies to imports without an original. |
| `"pending"` | The worker is waiting to upload, uploading, verifying or retrying the original. |
| `"attention"` | Automatic retries stopped. An operator must check storage and the shared upload volume. |

The asset with its `renditions` (each with `quality`, real probed `width`/`height`, `bitrateKbps`, `codec`, `playlistPath`, `fileSizeBytes`) plus `description`, `metadata`, `customMetadata` and `publicSettings`. The three JSON fields (`metadata`, `customMetadata`, `publicSettings`) are always JSON objects, or `null` when nothing is stored, on MySQL and MariaDB alike. `404` for an asset of another organization.

### `PATCH /v1/assets/:id` — update

`{ title?, description?, publicSettings?, metadata? }`. `publicSettings` toggles what the public pages expose:

| Key | Default | Effect |
|-----|---------|--------|
| `allowDownload` | `false` | Enables `GET /v1/playback/:playbackId/download` |
| `showTranscript` | `true` | Transcript panel on the watch page |
| `showChapters` | `true` | Chapter list |
| `showComments` | `true` | Comment section. When `false`, the comment endpoints answer `403` `interactions_disabled` |

`400` when the body changes nothing.

### `DELETE /v1/assets/:id`

**Hard delete** is irreversible. The API cancels waiting, prioritized and delayed jobs (including retries), attempts to abort the asset's pending multipart upload (the key it records, and the legacy `sources/{id}/input.mp4`), deletes objects under `playback/{id}/` and `uploads/{id}/` (presigned uploads not yet confirmed), then deletes the row (cascading to renditions, jobs and playback sessions) in a transaction that commits only once the objects under `sources/{id}/` and the local upload directory `UPLOAD_DIR/{id}/` are gone. Only then does it emit `asset.deleted`. There is no `deleted` state and no trash.

- **409** (`asset_busy`) — a worker is active, including background work after `ready`, or claimed the job during cancellation. After a worker crash, restart a worker so BullMQ can recover stalled jobs. When the queue entry is missing, recent processing records are protected for two minutes in case Redis lost data.
- **409** (`asset_busy`) also applies during a concurrent file write or deletion, to an unconfirmed signed PUT until confirmation or expiry (15 minutes), and to a direct upload while the asset is `created` and a file in its upload directory was written within the last hour.
- **502** (`asset_delete_incomplete`) — storage cleanup failed. The API attempts each failed key up to three times in total. For persistent per-key errors the message includes the remaining count and server logs identify the keys. The row stays available for another DELETE. Cancelled jobs stay cancelled and their records show `failed` with a cancellation message. Files already removed are not restored and playback may be incomplete.

Storage credentials must allow object listing and deletion. If multipart listing returns `AccessDenied` or `NotImplemented`, the API logs a warning and continues. Configure a bucket lifecycle rule to expire unfinished uploads. Object retention can prevent deletion until it expires. Deletion does not revoke previously issued PUT URLs or purge CDN caches.

```json
{ "data": { "id": "a1b2c3d4e5f6", "deleted": true } }
```

---

## Organization export

See [Export an organization’s video library](export.md) for the standalone CLI and migration instructions. These GET requests require read access and return 404 for another organization’s asset.

### `GET /v1/assets/:id/export`

Returns `data.comments` (id, authorName, body, timestampSec, createdAt) and `data.reactions` (id, emoji, createdAt) for any asset state. Each list is ordered by creation time then ID. Both use the same `offset` (default 0) and `limit` (1–200, default 200). While `pagination.hasMore` is true, increment the offset by `pagination.limit`. On the first page `data.tracks` maps available filenames (transcript.json, subtitles.vtt, chapters.json) to playback URLs, including manually edited tracks. Later pages return an empty map.

### `GET /v1/assets/:id/export/source`

Streams a completed direct upload still on the shared volume (the file named by its `sourceKey`) as `application/octet-stream` with Content-Length. Returns 404 if unavailable locally. Prefer the [signed download](#get-v1assetsiddownload) for archived sources; the export script uses this route when the signed download answers `archive_pending` or `archive_attention`.

## Uploading

Three ways in. Pick **presigned** for files under ~16 MB, **multipart** for anything bigger, and **direct** only when the browser cannot reach your storage.

### 1. Presigned single `PUT`

```
POST /v1/assets/:id/upload-url    → { uploadUrl, sourceKey, method: "PUT" }
PUT  <uploadUrl>                  (raw file body, Content-Type: video/mp4)
POST /v1/assets/:id/upload-complete → { id, status: "uploaded" }
```

The URL is valid for 15 minutes and writes to a staging object (`sourceKey`, under `uploads/{id}/`). An asset has one staging object: calling `upload-url` again returns a fresh URL for the same object. `upload-complete` copies it to a new key that no URL can write, counts that copy at its real size and moves the asset to `uploaded`, all at once: a failed upload answers `400` instead of queueing a broken job, and replaying the URL afterwards cannot change the source. Confirm within 6 hours: an unconfirmed staging object is deleted after that.

Uploading is only possible while the asset is `created`: `upload-url` and `upload-complete` answer `409` once it has a source (a repeated confirmation changes nothing). In cloud mode, a source that does not fit in the plan's storage answers `402` `storage_limit` and is deleted.

### 2. S3 multipart (large, resumable)

```
POST /v1/assets/:id/multipart/create        → { uploadId, partSize, key }
POST /v1/assets/:id/multipart/part-url      { uploadId, partNumber }        → { url }
PUT  <url>                                   (one 16 MB part, keep the ETag)
POST /v1/assets/:id/multipart/complete      { uploadId, parts: [{ PartNumber, ETag }] }
POST /v1/assets/:id/multipart/abort         { uploadId }                     → { id, aborted: true }
```

`partSize` is 16 MiB; every part but the last must be exactly that size (S3 requires ≥ 5 MiB). Up to 10 000 parts. Each upload writes its own key (`key`, under `sources/{id}/`). An asset has one upload in progress: a new `create` (or an `upload-url`) aborts the previous multipart upload, whose part URLs and completion then fail, and a new `create` deletes a staging object left by `upload-url`. `complete` sorts the parts, verifies the assembled object exists, counts its real size and sets the status to `uploaded`; a failure answers `400` and the upload can be retried. Like the presigned path, `create`, `part-url` and `complete` answer `409` once the asset has a source, and an upload that does not fit answers `402` `storage_limit`. Always `abort` an upload you give up on so storage stops holding the parts; uploads left unfinished for 7 days are aborted by the worker (see [Upload cleanup](configuration.md#upload-cleanup)).

The dashboard's implementation (`apps/dashboard/src/lib/upload.ts`) uploads 3 parts in parallel, retries each part up to 3 times with a fresh presigned URL, and resumes from the parts it recorded in `sessionStorage`.

### 3. Direct upload through the API

```
PUT /v1/assets/:id/upload      (raw file body, up to 5 GB)
```

Writes to `UPLOAD_DIR` — which the worker must be able to read, so in a split deployment that path has to be shared storage. Only accepted while the asset is `created` (`409` otherwise). Every request writes its own file (`input.<attempt>.mp4`), and the asset becomes `uploaded` only once that complete file is in place, in the same transaction that records its name as `sourceKey`: until then the asset reads as `created` and cannot be processed, a concurrent upload of the same asset answers `409`, and any failure leaves the asset `created` with no file of this request left behind. The worker reads only the file named by `sourceKey`, so a failed attempt can never replace the committed source. If the client disconnects mid-stream the partial file is deleted and the asset returns to `created` with a retry hint. A body above 5 GB is refused with `413 payload_too_large` — up front when `Content-Length` says so, otherwise as soon as the 5 GB mark is crossed — with the same cleanup, so the asset can be retried (use the multipart upload for larger files).

### 4. Import from a URL

```
POST /v1/assets/:id/import      { sourceUrl }
```

Sets the source to an external URL and moves the asset to `uploaded`; the worker downloads it when transcoding.

The URL is validated before it is stored and re-validated on every redirect the worker follows (at most 5). It is rejected when it is not `http(s)`, carries credentials (`user:pass@`), uses a port other than 80/443/8080/8443, or resolves to a private, loopback, link-local, multicast or unique-local address (IPv4, IPv6 and IPv4-mapped alike).

```json
{ "data": { "id": "a1b2c3d4e5f6", "sourceUrl": "https://example.com/video.mp4", "status": "uploaded" } }
```

---

## Processing

### `POST /v1/assets/:id/process`

Enqueues the transcode job. Optional body: `{ aiOptions: { … } }`, stored on the asset and picked up by the worker's AI phase.

```json
{ "data": { "assetId": "a1b2c3d4e5f6", "jobId": "j1k2l3m4n5o6", "status": "queued" } }
```

- Accepted only while the status is `uploaded` or `error` — anything else is `409`.
- The BullMQ job id is deterministic (`transcode-<assetId>`), so a double click cannot queue the same asset twice; a live job answers `409`.
- The queue retries twice with exponential backoff; a deterministic failure (no video stream, quota exhausted) is not retried.
- In cloud mode the API pre-checks the plan and the worker re-checks authoritatively once the source has been probed.

### `GET /v1/assets/:id/transcript`

The stored transcript, read fresh from storage, and its `version` (the stored file's ETag). → `{ data: { transcript: { language, duration, text, segments } | null, version: string | null } }` (`null` when the video has no transcript).

### `PATCH /v1/assets/:id/transcript`

`{ transcript: { segments: [{ start, end, text }], … }, version? }` — replaces `ai/transcript.json` **and regenerates `ai/subtitles.vtt`** from the segments. Body limit 10 MB. Cue text is cleaned when the subtitles are written (blank lines removed, `-->` replaced by `->`, control characters dropped), so no edit can break the file. → `{ data: { id, updated: ["transcript", "subtitles"], version } }`

### `GET /v1/assets/:id/chapters`

→ `{ data: { chapters: [{ title, startTime, endTime }], version: string | null } }` (an empty list when the video has none).

### `PATCH /v1/assets/:id/chapters`

`{ chapters: [{ title, startTime, endTime }], version? }` — replaces `ai/chapters.json`. Body limit 10 MB. Saved chapters are served by `GET /v1/playback/:playbackId` (`ai.chaptersUrl`), also for a video that never went through AI. → `{ data: { id, updated: ["chapters"], version } }`

**Versioned saves.** Send the `version` you read (`null` when there was no file yet): when the stored file changed in the meantime the save is refused with `409` and code `version_conflict`, so an outdated copy never overwrites newer edits. Read again, re-apply the edit, and save with the new version. Without `version` the check is skipped. Two saves of the same video at once answer `409` `save_in_progress` for the second one.

### `PUT /v1/assets/:id/thumbnail`

Raw image body: PNG, JPEG or WebP, ≤ 10 MB, detected from the file content (see [upload errors](#upload-errors) for `413` / `415` / `422`). Each upload gets a unique key so the public URL changes and caches do not serve the old one; the previous custom thumbnail is deleted.

```json
{ "data": { "thumbnailUrl": "https://cdn.example.com/playback/a1…/custom-thumbnail-x1y2z3.jpg", "hasCustomThumbnail": true } }
```

### `DELETE /v1/assets/:id/thumbnail`

Drops the custom thumbnail and falls back to the auto-generated poster frame.

### `GET /v1/assets/:id/download`

A one-hour presigned download link.

| Query | Result |
|-------|--------|
| *(none)* | The original source file |
| `?quality=1080p` | The MP4 remux. Assets encoded by 0.x have one file per rendition (`playback/{id}/1080p/download.mp4`); assets encoded by 1.0 have a single `playback/{id}/download.mp4` remuxed from the highest rung, which is returned as the fallback |

```json
{ "data": { "downloadUrl": "https://…", "fileSizeBytes": 734003200 } }
```

For original downloads the API checks storage before signing a URL.

| HTTP status | Meaning |
|---|---|
| 409 `archive_pending` | The original is being archived. Retry later. |
| 404 | No source key is available or the original object was not found. |
| 503 `archive_attention` | Automatic retries stopped. Contact the operator. |
| 503 | Storage could not verify the object. On AWS, missing keys can return 403 without `s3:ListBucket`, which the API treats as a verification failure. |

---

## Playback

### `GET /v1/assets/:id/playback`

Authenticated and **org-scoped**: an asset id belonging to another organization answers `404`.

```json
{ "data": { "playbackId": "p1b2c3d4e5f6g7h8",
            "manifestUrl": "https://cdn.example.com/playback/a1…/master.m3u8",
            "playerUrl": "https://app.example.com/embed/p1b2c3d4e5f6g7h8" } }
```

### `GET /v1/playback/:playbackId`

**Public.** Everything a player needs. Only resolves assets whose status is `ready`.

```json
{
  "data": {
    "playbackId": "p1b2c3d4e5f6g7h8",
    "manifestUrl": "https://cdn.example.com/playback/a1…/master.m3u8",
    "playerUrl": "https://app.example.com/embed/p1b2c3d4e5f6g7h8",
    "thumbnailUrl": "https://cdn.example.com/playback/a1…/thumbnail.jpg",
    "title": "My Video",
    "description": null,
    "durationSec": 128,
    "createdAt": "2026-09-04T12:00:00.000Z",
    "organization": { "name": "Acme Studio" },
    "canEdit": false,
    "publicSettings": { "allowDownload": false, "showTranscript": true, "showChapters": true, "showComments": true },
    "settings": { "primaryColor": "#4f46e5", "theme": "dark", "logoUrl": null },
    "ai": { "status": "completed", "language": "en",
            "subtitlesUrl": "https://cdn.example.com/playback/a1…/ai/subtitles.vtt",
            "chaptersUrl": "https://cdn.example.com/playback/a1…/ai/chapters.json",
            "transcriptUrl": "https://cdn.example.com/playback/a1…/ai/transcript.json" }
  }
}
```

`createdAt` is when the asset was created (shown as the video's date on the watch page). `organization` carries only the publishing organization's display name (`null` for an asset without an organization); no other organization data is public.

`canEdit` is `true` when the request carries a valid bearer token for the owning organization (current `token_version`, user still a member) — the dashboard preview uses it, and the player then suppresses its own analytics so owner previews are never counted as views. `ai` is `null` when there is no AI output.

This endpoint does **not** count a view. Views come exclusively from the player's `view_start` event.

### `GET /v1/playback/:playbackId/download`

**Public.** A one-hour presigned link to the original file — only when the asset's `publicSettings.allowDownload` is `true` (`403` otherwise).

### `GET /v1/playback/:playbackId/ai`

**Public.** The AI job's state on its own, for players that want to poll while transcription finishes.

```json
{ "data": { "status": "completed", "language": "en",
            "transcriptionStatus": "completed", "subtitlesStatus": "completed", "chaptersStatus": "completed",
            "subtitlesUrl": "…", "transcriptUrl": "…", "chaptersUrl": "…" } }
```

`{ "data": { "status": "none" } }` when the asset was never sent through the AI phase.

---

## Comments & reactions

The four playback endpoints are public and resolve the asset from the playback id; they only work when the asset is `ready`. Whether the UI shows them is controlled per asset by `publicSettings.showComments`. When it is `false`, both comment endpoints answer `403` with code `interactions_disabled`: no comment can be posted, and comments already stored are not served to viewers until the owner turns comments back on. The video's organization can still list them to moderate, and removing a comment is authenticated (see below). The watch page then hides both comments and reactions, and the reaction endpoints answer `403` with code `interactions_disabled`.

### `POST /v1/playback/:playbackId/comments`

`{ authorName, authorEmail, body, timestampSec? }` — `body` ≤ 2000 characters, `timestampSec` pins the comment to a moment in the video. The email is never returned: responses carry an `emailHash` (Gravatar-compatible MD5) instead.

```json
{ "data": { "id": "c1…", "authorName": "Ada", "emailHash": "0bc83cb5…",
            "body": "Great demo", "timestampSec": 42, "createdAt": "2026-09-04T…" } }
```

`403` `interactions_disabled` when the video's comments are off.

### `GET /v1/playback/:playbackId/comments?limit=50&offset=0`

`limit` 1–200 (default 50), newest first. → `{ data: { comments: [], total } }`. `403` `interactions_disabled` when the video's comments are off, unless the request carries a dashboard session of a member of the video's organization (`Authorization: Bearer <jwt>`) or one of that organization's API keys (a `read` scope is enough). A credential of another organization, an expired key or a revoked session gets the same `403` as an anonymous viewer.

### `DELETE /v1/assets/:id/comments/:commentId`

**Owners and admins only.** Permanently removes one comment of the asset. With an API key, the key needs the `write` scope and its creator must still be an owner or admin of the organization; a key without a recorded creator (created before members existed) is an organization-wide credential and may moderate. → `{ data: { id, deleted: true } }`

**Errors**: `403` (the caller is a member, or the key's creator is no longer an owner or admin), `404` (no such asset in the organization, or no such comment on that asset).

### `POST /v1/playback/:playbackId/reactions`

`{ emoji, sessionId, active? }` — sets that session's reaction: `active: true` adds it, `active: false` removes it, and without `active` it is toggled. Adding and removing are single idempotent statements; a toggle reads and changes the reaction under a lock held for that session and emoji, so concurrent toggles apply one after the other (two cancel out). A session holds at most one reaction per emoji, so repeated or concurrent requests never inflate the counts. `emoji` is one of `fire`, `heart`, `laugh`, `clap`, `mindblown`, `sad`; `sessionId` is an opaque id chosen by the client: 1–64 characters from `[A-Za-z0-9_-]` (anything else answers `400`), compared without regard to case. The built-in pages use a random per-browser id, separate from the analytics viewer id. Answers with the same body as the `GET` below. Rate limited per IP and video (see [Rate limits](#rate-limits)).

### `GET /v1/playback/:playbackId/reactions?sessionId=…`

`sessionId` is optional and follows the same format as above.

→ `{ data: { counts: { fire: 12, heart: 3 }, userReactions: ["fire"] } }`

---

## Analytics

Analytics are session-based: the player folds everything it knows about one playback into a single `playback_sessions` row, and every number below is computed from those rows for the requested period — no background aggregation, no separate lifetime counters.

### `POST /v1/analytics/events` — ingestion

Public, its own 300 requests / minute / IP bucket. Sent by the built-in player; any third-party player can use it too.

```json
{
  "events": [
    {
      "sessionId": "k3Jd9sLm2Qw8Xz7Rt1Vb",
      "playbackId": "V1StGXR8_Z5jdHi6B",
      "viewerId": "a8Fq2LmZ9xP0oW3nT6yK",
      "type": "heartbeat",
      "timestamp": 1757000000000,
      "currentTime": 42,
      "duration": 300,
      "watchedMs": 10000,
      "qualityHeight": 720,
      "playerType": "embed",
      "referrer": "https://example.com/blog/post"
    }
  ]
}
```

| Field | Type | Description |
|-------|------|-------------|
| `sessionId` | string, required | Client session id (`[A-Za-z0-9_-]{8,40}`), one per tab and playback; the built-in player keeps it in `sessionStorage` and issues a new one after 30 minutes of inactivity |
| `playbackId` | string, required | Public playback id — the asset and organization are resolved **server-side**; a client-supplied `assetId` is ignored |
| `viewerId` | string | Per-browser id (`localStorage`); distinct viewers are counted on it |
| `type` | string, required | `view_start`, `heartbeat`, `pause`, `seek`, `quality_change`, `buffer_start`, `buffer_end`, `error`, `view_end` |
| `timestamp` | number | Client clock (ms); informational — the server stamps sessions with its own UTC clock |
| `currentTime` | number | Playhead position, seconds |
| `duration` | number | Media duration, seconds |
| `watchedMs` | number | `heartbeat` / `view_end`: milliseconds actually played since the previous heartbeat (paused and hidden time excluded; clamped to 60 000 per event) |
| `qualityHeight` | number | Rendition height being played (e.g. `720`) |
| `bufferMs` | number | `buffer_end`: rebuffering duration, ms |
| `errorMessage` | string | `error`: clipped to 255 characters |
| `referrer` | string | `document.referrer`, clipped to 512 characters |
| `playerType` | string | `embed`, `watch` or `dashboard` |
| `owner` | boolean | `true` when the viewer can edit the asset. Such events are accepted and **discarded** — owner previews never count |

Semantics:

- 1 to 50 events per request. Each is validated on its own: malformed events and unknown or not-`ready` playback ids are counted in `rejected`, the rest of the batch still applies.
- Non-finite numbers (`NaN`, `Infinity`) are ignored field by field and never fail a batch.
- The built-in player sends `view_start` once one second of media has actually been played, whatever the start position (a `t` link opened without playing sends nothing), then a `heartbeat` every 10 s; other events are batched every 15 s and flushed with `navigator.sendBeacon` when the tab is hidden or unloaded.
- Device type is derived from `User-Agent`, the country hint from `Accept-Language`.

**Response** `202`

```json
{ "data": { "accepted": 12, "rejected": 0 } }
```

### Metric definitions

| Metric | Definition |
|--------|------------|
| **Views** | Playback sessions that actually started, i.e. at least one second of media played (the built-in player only opens a session then). Server-side: `watched_sec >= 1 OR max_position_sec >= 1` |
| **Unique viewers** | `COUNT(DISTINCT viewer_id)` — sessions without a viewer id count individually |
| **Watch time** | `SUM(watched_sec)` — seconds actually played |
| **Avg. watched** | `AVG(LEAST(1, max_position_sec / duration_sec)) × 100` over views with a known duration |
| **Completion rate** | Share of views whose furthest position reached 90 % of the duration (×100) |
| **Retention curve** | 10 deciles: share of views (with a known duration) whose furthest position reached 10 %, 20 %, … 100 % |
| **Engagement score** | `0.6 × avgWatchPercent + 0.3 × completionRate + 0.1 × (100 − min(100, % of views with an error))`, rounded, 0–100 |
| **Buffer ratio** | `SUM(buffer_ms) / 1000 / SUM(watched_sec) × 100` |
| **Peak hour** | UTC hour of the day with the most session starts |

Every metric answers the same window, including the per-asset tiles. Sessions are kept `ANALYTICS_RETENTION_DAYS` days (default 400) and purged daily in batches of 10 000 rows; timestamps are stored and compared in UTC.

### `GET /v1/assets/:id/analytics?period=30d`

For export, `?period=all&format=daily` returns only `data.timeSeries`, with one row per UTC start date with retained sessions. Each row has `date`, `sessions` (including sessions that never became views), `views`, `uniqueViewers` among views, and `watchTimeSec`. This format omits empty days and has no chart bucket cap.

`period`: `7d` | `30d` (default) | `90d` | `all`. In the default response, the 7-day window returns hourly buckets, the others daily.

```json
{
  "data": {
    "period": "30d",
    "granularity": "day",
    "summary": {
      "views": 128, "uniqueViewers": 97, "watchTimeSec": 15420,
      "avgWatchPercent": 61.3, "completionRate": 34.4, "engagementScore": 57,
      "errorSessions": 2, "errorCount": 3, "bufferRatio": 1.2, "bufferCount": 41, "peakHour": 20
    },
    "timeSeries": [{ "date": "2026-08-06", "views": 4, "uniqueViewers": 4, "watchTimeSec": 610 }],
    "retentionCurve": [100, 92.5, 80.1, 71.4, 62.0, 55.3, 48.9, 42.2, 37.0, 34.4],
    "peakHours": [{ "hour": 0, "views": 2 }],
    "peakHourBuckets": [{ "bucket": "2026-08-06T20:00:00Z", "views": 2 }],
    "devices": { "desktop": 80, "mobile": 41, "tablet": 7 },
    "qualityDistribution": { "360": 12, "720": 70, "1080": 46 },
    "topReferrers": [{ "referrer": "example.com", "views": 88 }, { "referrer": "(direct)", "views": 20 }]
  }
}
```

`timeSeries.date` is `YYYY-MM-DD` for daily buckets and `YYYY-MM-DDTHH:00:00Z` for hourly ones. Ranges up to 1,098 days (or 31 days for hourly buckets) are zero-filled; longer `all` ranges emit every nonempty UTC day sparsely so recent history is never truncated. `peakHours` always has 24 entries (UTC hours); `peakHourBuckets` lists nonempty dated UTC hourly buckets (`YYYY-MM-DDTHH:00:00Z`) so clients can project peak hours into local time with date-specific daylight-saving offsets. `topReferrers` groups `http(s)` referrers by host (top 5).

### `GET /v1/analytics/overview?period=30d`

Requires read access (authenticated member JWT or API key with `read` scope). Same `period` values (`7d` | `30d` default | `90d` | `all`) and bucket rules. `summary` has the same shape plus `totalAssets`; `topAssets` lists the 10 most viewed non-deleted assets over the period; `topReferrers` lists the top 5 referrer hosts across the organization.

`deltas` is `null` for `all`. For `7d`, `30d` and `90d`, it compares against the immediately preceding UTC window of equal length using the same view definition (`watched_sec >= 1 OR max_position_sec >= 1`):

- `views`, `uniqueViewers`, `watchTimeSec`, `errorCount` — relative percentage change (`%`, rounded to 1 decimal); `null` when the previous-period baseline is `0`.
- `avgWatchPercent`, `completionRate`, `bufferRatio` — percentage-point difference (`pp`, rounded to 1 decimal); `null` when either period has `0` views.
- `engagementScore` — score-point difference (`pts`, integer); `null` when either period has `0` views.

```json
{
  "data": {
    "period": "30d",
    "granularity": "day",
    "summary": { "views": 512, "uniqueViewers": 380, "watchTimeSec": 60210, "avgWatchPercent": 58.0,
                 "completionRate": 31.2, "engagementScore": 54, "errorSessions": 4, "errorCount": 5,
                 "bufferRatio": 0.9, "bufferCount": 120, "peakHour": 21, "totalAssets": 14 },
    "deltas": { "views": 18.2, "uniqueViewers": 12.5, "watchTimeSec": 24.0, "avgWatchPercent": -1.4,
                "completionRate": 3.1, "engagementScore": 2, "bufferRatio": -0.3, "errorCount": null },
    "timeSeries": [{ "date": "2026-08-06", "views": 18, "uniqueViewers": 15, "watchTimeSec": 2200 }],
    "topAssets": [{ "assetId": "abc123def456", "title": "Product demo", "views": 128,
                    "uniqueViewers": 97, "watchTimeSec": 15420, "avgWatchPercent": 61.3,
                    "completionRate": 34.4, "engagementScore": 57 }],
    "topReferrers": [{ "referrer": "example.com", "views": 320 }, { "referrer": "(direct)", "views": 192 }],
    "peakHours": [{ "hour": 0, "views": 6 }],
    "peakHourBuckets": [{ "bucket": "2026-08-06T21:00:00Z", "views": 6 }],
    "devices": { "desktop": 300, "mobile": 190, "tablet": 22 }
  }
}
```

### `GET /v1/analytics/overview/export?period=30d`

Requires read access (authenticated member JWT or API key with `read` scope). Downloads the organization's daily UTC analytics series as an RFC 4180 CSV file (CRLF line endings).

- `period`: `7d` | `30d` (default) | `90d` | `all`. Invalid values return `400`.
- **Granularity & range**: always grouped by UTC calendar day (`YYYY-MM-DD`), including for `7d` so `unique_viewers` reflects exact per-day distinct viewers. Spans up to 1,098 days are zero-filled from the start of the window (or earliest view for `all`) through today; longer `all` spans emit every nonempty UTC day sparsely without truncating recent history.
- **Columns**: `date,views,unique_viewers,watch_time_sec` (numeric metrics only).
- **Headers**: `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="hovod-analytics-<period>.csv"`, `Cache-Control: no-store`.

```csv
date,views,unique_viewers,watch_time_sec
2026-08-06,18,15,2200
```

---

## Settings

Branding, the logo and AI defaults, per organization. Every member can read them; only owners and admins can change them (an API key counts as the user who created it, see [API key scopes](#api-key-scopes)). Anyone else gets `403 { "error": "Only organization owners and admins can change these settings" }`.

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/v1/settings/public` | `GET` | public | `primaryColor`, `theme`, `logoUrl` of the instance defaults — used by the public pages |
| `/v1/settings` | `GET` | member | The organization's settings, including `aiAutoTranscribe` and `aiAutoChapter` |
| `/v1/settings` | `PATCH` | owner, admin | `{ primaryColor?, theme?, aiAutoTranscribe?, aiAutoChapter? }` — `primaryColor` must match `#rrggbb`, `theme` is `light` or `dark` |
| `/v1/settings/logo` | `PUT` | owner, admin | Raw image body (PNG, JPEG or WebP, ≤ 5 MB, detected from the content; SVG is refused — see [upload errors](#upload-errors)) → `{ logoUrl }`. A logo of another format replaces the previous file |
| `/v1/settings/logo` | `DELETE` | owner, admin | → `{ deleted }`: this request removed the logo from the settings. Its file is deleted from storage right away when possible; any logo file under `settings/<id>/` of one of this installation's settings rows that no row references (a failed deletion, an interrupted replacement) is reclaimed by an hourly cleanup once it is more than a day old. Settings ids are random, so installations sharing a bucket never delete each other's logos |

---

## Billing (cloud mode only)

These routes exist only when the server runs with `HOVOD_CLOUD=true`. Operator guide: [docs/cloud.md](cloud.md).

| Endpoint | Method | Who | Description |
|----------|--------|-----|-------------|
| `/v1/billing/checkout` | `POST` | any member | `{ plan, expectTrial?, currency? }` → `{ checkoutUrl, url, trial }`. `currency` as for signup: used only when the plan's price supports it, and never for a Stripe customer already locked to another currency (an earlier subscription), which gets its own. An open session is handed out again only in that effective currency (the price's own when none applies). The paywall's retry path. One authorized Checkout per organization: a repeated call for the same plan returns the same session, another plan expires it first — and only once Stripe confirms it, otherwise `502` `stripe_unavailable` and the open session is kept (retry). `409` `already_subscribed` when the org is `active`, `trialing` or `past_due`, or its session was paid and is being confirmed — use the portal instead. `409` `trial_unavailable` when `expectTrial: true` and the trial can no longer be given — nothing is created |
| `/v1/billing/sync` | `POST` | any member | `{ sessionId }` → `{ status, entitlement, plan, trial }`. Called on the Checkout return so activation does not wait for the webhook. Only the organization's current Checkout session may replace a live subscription; a superseded session is answered with the current state. `403` when the session belongs to another organization |
| `/v1/billing/portal` | `POST` | owner, admin | → `{ url }` — a Stripe customer-portal session (change plan, card, invoices, cancel). `400` `no_billing_account` before the first checkout |
| `/v1/billing/orgs/:orgId/end-trial` | `POST` | owner, admin of `:orgId` | `{ plan }` → `{ orgId, status, entitlement, plan, trial, paymentPending }`. Ends the free trial of the organization in the path (never the session's current one): Stripe invoices the plan immediately and the plan's limits replace the trial's. `plan` is the plan the user confirmed. The subscription is re-read from Stripe first: it must belong to that organization and its current price must be `plan`'s, otherwise the organization is refreshed from Stripe and the answer is `409` `plan_changed` (confirm again). `paymentPending: true` when the first payment failed or needs authentication (fix it in the portal). `409` `not_trialing`, `plan_changed` or `subscription_mismatch` — Stripe is not charged |
| `/v1/billing/webhook` | `POST` | Stripe | Raw body (≤ 2 MB, `413` above), signature-verified on the exact received bytes with `STRIPE_WEBHOOK_SECRET`. Events are deduplicated through `stripe_events`; a replay answers `{ received: true, duplicate: true }`. An internal failure answers `500` and forgets the event id so Stripe's retry is processed |

Subscription state is exposed through `GET /v1/auth/me` (`org.plan`, `org.subscriptionStatus`, `org.entitlement`, `org.trial`, `org.trialAvailable`, `limits`, `usage`) and `GET /v1/orgs/:orgId/usage`.

---

## AI assistants (OAuth)

Hovod is an OAuth 2.1 authorization server for MCP clients (Claude, ChatGPT, code editors). Issuer: `APP_URL`; protected resource: `APP_URL/mcp`. Mounted in self-host and Cloud. Hovod must sit at the root of its host so the `/.well-known/` paths resolve.

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/.well-known/oauth-protected-resource/mcp` (also without `/mcp`) | `GET` | RFC 9728 metadata: `resource`, `authorization_servers`, `scopes_supported` (`read write admin offline_access`) |
| `/.well-known/oauth-authorization-server` | `GET` | RFC 8414 metadata: S256 only, `token_endpoint_auth_methods_supported: ["none"]`, `client_id_metadata_document_supported`, `authorization_response_iss_parameter_supported` |
| `/oauth/authorize` | `GET` | Code flow with PKCE S256 and RFC 8707 `resource` (defaults to `APP_URL/mcp`). `redirect_uri` is required. An unknown client or unregistered `redirect_uri` gets an error page, never a redirect; later errors redirect with `error`, `state` (left out when `state` itself was refused) and `iss`. Success redirects to the dashboard consent screen `/oauth/consent?request=…` (signed, valid 10 minutes) |
| `/oauth/token` | `POST` | Form-encoded. `authorization_code` (code valid 60 s, single use) and `refresh_token` (rotated on every use, 90 days idle; a spent token presented again within 30 s is only refused). A code presented again while its tokens live, or a spent refresh token presented again after 30 s, ends the whole connection (every sign-in of that user with that app). A connection left without any organization is ended too. `resource`, when sent, must be the MCP URL (an empty value is refused). Answers `{ access_token, token_type, expires_in: 3600, refresh_token, scope }`; errors use RFC 6749 `{ error, error_description }` |
| `/oauth/register` | `POST` | RFC 7591 dynamic registration (`MCP_OAUTH_DCR`, on by default). JSON ≤ 8 KB, at most 5 redirect URIs, `client_name` ≤ 100 characters, always a public client (`hvd_dcr_…`, no secret). 10 per IP per hour and 500 per day (`429`); registrations without a connection are purged after 24 h |
| `/oauth/revoke` | `POST` | RFC 7009. An access token, or a refresh token's whole family. Always `200` |

A `client_id` that is an https URL with a path is a Client ID Metadata Document: Hovod fetches it (public addresses only, no redirects, 5 s, 16 KB), checks that its `client_id` matches and its auth method is `none`, and caches it for its `Cache-Control` max-age (5 minutes to 24 hours; a failing refresh keeps the copy for 7 days). A document no connection uses is dropped a day after its last use. Its `client_uri`, `logo_uri`, `policy_uri` and `tos_uri` are kept only when they are https URLs.

Redirect URIs match exactly, except the port of loopback URIs (`http://127.0.0.1`, `http://localhost`, `http://[::1]`). Other http URIs, fragments, wildcards, backslashes and user info (even empty, as in `https://@host/`) are refused.

Every response of these endpoints and of the dashboard API below carries `Cache-Control: no-store` and `Pragma: no-cache`, except the discovery documents (`public, max-age=300`); so does the consent page. When a route is off (registration with `MCP_OAUTH_DCR=false`, or every assistant route when the MCP server is switched off), its path answers a JSON `404 { "error": "Not found" }`, never the dashboard.

Access tokens (`hvd_at_…`) and refresh tokens (`hvd_rt_…`) are opaque and stored as HMACs with `API_KEY_SECRET` (else `JWT_SECRET`). They are accepted on `/mcp` only, never on `/v1`. A connection ends when its user signs out everywhere, changes or resets their password, or disconnects it; removing a member stops it at once for that organization, and a connection left without any organization is over. Connecting the same app again after a connection ended starts a new one: none of the earlier tokens come back.

**Levels.** `read` (View only), `write` (View and edit), `admin` (Full control: members, invitations, API keys). The effective level is the lower of the chosen level and the user's current role (owners and admins: `admin`; members: `write`).

### Dashboard API

These routes accept a dashboard session only (no API key, no assistant token) and need no active subscription, so a pending or read-only organization can still connect and disconnect. Malformed input answers `400 { error, code: "oauth_invalid_input" }`.

| Endpoint | Method | Who | Description |
|----------|--------|-----|-------------|
| `/v1/oauth/consent/preview` | `POST` | signed-in user | `{ request }` → `{ client: { id, name, kind: "cimd"\|"dcr", verified, domain, claimsToBe }, redirect: { uri, host, kind: "https"\|"loopback"\|"private_use" }, requestedAccess, defaultAccess, expiresAt, user: { id, name, email }, currentOrgId, organizations: [{ id, name, role, entitlement, maxAccess }], existingGrant: { id, access, orgIds, activeOrgId, createdAt } \| null }`. `verified` is true only for a metadata-document client whose code goes back to an https or loopback address listed in that document (a loopback redirect, `kind: "loopback"`, is a CLI on the user's computer such as Claude Code or Codex: the consent screen calls it "this computer"); `domain` is then the document's host, otherwise where the user is sent back. A private-use redirect is never verified: `host` and `domain` show only its scheme (`cursor://`), never the host written after it. `400` `oauth_request_invalid`, `oauth_request_expired` or `oauth_client_unknown` |
| `/v1/oauth/consent/decision` | `POST` | signed-in user | `{ request, allow, orgIds?, activeOrgId?, access? }` → `{ redirectTo }` (the app's redirect URI with `code`, `state` and `iss`, or `error=access_denied`). A refusal (`allow: false`) needs only `request`; the other fields are ignored. Allowing needs at least one organization (`400` `oauth_orgs_required`) and a level (`400` `oauth_access_required`). Every selected organization needs a membership (`403` `oauth_org_forbidden`); `admin` needs owner or admin in each (`403` `oauth_access_exceeds_role`). The level is also capped by the scope the app asked for. One connection per user and app; at most 50 (`409` `oauth_grant_limit`) |
| `/v1/oauth/grants` | `GET` | signed-in user | My connections: `[{ id, client, access, activeOrgId, organizations: [{ id, name, role, active }], createdAt, firstUsedAt, lastUsedAt }]`. `firstUsedAt` is set by the assistant's first request ("connected") |
| `/v1/oauth/grants?org=current` | `GET` | owner, admin | Every connection covering the current organization, with `user: { id, name, email }`; `organizations` lists only the current organization, and `activeOrgId` is `null` while another organization is active |
| `/v1/oauth/grants/:id` | `DELETE` | owner of the connection, or owner/admin of the current organization | → `{ id, revoked, removedOrgId }`. The owner ends the whole connection; an org admin removes only the current organization (the connection ends when none is left) |
| `/v1/oauth/grants/:id/activity?limit=20&cursor=` | `GET` | owner of the connection, or owner/admin of the current organization | Write actions recorded by the MCP server, newest first, kept 30 days: `[{ id, tool, targetId, targetTitle, outcome: "success"\|"error"\|"declined", errorCode, organization: { id, name }, createdAt }]` with `pagination: { limit, hasMore, nextCursor }`. An org admin sees the actions made in their organization, for a connection that covers it or acted in it; anyone else gets the same `404` as for an unknown id |

---

## Embeddable player

```
https://<APP_URL>/embed/:playbackId
```

`/embed/*` is served as a standalone, lightweight bundle — third-party pages never download the dashboard. The player uses [hls.js](https://github.com/video-dev/hls.js) and falls back to native HLS on iPhone Safari. It starts at the quality its bandwidth estimate allows (the browser's last measurement, else its network hint; a connection the browser currently reports as slow caps both), never above what the player's size can show, then adapts. A ready-made public page is also available at `/watch/:playbackId`; it accepts the same `t` parameter (e.g. `/watch/p1b2c3d4e5f6g7h8?t=90`, what its **Share** dialog's "Start at" option produces).

A playback is counted as a view only once one second has actually been played; opening a link with `t` and leaving without playing records nothing.

Size the iframe with the video's aspect ratio (the dashboard's **Share** dialog generates this snippet with the real ratio); the player fills the iframe and letterboxes anything of a different ratio, so the frame never scrolls:

```html
<iframe
  src="https://app.example.com/embed/p1b2c3d4e5f6g7h8"
  title="Video player"
  style="aspect-ratio:16/9;width:100%;border:0"
  allow="autoplay; fullscreen; picture-in-picture"
  allowfullscreen
></iframe>
```

### Embed parameters

All optional query-string parameters, e.g. `/embed/p1b2c3d4e5f6g7h8?autoplay=1&muted=1&t=42&cc=1`.

| Parameter | Value | Description |
|-----------|-------|-------------|
| `autoplay` | `1` | Attempt to start immediately. Browsers block unmuted autoplay without a user gesture — when blocked, the player retries **muted**. The host page must grant it with `allow="autoplay"` |
| `muted` | `1` | Start muted (recommended with `autoplay=1`) |
| `loop` | `1` | Restart when the video ends (the replay screen is not shown) |
| `t` | seconds | Start position, e.g. `t=90` starts at 1:30. Capped at 24 h |
| `cc` | `1` | Show captions by default when the asset has AI subtitles. Without it captions start off (the viewer's last choice is remembered for the browser session) |
| `color` | `#rrggbb` | Accent colour (progress bar, active quality). Overrides the organization's primary colour. URL-encode the `#` as `%23` |
| `title` | text | Title overlay shown while the controls are visible (≤ 200 characters, URL-encoded) |

Unknown values are ignored; `1` and `true` are both accepted for flags.

**Controls**: play/pause, seek bar (segmented by chapters when the asset has some), volume, captions, playback speed (0.5×–2×), quality (Auto or a fixed rendition), picture-in-picture where the browser supports it, and fullscreen. On narrow players speed, quality and picture-in-picture move into the Settings menu.

**Keyboard shortcuts** (when the player is focused): `Space`/`K` play-pause, `←`/`→` ±5 s, `J`/`L` ±10 s, `↑`/`↓` volume, `M` mute, `F` fullscreen, `C` captions, `0`–`9` seek to 0–90 %. On touch devices the first tap reveals the controls and the second toggles playback.

---

## Webhooks

Set `WEBHOOK_URL` (instance-wide) and/or an organization's `webhookUrl` (`PATCH /v1/orgs/:orgId`) to receive `POST`s:

```json
{ "type": "asset.ready", "data": { }, "timestamp": "2026-09-04T12:05:30.000Z" }
```

| `type` | When |
|--------|------|
| `asset.ready` | Transcoding finished and playback is available |
| `asset.error` | Transcoding failed (`data.errorMessage`) |
| `asset.deleted` | An asset was deleted |
| `ai.completed` | Transcription / subtitles / chapters finished |
| `ai.failed` | The AI phase failed |

Delivery is asynchronous and never blocks the asset pipeline. Each request goes out over a fresh HTTPS connection (`User-Agent: Hovod-Webhook/1`): the target must use **https** and pass the SSRF guard, and the address is checked again when the connection opens, so a DNS change after validation cannot redirect it to a private network. The certificate is verified against the original hostname, redirects are not followed, the whole delivery (DNS, connection and response) must finish within **10 s**, and at most 16 KiB of the response is read. A non-2xx status, a timeout or a network error counts as a failure and is logged with the event type and the target's hostname only. **There are no retries yet**: durable delivery with backoff and a delivery log is on the roadmap.

---

## Complete workflow

```bash
BASE=http://localhost:3000

TOKEN=$(curl -s -X POST $BASE/v1/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"me@example.com","password":"secret123"}' | jq -r .data.token)
AUTH="Authorization: Bearer $TOKEN"

# 1. Create an asset
ASSET_ID=$(curl -s -X POST $BASE/v1/assets -H "$AUTH" -H 'Content-Type: application/json' \
  -d '{"title":"Demo Video"}' | jq -r .data.id)

# 2. Presigned upload
UPLOAD_URL=$(curl -s -X POST $BASE/v1/assets/$ASSET_ID/upload-url -H "$AUTH" | jq -r .data.uploadUrl)
curl -X PUT "$UPLOAD_URL" -H 'Content-Type: video/mp4' --data-binary @my-video.mp4
curl -s -X POST $BASE/v1/assets/$ASSET_ID/upload-complete -H "$AUTH"

# 3. Transcode
curl -s -X POST $BASE/v1/assets/$ASSET_ID/process -H "$AUTH"

# 4. Poll
until [ "$(curl -s $BASE/v1/assets/$ASSET_ID -H "$AUTH" | jq -r .data.status)" = "ready" ]; do sleep 5; done

# 5. Share
curl -s $BASE/v1/assets/$ASSET_ID/playback -H "$AUTH" | jq
```

## Asset lifecycle

```
created ──> uploaded ──> queued ──> processing ──> ready
                            │
                            └──> error ──> (retry) ──> queued
```

| State | Description |
|-------|-------------|
| `created` | The record exists, no source file yet |
| `uploaded` | Source uploaded to S3, written to `UPLOAD_DIR`, or a URL imported |
| `queued` | Transcode job submitted |
| `processing` | The worker is transcoding |
| `ready` | Renditions generated, playback available |
| `error` | Transcoding failed — `errorMessage` carries the real FFmpeg reason and the asset can be reprocessed |

`DELETE /v1/assets/:id` removes the asset outright: there is no `deleted` state and deleted assets never appear in `GET /v1/assets`.

---

## OAuth and MCP

Hovod can connect AI assistants through the [Model Context Protocol](https://modelcontextprotocol.io). The endpoint and the OAuth server that guards it live **outside** `/v1`, on the root of the host. This section is the protocol-level reference; for users and administrators, see [Hovod and AI assistants](mcp.md).

Everything below is served when `MCP_ENABLED` is `true` (the default). Issuer and resource come from `APP_URL`: the issuer is `APP_URL`, the MCP resource is `APP_URL` followed by `/mcp`.

OAuth access tokens are **only** accepted on `/mcp`, never on `/v1`. A Hovod API key is also accepted on `/mcp` (see [MCP endpoint](#mcp-endpoint)).

### Discovery

#### `GET /.well-known/oauth-protected-resource/mcp`

Public. Protected-resource metadata (RFC 9728), also served at `/.well-known/oauth-protected-resource`.

```json
{
  "resource": "https://app.hovod.dev/mcp",
  "authorization_servers": ["https://app.hovod.dev"],
  "scopes_supported": ["read", "write", "admin", "offline_access"],
  "bearer_methods_supported": ["header"],
  "resource_name": "Hovod",
  "resource_documentation": "https://hovod.dev/docs/mcp"
}
```

#### `GET /.well-known/oauth-authorization-server`

Public. Authorization-server metadata (RFC 8414): `issuer`, `authorization_endpoint`, `token_endpoint`, `revocation_endpoint`, `registration_endpoint` (omitted when `MCP_OAUTH_DCR` is `false`), `response_types_supported: ["code"]`, `grant_types_supported: ["authorization_code", "refresh_token"]`, `code_challenge_methods_supported: ["S256"]`, `token_endpoint_auth_methods_supported: ["none"]`, `client_id_metadata_document_supported: true`, `authorization_response_iss_parameter_supported: true`, `scopes_supported` and `service_documentation`. Hovod is not an OpenID provider and serves no OpenID configuration document.

These documents and the token, registration and revocation endpoints answer cross-origin requests with `Access-Control-Allow-Origin: *`, without credentials.

### Authorization endpoints

Errors from these endpoints follow RFC 6749, `{ "error": "…", "error_description": "…" }`, not the `{ "error": "…", "code": "…" }` shape of `/v1`.

#### `GET /oauth/authorize`

The browser entry point of the authorization code flow. Query: `response_type=code`, `client_id`, `redirect_uri`, `code_challenge`, `code_challenge_method=S256`, `scope`, `state`, and `resource` (RFC 8707; defaults to the canonical MCP address and must equal it).

- An unknown `client_id` or a `redirect_uri` that does not match exactly shows an error page and **never redirects**. Only the port of a loopback redirect (`127.0.0.1`, `localhost`, `[::1]`) may differ.
- Other errors redirect to the client with `error`, `state` and `iss` (RFC 9207).
- On success it redirects to the dashboard consent page, `/oauth/consent?request=<signed request>`. The signed request carries the client, redirect URI, PKCE challenge, scope, resource and state, is HMAC-signed with a key derived from `JWT_SECRET`, and is valid for 10 minutes.

`client_id` is either an `https` URL of a client ID metadata document (verified by Hovod, fetched with the same SSRF guard as imports) or an identifier returned by dynamic registration.

#### `POST /oauth/token`

`application/x-www-form-urlencoded`. Public client: no secret.

| `grant_type` | Parameters | Notes |
|--------------|------------|-------|
| `authorization_code` | `code`, `redirect_uri`, `client_id`, `code_verifier`, `resource` | A code is valid for 60 seconds and works once. Reusing a code ends the whole connection |
| `refresh_token` | `refresh_token`, `client_id`, `resource` | Refresh tokens rotate on every use. An old token used again within 30 seconds of rotation answers `invalid_grant`; later reuse revokes the connection |

Response: `{ "access_token": "hvd_at_…", "token_type": "Bearer", "expires_in": 3600, "refresh_token": "hvd_rt_…", "scope": "…" }`. Access tokens last one hour; refresh tokens expire after 90 days without use. Tokens are opaque and stored hashed.

#### `POST /oauth/register`

Dynamic client registration (RFC 7591). Absent when `MCP_OAUTH_DCR` is `false`. JSON body up to 8 KB: `redirect_uris` (at most 5), `client_name` (at most 100 characters), optional `grant_types` (must include `authorization_code`, may add `refresh_token`), `response_types` (`["code"]`), `client_uri`, `software_id` and `software_version`. Hovod forces `token_endpoint_auth_method` to `none` and returns `client_id` (`hvd_dcr_…`) without a secret. Limits: 10 registrations per hour per IP (counted per API replica) and 500 per day overall. A registration with no connection after 24 hours is deleted. Clients registered this way are labelled "Unverified app" on the consent screen.

#### `POST /oauth/revoke`

RFC 7009. Form body: `token` (an access or refresh token), `client_id`. Revokes the access token or the whole refresh family and always answers `200`.

### MCP endpoint

#### `POST /mcp`

The MCP endpoint, stateless, Streamable HTTP with plain JSON responses (no event stream). It serves the 2026-07-28 revision and 2025-era clients from the same handler. `GET`, `PUT`, `PATCH` and `DELETE` answer `405` (`Allow: POST`); a preflight from an origin that is not allowed answers `403`. Limits: 240 requests per minute per connection (then `429` with `Retry-After`), 10 rejected credentials per minute per IP (then `429` instead of `401`), 300 requests without a credential per minute per IP, and bodies up to 1 MiB (`413`).

Credential, one of:

| Header | Credential |
|--------|------------|
| `Authorization: Bearer hvd_at_…` | OAuth access token |
| `Authorization: Bearer mk_live_…` or `X-Api-Key: mk_live_…` | Organization API key. The connection is organization-level, with the key's `read` or `read+write` access; tools that need a person are hidden |

A request without a valid credential answers `401` with:

```http
WWW-Authenticate: Bearer resource_metadata="https://app.hovod.dev/.well-known/oauth-protected-resource/mcp", scope="read write admin offline_access"
```

(plus `error="invalid_token"` when a token was sent). A request whose `Origin` header is neither `APP_URL`'s origin nor listed in `MCP_ALLOWED_ORIGINS` answers `403`; clients that send no `Origin` are unaffected.

Tool calls reach the same routes as the dashboard, in process, with the connection's rights, so every role check, plan limit and `402` answer of the REST API applies. The effective right is the lower of the access level granted at consent (`read`, `write` or `admin`) and the member's current role. Tools and their access levels are listed in [Hovod and AI assistants](mcp.md#tools).

The MCP address is also published in [`GET /v1/config`](#get-v1config) as `mcp: { enabled, url }`.

### Connected assistants (dashboard)

These endpoints serve the dashboard's **AI assistants** and consent pages. They require a dashboard session token (`Authorization: Bearer <jwt>` from `POST /v1/auth/login`): API keys, OAuth tokens and internal tokens are refused.

#### `POST /v1/oauth/consent/preview`

`{ request }` where `request` is the signed value from `/oauth/consent?request=…`. Returns what the consent screen shows: the client name, its verified domain (or "unverified"), the redirect host, the requested level, your organizations with your role and subscription state, and any existing connection for this client. `400` when the request is expired or altered.

#### `POST /v1/oauth/consent/decision`

`{ request, allow, orgIds, activeOrgId, access }`. Re-checks membership and caps `access` (`read`, `write` or `admin`) by role: `admin` needs owner or admin in every selected organization. Creates or updates the connection (one per user and client) and returns `{ data: { redirectTo } }`: the client's redirect URI with `code`, `state` and `iss`, or `error=access_denied` when `allow` is `false`.

#### `GET /v1/oauth/grants`

The connections of the signed-in user: client name and verified domain, access level, organizations, creation, first-use and last-use times.

#### `GET /v1/oauth/grants?org=current`

Owners and admins: every connection that includes the current organization, with the member's name.

#### `DELETE /v1/oauth/grants/:id`

Disconnects an assistant. The connection's owner revokes it entirely; an organization admin removes only the current organization from it, and a connection left with no organization is revoked. The connection's tokens stop working at once.

#### `GET /v1/oauth/grants/:id/activity`

The latest changes the assistant made through this connection, newest first: tool, target id and title, outcome (`success`, `error` or `declined`, shown as Succeeded, Failed and Declined) and time. Reads are not recorded. Entries are kept for 30 days.

### Related behaviour

- `POST /v1/auth/change-password`, a password reset and `POST /v1/auth/logout-all` revoke every assistant connection of the user, because they bump `token_version`.
- Removing a member from an organization removes that organization from their connections.
- Revoking a connection revokes its access and refresh tokens at once.
