# Uploads

Pick **presigned** for files under 16 MiB, **multipart** for 16 MiB and above, and **direct** only when the browser cannot reach your storage. You can also import from a public URL.

## Complete workflow

Use an existing account and replace the example credentials and `my-video.mp4`. This example needs curl and jq. For Compose development use `http://localhost:3002`.

```bash
set -euo pipefail
BASE=http://localhost:3000

TOKEN=$(curl -fsS -X POST $BASE/v1/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"me@example.com","password":"secret123"}' | jq -er .data.token)
AUTH="Authorization: Bearer $TOKEN"

# 1. Create an asset
ASSET_ID=$(curl -fsS -X POST $BASE/v1/assets -H "$AUTH" -H 'Content-Type: application/json' \
  -d '{"title":"Demo Video"}' | jq -er .data.id)

# 2. Presigned upload
UPLOAD_URL=$(curl -fsS -X POST $BASE/v1/assets/$ASSET_ID/upload-url -H "$AUTH" | jq -er .data.uploadUrl)
curl -fsS -X PUT "$UPLOAD_URL" -H 'Content-Type: video/mp4' --data-binary @my-video.mp4
curl -fsS -X POST $BASE/v1/assets/$ASSET_ID/upload-complete -H "$AUTH"

# 3. Transcode
curl -fsS -X POST $BASE/v1/assets/$ASSET_ID/process -H "$AUTH"

# 4. Poll
while true; do
  ASSET=$(curl -fsS "$BASE/v1/assets/$ASSET_ID" -H "$AUTH")
  case "$(echo "$ASSET" | jq -er .data.status)" in
    ready) break ;;
    error) echo "$ASSET" | jq -er .data.errorMessage >&2; exit 1 ;;
  esac
  sleep 5
done

# 5. Share
curl -fsS $BASE/v1/assets/$ASSET_ID/playback -H "$AUTH" | jq
```

## Choose an upload method

