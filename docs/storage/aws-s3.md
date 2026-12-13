# AWS S3

Use virtual-hosted URLs (`S3_FORCE_PATH_STYLE=false`) and the region of your bucket. This example uses `us-east-1` with object ACLs disabled.

## Bucket settings

```env
S3_ENDPOINT=https://s3.amazonaws.com
S3_REGION=us-east-1
S3_BUCKET=my-hovod-bucket
S3_ACCESS_KEY_ID=AKIA...
S3_SECRET_ACCESS_KEY=...
S3_PUBLIC_BASE_URL=https://my-hovod-bucket.s3.amazonaws.com
S3_FORCE_PATH_STYLE=false
S3_PUBLIC_ACL=false
```

Allow public reads of `playback/*` and `settings/*` through your bucket policy or CDN. Keep the rest of the bucket private. See [S3 permissions, browser CORS and ACL limitations](../configuration.md#s3-storage) before starting the [all-in-one image](../quickstart.md).

## With RDS and external Redis

Add these settings for [external services](../deployment.md#all-in-one--external-database--redis).

```env
DATABASE_URL=mysql://admin:password@mydb.cluster-xxx.us-east-1.rds.amazonaws.com:3306/hovod
REDIS_URL=redis://my-redis.xxx.cache.amazonaws.com:6379
APP_URL=https://dashboard.example.com
CORS_ORIGIN=https://dashboard.example.com,https://example.com
```
