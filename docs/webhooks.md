# Webhooks

Receive a JSON POST when transcoding finishes or fails, or when an asset is deleted.

## Configure a receiver

Set `WEBHOOK_URL` (instance-wide) and/or an organization's `webhookUrl` (`PATCH /v1/orgs/:orgId`) to receive events. In a split deployment set the global URL on both the API and worker.

```json
{ "type": "asset.ready", "data": { "assetId": "a1b2c3d4e5f6", "playbackId": "p1b2c3d4e5f6g7h8", "duration": 90 }, "timestamp": "2026-09-04T12:05:30.000Z" }
```

## Events

| `type` | When |
|--------|------|
| `asset.ready` | Transcoding finished and playback is available (`assetId`, `playbackId`, `duration` in seconds) |
| `asset.error` | Transcoding failed (`assetId`, `errorMessage`) |
| `asset.deleted` | An asset was deleted (`assetId`, `title`) |

For transcription, subtitle and chapter status, read `data.aiJob` from `GET /v1/assets/:id`. An asset can be playable even if transcription failed.

## Delivery

Delivery is asynchronous and never blocks the asset pipeline. Each request goes out over a fresh HTTPS connection (`User-Agent: Hovod-Webhook/1`): the target must use **https** and pass the SSRF guard, and the address is checked again when the connection opens, so a DNS change after validation cannot redirect it to a private network. The certificate is verified against the original hostname, redirects are not followed, the whole delivery (DNS, connection and response) must finish within **10 s**, and at most 16 KiB of the response is read. A non-2xx status, a timeout or a network error counts as a failure and is logged with the event type and the target's hostname only. **There are no retries yet**: durable delivery with backoff and a delivery log is on the roadmap.
