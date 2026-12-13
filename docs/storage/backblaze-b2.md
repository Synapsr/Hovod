# Backblaze B2

Use the S3-compatible endpoint and region for your bucket. This example uses `us-west-004` and a CDN in front of a private bucket.

## Bucket settings

```env
S3_ENDPOINT=https://s3.us-west-004.backblazeb2.com
S3_REGION=us-west-004
S3_BUCKET=hovod
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
S3_PUBLIC_BASE_URL=https://cdn.example.com
S3_FORCE_PATH_STYLE=true
S3_PUBLIC_ACL=false
```

## Public playback

Set `S3_PUBLIC_BASE_URL` to the URL that serves your bucket’s `playback/*` and `settings/*` objects. Keep the CDN origin private and block access to all other prefixes. See [S3 permissions, browser CORS and ACL limitations](../configuration.md#s3-storage) before starting the [all-in-one image](../quickstart.md).
