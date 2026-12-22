# Configuration

Hovod reads environment variables. For local development, create `.env` with `node scripts/dev-env.mjs`. For an external deployment, use [the template](../.env.example) as a reference and supply your own URLs and secrets.

## Environment Variables

The [all-in-one image](deployment.md#all-in-one) provides MariaDB, Redis and a generated JWT secret unless overridden. Both split roles require explicit `DATABASE_URL` and `REDIS_URL`. Each API replica also needs the same `JWT_SECRET`.

### Application

| Variable | Default | Description |
|----------|---------|-------------|
| `NODE_ENV` | `development` (Docker: `production`) | `development`, `test`, or `production` |
| `PORT` | `3000` | API server port |
| `CORS_ORIGIN` | `*` | Allowed origins. `*` for all, or comma-separated list |
| `EMBED_FRAME_ANCESTORS` | `*` | CSP `frame-ancestors` for `/embed` and `/watch`. `*` lets any site iframe the player; set `EMBED_FRAME_ANCESTORS="'self' https://members.example.com"` in `.env` to restrict embedding to your own pages. The outer double quotes preserve the CSP keyword's single quotes |
| `PUBLIC_PAGES_INDEXABLE` | `false` | By default every response carries `X-Robots-Tag: noindex, nofollow` and `/robots.txt` disallows everything, so "unlisted" watch pages stay out of search engines. Set `true` to let search engines index `/watch/*` only; the dashboard and the API stay excluded. Embedding in iframes is unaffected either way |
| `APP_URL` | `http://localhost:3000` | Public base URL of the deployment — embed player URLs, invitation / password-reset links, Stripe return URLs. Falls back to `DASHBOARD_URL` (deprecated alias) when unset |
| `JWT_SECRET` | — | Signs access tokens, at least 32 characters (`openssl rand -hex 32`) |
| `API_KEY_SECRET` | `JWT_SECRET` | Pepper for API-key hashes, at least 32 characters; set it so `JWT_SECRET` can rotate without invalidating API keys |
| `REGISTRATION_ENABLED` | `true` | Set to `false` to close signups |
| `REGISTRATION_ALLOWED_DOMAINS` | — | Comma-separated email domains allowed to sign up |
| `WEBHOOK_URL` | — | Instance-wide [receiver](webhooks.md) for asset events (`asset.ready`, `asset.error`, `asset.deleted`). Must be a public https URL; each organization can add its own with `PATCH /v1/orgs/:orgId` |
| `HOVOD_ROLE` | `allinone` | Docker image only — `allinone`, `api` or `worker`. See [roles](deployment.md#hovod_role) |

### Database

| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_URL` | — | MySQL connection string. Format: `mysql://user:pass@host:port/database` |

### Redis

| Variable | Default | Description |
|----------|---------|-------------|
| `REDIS_URL` | `redis://redis:6379` | Redis connection string for BullMQ job queue |

### S3 Storage

[AWS S3](storage/aws-s3.md) · [Cloudflare R2](storage/cloudflare-r2.md) · [Backblaze B2](storage/backblaze-b2.md) · [MinIO](storage/minio.md) · [RustFS](storage/rustfs.md)

| Variable | Default | Description |
|----------|---------|-------------|
| `S3_ENDPOINT` | required | S3 API endpoint (e.g., `http://rustfs:9000`) |
| `S3_REGION` | required | S3 region |
| `S3_BUCKET` | required | Bucket name |
| `S3_ACCESS_KEY_ID` | required | S3 access key |
| `S3_SECRET_ACCESS_KEY` | required | S3 secret key |
| `S3_FORCE_PATH_STYLE` | `true` | Use path-style URLs. Set to `true` for RustFS or MinIO, `false` for AWS S3 |
| `S3_PUBLIC_ENDPOINT` | `S3_ENDPOINT` | Public-facing S3 endpoint (for signed upload URLs) |
| `S3_PUBLIC_BASE_URL` | required by API | Public base URL for playback manifests (e.g., `http://localhost:9000/hovod-vod`) |
| `S3_PUBLIC_ACL` | `true` | Worker sets `ACL: public-read` on every playback object. Set to `false` for Cloudflare R2 or S3 buckets with ACLs disabled (Object Ownership = bucket owner enforced) |

Allow anonymous reads only for `playback/*` and `settings/*`. Keep `sources/*` and `uploads/*` private. When object ACLs are disabled, use a bucket policy or a CDN that enforces these paths. `S3_PUBLIC_ACL` applies to the worker. The API still sends `public-read` for custom thumbnails, logos and edited tracks, so those writes can fail on storage that rejects ACLs.

At startup the API attempts to replace the bucket CORS rules. If this fails it logs a warning. For browser playback and uploads allow GET, HEAD and PUT, allow request headers including Range and Content-Type, and expose ETag for multipart uploads. See [the CORS configuration](../apps/api/src/bucket-cors.ts).

Grant Hovod read and write access to its objects. Asset deletion requires `s3:ListBucket` and `s3:DeleteObject`. To clean up unfinished uploads, grant `s3:ListBucketMultipartUploads` on the bucket and `s3:AbortMultipartUpload` on source objects. If multipart listing is denied or unsupported, deletion continues with a warning. Set a lifecycle rule to expire unfinished uploads.

#### Upload cleanup

The video pipeline uses three prefixes: `sources/{assetId}/` (uploaded sources, and multipart uploads in progress), `uploads/{assetId}/` (presigned uploads waiting for `upload-complete`) and `playback/{assetId}/` (HLS output). The bucket can be shared with other applications or another Hovod installation.

Every hour the worker removes what abandoned uploads left behind, in self-host and cloud mode alike. It only considers keys of the exact shape it writes, `uploads/{assetId}/{attempt}.mp4` and `sources/{assetId}/input.{attempt}.mp4`, whose asset is a row of this installation's database, and never anything younger than one hour:

- a staging object under `uploads/` is deleted once its asset has a source or a newer upload replaced it, or 6 hours after it was written while the asset still waits for it;
- an unfinished multipart upload under `sources/` is aborted on the same conditions, after 7 days for the one the asset still waits for.

The same job deletes the renditions that a [new processing run](encoding.md#reprocessing) replaced, 6 hours after it finished. It ignores other objects and multipart uploads. Uploaded sources and the current playback files are only deleted with their asset (`DELETE /v1/assets/:id`).

### Worker and shared resources

| Variable | Default | Description |
|----------|---------|-------------|
| `UPLOAD_DIR` | `/data/uploads` | Shared upload volume — the API writes direct uploads here and the Worker reads them (must be the same volume) |
| `WORK_DIR` | `/data/tmp` in Docker, otherwise OS temp dir | Scratch directory for transcoding job files (`hovod-*` directories). See [space requirements and boot cleanup](scaling.md#scratch-space) |
| `WORKER_CONCURRENCY` | auto | Concurrent transcode jobs (auto-detected from the CPU/RAM budget — cgroup v2 limits are honoured inside containers) |
| `FFMPEG_THREADS` | auto | Threads per transcode job. When unset, a job also uses the cores the other slots leave free. See [scaling](scaling.md#how-auto-detection-works) |
| `DB_POOL_SIZE` | auto | MySQL connection pool size |
| `ANALYTICS_RETENTION_DAYS` | `400` | API setting. The worker purges older playback sessions in the daily cleanup job |

### Video encoding

Read by the worker, except `ENCODING_OVERRIDES`. All are optional; the [encoding guide](encoding.md) explains the choices.

| Variable | Default | Description |
|----------|---------|-------------|
| `VIDEO_CODECS` | `h264,av1` | Codecs to publish: `h264`, `av1`, `hevc`, comma-separated. H.264 is always included |
| `VIDEO_ENCODER` | `auto` | `auto`, `software`, `nvenc` or `vaapi`. `auto` uses a [graphics card](encoding.md#cpu-or-graphics-card) when one works, the CPU otherwise |
| `VIDEO_QUALITY` | `balanced` | `fast`, `balanced` or `high` |
| `VIDEO_MAX_RESOLUTION` | — | Highest quality to produce: `360p`, `480p`, `720p`, `1080p`, `1440p`, `2160p` or `4320p` |
| `ENCODING_OVERRIDES` | `true`, `false` in cloud mode | API setting. Lets clients choose the codecs, encoder, quality and highest resolution of one video when [processing](api-reference.md#post-v1assetsidprocess) it |

HDR sources (PQ / HLG) are tone-mapped to SDR BT.709 when the runtime FFmpeg can do it (the Docker image does); otherwise the worker says so at boot and falls back to a plain 8-bit conversion.

### Email (optional in self-host)

| Variable | Default | Description |
|----------|---------|-------------|
| `RESEND_API_KEY` | — | [Resend](https://resend.com) API key. When set, invitations and password-reset links are emailed |
| `EMAIL_FROM` | — | Sender, e.g. `Hovod <no-reply@example.com>`. Required together with `RESEND_API_KEY` |

Without email, invitations are link-only (the invite URL is returned to the inviter) and password resets are issued by the operator:

```bash
node apps/api/dist/cli.js reset-password user@example.com     # prints a one-time link (1 hour)
docker exec hovod hovod-cli reset-password user@example.com     # all-in-one image
```

### AI processing (optional)

Read by the worker (and mirrored on the API so `GET /v1/config` can advertise the feature). Omit them and the AI panels simply do not appear.

| Variable | Default | Description |
|----------|---------|-------------|
| `WHISPER_API_URL` | — | Whisper-compatible transcription endpoint (OpenAI, Groq, a local `faster-whisper-server`, …) |
| `WHISPER_API_KEY` | — | API key for that endpoint |
| `WHISPER_MODEL` | `whisper-1` | Model name, e.g. `Systran/faster-distil-whisper-large-v3` for a local server |
| `LLM_PROVIDER` | — | Chapter generation: `openai`, `anthropic`, `groq` or `custom` |
| `LLM_API_KEY` | — | API key for the LLM |
| `LLM_MODEL` | required for chapters | e.g. `gpt-4o-mini`, `openai/gpt-oss-120b` (Groq), `llama3.1` (Ollama). Groq retires models on a schedule — a decommissioned id answers 404 and chapters stop; see [Groq deprecations](https://console.groq.com/docs/deprecations) |
| `LLM_API_URL` | provider default | Custom base URL (`custom` provider, or a local OpenAI-compatible server) |
| `AI_ENABLED` | worker `true`, API `false` | Set `false` to disable AI even when the keys are present |

Set `AI_ENABLED=true`, `WHISPER_API_URL` and `WHISPER_API_KEY` on both services. Chapters also need `LLM_PROVIDER` and `LLM_API_KEY` on both, plus `LLM_MODEL` on the worker. Audio is split into 10-minute chunks and merged with offset timestamps, so long recordings are not limited by the provider's 25 MB request ceiling. A fully local stack is described in the [local setup guide](ai.md#local-setup).

### Cloud mode (optional — paid plans)

Leave `HOVOD_CLOUD` unset for a self-hosted install: there are no plans, no limits and Stripe is never contacted. Setting it turns the deployment into a paid-only service — see [docs/cloud.md](cloud.md) for the full operator guide.

| Variable | Description |
|----------|-------------|
| `HOVOD_CLOUD` | `true` enables cloud mode. The API requires the four Stripe keys and prices below, plus `RESEND_API_KEY` and `EMAIL_FROM`. The image also requires `APP_URL` for the API |
| `STRIPE_SECRET_KEY` | Stripe secret key (`sk_live_…` / `sk_test_…`) |
| `STRIPE_WEBHOOK_SECRET` | Signing secret of the webhook endpoint pointing at `POST /v1/billing/webhook` |
| `STRIPE_PRICE_PRO` | Price id of the Pro plan (recurring) |
| `STRIPE_PRICE_BUSINESS` | Price id of the Business plan (recurring) |
| `STRIPE_PORTAL_CONFIGURATION_ID` | Optional Stripe customer portal configuration id |
| `STRIPE_TRIAL_DAYS` | *Optional*, default `14`. Free-trial days offered at Checkout (card required, reduced quotas while trialing, one trial per organization and per owner). `0` disables the trial; values outside 0–730 abort the boot |

The worker reads `HOVOD_CLOUD` as well: it enforces the monthly encoding / AI quotas of the plan and writes usage counters.

### AI assistants (MCP)

AI assistants (hosted chat assistants, code editors, CLIs) connect to `APP_URL` followed by `/mcp`, and sign in through Hovod's OAuth server ([API reference](api-reference.md#ai-assistants-oauth)), whose issuer and resource also come from `APP_URL`. `APP_URL` must therefore be the public address of the deployment, at the root of its host. Read by the API only.

| Variable | Default | Description |
|----------|---------|-------------|
| `MCP_ENABLED` | `true` | Serve the MCP endpoint `/mcp` and the OAuth server assistants sign in with. `false` turns both off together: `/mcp`, `/oauth/*` (consent page included) and the `/.well-known/oauth-*` discovery documents answer a JSON 404 to every method without CORS headers, `/v1/oauth/*` answers a JSON 404 like any unknown `/v1` route, `GET /v1/config` reports `mcp.enabled: false`, and the dashboard's AI assistants page says the feature is unavailable. Connections stop working while it is off; the nightly cleanup of expired OAuth tokens, codes and confirmations keeps running |
| `MCP_ALLOWED_ORIGINS` | *(empty)* | Browser origins allowed to call `/mcp` besides `APP_URL`'s own origin, comma-separated (for example a browser-based MCP client). `*` turns the Origin check off. Clients that send no `Origin` header (hosted assistants, code editors, CLIs) are not affected |
| `MCP_OAUTH_DCR` | `true` | Allow dynamic client registration (`POST /oauth/register`), which Grok Build, Gemini CLI, Devin and Le Chat need. Registrations are rate-limited, shown as unverified on the consent screen and purged after 24 h without a connection. With `false`, clients that publish a metadata document (Claude, ChatGPT, VS Code, Codex) keep working |

### Dashboard (Build-time)

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_API_BASE_URL` | same origin (dev template: `http://localhost:3000`) | API base URL injected at build time |

### Docker image

| Variable | Default | Description |
|----------|---------|-------------|
| `MARIADB_ROOT_PASSWORD` | generated | Root password of the embedded MariaDB (env wins over the persisted one; the data directory is repaired to match) |
| `REDIS_MAXMEMORY` | `256mb` | `maxmemory` of the embedded Redis (`noeviction` policy) |
| `HOVOD_BACKUP_DIR` | `/data/backups` | Destination for [database dumps](backups.md) |
| `HOVOD_BACKUP_KEEP` | `7` | Backups kept by `hovod-backup` (`0` = keep all) |

### s6-overlay tuning (advanced)

| Variable | Default | Description |
|----------|---------|-------------|
| `S6_CMD_WAIT_FOR_SERVICES_MAXTIME` | `300000` | Max time (ms) to wait for MariaDB/Redis readiness at boot (InnoDB recovery on a large DB) |
| `S6_KILL_GRACETIME` | `5000` | Grace (ms) between SIGTERM and SIGKILL for leftover processes at shutdown |
| `S6_VERBOSITY` | `2` | s6 log verbosity (`1` hides the `s6-rc: info:` lines) |

## Secrets file

In `allinone` mode the container needs two secrets it can generate itself: `JWT_SECRET` and, when using the embedded database, the MariaDB root password. They are stored in **`/data/.hovod-secrets`** (`root:root`, mode `600`):

```
JWT_SECRET=...
MARIADB_ROOT_PASSWORD=...
```

Precedence at boot: **environment variable → secrets file → generated**. Only generated values are persisted. Set `JWT_SECRET` explicitly if you want to control it; rotating it invalidates sessions and any API keys that rely on it as their pepper.

The API and worker never read that file: the boot hook (root) loads it and hands the values to the processes through s6's container environment, so the `hovod` user only ever sees them in its own environment.

Keep the file with the volume — losing it means losing the MariaDB root password. If it does get lost, the container generates a new password and **repairs the data directory to match** at the next boot (that is also how installs created by 0.1.0, which regenerated the password on every boot, are fixed).

## Example Configurations

### Docker Compose (development)

Run `node scripts/dev-env.mjs` once before `docker compose up -d --build`. The generated file points host processes at loopback. Compose uses internal service names for MySQL, Redis and RustFS, and publishes only on loopback. See [local setup and port overrides](deployment.md#docker-compose-development-only).

## Validation

The API validates all environment variables at startup using Zod. If any required variable is missing or invalid, the server will fail to start with a descriptive error message.

The Worker validates its environment the same way (Zod schema in `apps/worker/src/env.ts`).

Cloud variables are validated **as a group**: with `HOVOD_CLOUD=true`, missing any of `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_BUSINESS`, `RESEND_API_KEY` or `EMAIL_FROM` aborts the boot rather than failing at the first signup. Setting `RESEND_API_KEY` without `EMAIL_FROM` is refused in either mode.

`node scripts/check-env-docs.mjs` cross-checks both schemas against the docs tree, `DOCKER.md`, the README and `.env.example`, and fails when a variable is documented nowhere.
