# Backups and restore

Two commands are installed in the image and operate on the **embedded MariaDB** (they refuse to run when `DATABASE_URL` points elsewhere — use your provider's tooling in that case). S3 content is not included: back up the bucket with your storage provider (versioning, replication).

## What to preserve

Keep [generated secrets](configuration.md#secrets-file) and direct uploads that have yet to reach S3. Store copies off-host. The SQL dump excludes these files and the Redis queue.

### All-in-one

| Path | Content | Critical |
|------|---------|----------|
| `/data/mysql/` | MariaDB data files | **Yes** — all metadata, users, analytics |
| `/data/.hovod-secrets` | Generated secrets | **Yes** — see [secrets file](configuration.md#secrets-file) |
| `/data/backups/` | `hovod-backup` dumps | Copy them off-host |
| `/data/redis/` | Redis snapshot | Low — queue state only |
| `/data/uploads/` | Direct-upload buffer | Keep until verified in storage |
| `/data/tmp/` | FFmpeg scratch space | Transient (cleaned at boot) |

Mount a named volume (`-v hovod-data:/data`) or bind mount (`-v /srv/hovod:/data`). At every boot the hook sets ownership for MariaDB and Redis and mode `1777` for the scratch directory.

### Split / Compose

| Volume | Used by | Content |
|--------|---------|---------|
| `uploads` | API + worker | Direct-upload buffer (shared) |
| `mysql-data`, `redis-data`, `rustfs-data` | dev stack | Infrastructure data |
| `worker-tmp` | split Compose | FFmpeg scratch space |

## `hovod-backup`

```bash
docker exec hovod hovod-backup
# /data/backups/hovod-20260904-121409.sql.gz
```

- `mariadb-dump --single-transaction` (consistent, no locking of the running app) → gzip
- Written to `/data/backups/hovod-YYYYmmdd-HHMMSS.sql.gz` by default (`root`, mode 600); the path is printed on stdout
- Keeps the last **7** by default (`HOVOD_BACKUP_KEEP=30` to keep more, `0` to keep all)
- `hovod-backup -` streams the dump to stdout instead, handy for off-host copies:

```bash
docker exec hovod hovod-backup - > hovod-$(date +%F).sql.gz
```

Schedule it from the host, e.g. cron every night. Adjust the volume path for your Docker installation and replace `backup-host`:

```cron
0 3 * * * docker exec hovod hovod-backup >/dev/null && rsync -a /var/lib/docker/volumes/hovod-data/_data/backups/ backup-host:/backups/hovod/
```

## `hovod-restore` and the restore drill

Use the path printed by `hovod-backup` or stream a local dump. Plain SQL and gzip are accepted. Restoring from stdin requires `--yes`.

```bash
docker exec -it hovod hovod-restore /data/backups/hovod-20260904-121409.sql.gz   # asks for confirmation
docker exec -i hovod hovod-restore --yes - < hovod-2026-09-04.sql.gz           # from a local file
```

The restore stops the API and worker, replaces the `hovod` database, then starts them again. Practise on a disposable instance with no active writes:

```bash
# 1. Take a backup and copy it out of the container
docker exec hovod hovod-backup - > drill.sql.gz

# 2. Restore it
docker exec -i hovod hovod-restore --yes - < drill.sql.gz

# 3. Check the app is back
curl -fsS --retry 10 --retry-connrefused --retry-delay 2 http://localhost:3000/health/ready       # {"ok":true}
```

Restoring into a **fresh** container (disaster recovery): start the new container with an empty volume, wait for `/health/ready`, then run the restore. The new `JWT_SECRET` differs from the old one, so users have to log in again — copy the old `/data/.hovod-secrets` in before the first boot (or pass `JWT_SECRET`) to keep sessions. Restore any separately configured `API_KEY_SECRET` as well.
