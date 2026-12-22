# Deployment modes

Hovod ships as a single Docker image, `synapsr/hovod` (`ghcr.io/synapsr/hovod`), that covers every deployment size.

## Choose a mode

| Mode | When | Command |
|------|------|---------|
| [All-in-one](#all-in-one) | Getting started, VPS, small teams | `docker run … synapsr/hovod` |
| [All-in-one + external DB/Redis](#all-in-one--external-database--redis) | Single server with managed MySQL/Redis | same, plus `DATABASE_URL` / `REDIS_URL` |
| [Split with `HOVOD_ROLE`](#split-deployment-hovod_role) | Horizontal scaling, several workers, Kubernetes | `HOVOD_ROLE=api` / `HOVOD_ROLE=worker` |
| [Docker Compose](#docker-compose-development-only) | **Development only** | `docker compose up -d --build` |

You always need [S3-compatible storage](configuration.md#s3-storage). Videos and HLS output live there and are streamed directly from it.

### `HOVOD_ROLE`

| `HOVOD_ROLE` | Starts | Embedded MariaDB/Redis | Requires |
|--------------|--------|------------------------|----------|
| `allinone` (default) | API + dashboard + worker | Yes, unless `DATABASE_URL` / `REDIS_URL` are set | S3 variables |
| `api` | API + dashboard | Never | S3 variables, `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET` |
| `worker` | Worker | Never | S3 variables, `DATABASE_URL`, `REDIS_URL` |

## All-in-one

**Best for**: getting started, small teams, personal use, a single VPS.

Everything runs in one container. MariaDB and Redis are embedded and managed automatically; secrets are generated on first boot and persisted in the volume. You only provide S3 credentials.

```
┌──────────────────────────────────────────────────────┐
│                  Hovod Container                     │
│                  (port 3000)                         │
│                                                      │
│  ┌────────────────────────────────────────────────┐  │
│  │  s6-overlay (PID 1, supervision)               │  │
│  │                                                │  │
│  │  ┌──────────┐  ┌──────────┐  ┌─────────────┐  │  │
│  │  │ MariaDB  │  │  Redis   │  │   Worker    │  │  │
│  │  │ (mysql)  │  │ (redis)  │  │  (hovod)    │  │  │
│  │  └──────────┘  └──────────┘  └─────────────┘  │  │
│  │                                                │  │
│  │  ┌──────────────────────────────────────────┐  │  │
│  │  │  API + Dashboard (hovod)                 │  │  │
│  │  └──────────────────────────────────────────┘  │  │
│  └────────────────────────────────────────────────┘  │
│                                                      │
│  /data (volume)                                      │
│  ├── mysql/           MariaDB data files             │
│  ├── redis/           Redis snapshot                 │
│  ├── .hovod-secrets   generated secrets              │
│  ├── backups/         hovod-backup output            │
│  ├── tmp/             FFmpeg scratch space           │
│  └── uploads/         direct-upload buffer           │
└──────────────────────────────────────────────────────┘
           │
           ▼
    S3 Storage (external)
```

```bash
docker run -d \
  --name hovod \
  --restart unless-stopped \
  --stop-timeout 60 \
  -p 3000:3000 \
  -v hovod-data:/data \
  -e S3_ENDPOINT=https://s3.amazonaws.com \
  -e S3_REGION=us-east-1 \
  -e S3_BUCKET=my-bucket \
  -e S3_ACCESS_KEY_ID=AKIA... \
  -e S3_SECRET_ACCESS_KEY=... \
  -e S3_PUBLIC_BASE_URL=https://my-bucket.s3.amazonaws.com \
  -e S3_FORCE_PATH_STYLE=false \
  -e S3_PUBLIC_ACL=false \
  synapsr/hovod
```

Open `http://localhost:3000` — dashboard and API on the same port.

**What happens on first boot**:
1. The boot hook generates `JWT_SECRET` and a MariaDB root password and stores them in `/data/.hovod-secrets`
2. MariaDB's data directory is initialised, the root password is set, the `hovod` database is created
3. Redis starts with persistence (`save 60 1`, `maxmemory 256mb`, `noeviction`)
4. The API runs the database migrations and starts serving on port 3000; the worker connects to the queue

On subsequent boots the stored secrets are reused, so restarts, upgrades and `docker run --rm` recreations keep working as long as the `/data` volume is kept.

| Aspect | Detail |
|--------|--------|
| Image | `synapsr/hovod` |
| Port | 3000 (API + dashboard), override with `PORT` |
| Volume | `/data` — **mount it**, it holds the database |
| MySQL | Embedded MariaDB, `127.0.0.1` only |
| Redis | Embedded, `127.0.0.1` only, persisted |
| Worker | One process, hardware-adaptive concurrency |

See [process supervision](architecture.md#process-supervision), [backups](backups.md) and [upgrading](upgrading.md).

## All-in-one + external database / Redis

**Best for**: production on a single server with managed MySQL/MariaDB and/or managed Redis.

Same image and role as Mode 1. Setting `DATABASE_URL` and/or `REDIS_URL` **disables** the corresponding embedded service — mix and match as you like.

```
┌──────────────────────────────────────┐
│          Hovod Container             │
│          (port 3000)                 │
│                                      │
│  ┌────────────────────────────────┐  │
│  │  API + Dashboard              │  │
│  │  Worker (FFmpeg)              │  │
│  └────────────────────────────────┘  │
│                                      │
│  (no embedded DB or Redis)           │
└──────────┬───────────────────────────┘
           │
     ┌─────┼──────────────┐
     ▼     ▼              ▼
  MySQL  Redis       S3 Storage
```

```bash
docker run -d \
  --name hovod \
  --restart unless-stopped \
  --stop-timeout 60 \
  -p 3000:3000 \
  -v hovod-data:/data \
  -e DATABASE_URL=mysql://user:pass@db-host:3306/hovod \
  -e REDIS_URL=redis://redis-host:6379 \
  -e S3_ENDPOINT=https://s3.amazonaws.com \
  -e S3_REGION=us-east-1 \
  -e S3_BUCKET=my-bucket \
  -e S3_ACCESS_KEY_ID=AKIA... \
  -e S3_SECRET_ACCESS_KEY=... \
  -e S3_PUBLIC_BASE_URL=https://my-bucket.s3.amazonaws.com \
  -e S3_FORCE_PATH_STYLE=false \
  -e S3_PUBLIC_ACL=false \
  synapsr/hovod
```

For external MySQL with embedded Redis, omit `REDIS_URL`.

The `/data` volume is still recommended: it keeps the generated `JWT_SECRET` (so sessions survive a recreate), the FFmpeg scratch space and the upload buffer. With an external database, `hovod-backup` is not available — use your provider's backup tooling.

## Split deployment (`HOVOD_ROLE`)

**Best for**: high volume, horizontal scaling, several transcoding workers, Kubernetes.

The **same image** runs as dedicated API or worker containers; MySQL/MariaDB, Redis and S3 are external. Every container needs the same `DATABASE_URL`, `REDIS_URL`, S3 variables, and every API replica the same `JWT_SECRET`.

```
                         Load balancer / reverse proxy
                                    │
                    ┌───────────────┴───────────────┐
                    ▼                               ▼
             ┌─────────────┐                 ┌─────────────┐
             │ HOVOD_ROLE  │                 │ HOVOD_ROLE  │
             │   = api     │                 │   = api     │   (dashboard included)
             └──────┬──────┘                 └──────┬──────┘
                    └───────────────┬───────────────┘
                                    │
                       ┌────────────▼────────────┐
                       │    Redis (managed)      │
                       │  BullMQ job queue       │
                       └────────────┬────────────┘
                                    │
                   ┌────────────────┼────────────────┐
            ┌──────▼──────┐  ┌──────▼──────┐  ┌──────▼──────┐
            │ HOVOD_ROLE  │  │ HOVOD_ROLE  │  │ HOVOD_ROLE  │
            │  = worker   │  │  = worker   │  │  = worker   │
            └──────┬──────┘  └──────┬──────┘  └──────┬──────┘
                   └────────────────┼────────────────┘
                    ┌───────────────┴───────────────┐
                    ▼                               ▼
             ┌─────────────┐                 ┌─────────────┐
             │   MySQL     │                 │  S3 / CDN   │
             │ (managed)   │                 │             │
             └─────────────┘                 └─────────────┘
```

Create a private `.env` from [the template](../.env.example). Replace the local database, Redis, storage and application URLs, including `S3_PUBLIC_ENDPOINT` (or omit it to use `S3_ENDPOINT`). Set your credentials and generate `JWT_SECRET` once with `openssl rand -hex 32`. Reuse it across replicas and restarts.

```bash
docker run -d --name hovod-api-1 --restart unless-stopped --stop-timeout 60 -p 3000:3000 \
  --env-file .env -e HOVOD_ROLE=api -v hovod-uploads:/data/uploads synapsr/hovod
docker run -d --name hovod-worker-1 --restart unless-stopped --stop-timeout 120 \
  --env-file .env -e HOVOD_ROLE=worker -v hovod-uploads:/data/uploads synapsr/hovod
```

`api` and `worker` roles **never** start MariaDB or Redis. If `DATABASE_URL` or `REDIS_URL` (or `JWT_SECRET` for the API) is missing, the container exits immediately with a message listing the missing variables.

A ready-made Compose file for this layout — 2 API replicas, 1 worker, external services, API host ports 127.0.0.1:3000–3001 — is provided as [`docker-compose.prod.yml`](../docker-compose.prod.yml):

```bash
docker compose -f docker-compose.prod.yml up -d
```

> **Direct uploads** (`PUT /v1/assets/:id/upload`) write to `UPLOAD_DIR` (`/data/uploads`) on the API and are read by the worker. In a split deployment that directory must be a volume shared by every API replica and every worker (NFS, EFS, ...), or use pre-signed S3 uploads (`POST /v1/assets/:id/upload-url`), which bypass it.

See [direct upload archival](uploads.md#direct-upload-archival) and [scaling workers](scaling.md#horizontal-scaling-multiple-workers).

## Docker Compose (development only)

Use Node.js 22.23.4+ and Docker Compose for this local, HTTP-only setup. [Compose](../docker-compose.yml) builds the API, worker and one-shot initializer from the same Dockerfile. The initializer targets only `http://rustfs:9000`. It waits for RustFS, creates the bucket if missing, then replaces its policy and CORS rules on each run. Both services require a successful exit. Check `docker compose logs storage-init` if startup fails.

```bash
git clone https://github.com/Synapsr/Hovod.git && cd Hovod
node scripts/dev-env.mjs
docker compose up -d --build
```

| Service | Host address | Purpose |
|---------|--------------|---------|
| `api` | 127.0.0.1:3002 | API + dashboard at `http://localhost:3002` |
| `worker` | — | Transcoding |
| `mysql` | 127.0.0.1:3306 | Database |
| `redis` | 127.0.0.1:6379 | Job queue |
| `rustfs` | 127.0.0.1:9000 | S3 uploads and playback |

The generator creates a private `.env` and refuses to overwrite it. Compose reads `API_PORT`, `MYSQL_PORT`, `REDIS_PORT` and `S3_PORT` from that file. It sets container URLs and derives the browser URLs from the published API and S3 ports. For [host development](../CONTRIBUTING.md#getting-started), update the URLs in `.env` too if you change ports.

Only `playback/*` and `settings/*` allow anonymous object reads. See [RustFS endpoints and verification](storage/rustfs.md#endpoints).

Stop with `docker compose down` to keep data.

**Upgrading from MinIO?** Follow [the backup and migration steps](upgrading.md#upgrading-a-local-stack) before starting RustFS. Keep the original `.env` and project name.

**Destructive reset of a disposable stack only.** `docker compose down -v` can remove every project volume, including the old `minio-data` even though it no longer appears in Compose. Keep a verified backup outside the project before any reset.

---

## Local Development (without Docker for the apps)

Run the infrastructure with Compose and the apps with hot reload:

### Prerequisites

- **Node.js** >= 22.23.4
- **FFmpeg** for the worker, with `libx264`, and `libsvtav1` for AV1. The image ships version 8, a recent one is best
- Docker (for MySQL, Redis and RustFS) — or your own instances

### Setup

```bash
git clone https://github.com/Synapsr/Hovod.git
cd Hovod
npm ci
node scripts/dev-env.mjs
docker compose up -d --build mysql redis rustfs storage-init
docker compose wait storage-init
npm run build -w @hovod/db
```

For host development with RustFS, keep `S3_PUBLIC_ACL=false` in the generated `.env`. Run each command below in its own terminal from the repository root.

```bash
DOTENV_CONFIG_PATH="$PWD/.env" UPLOAD_DIR="$PWD/.uploads" npm run dev -w @hovod/api
DOTENV_CONFIG_PATH="$PWD/.env" UPLOAD_DIR="$PWD/.uploads" npm run dev -w @hovod/worker
npm run dev -w @hovod/dashboard -- --port 3001 --strictPort
```

> **Build order matters.** `@hovod/db` must be built before `@hovod/api` and `@hovod/worker`.

### Available scripts

```bash
npm run build                     # Build all workspaces (correct order)
npm run typecheck                 # Typecheck all workspaces
npm run lint                      # Lint all workspaces
npm test -w @hovod/db             # Migration, URL-guard and quota tests (Docker-backed)
npm test -w @hovod/worker         # Encoding plan, FFmpeg command lines, hardware sizing
npm test -w @hovod/api            # Pagination, entitlements, analytics, billing
node scripts/check-env-docs.mjs   # Every env var in env.ts is documented
node scripts/check-endpoint-docs.mjs
node scripts/check-doc-links.mjs
```

## One-click platforms

| Platform | How to deploy |
|----------|---------------|
| **EasyPanel** | Add Docker app → `synapsr/hovod` |
| **Dokploy** | Import from Docker Hub |
| **Coolify** | One-click from Docker image |
| **Portainer** | Create stack from compose |
| **Railway** | Deploy from Docker image |

Mount a persistent volume at `/data`, set the S3 variables, and set `APP_URL` to the public URL. See the [production checklist](#production-checklist).

## Building from Source

```bash
git clone https://github.com/Synapsr/Hovod.git && cd Hovod
docker build -t hovod .
docker build --platform linux/amd64 -t hovod:amd64 .     # cross-build (needs buildx/QEMU)
```

The Dockerfile is multi-stage: a `build` stage compiles every workspace, a `deps` stage installs production dependencies only (`npm ci --omit=dev`), the `s6` and `ffmpeg` stages download and checksum-verify s6-overlay and FFmpeg for the target architecture, and the runtime stage assembles the result on `node:22.23.4-bookworm-slim` with Debian's MariaDB and Redis. Build metadata can be passed with `--build-arg VERSION=… --build-arg VCS_REF=… --build-arg BUILD_DATE=…` (OCI labels).

Releases are built by [`.github/workflows/release.yml`](../.github/workflows/release.yml) on native amd64 and arm64 runners and merged into one multi-arch manifest.

## Networking & Ports

### All-in-one / api role

| Port | Service |
|------|---------|
| **3000** (`PORT`) | API + dashboard |

Embedded MariaDB and Redis listen on `127.0.0.1` only (never exposed).

### Reverse proxy

Put nginx, Caddy or Traefik in front of port 3000 for TLS. Direct uploads can be large: raise the proxy's body size limit (`client_max_body_size 0;` in nginx) or use pre-signed S3 uploads. Set `APP_URL` to the public URL so embed/share links are correct.

## Production checklist

- Mount `/data` on a named volume or a bind mount and **back it up** (`hovod-backup` + copy off-host; bucket versioning/replication for S3)
- `--restart unless-stopped` and `--stop-timeout 60` (or `restart:` / `stop_grace_period:` in Compose)
- Pin an image version (`synapsr/hovod:2`), read the [CHANGELOG](../CHANGELOG.md) before upgrading
- Put a reverse proxy (nginx, Caddy, Traefik) in front for TLS; raise its body size limit for direct uploads; set `APP_URL` to the public URL
- Give that proxy an idle (read) timeout for request bodies, such as nginx `client_body_timeout` (60 s by default, measured between two reads): the API itself does not time out a request whose body stops arriving, so a stalled direct upload would otherwise hold a connection and its staging file. An idle timeout only fires when no bytes arrive, so long uploads that keep progressing are not cut
- Serve the bucket (or the CDN in front of it) with `X-Content-Type-Options: nosniff`: logos and thumbnails are stored with the type detected from their content, and nosniff keeps browsers from second-guessing it
- Use pre-signed uploads or shared storage for `UPLOAD_DIR` in split deployments
- Consider `REGISTRATION_ENABLED=false` or `REGISTRATION_ALLOWED_DOMAINS` once your accounts exist
- Restrict `CORS_ORIGIN` to your real origins — `*` logs a warning at boot in production
- Set `API_KEY_SECRET` explicitly so `JWT_SECRET` can be rotated later without invalidating every API key
- On Cloudflare R2 (or any bucket with ACLs disabled) set `S3_PUBLIC_ACL=false` and serve only `playback/*` and `settings/*` publicly
- Point your uptime check at `GET /health/ready` — it answers 503 when the database is unreachable

Running a **paid** service rather than a private install? Everything specific to that lives in [cloud.md](cloud.md), and [self-host-vs-cloud.md](self-host-vs-cloud.md) explains what the two modes share.
