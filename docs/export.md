# Export an organization’s video library

Run [hovod-export.mjs](../scripts/hovod-export.mjs) on your own machine with Node.js 22 or later. You can download just that file. No package installation, server shell or storage credentials are needed. The instance must support the [export API](api-reference.md#organization-export).

The **read** scope is sufficient. An owner or admin can [create a dedicated key](api-reference.md#api-keys) with `{"name":"Export","scopes":["read"]}`. This works even for a pending or canceled Cloud subscription. Use a user session and request exactly `["read"]`. Omitting scopes requests write access too and is blocked in these states. The plan’s key limit still applies. Use an existing key with read access if the limit has been reached. Set a future ISO timestamp in `expiresAt` for temporary keys, as revocation requires write access. Keep the key and export private. Asset details can contain personal data and original import URLs with access tokens.

## Run the export

From a repository checkout, enter the key at the Bash prompt and run the command below. For self-hosting, replace the Cloud origin with your own dashboard origin, for example `http://localhost:3002` for dev Compose. Use HTTPS outside local development.

```bash
read -rsp 'Organization key: ' HOVOD_API_KEY
export HOVOD_API_KEY
node scripts/hovod-export.mjs --url https://app.hovod.dev --out ./library --hls --mp4
```

In PowerShell 7 or later, use a masked prompt and remove the environment variable when finished.

```powershell
$env:HOVOD_API_KEY = Read-Host 'Organization key' -MaskInput
node scripts/hovod-export.mjs --url https://app.hovod.dev --out ./library
Remove-Item Env:HOVOD_API_KEY
```

- Omit `--hls` and `--mp4` to download originals and the best available encoded copy for videos without originals. The default destination is `./hovod-export`.
- Add `--dry-run` to list IDs, titles, states, source key presence and requested formats. This reads only catalog pages. It neither tests file availability nor writes files.
- Set `--concurrency 2` to process at most two assets at once (default 3, range 1–32). Each asset downloads one file at a time. Transient errors get up to three retries with exponential backoff and numeric Retry-After support.
- Run the same command again after interruption. Completed originals, MP4s and segments with matching sizes are reused. For signed downloads with a known size and strong ETag, keep the `.part` and `.part.etag` files together. The script requests the remaining bytes, checks the ETag and range before appending, and restarts if the host cannot resume safely. Retries renew signed URLs. A transfer times out after two minutes without data. Mutable metadata, tracks, custom thumbnails and playlists are refreshed. Size checks cannot detect a same-size replacement. Use a fresh directory after re-encoding or for an independent snapshot.
- Use one private directory per organization and one writer at a time. Export during a quiet period because requests share the organization’s rate limit with other clients. The API reads live data, and reruns leave old files on disk. Use the latest successful manifest as the inventory.

Unset the key with `unset HOVOD_API_KEY` and revoke temporary keys when done.

## Verify the result

Exit **0** means at least one video was saved or reused with no failures, or a dry run listed a nonempty catalog. Exit **1** means some items failed or no video was exported. An empty catalog also returns **1** in dry-run mode. Exit **2** means the export could not finish, for example because of invalid credentials or a catalog error. Check the exit code before relying on an existing manifest.

- `manifest.json` records the origin, organization ID (null for an empty library), export time, per-asset file paths and byte sizes, skipped files and failures. The printed summary separates `originals`, `derived` videos and `noSource` uploads. `nothingExported` means no video was saved or reused, even if metadata was written. `skipped` counts reused files. File and byte totals include these files and exclude the manifest and CSV. Paths use forward slashes on every platform.
- `analytics.csv` has one row per asset and UTC day with retained sessions. Columns are `assetId,date,sessions,views,uniqueViewers,watchTimeSec`. Empty days are omitted. Retention defaults to 400 days. There is no raw event log.
- `<id>/asset.json` contains the asset detail including custom metadata, settings and renditions, comments, individual reactions and available text tracks. Comment emails and viewer session identifiers are excluded. Tracks are also saved as `transcript.json`, `subtitles.vtt` and `chapters.json`. A custom thumbnail keeps its image extension, for example `thumbnail.jpg`.
- `<id>/source.mp4` contains original bytes, regardless of the input container. The manifest marks the asset `original: true`. Uploads still in `created`, and URL imports that failed before producing any output, are marked `noSource` and skipped without a failure, even if an upload URL reserved a storage key. Missing archived uploads produce failures.
- URL imports have no archived original. The script saves the highest-bitrate rendition as `download.mp4` automatically, falling back to the HLS ladder when that MP4 is unavailable. The manifest marks the asset `original: false`. The external source URL is never fetched. If processing has not produced any playable copy, retry after processing.
- `--mp4` saves `download.mp4` at the highest available bitrate. `--hls` saves the master playlist, variants and MPEG-TS segments under `hls/` for encoded assets. Ensure the instance’s public media URL and signed storage URLs are reachable from your machine.

The library export excludes generated posters and storyboard sprites and VTTs, per-session analytics (including device, country, referrer, quality and buffering), comment emails and reaction session IDs. It also excludes organization branding, name, slug, webhook configuration, members and roles, invitations, API key metadata, credentials, billing and server configuration. For full self-hosted disaster recovery use the [Docker guide](../DOCKER.md).

## Import a video into another Hovod

Make the exported original (or the derived `download.mp4` for a URL import) accessible to the destination worker at a temporary HTTPS URL. Keep it valid through processing. The [URL import restrictions](api-reference.md#4-import-from-a-url) exclude private addresses and embedded credentials. For private transfers use [direct upload](api-reference.md#3-direct-upload-through-the-api) instead.

With `jq`, a **write** key for the destination in `DEST_KEY`, and the temporary URL exported as `SOURCE_URL`, run the following for each asset. Set `ASSET` to its export directory.

```bash
set -euo pipefail
DEST=https://video.example.org
ASSET=./library/REPLACE_WITH_ASSET_ID
post() {
  curl -fsS -H "X-Api-Key: $DEST_KEY" -H 'Content-Type: application/json' \
    --data-binary @- "$DEST/v1/assets$1"
}
id=$(jq '.asset | {title, metadata: (.customMetadata // {})}' "$ASSET/asset.json" |
  post '' | jq -er '.data.id')
jq -n '{sourceUrl: env.SOURCE_URL}' | post "/$id/import"
echo '{}' | post "/$id/process"
```

Check the new asset in the destination dashboard before removing access to the URL. Import creates new asset and playback IDs and re-encodes the source. It does not restore engagement, analytics, text tracks, settings or existing links. Keep your local originals even after importing by URL.
