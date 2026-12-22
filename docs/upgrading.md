# Upgrading

[Back up](backups.md) before upgrading. Database migrations are versioned SQL files applied automatically at API startup, serialised across replicas with a MySQL advisory lock. Coming from 1.x? Follow [Upgrading from 1.x to 2.0](#upgrading-from-1x-to-20). Coming from 0.x? Read the [CHANGELOG](../CHANGELOG.md#upgrading-from-0x) first.

## All-in-one

1. **Backup**: `docker exec hovod hovod-backup` (and copy the file off-host)
2. **Pull**: `docker pull synapsr/hovod:latest` (or a specific version, `synapsr/hovod:2.2.0`)
3. **Stop**: `docker stop -t 60 hovod` — MariaDB shuts down cleanly
4. Run `docker rm hovod`, then recreate with the same [docker run command](deployment.md#all-in-one), image tag updated, and the same `/data` volume.
5. Migrations run **automatically** when the API starts; watch them with `docker logs -f hovod` and wait for `Hovod is ready`.

## Split deployment

Back up the external database with your provider. Set `HOVOD_VERSION` in `.env` to the target tag, then run:

```bash
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

## Upgrading from 2.1 to 2.2

Pull the new image and recreate the container as above. One quick migration runs at the first boot. In a split deployment, update the API and the workers together.

**New videos are published in H.264 and AV1.** Viewers whose browser plays AV1 download about half as much in 1080p. In exchange, the streaming files take about 1.5 times the storage of H.264 alone (the original and the MP4 do not change), and a 1080p video about 40% more CPU time than in 2.1. To keep H.264 only, set `VIDEO_CODECS=h264` on the worker.

**Existing videos do not change** and keep playing. Reprocess the ones you want in AV1, from the video page or with `POST /v1/assets/:id/process`.

Also check:

- **Your own player.** Renditions now use fragmented MP4 segments (`init.mp4` and `segment_00000.m4s`) instead of MPEG-TS. HLS players from the last several years support them. Read paths from the playlists: rendition directories have new names.
- **Your CDN.** If its rules list file names, let `.m4s` and `init.mp4` through and cache them for a long time.
- **Disk.** The worker asks for 5× the source size free in `WORK_DIR` before downloading a source (it was 4×).
- **Graphics card.** A card the container already sees is now used. Set `VIDEO_ENCODER=software` to stay on the CPU.
- **API clients.** `GET /v1/assets/:id` lists the same quality once per codec, and `currentStep` no longer names each quality: read `progress` instead.

**Rolling back.** 2.1 runs on the 2.2 database: start the previous image with the same volume, no restore needed. Videos processed by 2.2 keep playing.

## Upgrading from 2.0 to 2.1

No database migration and no configuration change: pull the new image and recreate the container as above. The worker now budgets 2.25 GiB of RAM per concurrent transcode (it was 1.5 GiB), so a host short on memory may run fewer jobs at once; `WORKER_CONCURRENCY` still overrides it. Hovod Cloud operators: refresh the Stripe product descriptions after deploying, as described in [Hovod Cloud](cloud.md).

## Upgrading from 1.x to 2.0

Hovod 2.0 adds a new dashboard, 25 languages and AI assistants (MCP). Read the upgrade notes of 2.0.0 in the [CHANGELOG](../CHANGELOG.md) first. Upgrade from the latest 1.0.x release.

**1. Back up.** All-in-one: `docker exec hovod hovod-backup`, then copy the file off-host. Split deployment: back up the external database with your provider. Note the image tag you run now, for a rollback.

**2. Review your configuration** before pulling the new image:

- `JWT_SECRET` must not be the old example value `change-me-generate-with-openssl-rand-hex-32`: the API refuses to start with it. Generate one with `openssl rand -hex 32`. Users sign in again, and API keys that used it as their pepper (no `API_KEY_SECRET`) must be reissued.
- `APP_URL` must be the public address people use (`https://`, no path, at the root of its host). AI assistants sign in through OAuth, whose issuer and MCP address come from it. Behind a reverse proxy, also forward `/mcp`, `/oauth/` and `/.well-known/` unchanged (see [Self-hosting MCP](mcp.md#self-hosting)).
- New variables, all optional (see [configuration](configuration.md)):

| Variable | Default | Review it if |
|---|---|---|
| `MCP_ENABLED` | `true` | You do not want members to connect AI assistants: set `false` |
| `MCP_ALLOWED_ORIGINS` | *(empty)* | A browser-based MCP client on another origin must call `/mcp` |
| `MCP_OAUTH_DCR` | `true` | You only want clients that publish a metadata document (Claude, ChatGPT, VS Code, Codex) |
| `EMBED_FRAME_ANCESTORS` | `*` | Only your own sites may embed the player |
| `PUBLIC_PAGES_INDEXABLE` | `false` | Search engines should index `/watch/*` pages: every page now sends `noindex` by default |
| `STRIPE_TRIAL_DAYS` | `14` | Cloud mode only: trial length, `0` disables it |

**3. Pull and restart.** All-in-one: `docker pull synapsr/hovod:2`, then stop, remove and recreate the container as in [All-in-one](#all-in-one), with the same `/data` volume. Split deployment: set `HOVOD_VERSION=2` in `.env`, then pull and `up -d` as in [Split deployment](#split-deployment).

**4. First boot.** The API applies migrations 0006 to 0013 before it answers: a repair of legacy asset JSON, the `admin@localhost` password reset, the saved interface language, billing guards, an asset list index, unique reactions (duplicates are folded), and the OAuth and MCP tables. Large asset tables make the index migration take longer. Watch `docker logs -f hovod` (or the API container) until `Hovod is ready`. A migration that fails stops the boot and is not recorded: fix the cause and restart.

**5. Check.** Sign in and play a video. Installs upgraded from versions without accounts set the `admin@localhost` password again (see [Recover the default organization](#recover-the-default-organization)). To check MCP, open `https://<your-domain>/.well-known/oauth-protected-resource/mcp`: it must show `"resource": "https://<your-domain>/mcp"`.

**Development stack.** The local Compose stack moved from MinIO to RustFS and `docker-compose.override.yml` was removed. Follow [Upgrading a local stack](#upgrading-a-local-stack) to keep your objects. Node.js 22.23.4 or later is required on the host.

**Rolling back.** 2.0 has no down migrations, so a rollback restores the backup. Keep traffic paused, stop the 2.0 container, start the previous `synapsr/hovod:1.0.x` tag with the same volume, then restore the backup from step 1 with `hovod-restore` (see [Backups and restore](backups.md)) or with your provider for an external database. Resume traffic once the restore is done.

## Recover the default organization

Upgrades from versions without accounts assign existing videos to `admin@localhost`. Migration 0007 disables that account’s previous password and signs out existing sessions. To set a password, run this command in the all-in-one or API container:

```bash
docker exec hovod hovod-cli reset-password admin@localhost
```

Open the one-time link within an hour and set a new password. Keep the link private. The login form accepts `admin@localhost` with the new password.

## Versions and rollback

Always upgrade **one major version at a time** and read the [CHANGELOG](../CHANGELOG.md). To roll back, stop the container, start the previous image tag with the same volume, and restore the pre-upgrade backup if the schema changed. Keep traffic paused until the application and database versions match.

Pin a version in production (`synapsr/hovod:2`, `synapsr/hovod:2.2`) rather than `latest`. Images are published for `linux/amd64` and `linux/arm64`.

## Upgrading a local stack

For the previous single-node MinIO Compose stack, use the updated checkout with the **original** `.env` and project name. Wait for uploads and jobs to finish and stop any host apps. Keep the same shell throughout and stop on any error. The copy helper runs in Linux amd64 or arm64 containers (Apple Silicon included) and requires Node.js 22.23.4+ on the host, access to GitHub releases and space for an archive, a temporary MinIO copy and RustFS. It copies current objects in one bucket, without old versions, ACLs or policies.

**1. Preserve credentials.** Find the old project with `docker compose ls -a` or the prefix of `_minio-data` in `docker volume ls`. Substitute that name below. Keep the backup outside the checkout.

```bash
export COMPOSE_PROJECT_NAME=hovod
export BACKUP_DIR="$HOME/$COMPOSE_PROJECT_NAME-before-rustfs"
mkdir -m 700 "$BACKUP_DIR"
cp .env "$BACKUP_DIR/.env"
```

Keep `MYSQL_ROOT_PASSWORD` unchanged. If missing, the upgrade reads the password from the local root `DATABASE_URL` (formerly `root`). If you supplied it separately, set the actual volume password in `.env` first. Never regenerate the file for an existing database.

Remove the old example `JWT_SECRET=change-me-generate-with-openssl-rand-hex-32` line if present. Its replacement signs users out. Reissue API keys if they relied on it as their pepper. For a fresh RustFS volume, remove the two `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` lines if they use the public MinIO defaults. Keep the original bucket name. The command appends missing values only and carries `MINIO_PORT` over to `S3_PORT`.

**2. Stop and back up.** Removing orphans releases the old MinIO port. Never add `-v` during an upgrade. It can delete even the undeclared MinIO volume. Check that the volume names below match your old project before proceeding.

```bash
node scripts/dev-env.mjs --upgrade
docker compose down --remove-orphans
docker volume inspect "${COMPOSE_PROJECT_NAME}_mysql-data" "${COMPOSE_PROJECT_NAME}_minio-data" >/dev/null
docker run --rm --network none \
  -v "${COMPOSE_PROJECT_NAME}_mysql-data:/backup/mysql-data:ro" \
  -v "${COMPOSE_PROJECT_NAME}_minio-data:/backup/minio-data:ro" \
  node:22.23.4-bookworm-slim tar -C /backup -cf - mysql-data minio-data > "$BACKUP_DIR/volumes.tar"
tar -tf "$BACKUP_DIR/volumes.tar" >/dev/null
```

**3. Copy into an empty RustFS bucket.** Leave the API and worker stopped. The helper verifies pinned MinIO and mc binaries with SHA-256, starts MinIO on loopback inside a disposable container using a writable copy of the archive, then runs `mc mirror` and `mc diff`. The original volumes and backup remain separate from RustFS.

```bash
docker compose up -d --build rustfs storage-init
docker compose wait storage-init
docker compose run --rm --no-deps -T --entrypoint bash \
  -v "$BACKUP_DIR/volumes.tar:/backup.tar:ro" \
  -v "$PWD/scripts/migrate-minio.sh:/migrate.sh:ro" storage-init /migrate.sh
```

**4. Check playback.** After “Migration complete”, run `docker compose up -d --build`. Open a previously uploaded video and check its playlist and segments load. An unsigned GET of its original `sources/<assetId>/input.mp4` should return 403. For host development, also switch `DATABASE_URL`, `REDIS_URL` and `S3_ENDPOINT` in `.env` to the loopback addresses and published ports in [the template](../.env.example). Compose supplies its own internal URLs.

Keep the archive, original volumes and old checkout for rollback. To roll back before accepting new writes, stop the new stack without `-v`, restore the saved `.env` and use the old checkout and project with your cached MinIO images or the pinned binaries. If you used the old standalone example, revoke whole-bucket public access immediately, check object ACLs and purge any cached source URLs.
