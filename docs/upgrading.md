# Upgrading

[Back up](backups.md) before upgrading. Database migrations are versioned SQL files applied automatically at API startup, serialised across replicas with a MySQL advisory lock. Coming from 0.x? Read the [CHANGELOG](../CHANGELOG.md#upgrading-from-0x) first.

## All-in-one

1. **Backup**: `docker exec hovod hovod-backup` (and copy the file off-host)
2. **Pull**: `docker pull synapsr/hovod:latest` (or a specific version, `synapsr/hovod:1.0.4`)
3. **Stop**: `docker stop -t 60 hovod` — MariaDB shuts down cleanly
4. Run `docker rm hovod`, then recreate with the same [docker run command](deployment.md#all-in-one), image tag updated, and the same `/data` volume.
5. Migrations run **automatically** when the API starts; watch them with `docker logs -f hovod` and wait for `Hovod is ready`.

## Split deployment

Back up the external database with your provider. Set `HOVOD_VERSION` in `.env` to the target tag, then run:

```bash
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

## Recover the default organization

Upgrades from versions without accounts assign existing videos to `admin@localhost`. Migration 0007 disables that account’s previous password and signs out existing sessions. To set a password, run this command in the all-in-one or API container:

```bash
docker exec hovod hovod-cli reset-password admin@localhost
```

Open the one-time link within an hour and set a new password. Keep the link private. The login form accepts `admin@localhost` with the new password.

## Versions and rollback

Always upgrade **one major version at a time** and read the [CHANGELOG](../CHANGELOG.md). To roll back, stop the container, start the previous image tag with the same volume, and restore the pre-upgrade backup if the schema changed. Keep traffic paused until the application and database versions match.

Pin a version in production (`synapsr/hovod:1`, `synapsr/hovod:1.0`) rather than `latest`. Images are published for `linux/amd64` and `linux/arm64`.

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
