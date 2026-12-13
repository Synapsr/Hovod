# RustFS

The [development stack](../deployment.md#docker-compose-development-only) generates credentials and configures the bucket. Containers use `http://rustfs:9000`. Browser uploads and playback use `http://localhost:9000` by default.

## Start a fresh stack

```bash
git clone https://github.com/Synapsr/Hovod.git && cd Hovod
node scripts/dev-env.mjs
docker compose up -d --build
```

The [initializer](../../apps/api/src/init-dev-storage.ts) waits for RustFS and creates the bucket if missing. It replaces the bucket policy and CORS rules on each run. Both the API and worker wait for `storage-init` to exit successfully. Check `docker compose logs storage-init` if startup fails.

## Endpoints

Compose sets `S3_PUBLIC_ACL=false`. The browser uses `S3_PUBLIC_ENDPOINT=http://localhost:9000` for signed uploads and `S3_PUBLIC_BASE_URL=http://localhost:9000/hovod-vod` for playback. Override the host port with `S3_PORT` and the bucket with `S3_BUCKET`. For [host development](../deployment.md#local-development-without-docker-for-the-apps), update the URLs in `.env` too.

Only `playback/*` and `settings/*` allow anonymous object reads. CORS allows browser GET, HEAD and PUT with Range and exposes ETag for multipart uploads. Writes still require a signature. To verify a disposable stack with FFmpeg and Node.js 22.23.4+, run `npm ci`, `npm run build -w @hovod/db` and `node --env-file=.env scripts/test-dev-storage.mjs`. This creates a test account and assets.
