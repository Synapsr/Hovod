# Quickstart

One image, everything included (API, worker, dashboard, database, queue). You only need **S3-compatible storage**.

## Choose storage

[AWS S3](storage/aws-s3.md) · [Cloudflare R2](storage/cloudflare-r2.md) · [Backblaze B2](storage/backblaze-b2.md) · [MinIO](storage/minio.md) · [RustFS](storage/rustfs.md)

Replace the AWS example below with your own bucket settings. Allow public reads for `playback/*` and `settings/*` only. Keep originals and staged uploads private. See [S3 storage](configuration.md#s3-storage) for permissions and browser uploads.

## Start the all-in-one image

```bash
docker run -d \
  --name hovod \
  --restart unless-stopped \
  --stop-timeout 60 \
  -p 3000:3000 \
  -v hovod-data:/data \
  -e S3_ENDPOINT=https://s3.amazonaws.com \
  -e S3_REGION=us-east-1 \
  -e S3_BUCKET=my-hovod-bucket \
  -e S3_ACCESS_KEY_ID=AKIA... \
  -e S3_SECRET_ACCESS_KEY=... \
  -e S3_PUBLIC_BASE_URL=https://my-hovod-bucket.s3.amazonaws.com \
  -e S3_FORCE_PATH_STYLE=false \
  -e S3_PUBLIC_ACL=false \
  synapsr/hovod
```

**That's it.** Open `http://localhost:3000`, create the first account, drop in a video.

## What persists

- **MariaDB and Redis run inside the container** — no external services to wire up.
- **Secrets are generated on first boot** (`JWT_SECRET`, the MariaDB root password) and persisted in `/data/.hovod-secrets`, so the container survives a restart.

Keep the `hovod-data` volume across upgrades. [Back up](backups.md) the database, secrets, pending direct uploads and bucket separately.

## Try it locally without an external bucket

The [development stack](deployment.md#docker-compose-development-only) includes RustFS and serves the dashboard at `http://localhost:3002`. For production, see the [deployment checklist](deployment.md#production-checklist).
