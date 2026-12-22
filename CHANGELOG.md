# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [2.2.1] - 2026-12-22

### Fixed

- **Long videos failed to encode.** A pass of more than 10 minutes was stopped as if it had stalled, although it was advancing: with the scrubber preview in the same run, FFmpeg reports nothing before the end. The encoder now reports the position of each frame.
- The progress of a video being processed stayed at 3% for most of the encoding, for the same reason. On a graphics card, each pass now counts for the time it really takes.
- The organization menu shows the logo of each organization, like the button that opens it.

### Added

- `GET /v1/orgs` returns the `logoUrl` of each organization.

### Upgrade notes

- Pull the new image: no migration and no setting to change. A long video that ended in error with 2.2.0 can be processed again after the update.

## [2.2.0] - 2026-12-22

### Highlights

A new encoding engine. Every quality is now published in AV1 as well as H.264: viewers with a recent browser download up to half as much for the same picture, and everyone else keeps H.264. NVIDIA, Intel and AMD graphics cards are detected and used. Codecs, encoder, quality and highest resolution are settings, for the server or for one video through the API. Read [Upgrading from 2.1 to 2.2](docs/upgrading.md#upgrading-from-21-to-22) first.

### Added

- **AV1 and HEVC.** `VIDEO_CODECS` lists the codecs to publish (default `h264,av1`, `hevc` optional). H.264 is always there, and a player picks what it supports.
- **Graphics cards.** `VIDEO_ENCODER=auto` uses NVENC or VAAPI when a card works, and the CPU otherwise. Every encoder is tested at boot. A video that fails on the card is encoded on the CPU.
- **Quality settings.** `VIDEO_QUALITY` (`fast`, `balanced`, `high`) and `VIDEO_MAX_RESOLUTION`.
- **Per-video encoding through the API.** `POST /v1/assets/:id/process` accepts `encoding: { codecs, encoder, quality, maxResolution }`, and so do the assistant tools that process a video. `GET /v1/config` lists the accepted values. `ENCODING_OVERRIDES` turns this on or off; it is off by default in cloud mode.
- **Real progress.** `GET /v1/assets/:id` returns the percentage of a running job, shown in the dashboard.
- `renditions` carry the `encoder` that produced them.

### Changed

- The image ships FFmpeg 8.1 (was Debian's 5.1), checksum-verified, with x264, x265, SVT-AV1, NVENC and VAAPI.
- The source is decoded once for all qualities and the scrubber preview, instead of once for each. A single upload uses every core instead of four, and encoders are grouped to fit in the memory of the server. FFmpeg runs at a low priority, so the API and the database stay responsive.
- The master playlist declares the bitrates measured on the files (it declared the ceiling, often twice too high), so players pick a better quality at the start.
- Segments are fragmented MP4 (CMAF) instead of MPEG-TS, 3 to 6% smaller.
- The library export copies fragmented MP4 renditions too.
- Files are uploaded 16 at a time without waiting for the slowest of each batch.

### Fixed

- Portrait videos keep their full size: a 1080 × 1920 phone video was published at about a third of its pixels. Wide films no longer lose their best quality.
- Reprocessing a video no longer replaces segments that browsers and CDNs keep for a year. Each run writes new files, publishes them last, and the old ones are deleted 6 hours later.
- Long 4K and 8K encodes are no longer stopped by a fixed time limit: FFmpeg is stopped only when it makes no progress for 10 minutes.
- Interlaced sources are deinterlaced, sources above 60 fps are brought down to 60 or less, non-square pixels are corrected, and colors no longer shift between qualities on some files.
- `GET /v1/playback/:playbackId/download` works for videos imported from a URL and for uploads still being archived, with the processed MP4.
- The quality menu of the player names each quality by its rung on portrait and wide videos (`1080p`, not `1920p` or `800p`).

### Security

- `mysql2` 3.25 (SQL injection fix) and `semver` 7.8.6 (denial of service fix).
- FFmpeg 8.1 replaces a 2023 version for reading the files people upload.
- Metadata of the source, such as the place a phone recorded, no longer ends up in public files.

## [2.1.0] - 2026-12-15

### Highlights

Hovod Cloud plans get far more room at the same prices: Pro now includes 500 GB of storage and 500 AI minutes a month, Business 2,000 GB, 2,000 AI minutes and no seat limit, and the free trial 25 GB. On every install, the worker now plans enough memory for 4K encodes. Self-host stays unlimited, and upgrading from 2.0 is a drop-in image update with no database migration.

### Changed

- **More generous Hovod Cloud limits, same prices.** Pro: 500 GB of storage (was 50 GB) and 500 AI minutes a month (was 50). Business: 2,000 GB of storage (was 250 GB), 2,000 AI minutes a month (was 500) and no seat limit (was 10 members). Free trial: 25 GB of storage (was 10 GB). Encoding minutes, API keys and the other trial limits are unchanged.
- A plan ceiling can now be "no limit": `PLAN_LIMITS` holds `null` for it, and `GET /v1/config`, `GET /v1/auth/me`, `GET /v1/orgs/:orgId/usage` and the `get_usage_and_billing` assistant tool return `null` for that ceiling. The free trial still caps it (2 seats on a Business trial). The dashboard shows the count alone ("12 seats used · no seat limit") and the plan cards say "No seat limit".

### Fixed

- The worker budgets 2.25 GiB of RAM per concurrent transcode (was 1.5 GiB): a 4K job peaks at about 2 GB, so several 4K jobs at once could run a small, CPU-rich instance out of memory. Hosts whose job count is set by their CPU (4 cores per job) keep it; hosts short on memory run fewer jobs, and always at least one.
- Hovod Cloud: inviting a member, accepting an invitation and creating an API key now check the plan read from the locked organization row, not the 30-second entitlement cache. After a downgrade (for example Business to Pro), another API process could still admit members or keys up to the old plan's limits. Members already in place stay.

### Upgrade notes

- **Hovod Cloud operators:** after deploying, refresh the Stripe product descriptions so Checkout shows the new limits: `node scripts/setup-stripe.mjs --refresh-descriptions` prints old → new and changes nothing; add `--confirm` to apply. Product ids and prices are kept. See `docs/cloud.md` §3.

## [2.0.0] - 2026-12-14

### Highlights

Hovod 2.0 is a new dashboard and a safer server. Every page has been rebuilt on the new Ultramarine theme, with a light mode, and the whole interface is now available in 25 languages. You can connect Claude, ChatGPT and other AI assistants to your videos through MCP, with OAuth sign-in and an "AI assistants" page to control what they may do. Hovod Cloud gains a 14-day free trial, any organization can export its library, and the documentation is split into topic guides. Many security and reliability fixes come with it. Read the upgrade notes below before upgrading: eight database migrations run at first boot and a few defaults changed.

### Added

- **AI assistants (MCP).** An MCP endpoint at `/mcp` lets Claude, ChatGPT, Claude Code, VS Code, Codex, Grok Build and other assistants work with your videos: 30 tools covering videos, captions, chapters, comments, analytics, settings, members and API keys, plus three prompts. Assistants get the same permissions and plan limits as the dashboard, irreversible actions need a single-use confirmation, and content written by other people is labelled as data. `GET /v1/config` reports `mcp: { enabled, url, privateStorage }`.
- **OAuth 2.1 sign-in for assistants**, on self-host and Cloud: discovery documents, authorization code with PKCE, Client ID Metadata Documents, optional dynamic client registration, refresh-token rotation with reuse detection and revocation. Signing out everywhere, changing or resetting the password, and removing a member disconnect assistants at once.
- **AI assistants page**: connect an assistant, choose its organizations and access level, review its recent changes and disconnect it at any time. Setup guides for each supported client in the documentation.
- **25 interface languages**, all complete, with every plural form each language needs: Bulgarian, Croatian, Czech, Danish, Dutch, English, Estonian, Finnish, French, German, Greek, Hungarian, Irish, Italian, Latvian, Lithuanian, Maltese, Norwegian Bokmål, Polish, Portuguese, Romanian, Slovak, Slovenian, Spanish and Swedish. They cover the dashboard, the sign-in screens and the public watch and embed pages. A searchable language picker follows the browser at first visit, and the chosen language is saved on the account (`PATCH /v1/auth/me`) so it follows you to every device.
- **New dashboard on the Ultramarine theme**: new Hovod identity, light and dark themes with a System / Light / Dark setting, collapsible sidebar, organization switcher, account menu, and keyboard-accessible menus, dialogs, tabs and notifications.
- **Video library**: status tabs with counts, sort, grid and list views kept in the URL, quick actions, inline processing progress, retry when the original can be reused, a 30-day analytics strip and a first-run checklist. Uploads take several files at once, show speed and time left, and keep running while you move around the dashboard.
- **Video page** with Overview, Analytics, Captions & chapters, Comments and Developer tabs. Edit the transcript, subtitles and chapters from the dashboard (chapters on any video), with versioned saves. One Share & embed dialog with an optional start time, "Start processing" for uploaded videos, and technical details for failed ones.
- **Comment moderation**: owners and admins can delete comments.
- **Organization analytics**: period-over-period deltas, top referrers, peak hours in local time, and a daily CSV export.
- **Settings** in tabs (Branding & Player, Organization, Billing & Usage, Account) with a save bar. Account settings change the display name, password and language, and sign out of all other devices.
- **API keys and team**: choose key permissions and expiry, copy a ready-to-use curl example, and manage roles and pending invitations on desktop or mobile.
- **Organization export**: export a video library and its daily analytics with a read-only API key, with optional HLS and MP4 copies and resumable downloads.
- **Hovod Cloud free trial**: 14 days with a card required (`STRIPE_TRIAL_DAYS`, `0` disables it), one per owner, with reduced quotas while trialing and a button to start the paid plan early.
- **Cloud sign-up** reads the site's signup link: plan preselected, interface language, and prices and Checkout in the requested currency when every plan's price supports it.
- **Redesigned sign-in, sign-up, recovery, invitation and paywall screens**, with show/hide password.
- **Watch page** redesigned with a publisher bar, Download and Share, chapter-segmented seek bar, one-click reactions with live counts and a timestamped comments panel. `/watch/:playbackId?t=<seconds>` starts at a given time.
- **Player**: volume slider, speed, quality and picture-in-picture controls, chapter marks with previews, larger touch targets, and a starting quality suited to the connection and player size. Vertical videos are no longer cropped.
- **API**: asset lists accept several statuses (`status=ready,error`), exact custom metadata filters (`metadata.genre=documentary`), sorting by date, title or duration, and optional status counts and 30-day views; `GET /v1/assets/:id/transcript` and `GET /v1/assets/:id/chapters`; `DELETE /v1/assets/:id/comments/:commentId`; `GET /v1/analytics/overview/export`; `POST /v1/billing/orgs/:orgId/end-trial`. Asset filters adapted from @leuwenn's PR #3.
- `EMBED_FRAME_ANCESTORS` sets which sites may embed `/embed` and `/watch` (default `*`). Contributed by @rafgirao in PR #4.
- `PUBLIC_PAGES_INDEXABLE` lets search engines index the public `/watch/*` pages (off by default).
- A "Page not found" page, and an error page with Back and Try again instead of a blank screen when a page fails.

### Changed

- **Search engines are kept out by default**: `/robots.txt` disallows everything and every response sends `X-Robots-Tag: noindex, nofollow`. Set `PUBLIC_PAGES_INDEXABLE=true` to let watch pages be indexed.
- **Roles**: only owners and admins can change the branding, the logo and the AI defaults, and only the owner can make a member an admin. API keys act with the role of the user who created them.
- **Removing a member ends their access immediately**, including their sessions and the API keys they created. Access tokens now record the membership they were issued for.
- Dates, numbers, file sizes and durations use the selected language's formats, and only that language's translations are downloaded.
- The embed bundle is about 27 % smaller and no longer loads dashboard code.
- Leaving a page with unsaved edits asks first, and edits changed in another tab are shown so you choose which to keep.
- Embed previews in the dashboard no longer count as views.
- Single-file upload URLs expire after 15 minutes.
- `DELETE /v1/settings/logo` returns `{ deleted }`.
- Plan cards say streaming goes up to 8K.
- The documentation is split into topic guides (deployment, storage providers, configuration, scaling, backups, upgrading, API, MCP…).
- The local development stack uses RustFS instead of MinIO, and `docker-compose.override.yml` is gone.
- Node.js 22.23.4 or later is required. MCP SDK v2 added to the API, and zod upgraded to 4.6.7.

### Fixed

- Deleting a video cancels queued encoding, cannot race with a file being published, aborts an unfinished upload and reports incomplete storage cleanup so it can be retried.
- A direct upload becomes `uploaded` only once its file is in place, a failed or concurrent upload can no longer replace the bytes of the one that succeeded, and abandoned uploads are cleaned up hourly (only Hovod's own upload objects).
- The worker keeps direct uploads until verified, limits archive retries, bounds media probes and keeps temporary audio out of public storage. Original downloads report a pending archive instead of a broken link.
- Public video settings (comments, transcript, chapters, downloads) are honoured on MariaDB and for settings stored by older releases. Asset JSON fields and API key scopes are always returned as JSON, whatever the database engine. Migration 0006 repairs legacy double-encoded asset JSON without changing edit timestamps (reported by @leuwenn in PR #3).
- Comments can no longer be posted or read by viewers while a video's comments are turned off; reactions follow the same switch and can no longer be counted twice.
- Opening a timestamped link no longer counts a view before the video plays.
- Asset requests fail promptly when the processing queue is unavailable, and a failed lock release no longer blocks later saves.
- API keys reject expiry dates the database cannot store.
- Concurrent logo replacements no longer delete the logo that ends up saved; unused logo files are reclaimed after a day.
- Subtitles regenerated from an edited transcript are no longer broken by blank lines or `-->`, and chapters saved on a video without an AI run survive a reload.
- Settings: an accent colour no longer changes the app before it is saved, AI defaults show when AI is not configured, the logo picker no longer offers SVG, and a wrong current password no longer signs you out.
- Signing up with an address that already has an account offers to sign in and finish checkout; accepting an invitation for an existing account asks for its password; signing in from a protected page returns to it.
- Hovod Cloud: an organization can no longer hold two subscriptions, plan limits hold under parallel requests and jobs, uploads are counted once at their real size, expired invitations cannot be accepted, and Checkout uses the currency Stripe locked the customer to.
- Self-host: plan limits never apply, even to organizations that still carry a plan from an older version.
- The local Compose stack starts again, with working browser multipart uploads, and keeps database credentials across upgrades.
- The embed configuration example quotes the whole value so Docker Compose keeps CSP keywords such as `'self'`.

### Security

- Outgoing webhooks check the resolved address when connecting (no DNS rebinding), never follow redirects, stop after 10 seconds and read at most 16 KiB of the answer. The worker checks webhook URLs too, and URL imports connect to the address that was checked.
- Request bodies are limited while they are read, even without `Content-Length`: direct upload 5 GiB, thumbnail 10 MiB, logo 5 MiB, Stripe webhook 2 MiB (`413 payload_too_large`). Thumbnails and logos are identified from their content (PNG, JPEG or WebP only, at most 16,384 px per side and 50 MP); SVG and other types answer `415 unsupported_image_type`.
- A request whose sender is removed or signed out while its body is still arriving is refused, and accepting an invitation with a revoked session requires the password.
- API keys with an empty, `null` or unreadable scope list are read-only, and read-only keys can no longer write on MariaDB.
- Request URLs with secrets, webhook targets, signup tokens and database query values are kept out of logs and job errors.
- The bootstrap password that older versions printed for `admin@localhost` is disabled and its sessions are signed out (migration 0007).
- The example `JWT_SECRET` is refused at boot, development ports bind to loopback, and the development bucket allows anonymous reads of playback and branding files only.
- Node.js 22.23.4 (October 2026 security release) in the image and CI. Dependency updates for S3, HTTP, database, queue, static files (`glob`, `minimatch`) and dashboard packages, including critical XML parser issues and zod GHSA-mrhx-c7xc-m3w5.

### Upgrade notes

Back up first, and read [Upgrading from 1.x to 2.0](docs/upgrading.md#upgrading-from-1x-to-20).

- **Migrations 0006 to 0013 run at first boot** (every 1.x release already has 0005), before the API answers: a repair of legacy asset JSON (0006), the `admin@localhost` password reset (0007), `users.locale` (0008), billing guards (0009), an asset list index (0010), unique reactions with duplicates folded (0011), OAuth tables (0012) and MCP confirmations (0013). A migration that fails stops the boot and is not recorded, so the next start tries it again. There is no down migration: to roll back, restore the backup.
- **Node.js 22.23.4 or later** is required to build or run outside the image (was 20).
- **`JWT_SECRET`**: the API refuses to start with the old example value `change-me-generate-with-openssl-rand-hex-32`. Generate one with `openssl rand -hex 32`; users sign in again, and API keys that used it as their pepper (no `API_KEY_SECRET`) must be reissued.
- **`admin@localhost`**: installs upgraded from versions without accounts must set its password again with `hovod-cli reset-password admin@localhost`.
- **New variables**, all optional: `MCP_ENABLED` (default `true`; `false` turns off `/mcp`, the OAuth server and the consent page together), `MCP_ALLOWED_ORIGINS` (extra browser origins for `/mcp`), `MCP_OAUTH_DCR` (default `true`, dynamic client registration), `EMBED_FRAME_ANCESTORS` (default `*`), `PUBLIC_PAGES_INDEXABLE` (default `false`) and, in Cloud mode, `STRIPE_TRIAL_DAYS` (default 14).
- **`APP_URL` must be the public address of the deployment** (`https://`, no path, at the root of its host) for AI assistants to connect: the OAuth issuer and the MCP address are built from it. Behind a reverse proxy, forward `/mcp`, `/oauth/` and `/.well-known/` too. See [Self-hosting MCP](docs/mcp.md#self-hosting).
- **MCP is on by default.** Any member can connect an assistant with their own permissions. Set `MCP_ENABLED=false` if you do not want it.
- **Search engines**: every page now sends `noindex`. Set `PUBLIC_PAGES_INDEXABLE=true` if your watch pages should be indexed.
- **Development Compose stack**: MinIO was replaced by RustFS and `docker-compose.override.yml` was removed. Follow [Upgrading a local stack](docs/upgrading.md#upgrading-a-local-stack) to copy your objects. The production image and `docker-compose.prod.yml` are not affected.
- **API changes** for integrations:
  - New error answers: `413 payload_too_large`, `415 unsupported_image_type`, `400 invalid_image`, `422 image_too_large` (uploads and images); `403 interactions_disabled` (comments and reactions turned off); `409 version_conflict` and `409 save_in_progress` (transcript and chapters); `409 archive_pending` and `503 archive_attention` (original download not archived yet); `503 queue_unavailable` with `Retry-After` (processing queue down).
  - `GET /v1/assets`: `status` accepts several comma-separated values, plus `sort`, `include=counts,views`, `fields=full` and `metadata.*` filters. A cursor is tied to its sort, and repeating a parameter answers `400`.
  - Limits: single-file upload URLs expire after 15 minutes; API key expiry must be before 2038-01-19.
  - Members removed from an organization lose their sessions and API keys at once. Tokens issued by 1.x within a minute of joining an organization ask their user to sign in again.
  - API keys with empty or invalid scopes are read-only, and settings writes need a key whose creator is an owner or admin.
  - Webhook receivers must answer directly over HTTPS: redirects are no longer followed and the delivery stops after 10 seconds.
  - `DELETE /v1/settings/logo` returns `{ deleted }`, and asset JSON fields are always objects or `null`.
- **Removed**: `docker-compose.override.yml`. Nothing else was removed from the API or the image.

## [1.0.4] - 2026-09-16

### Added

- **A finished video can be put through processing again.** Once an asset was `ready` there was no way to regenerate its AI output: if the transcription, subtitles or chapters failed — a provider outage, a decommissioned model, an expired key — the failure was permanent, and the only remedy was to delete the video and upload it again. `POST /v1/assets/:id/process` now accepts `ready`. This is the blunt version: the AI pipeline runs inside the transcode job, so the whole video is re-encoded. The dashboard offers it next to the AI rows only when a step actually failed, and states the cost before acting — the video is unavailable to viewers until the new encode finishes, and the encoding minutes are counted again.

### Fixed

- **The API reads the newest AI run.** The three endpoints exposing AI state selected from `ai_jobs` with `LIMIT 1` and no `ORDER BY`. Harmless while an asset could only be processed once; now that it can be processed twice, it would have let a retry keep showing the previous run's statuses and error message — a retry that looks like it did nothing.
- The billing test fixture is anchored to the clock rather than a literal date: it asserted a grace window against the system clock, so it passed when written and went red seven days later.

## [1.0.3] - 2026-09-16

### Fixed

- **An AI step no longer spins forever once the run has failed.** When the pipeline threw, the job was recorded as failed but whichever step was in flight stayed at `processing` — the only state the dashboard reads — so the video kept showing a spinner with the real reason sitting one column away, invisible. The failure now settles the step columns in the same statement, and startup reconciliation sweeps rows left behind by a worker killed mid-run (`markAssetFailed` only ever touched `assets` and `jobs`). A step that completed, was skipped, or never started keeps what it had.

### Changed

- `.env.example` and `docs/configuration.md` no longer suggest `llama-3.3-70b-versatile`, which Groq shut down on 2026-08-16 for free and developer tiers; they point at `openai/gpt-oss-120b` and link Groq's deprecation schedule. **If your `LLM_MODEL` is still that id, chapter generation is answering 404 — change it.**
- `npm test -w @hovod/worker` now exists, covering the AI failure states against a migrated MySQL.

## [1.0.2] - 2026-09-08

Signup and organization-creation fixes. The pricing fix is cloud-only; the plan card fix also applies to a self-hosted install that never shows plans, where it is simply inert.

### Fixed

- **The whole plan card selects the plan.** Only its header was a control, so clicking the price or a feature line did nothing and no affordance said where to aim. The card is now a label around a real radio input: click anywhere, arrow keys move between plans, and screen readers announce a radio group.
- **A second organization can pick a plan and pay for it.** The switcher asked only for a name, then failed with "Choose a plan (pro or business)" — a choice the form never offered — and discarded the `checkoutUrl` the API returns. It now offers the two plans, sends the choice, and follows the checkout, so the flow can actually be completed. Self-host is unchanged.
- **The signup page shows the price Stripe will charge.** Amounts came from a table hard-coded in the dashboard and were labelled in euros, while Checkout billed the currency the Stripe prices were created in. `GET /v1/config` now advertises the real amount and currency, read from Stripe and cached for an hour, with the built-in table as the fallback when Stripe cannot be reached.

## [1.0.1] - 2026-09-08

Cloud-only fix. Self-hosted installs are unaffected — nothing here runs unless `HOVOD_CLOUD=true`.

### Fixed

- **A Stripe customer the account no longer knows is now replaced instead of breaking Checkout.** An organization keeps its `stripe_customer_id` for good, and it was handed to Stripe without ever checking that it still resolved. Moving an instance from test keys to live keys — or deleting a customer in the Stripe dashboard — left every subsequent Checkout answering `502 No such customer`, with no way out but a manual `UPDATE`. The stored id is now verified before use and replaced when it is gone, along with the subscription columns hanging off it. A customer Stripe still knows is returned untouched.

## [1.0.0] - 2026-09-04

The first stable release. v1.0.0 makes the self-hosted platform dependable — real migrations, a supervised single image, a rebuilt analytics pipeline, a hardened API, a rewritten player — and adds an **optional** paid mode (`HOVOD_CLOUD=true`) that powers [Hovod Cloud](https://hovod.dev).

**Self-hosting stays free, unlimited and unmetered.** Nothing in the cloud code path runs unless you set `HOVOD_CLOUD=true`.

This release contains **breaking changes**; read [Upgrading from 0.x](#upgrading-from-0x) before pulling the image.

### Added

- Composite index `assets (org_id, created_at, id)` matching the asset list's keyset pagination, removing a filesort on the dashboard's most-polled endpoint (reported by @leuwenn in #3).

#### Database & operations

- **Versioned SQL migrations** (`packages/db/migrations/NNNN_name.sql`) applied at API boot by `runMigrations()` from `@hovod/db`: recorded in `schema_migrations`, serialised across replicas with `GET_LOCK('hovod_migrations', 120)`, statements split on `-- >statement-breakpoint`. A failing statement throws `MigrationError` (file, statement index, MySQL error) and aborts the boot instead of leaving a half-applied schema. Existing installs are detected and baselined by a one-time `legacyRepair()` — no data loss, no manual step.
- **One image, three roles** — `HOVOD_ROLE=allinone|api|worker` selects which services start. `api` and `worker` never launch the embedded MariaDB/Redis and exit immediately (code 78) listing what is missing.
- **s6-overlay v3 supervision**: ordered start (mariadb-init → mariadb/redis → worker/api), readiness probes that actually log in / `PING`, crash restart, ordered shutdown on `docker stop`. API and worker run as the non-root `hovod` user.
- **`hovod-backup` / `hovod-restore`** in the image (`/data/backups`, keeps 7, `-` streams to stdout/stdin) plus a documented restore drill.
- **`hovod-cli`** (`hovod-cli reset-password <email>`) for self-hosts with no mail provider.
- Role-aware `HEALTHCHECK`, `/health/ready` returning 503 when the database is unreachable, and a public `GET /v1/config` reporting server capabilities.
- **CI** (`ci.yml`): typecheck, build, image build and a `docker run` smoke test (ready probe, signup, asset creation, backup, worker kill/restart, graceful stop). **Release** (`release.yml`): native amd64 + arm64 runners, digest push, multi-arch manifests to Docker Hub and GHCR.
- `docker-compose.prod.yml` showing the split deployment (2 API replicas, 1 worker, external DB/Redis/S3).

#### Analytics

- **`playback_sessions`** — one row per playback session, upserted from the player's event batches. Every metric is computed from that table for the requested period; there is no background aggregation and no separate lifetime counter.
- `POST /v1/analytics/events` (public, own 300/min/IP bucket): resolves `playbackId` → asset/org server-side, validates each event independently and answers `202 { accepted, rejected }`.
- `GET /v1/assets/:id/analytics` and `GET /v1/analytics/overview` with `period=7d|30d|90d|all`: views, unique viewers, watch time, average watched, completion rate, retention deciles, engagement score, hourly/daily series, peak hour, devices, quality distribution, buffer ratio, errors, top referrers and top assets.
- Player instrumentation: `view_start` after the first `timeupdate` past 1 s, 10 s heartbeats carrying real wall-clock watch time, `sendBeacon` flush on `visibilitychange`/`pagehide`, session id in `sessionStorage` (new one after 30 min idle), viewer id in `localStorage`, owner previews excluded.
- `ANALYTICS_RETENTION_DAYS` (default 400) with a daily batched cleanup job.

#### Player & embed

- Root is an aspect-ratio box derived from the video's own dimensions (16/9 fallback) with `overflow-hidden` — no more scrollbars in an iframe for 4:3, 9:16 or 21:9 content, and correct fullscreen.
- Custom subtitle overlay sized by container query (`clamp(14px, 4.4cqh, 34px)`) instead of `::cue`, positioned above the controls.
- hls.js tuning plus fatal-error recovery (network retries with backoff, `recoverMediaError`, `swapAudioCodec`) and a Retry button.
- Keyboard shortcuts (`Space`/`K`, `←`/`→`, `J`/`L`, `↑`/`↓`, `M`, `F`, `C`, `0`–`9`), touch behaviour (first tap reveals controls), a real focusable progress slider, `preload="metadata"`, hours in `formatTime`.
- **Embed query parameters**: `autoplay`, `muted`, `loop`, `t`, `cc`, `color`, `title` — documented in [docs/api-reference.md](docs/api-reference.md#embed-parameters) and generated by the Share dialog with the asset's real aspect ratio.
- **A standalone Vite entry for `/embed`**: third-party pages no longer download the dashboard bundle. `/watch` and `/embed` are lazy-loaded in the SPA and no longer issue an authenticated `/v1/settings` call.

#### API

- **`GET /v1/assets` is paginated**: keyset pagination on `(created_at DESC, id DESC)` with an opaque `cursor`, `limit` (default 50, max 200), `q` search (LIKE wildcards escaped), `status` / `sourceType` filters, and `fields=full` for the heavy columns. Based on the work of @leuwenn in #3.
- **S3 multipart upload**: `POST /v1/assets/:id/multipart/{create,part-url,complete,abort}` with a client that uses 16 MB parts, 3 in parallel, per-part retry with a fresh presigned URL, resume from `sessionStorage` and a `beforeunload` guard.
- **Invitations**: `POST /v1/orgs/:orgId/members/invite`, `GET`/`DELETE /v1/orgs/:orgId/invitations[/:id]`, public `GET /v1/invitations/:token` and `POST /v1/invitations/:token/accept`.
- **Password reset**: `POST /v1/auth/forgot-password` (always 200, no account enumeration) and `POST /v1/auth/reset-password` (one-time, 1 hour, invalidates other sessions), with a CLI fallback.
- `POST /v1/auth/logout-all`, `GET /v1/orgs/:orgId/usage`, `PATCH /v1/orgs/:orgId` (name, webhook URL).
- API keys gain `scopes` (`read` / `read`+`write`), `expires_at` and `created_by`.
- Transactional email through the Resend REST API (`RESEND_API_KEY`, `EMAIL_FROM`): invitation, password reset, welcome, payment failed, subscription canceled. Optional in self-host — without it invitations are link-only and password resets come from the CLI.

#### Worker

- 1440p, 2160p (4K) and 4320p (8K) rungs, filtered to the source's short side; small videos use the 360p profile.
- HDR (PQ/HLG) → SDR BT.709 tone-mapping, enabled only when the runtime FFmpeg provides `zscale`/`tonemap` (probed once at boot).
- Real probed output dimensions, codecs, measured `AVERAGE-BANDWIDTH` and `FRAME-RATE` in `master.m3u8` and in the `renditions` rows; `CODECS` advertises audio only when an audio stream was mapped.
- Keyframes aligned to the 6 s segment boundary, `-preset medium` on the low rungs, `#EXT-X-INDEPENDENT-SEGMENTS`.
- Startup reconciliation: assets stuck in `queued`/`processing` with no live queue job are flagged "Processing was interrupted — click Retry", with a Retry button in the dashboard.
- `WORK_DIR` scratch directories with a free-space check (~3× the source) and a 24 h stale sweep at boot; cgroup v2 CPU/memory limits honoured.
- FFmpeg stderr is captured into `error_message` — no more bare "exited with code 234".
- Whisper audio is split into 10-minute chunks and merged with offset timestamps, lifting the ~52-minute ceiling imposed by the 25 MB request limit.
- `S3_PUBLIC_ACL=false` for Cloudflare R2 and any bucket with ACLs disabled.

#### Dashboard

- **TanStack Query** data layer: explicit loading and error states everywhere, polling only while an asset is in a transitional status and never in a hidden tab, centralised 401 → `/login?from=`.
- Accessible `<Modal>` primitive (role, focus trap, Escape, scroll lock) used by every dialog.
- Thumbnail editor, retry-processing action, debounced search with "Load more", inline comment errors, mobile sidebar closing on navigation.
- eslint flat config (`typescript-eslint` + `react-hooks`) wired to `npm run lint -w @hovod/dashboard`; route-level code splitting.

#### Hovod Cloud (optional, `HOVOD_CLOUD=true`)

Documented in full in [docs/cloud.md](docs/cloud.md). None of it runs in self-host.

- **Paid-only signup**: `POST /v1/auth/signup { …, plan }` creates the user, a *pending* organization and a Stripe Checkout in one transaction, returning `{ token, checkoutUrl }`. Additional organizations (`POST /v1/orgs { name, plan }`) start their own Checkout.
- **Stripe is the source of truth**: a single `syncSubscription()` mirrors status, plan, price, period end, cancel-at-period-end, grace deadline and activation into `organizations` from three paths — the Checkout return (`POST /v1/billing/sync`), the signature-verified webhook (`POST /v1/billing/webhook`, deduplicated through `stripe_events`) and a nightly Redis-locked reconcile. Plus `POST /v1/billing/checkout` and `POST /v1/billing/portal`.
- **Entitlements**: every org is `active`, `grace` (7 days after the first `past_due`), `readonly` or `pending`. Read-only and pending orgs may still `GET`, but every mutating `/v1` request answers **402** `{ error, code: 'subscription_required', status }`.
- **Plan limits** (Pro / Business): monthly encoding minutes, AI minutes, storage, API keys, members and per-minute rate limit — pre-checked cheaply by the API (`402` with `storage_limit`, `encoding_limit`, `api_keys_limit`, `members_limit`) and authoritatively by the worker once the source duration is known.
- **Usage in MySQL**: `usage_monthly` (UTC month, seconds) written by the worker, `assets.storage_bytes` = source + renditions + thumbnails + AI outputs. Exposed by `GET /v1/auth/me` and `GET /v1/orgs/:id/usage`.
- Dashboard: plan selector at signup, full-page paywall for pending orgs, grace/read-only banners, a Subscription card with usage bars and portal buttons, `?checkout=success` handling that polls until the webhook lands.

#### Documentation

- New [docs/cloud.md](docs/cloud.md) (operator guide: Stripe setup, webhooks, dunning, R2/CDN, go-live checklist) and [docs/self-host-vs-cloud.md](docs/self-host-vs-cloud.md).
- `docs/api-reference.md` covers every endpoint; `docs/configuration.md` matches both `env.ts` schemas; `scripts/check-env-docs.mjs` fails the build when a variable is documented nowhere.

### Changed

- **BREAKING — JWT payload is now `{ sub, org, tv }`** and access tokens live **24 hours** (was 7 days). `tier` is gone from the token; entitlements are read from the database behind a 30 s cache, so a customer who upgrades is not stuck with stale rights until they sign in again. `tv` is `users.token_version`: changing the password, resetting it or calling `POST /v1/auth/logout-all` invalidates every token issued earlier. **Every existing session is signed out by the upgrade.**
- **BREAKING — `GET /v1/assets` returns one page**, not the whole library. The response gains a `pagination` block (`limit`, `hasMore`, `nextCursor`, `total`) and the heavy columns (`description`, `metadata`, `customMetadata`, `publicSettings`) are omitted unless `fields=full` is passed. Clients that read `data` still work but must follow `nextCursor` to see everything.
- **BREAKING — analytics tables replaced.** `analytics_events`, `analytics_daily` and `analytics_asset_stats` are dropped by migration `0002` after their history is folded into `playback_sessions` per session. **Historical view counts are recomputed** from that import, so numbers move on upgrade: previous totals were inflated (every playback metadata fetch counted as a view, on top of the player's own event) and watch time was estimated. The new numbers are lower and correct.
- **BREAKING — per-app Dockerfiles removed.** `apps/api/Dockerfile`, `apps/worker/Dockerfile` and `apps/dashboard/Dockerfile` are gone, and with them the separate `vite preview` dashboard container: the API serves the built dashboard. Build the root `Dockerfile` and pick a role with `HOVOD_ROLE`.
- **BREAKING — `DASHBOARD_URL` is deprecated in favour of `APP_URL`.** `APP_URL` is the public base URL used for embed and share links, invitation and password-reset emails, and billing return URLs. `DASHBOARD_URL` is still honoured when `APP_URL` is unset and will be removed in a future release.
- **BREAKING — Stripe variables renamed**: `STRIPE_PRO_PRICE_ID` → `STRIPE_PRICE_PRO`, `STRIPE_BUSINESS_PRICE_ID` → `STRIPE_PRICE_BUSINESS`. With `HOVOD_CLOUD=true` these, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY` and `EMAIL_FROM` are validated as a group: the API refuses to boot half-configured.
- **BREAKING — one `download.mp4` per asset** instead of one per rendition, remuxed from the highest rung. `GET /v1/assets/:id/download?quality=…` still answers: it looks for the legacy per-rendition file first and falls back to the single file. Assets encoded by 0.x keep their old files until they are re-encoded.
- Organization `tier` is replaced by `plan` + `subscription_status` (migration `0004`: `pro`/`business` → `plan`, `free` → `NULL`, column dropped).
- The MySQL pool is pinned to UTC (`timezone: 'Z'` + `SET time_zone` per connection), so date bucketing no longer depends on the server's session time zone.
- `POST /v1/assets/:id/process` is accepted only from `uploaded` or `error` (409 otherwise) and uses the deterministic BullMQ job id `transcode-<assetId>`; the transcode queue gets `attempts: 2` with exponential backoff and retention limits.
- `renditions` gains `UNIQUE (asset_id, quality)` (duplicates removed by migration `0003`), and `file_size_bytes` is `BIGINT`.
- `docker-compose.override.yml` no longer overwrites `DATABASE_URL` / `S3_ENDPOINT`, binds infrastructure ports to `127.0.0.1` and is marked development-only.
- Documentation restructured: README rewritten for v1 and `DOCKER.md` rewritten around the supervised image.

### Fixed

- Thumbnails and posters served from a plain-HTTP S3 endpoint (the documented MinIO setup, or any storage without TLS) were blocked by the dashboard's Content-Security-Policy, which allowed `https:` but not `http:` in `img-src` while already allowing both elsewhere.
- The platform-settings request fired on public pages (`/login`, `/signup`, `/forgot-password`, `/reset-password`, `/invite`, `/billing`), logging a 401 in the browser console — including on the cloud signup page.

- **Views were counted twice** (a server-side view on every playback metadata fetch plus the player's own) and counted on videos nobody watched; owner previews were counted too.
- **Retention curves were flat and "avg watched" absurd**: the unescaped `current_time` column was parsed by MySQL as the `CURRENT_TIME()` function.
- **The hourly aggregation `REPLACE` destroyed ~55 minutes of every hour**, and lifetime totals shrank every day as the 30-day event purge ate the history the "all time" tiles were reading.
- **Unique viewers were summed across buckets** instead of counted distinctly.
- Mobile sessions were lost (only `beforeunload` was handled), a reload started a new session, and a single `NaN` duration dropped a whole ingestion batch.
- **`GET /v1/assets/:id/playback` was not scoped to the organization** — any authenticated tenant could resolve another tenant's playback id from a guessed asset id (IDOR). `findAssetOrFail()` now requires an org id; a foreign asset is a 404.
- **Failed authentication was never rate-limited**: `@fastify/rate-limit` installs a per-route `onRequest` hook, which Fastify runs *after* instance-level hooks. The limiters are now installed by hand so the order is per-IP → auth → per-org, and rejected credentials have their own 10/min/IP budget.
- **Any member could mint a permanent org-wide API key.** Creating and revoking keys, and renaming an org, now require owner or admin; removing a member revokes the keys they created; expired keys are rejected.
- **SSRF via URL import**: the shared guard rejects non-http(s) URLs, credentials in the URL, unusual ports and any address resolving to a private, loopback, link-local, multicast or unique-local range (IPv4, IPv6 and v4-mapped alike) — re-checked on every redirect the worker follows.
- The iframe embed had no subtitles, showed scrollbars for any ratio that was not exactly 16:9, and rendered captions far too small.
- A network blip during playback ended in a permanent "This video cannot be loaded".
- An interrupted direct upload left a truncated `input.mp4` that the worker happily tried to transcode; the partial file is now removed and the asset returns to `created` with a retry hint.
- The dashboard rendered a failed request as an empty library / empty organization / no API keys; a reopened settings modal showed a stale draft; a comment box cleared itself before the API accepted the comment.
- `VideoDetailPage` mutated query state while sorting renditions.
- Transcripts and chapter lists larger than the 1 MB JSON limit were rejected — those two routes now accept 10 MB.

### Removed

- **Organization tiers**: `ORG_TIER`, `TIER_LIMITS`, `UNLIMITED_TIER_LIMITS`, the `tier` column, `request.orgTier` and the free-tier asset cap. Self-host has no tier; cloud has `plan` + `subscription_status`.
- **`apps/api/src/services/metering.ts`** and the Redis-based usage counters — usage is `usage_monthly` in MySQL, written by the worker. There is no Stripe Billing Meters integration and delivery/bandwidth is not metered at all.
- `GET /v1/billing/subscription` (use `GET /v1/auth/me` → `org` / `GET /v1/orgs/:id/usage`), and `POST /v1/orgs/:orgId/members` (adding an existing user by email) — replaced by invitations.
- The raw-SQL schema bootstrap in `apps/api/src/db.ts` (`CREATE TABLE IF NOT EXISTS` plus a list of swallowed `ALTER`s) — replaced by the migration runner.
- `apps/api/Dockerfile`, `apps/worker/Dockerfile`, `apps/dashboard/Dockerfile`, the `dashboard` compose service and `.github/workflows/docker.yml`.
- The unused `ImportForm` dashboard component and the legacy hourly/daily analytics aggregation jobs (their schedulers are removed from Redis at boot).

### Security

- Multi-tenant isolation fixed on `GET /v1/assets/:id/playback` (IDOR).
- Failed-credential rate limiting, dedicated 10/min/IP budgets on login and signup, 5/min/IP on password-reset endpoints, a per-plan (or 600/min self-host) per-organization budget.
- Session revocation through `users.token_version`; access tokens shortened to 24 hours.
- API keys peppered with a separate `API_KEY_SECRET` (falling back to `JWT_SECRET`, so existing keys keep working) so the JWT secret can be rotated independently; scopes and expiry enforced; keys revoked when their creator is removed.
- SSRF guard on URL import **and** on organization webhook URLs (https required there).
- A real Content-Security-Policy on the dashboard, with `frame-ancestors *` restricted to `/embed/*` and `/watch/*`; `CORS_ORIGIN='*'` logs a warning at boot in production.
- Analytics ingestion no longer trusts a client-supplied `assetId`, and unknown or not-ready playback ids are rejected.
- Password reset tokens are single-use, hashed at rest, expire in one hour and invalidate other sessions; `forgot-password` answers identically whether or not the account exists.
- Accepting an invitation for an address that already has an account requires that account's session or password — possessing the link is not enough.

### Upgrading from 0.x

1. **Back up first.** `docker exec hovod hovod-backup` (or your provider's snapshot for an external database). Migration `0002` drops the legacy analytics tables after importing them.
2. **Pull and recreate with the same `/data` volume.** Migrations run automatically at API startup; on an existing install the baseline is applied without re-executing.
3. **Everyone is signed out.** The JWT payload changed and tokens are now 24 h. Users sign in again; API keys keep working.
4. **Update your API clients for pagination.** `GET /v1/assets` returns at most 200 assets per call — follow `pagination.nextCursor`. Pass `fields=full` if you relied on `description` / `metadata` / `customMetadata` / `publicSettings` being in the list response.
5. **Expect analytics numbers to change.** History is preserved but recomputed from real sessions; previous counts were roughly doubled and watch time was an estimate.
6. **Rename your environment variables**: `DASHBOARD_URL` → `APP_URL` (the old name still works), `STRIPE_PRO_PRICE_ID` → `STRIPE_PRICE_PRO`, `STRIPE_BUSINESS_PRICE_ID` → `STRIPE_PRICE_BUSINESS`.
7. **If you built the per-app images**, switch to the single root `Dockerfile` and set `HOVOD_ROLE=api` / `HOVOD_ROLE=worker`; drop the separate dashboard container, the API serves it.
8. **If you use Cloudflare R2** or a bucket with ACLs disabled, set `S3_PUBLIC_ACL=false` and grant public read on the `playback/` prefix at the bucket level.
9. **Per-rendition `download.mp4` files are no longer produced.** Existing assets keep theirs; new ones get a single `download.mp4` and the download endpoint falls back automatically.
10. Nothing to do about cloud mode: leave `HOVOD_CLOUD` unset and your install stays exactly as unlimited as it was.

## [0.2.0] - 2026-09-04

Reliability hotfix for self-hosters. Upgrade recommended for every install running the all-in-one image.

### Fixed

- **All-in-one image could not restart**: the embedded MariaDB root password was regenerated on every boot. Secrets (`JWT_SECRET`, MariaDB root password) are now generated once and persisted in `/data/.hovod-secrets`; installs whose password no longer matches are repaired automatically at boot.
- **Documented `docker run` quick start crashed** because `JWT_SECRET` was required but never generated.
- **Fresh installs created `jobs` without `current_step`** (an `ALTER TABLE` ran before the `CREATE TABLE`), leaving the first upload stuck in `queued` and the video page returning 500 until a restart.
- **`docker stop` hard-killed MariaDB, Redis and the worker**: the entrypoint no longer `exec`s the API, forwards SIGTERM to every process and exits when a core process dies so `--restart` policies can recover it.
- **Views were counted twice** (a server-side view on every playback metadata fetch plus the player's own). Only the player's `view_start` counts now.
- **Retention curve flat and "avg watched" absurd**: the `current_time` column was parsed by MySQL as the `CURRENT_TIME()` function.
- **10-bit / HDR / ProRes sources failed to transcode** (`FFmpeg exited with code 234`): output pixel format is now forced to `yuv420p`; streams are mapped explicitly so audio-less sources transcode.
- **FFmpeg thread limit was inert** (`-threads` was placed before `-i` and only configured the decoder).
- **AI subtitles never rendered in the player**: HLS output was uploaded without `Content-Type`; manifests, segments, VTT and images now carry correct MIME types and cache headers.
- **Embedded player never showed subtitles** even when they existed.
- **Blank embed in private browsing**: `localStorage` access is now guarded everywhere, plus a root error boundary.
- **Rate-limit (429) and body-too-large (413) responses surfaced as 500**.
- `/health/ready` returns 503 when the database is unreachable; the image now declares a `HEALTHCHECK`.
- `asset.metadata` was double-encoded when AI options were stored (reported by @leuwenn in #3).
- Poster extraction decoded the whole file (`-ss` was an output option).
- `renditions.file_size_bytes` widened to `BIGINT` (renditions over 2 GB failed the job).
- FFmpeg scratch files now live under the persistent volume (`/data/tmp`) instead of the container's overlay filesystem.

## [0.1.0] - 2026-02-13

### Added

- Initial release of Hovod
- REST API with Fastify for asset management (create, upload, import, process, delete)
- BullMQ worker for FFmpeg-based transcoding to adaptive HLS (360p/720p/1080p)
- React dashboard with upload, import, asset management, and video playback
- Embeddable HLS player with quality selector and thumbnail seek preview
- All-in-one Docker image with embedded MariaDB and Redis
- Docker Compose setup for local development
- S3-compatible storage support (AWS S3, Cloudflare R2, Backblaze B2, MinIO)
- Pre-signed URL direct uploads
- URL import from public video URLs
- Thumbnail sprite generation with WebVTT timeline
- Shared Drizzle ORM schemas via `@hovod/db` package
