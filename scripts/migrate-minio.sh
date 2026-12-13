#!/usr/bin/env bash
# Run in a disposable storage-init container as documented in DOCKER.md.
set -euo pipefail
cd /tmp
case "$(uname -m)" in
  x86_64) ARCH=amd64 ;;
  aarch64 | arm64) ARCH=arm64 ;;
  *) echo "Requires Linux amd64 or arm64" >&2; exit 1 ;;
esac

# Use the same verified release binaries as the CI fixture.
download() {
  node --input-type=module - "$1" "$2" "$ARCH" <<'JS'
import { createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
const [, , name, version, arch] = process.argv;
const response = await fetch(`https://github.com/minio/${name}/releases/download/${version}/${name}.linux-${arch}.${version}`);
if (!response.ok) throw new Error(`Download failed: ${response.status}`);
await pipeline(response.body, createWriteStream(name));
JS
  echo "$3  $1" | sha256sum -c -
  chmod +x "$1"
}
if test "$ARCH" = amd64; then
  download minio RELEASE.2025-09-07T16-13-09Z 7c5bd8512c6e966455b1d198209358b2d191c77a83ab377c4073281065fb855f
  download mc RELEASE.2025-08-13T08-35-41Z 01f866e9c5f9b87c2b09116fa5d7c06695b106242d829a8bb32990c00312e891
else
  download minio RELEASE.2025-09-07T16-13-09Z 5c83cd2cf151717ba0243f73e1c7802ff36e272b67144bdd7f1f7d684fd6f03d
  download mc RELEASE.2025-08-13T08-35-41Z 14c8c9616cfce4636add161304353244e8de383b2e2752c0e9dad01d4c27c12c
fi

# MinIO needs writable storage. Start it only on a temporary copy, on loopback.
tar -xf /backup.tar minio-data
test -d "minio-data/$S3_BUCKET" || { echo "Missing old bucket $S3_BUCKET" >&2; exit 1; }
export MINIO_ROOT_USER="$S3_ACCESS_KEY_ID" MINIO_ROOT_PASSWORD="$S3_SECRET_ACCESS_KEY"
./minio server /tmp/minio-data --address 127.0.0.1:9000 --console-address 127.0.0.1:9001 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for i in {1..30}; do
  if ./mc alias set old http://127.0.0.1:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" 2>/dev/null; then break; fi
  if (( i == 30 )); then echo 'MinIO did not become ready' >&2; exit 1; fi
  kill -0 "$pid"
  sleep 1
done
./mc alias set new http://rustfs:9000 "$S3_ACCESS_KEY_ID" "$S3_SECRET_ACCESS_KEY"
./mc mirror --summary "old/$S3_BUCKET" "new/$S3_BUCKET"
./mc diff "old/$S3_BUCKET" "new/$S3_BUCKET" > differences
if test -s differences; then
  cat differences >&2
  exit 1
fi
echo "Migration complete. Object names and sizes match."