Create an asset with `POST /v1/assets`. Use one of the following flows while its status is `created`, then call `POST /v1/assets/:id/process` once it is `uploaded`. The examples below show the contents of the [response envelope](api-reference.md#response-format) under `data`.

### 1. Presigned single `PUT`

```
POST /v1/assets/:id/upload-url    → { uploadUrl, sourceKey, method: "PUT" }
PUT  <uploadUrl>                  (raw file body, Content-Type: video/mp4)
POST /v1/assets/:id/upload-complete → { id, status: "uploaded" }
```

The URL is valid for 15 minutes and writes to a staging object first (`sourceKey`, `uploads/{id}/{attempt}.mp4`). An asset has one staging object: calling `upload-url` again returns a fresh URL for the same object. `upload-complete` copies it to the source key `sources/{id}/input.{attempt}.mp4`, which no URL can write, counts that copy at its real size and moves the asset to `uploaded`, all at once: a failed upload answers `400` instead of queueing a broken job, and replaying the URL afterwards cannot change the source. Confirm within 6 hours: an unconfirmed staging object is deleted after that.

Uploading is only possible while the asset is `created`: `upload-url` and `upload-complete` answer `409` once it has a source (a repeated confirmation changes nothing). In cloud mode, a source that does not fit in the plan's storage answers `402` `storage_limit` and is deleted.

### 2. S3 multipart (large, resumable)

```
POST /v1/assets/:id/multipart/create        → { uploadId, partSize, key }
POST /v1/assets/:id/multipart/part-url      { uploadId, partNumber }        → { url }
PUT  <url>                                   (one part, keep the ETag)
POST /v1/assets/:id/multipart/complete      { uploadId, parts: [{ PartNumber, ETag }] }
POST /v1/assets/:id/multipart/abort         { uploadId }                     → { id, aborted: true }
```

`partSize` is 16 MiB; every part but the last must be exactly that size (S3 requires ≥ 5 MiB). Up to 10 000 parts. Each upload writes its own source key directly (`key`, `sources/{id}/input.{attempt}.mp4`). An asset has one upload in progress: a new `create` (or an `upload-url`) aborts the previous multipart upload, whose part URLs and completion then fail, and a new `create` deletes a staging object left by `upload-url`. `complete` sorts the parts, verifies the assembled object exists, counts its real size and sets the status to `uploaded`; a failure answers `400` and the upload can be retried. Like the presigned path, `create`, `part-url` and `complete` answer `409` once the asset has a source, and an upload that does not fit answers `402` `storage_limit`. Always `abort` an upload you give up on so storage stops holding the parts; uploads left unfinished for 7 days are aborted by the worker (see [Upload cleanup](configuration.md#upload-cleanup)).

The dashboard's implementation (`apps/dashboard/src/lib/upload.ts`) uploads 3 parts in parallel, makes up to 3 attempts per part with a fresh presigned URL, and resumes from the parts it recorded in `sessionStorage`.

### 3. Direct upload through the API

```
PUT /v1/assets/:id/upload      (raw file body, up to 5 GiB)
```

Writes to `UPLOAD_DIR` (default `/data/uploads`) — which the worker must be able to read, so in a split deployment that path has to be shared storage. Only accepted while the asset is `created` (`409` otherwise). Every request writes its own file (`input.<attempt>.mp4`), and the asset becomes `uploaded` only once that complete file is in place, in the same transaction that records its name as `sourceKey`: until then the asset reads as `created` and cannot be processed, a concurrent upload of the same asset answers `409`, and any failure leaves the asset `created` with no file of this request left behind. The worker reads only the file named by `sourceKey`, so a failed attempt can never replace the committed source. If the client disconnects mid-stream the partial file is deleted and the asset returns to `created` with a retry hint. A body above 5 GiB is refused with `413 payload_too_large` — up front when `Content-Length` says so, otherwise as soon as the 5 GiB mark is crossed — with the same cleanup, so the asset can be retried (use the multipart upload for larger files).

### 4. Import from a URL

```
POST /v1/assets/:id/import      { sourceUrl }
```

Sets the source to an external URL and moves the asset to `uploaded`; the worker downloads it when transcoding.

The URL is validated before it is stored and re-validated on every redirect the worker follows (at most 5). It is rejected when it is not `http(s)`, carries credentials (`user:pass@`), uses a port other than 80/443/8080/8443, or resolves to a private, loopback, link-local, multicast or unique-local address (IPv4, IPv6 and IPv4-mapped alike).

```json
{ "data": { "id": "a1b2c3d4e5f6", "sourceUrl": "https://example.com/video.mp4", "status": "uploaded" } }
```

See [processing](api-reference.md#processing) for retry behavior and [the player guide](player.md) to share the result. The dashboard limits files to 20 GiB. The worker rejects sources above 50 GiB, whatever the upload method: 16 MiB is only the size of one multipart part, 50 GiB the cap for a whole source.

## Direct upload archival

Provision the shared volume for all outstanding originals, including videos that are already playable. Keep it persistent across restarts. The worker removes each local copy after verifying the S3 upload. Deleting the asset also removes its local directory. Grant the storage identity `s3:ListBucket` so missing originals can be distinguished from permission failures, and allow both the API and worker to delete source objects.

Worker logs report the pending count, oldest age and expected bytes on the volume. Each upload gets ten minutes plus one second per MiB. The worker renews its claim every minute and another worker can reclaim it after three minutes without renewal. Failed uploads retry after 1, 2, 4, 8, 16, 32 and 60 minutes. After eight attempts, look for the asset ID and `operator attention` in worker logs or `sourceArchive: "attention"` in the asset API. Check the shared mount, free space, connectivity and bucket permissions. After fixing the cause, reprocess the asset to restart archival. Reprocessing re-encodes the video and temporarily interrupts playback.

If the local file disappears, the worker checks the stored object's size against the original. If neither copy exists, it logs the loss and original downloads return 404. Restore the original from a backup if available.
