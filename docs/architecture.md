# Architecture

Hovod is a monorepo with four packages that work together to provide a complete video-on-demand pipeline.

## System Overview

In [development Compose](deployment.md#docker-compose-development-only), open `http://localhost:3002` for the dashboard and API. Port 3000 is internal. When running the apps on the host with hot reload, Vite serves the dashboard on port 3001 and the API listens on port 3000.

```
Browser ─┬─ Dashboard SPA ─┐
         └─ /embed bundle ─┤
                           ▼
                 API (Fastify :3000) ─────────────────── Redis (BullMQ)
                           ├──── MySQL (state) ───────────────┤
                           │                                  ▼
                           │                        Worker (FFmpeg + AI)
                           ▼                                  │
                    S3 / CDN  ◄──────────── HLS output ───────┘
```

Video playback is served **directly from S3** (or your CDN in front of it). The API serves the dashboard and handles metadata and coordination.

## Tech stack

| Technology | Purpose |
|------------|---------|
| **TypeScript** | Every package, strict mode |
| **Fastify** | REST API with Zod validation, Helmet, rate limiting |
| **FFmpeg** | Transcoding to HLS in H.264 (x264), AV1 (SVT-AV1) and HEVC (x265), or on a graphics card |
| **BullMQ + Redis** | Job queue with retries, backoff and stalled-job recovery |
| **MySQL / MariaDB + Drizzle ORM** | State, with versioned SQL migrations |
| **React + Vite + Tailwind CSS v4** | Dashboard SPA, TanStack Query data layer |
| **hls.js** | Embeddable adaptive player (standalone bundle) |
| **S3-compatible storage** | Sources, HLS output and delivery |

### Project structure

```
hovod/
├── apps/
│   ├── api/                  # Fastify REST API (also serves the built dashboard)
│   ├── worker/               # FFmpeg transcode + AI worker
│   └── dashboard/            # React SPA + standalone /embed bundle
├── packages/
│   └── db/                   # Drizzle schemas, constants, migrations + runner
│       └── migrations/       # 0001_baseline.sql, 0002_…, applied at boot
├── docker/                   # s6-overlay service definitions and boot hook
├── scripts/                  # hovod-backup / hovod-restore / doc checks
├── docs/                     # API reference, configuration, deployment, cloud
├── Dockerfile                # The single image (HOVOD_ROLE=allinone|api|worker)
├── docker-compose.yml        # Development stack
└── docker-compose.prod.yml   # Split deployment example
```

## Packages

### `apps/api` — REST API

**Stack:** Fastify + TypeScript

The API server is the central entry point. It handles all asset management, generates signed upload URLs, enqueues transcode jobs, and serves playback information.

- Registers routes from `src/routes/`, `src/mcp/` and `src/oauth/` in `src/index.ts`
- Applies pending SQL migrations from `packages/db/migrations` on startup (see [Database Migrations](#database-migrations))
- Environment variables validated with Zod at startup
- Enqueues transcode jobs to BullMQ via Redis

### `apps/worker` — Transcode Worker

**Stack:** BullMQ + FFmpeg + TypeScript

The worker consumes jobs from the Redis queue and processes videos using FFmpeg.

- Reads direct uploads from `UPLOAD_DIR` or downloads the source from S3 or an external URL
- Encodes every quality in H.264 and AV1 by default, on the CPU or a graphics card (see [transcoding pipeline](#transcoding-pipeline))
- Generates 6-second HLS segments, the master playlist, the poster and the scrubber preview
- Uploads output to S3 under `playback/{assetId}/`
- Updates asset and job status in MySQL

### `apps/dashboard` — Web Dashboard

**Stack:** React + Vite + Tailwind CSS

A single-page application for managing assets and previewing playback.

- Upload videos via signed URLs with progress tracking
- Import videos from external URLs
- Monitor transcoding status
- Embeddable HLS player at `/embed/:playbackId` using hls.js

### `packages/db` — Shared Database Layer

**Stack:** Drizzle ORM + mysql2

Shared database schemas and connection factory used by both the API and the worker.

- Exports `createDb()` connection factory
- Defines the Drizzle table schemas (`assets`, `renditions`, `jobs`, analytics, AI, auth, settings, comments, reactions)
- Ships the SQL migrations in `migrations/` and the `runMigrations()` runner
- Column names use `snake_case` in MySQL, `camelCase` in TypeScript

## Database Migrations

The schema is managed by plain SQL files, applied by the API at boot — no
`drizzle-kit`, no external CLI.

```
packages/db/
├── migrations/
│   ├── 0001_baseline.sql        ← full schema as of v0.2.0
│   └── 0002_<name>.sql          ← every later change, one file each
└── src/migrations.ts            ← runMigrations(), legacyRepair(), MIGRATIONS_DIR
```

**File format.** `NNNN_snake_case_name.sql` — a 4-digit zero-padded sequence
number, applied in lexical order. Statements inside a file are separated by a
line containing exactly `-- >statement-breakpoint` (one statement per chunk,
`--` line comments are allowed). File names are validated at boot: a malformed
name or a duplicate sequence number aborts the start.

**Bookkeeping.** Applied files are recorded in `schema_migrations`
(`name VARCHAR(255) PRIMARY KEY, applied_at TIMESTAMP`). A file is applied only
if its name is not in that table.

**Boot sequence** (`apps/api/src/index.ts` → `apps/api/src/db.ts` → `@hovod/db`):

1. `SELECT GET_LOCK('hovod_migrations', 120)` on a dedicated pool connection —
   several API replicas can start at once, only one runs the migrations, the
   others wait for the lock and then find nothing to do.
2. Create `schema_migrations` if missing.
3. Apply every pending file, statement by statement. The first failing
   statement throws a `MigrationError` carrying the file name, the statement
   index and the MySQL error; the API logs it and exits with code 1. The failed
   file is **not** recorded, so the next boot retries it — MySQL DDL is not
   transactional, so write migrations so that a partial re-run is harmless.
4. Release the lock.
5. `bootstrapDefaultOrg()` (an explicit data step in `apps/api/src/db.ts`)
   creates the default organization / admin user for upgraded self-hosted
   installs and applies `NOT NULL` to `assets.org_id`. The account starts with
   password login disabled. Migration 0007 also disables the old bootstrap
   password and revokes existing sessions. Run `hovod-cli reset-password admin@localhost`,
   open the one-time link and set a password to sign in as `admin@localhost`.

**Upgrading from a pre-migration install.** Before v1 the API ran
`CREATE TABLE IF NOT EXISTS` plus a list of `ALTER TABLE`s whose errors were
swallowed on every boot. When the runner finds an `assets` table but no
`schema_migrations`, it runs `legacyRepair()` once: it creates any baseline
table that is missing, adds the columns older versions lacked (checked through
`INFORMATION_SCHEMA`, never blind), widens `assets.description` to `TEXT` and
`renditions.file_size_bytes` to `BIGINT`, then records `0001_baseline.sql` as
applied **without executing it**. Migrations `0002+` then run normally. Fresh
databases simply execute the baseline.

**Runtime paths.** `MIGRATIONS_DIR` is resolved from `import.meta.url` of the
`@hovod/db` module, so it works both with `tsx` from `src/` and from `dist/`.
Docker images copy `packages/db/migrations` next to `packages/db/dist`.

**Tests.** `npm test -w @hovod/db` runs `packages/db/scripts/test-migrations.mjs`:
static checks (naming, ordering, parsing, baseline ↔ `schema.ts` coverage) and,
when Docker is available, a throwaway `mysql:8.4` container exercising fresh
install, second no-op boot, legacy repair, failing migration and concurrent boots.

## Database Schema

### `assets`

| Column | Type | Description |
|--------|------|-------------|
| `id` | `VARCHAR(36)` | Primary key, nanoid(12) |
| `org_id` | `VARCHAR(36)` | Owning organization |
| `status` | `VARCHAR(32)` | Lifecycle state |
| `source_type` | `VARCHAR(32)` | `upload` or `url` |
| `source_key` | `VARCHAR(512)` | S3 path for uploads |
| `source_url` | `VARCHAR(2048)` | URL for imports |
| `title` | `VARCHAR(255)` | Display name |
| `playback_id` | `VARCHAR(64)` | Unique playback ID, nanoid(16) |
| `metadata` | `JSON` | Probe metadata |
| `description` | `TEXT` | Rich-text description |
| `public_settings` | `JSON` | Public page configuration |
| `custom_thumbnail_key` | `VARCHAR(512)` | S3 key of a user-provided poster |
| `custom_metadata` | `JSON` | User-defined key/value pairs |
| `duration_sec` | `INT` | Duration in seconds |
| `error_message` | `VARCHAR(1024)` | Error details |
| `storage_bytes` | `BIGINT` | Bytes this asset occupies (source + renditions + thumbnails + AI outputs), written by the worker; summed per organization for the cloud storage quota |
| `created_at` | `TIMESTAMP` | Creation timestamp |
| `updated_at` | `TIMESTAMP` | Last update timestamp |

### `renditions`

| Column | Type | Description |
|--------|------|-------------|
| `id` | `VARCHAR(36)` | Primary key, UUID |
| `asset_id` | `VARCHAR(36)` | Foreign key to assets |
| `quality` | `VARCHAR(32)` | Rung in the [ladder](encoding.md#quality), `360p` to `4320p`. One row per quality and codec |
| `width` | `INT` | Resolution width |
| `height` | `INT` | Resolution height |
| `bitrate_kbps` | `INT` | Highest video bitrate allowed to the encoder |
| `file_size_bytes` | `BIGINT` | Size of the rendition on S3 |
| `codec` | `VARCHAR(32)` | `h264`, `av1` or `hevc` |
| `encoder` | `VARCHAR(32)` | FFmpeg encoder that produced it (`libx264`, `av1_nvenc`…). `NULL` before 2.2 |
| `playlist_path` | `VARCHAR(1024)` | S3 path to HLS playlist |
| `created_at` | `TIMESTAMP` | Creation timestamp |

### `jobs`

| Column | Type | Description |
|--------|------|-------------|
| `id` | `VARCHAR(36)` | Primary key, nanoid(12) |
| `asset_id` | `VARCHAR(36)` | Foreign key to assets |
| `type` | `VARCHAR(32)` | Job type (`transcode`) |
| `status` | `VARCHAR(32)` | `queued`, `processing`, `completed`, `failed` |
| `current_step` | `VARCHAR(64)` | Processing step (`PROCESSING_STEP`): `downloading`, `probing`, `transcoding`, `thumbnails`, `uploading` |
| `progress` | `TINYINT` | Percentage of the running job, `NULL` when it is not running |
| `attempts` | `INT` | Retry count |
| `error_message` | `VARCHAR(1024)` | Error details |
| `created_at` | `TIMESTAMP` | Creation timestamp |
| `updated_at` | `TIMESTAMP` | Last update timestamp |

The remaining tables (`playback_sessions`, `ai_jobs`, `users`, `organizations`,
`org_members`, `api_keys`, `settings`, `comments`, `reactions`) are documented by
their DDL in `packages/db/migrations/` and their Drizzle definitions in
`packages/db/src/schema.ts`.

`playback_sessions` (migration `0002`) holds one row per playback session and is the
only analytics table: the player's event batches are folded into it with a single
`INSERT … ON DUPLICATE KEY UPDATE` per session, and every analytics number is an
aggregation over it for the requested period (see [Analytics](analytics.md)). The migration imports the history of the former `analytics_events`
table and drops the v0.x event / rollup tables. Timestamps are written in UTC — the
mysql2 pool is pinned to `timezone: 'Z'` and each connection runs
`SET time_zone = '+00:00'`. The worker purges sessions older than
`ANALYTICS_RETENTION_DAYS` (default 400) once a day.

## Transcoding Pipeline

The code lives in `apps/worker/src/encoding/`. The [encoding guide](encoding.md) covers the ladder, the codecs and the settings; this is how a job runs:

1. **Probe.** `ffmpeg.ts` reads the dimensions, exact frame rate, color, rotation and interlacing of the source.
2. **Plan.** `ladder.ts` picks the qualities, and `encoders.ts` an encoder for each one in each codec. At boot the worker tests every encoder with a short clip, so only those that work on this machine are used. `plan.ts` groups the outputs into FFmpeg runs that fit in the job's [memory budget](scaling.md#how-auto-detection-works).
3. **Encode.** `filters.ts` builds one filter graph per run: the source is decoded, converted and scaled once, then shared by all of its outputs and by the scrubber preview. A run that fails on a graphics card starts again on the CPU, then one output at a time. If AV1 or HEVC still fails, the video is published without it.
4. **Measure.** `playlist.ts` reads the files back. The master playlist states the real `BANDWIDTH`, `AVERAGE-BANDWIDTH`, `RESOLUTION`, `FRAME-RATE` and `CODECS`, with H.264 first.
5. **Publish.** The renditions are uploaded, then the master playlist last. The best H.264 rendition is also repackaged as `download.mp4`.

- **Segments:** 6 seconds, fragmented MP4 (CMAF). Every quality has its keyframes at the same instants, so the player can switch at any segment.
- **Rate control:** constant quality with a ceiling per quality and codec.
- **Progress:** the worker writes the real percentage to `jobs.progress`. An FFmpeg run is stopped when it has not advanced for 10 minutes.
- **Reprocessing:** each run writes its renditions in new directories, because segments are cached for a year. The hourly maintenance job deletes the replaced ones 6 hours after the new run finished.

## S3 Storage Layout

```
hovod-vod/
├── settings/                     ← organization branding
├── uploads/
│   └── {assetId}/
│       └── {attempt}.mp4          ← presigned single PUT, staged until upload-complete
├── sources/
│   └── {assetId}/
│       └── input.{attempt}.mp4    ← confirmed or multipart source (input.mp4 for legacy uploads); a direct upload is archived here from UPLOAD_DIR/{assetId}/ once the asset is ready, then the local directory is removed
└── playback/
    └── {assetId}/
        ├── master.m3u8            ← HLS master playlist
        ├── download.mp4          ← best H.264 rendition in one file
        ├── thumbnail.jpg
        ├── 1080p-h264-{run}/      ← one directory per quality and codec
        │   ├── index.m3u8
        │   ├── init.mp4
        │   └── segment_00000.m4s ...
        └── 1080p-av1-{run}/
            └── ...
```

`{run}` is a random id shared by all the renditions of one processing run. Videos processed before 2.2 use `1080p/segment_000.ts`.

- **`sources/`** and **`uploads/`** — Private. See [upload cleanup](configuration.md#upload-cleanup).
- **`playback/`** — Public read. Anonymous download is enabled for HLS delivery.

## ID Conventions

| Entity | Generator | Length |
|--------|-----------|--------|
| Asset ID | `nanoid(12)` | 12 characters |
| Playback ID | `nanoid(16)` | 16 characters |
| Job ID | `nanoid(12)` | 12 characters |
| Rendition ID | `crypto.randomUUID()` | UUID v4 |

## Inside the image

The image is built from the `Dockerfile` at the repository root and contains:

| Component | Details |
|-----------|---------|
| Node.js 22 | API, worker (production dependencies only, no npm at runtime) |
| Dashboard | Pre-built SPA served by the API on the same port (`@fastify/static`) |
| FFmpeg 8 | [jellyfin-ffmpeg](https://github.com/jellyfin/jellyfin-ffmpeg) package, checksum-verified: x264, x265, SVT-AV1, NVENC and VAAPI |
| MariaDB 10.11 | Embedded database, used unless `DATABASE_URL` is set |
| Redis 7 | Embedded queue, used unless `REDIS_URL` is set |
| [s6-overlay](https://github.com/just-containers/s6-overlay) v3 | Process supervisor (PID 1) |
| `hovod-backup` / `hovod-restore` | Backup tooling for the embedded database |

### Process supervision

s6-overlay runs as PID 1 and supervises every process:

- **Boot order**: `mariadb-init` prepares the database before `mariadb` starts. The API and worker wait for the embedded services to be ready (a real database login and a Redis `PING`).
- **Crash recovery**: if the API, the worker, MariaDB or Redis dies, s6 restarts it automatically.
- **Ordered shutdown** on `SIGTERM` (`docker stop`): API and worker first (they get up to 30 s to finish in-flight requests/jobs), then Redis and MariaDB (`Normal shutdown`, InnoDB flushed).
- **Privileges**: the API and worker run as the unprivileged `hovod` user, MariaDB as `mysql`, Redis as `redis`. The supervisor and boot hook run as root.
- **Fail fast**: a boot hook error (missing required variables, invalid `HOVOD_ROLE`) stops the container immediately with a clear message and exit code 78, before anything is started.

Useful commands:

```bash
docker exec hovod s6-svstat /run/service/api      # up (pid 274) 3600 seconds
docker exec hovod s6-svstat /run/service/worker
docker exec hovod s6-rc -d change worker           # stop the worker (e.g. maintenance)
docker exec hovod s6-rc -u change worker           # start it again
docker exec hovod s6-svc -r /run/service/api       # restart the API only
```
