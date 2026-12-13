# Cloudflare R2

Use your account’s S3-compatible endpoint for uploads and a CDN URL for playback. R2 has no per-object ACLs.

## Bucket settings

Replace the example endpoint with the S3 API endpoint for your bucket’s jurisdiction.

```env
S3_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com
S3_REGION=auto
S3_BUCKET=hovod
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
S3_PUBLIC_BASE_URL=https://cdn.example.com
S3_FORCE_PATH_STYLE=true
S3_PUBLIC_ACL=false
```

## Public playback

Restrict public access at the CDN to `playback/*` and `settings/*`. Exposing the entire bucket through a public domain would expose originals and staged uploads too. See [S3 permissions, browser CORS and ACL limitations](../configuration.md#s3-storage) before starting the [all-in-one image](../quickstart.md).
