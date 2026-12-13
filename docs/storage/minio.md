# MinIO

For an existing MinIO deployment, use path-style S3 URLs. The development stack now uses [RustFS](rustfs.md).

## Existing bucket

Set `S3_ENDPOINT` to the MinIO S3 API, `S3_FORCE_PATH_STYLE=true` and `S3_PUBLIC_ENDPOINT` to the browser-facing API if it differs. Use your bucket, region and credentials. Set `S3_PUBLIC_BASE_URL` to the public playback base including the bucket name for path-style delivery.

For bucket-policy access set `S3_PUBLIC_ACL=false` and allow anonymous reads only under `playback/*` and `settings/*`. See [S3 permissions, browser CORS and ACL limitations](../configuration.md#s3-storage) before starting the [all-in-one image](../quickstart.md).

## Moving a local stack to RustFS

Keep the original `.env` and project name. Follow the [backup and migration steps](../upgrading.md#upgrading-a-local-stack) before starting RustFS.
