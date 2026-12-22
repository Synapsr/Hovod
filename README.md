<div align="center">

# Hovod

### The Open-Source Video Platform

**Stop paying per-minute for video infrastructure. Own your video pipeline.**

[![Docker](https://img.shields.io/badge/Docker-synapsr%2Fhovod-2496ED?style=for-the-badge&logo=docker)](https://hub.docker.com/r/synapsr/hovod)
[![GitHub Stars](https://img.shields.io/github/stars/Synapsr/Hovod?style=for-the-badge&logo=github)](https://github.com/Synapsr/Hovod)
[![License](https://img.shields.io/badge/License-MIT-green?style=for-the-badge)](LICENSE)

[Quick Start](#quick-start) &bull; [What you get](#what-you-get) &bull; [Deployment](docs/deployment.md) &bull; [API](docs/api-reference.md) &bull; [Configuration](docs/configuration.md) &bull; [Documentation](#documentation)

<br>

<a href="https://github.com/Synapsr/Hovod/releases/download/v2.0.0/hovod-2-launch-1080p60.mp4"><img src="docs/assets/hovod-2-launch-teaser.webp" alt="Hovod 2.0 launch film: open-source video hosting for your app" width="820"></a>

[Watch the 40-second launch film](https://github.com/Synapsr/Hovod/releases/download/v2.0.0/hovod-2-launch-1080p60.mp4)

</div>

---

## What is Hovod?

Hovod is an open-source, self-hosted alternative to [Mux](https://mux.com). Upload a video, get adaptive HLS renditions up to 8K, based on your source, and deliver them from your own infrastructure — with analytics, AI transcription, comments, an embeddable player and a dashboard in 25 languages included. Connect Claude, ChatGPT and other AI assistants through [MCP](docs/mcp.md) to manage your videos in plain words.

| | |
|:--|:--|
| **Upload** through the dashboard or the REST API | **Transcode** automatically to adaptive HLS (360p → 4320p) |
| **Stream** with any HLS player or the built-in embeddable one | **Measure** with session-based analytics, retention and referrers |

### Two ways to run it

|  | **Self-hosted** | **Hovod Cloud** |
|--|-----------------|-----------------|
| Price | **Free, forever** | Paid subscription — [see pricing](https://hovod.dev/pricing/) |
| Limits | **No plan quotas** and no phone-home. File-size and API rate limits still apply | Per-plan encoding / AI / storage quotas |
| Infrastructure | Yours: one container + an S3 bucket | Managed hosting in the EU: API, workers, database, CDN, backups |
| Code | This repository, MIT licensed | **The same code**, run with `HOVOD_CLOUD=true` |
| Support | GitHub issues | 99.99% availability and email support, with priority on Business |

The cloud is the identical open-source build with billing switched on: nothing here is crippled to sell it, and there is no "open core" edition. See **[docs/self-host-vs-cloud.md](docs/self-host-vs-cloud.md)** for the feature-by-feature comparison — and [docs/cloud.md](docs/cloud.md) if you want to run a paid Hovod service yourself.

---

## Quick Start

One image, everything included (API, worker, dashboard, database, queue). You only need **S3-compatible storage**.

Use your own [AWS S3 bucket](docs/storage/aws-s3.md) below, or follow the [quickstart](docs/quickstart.md) for other providers and local development.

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

---

## What you get

### Video pipeline

| Feature | Details |
|---------|---------|
| **Adaptive HLS ladder** | From 360p to **2160p (4K)** and **4320p (8K)**, based on your source |
| **[AV1 and H.264](docs/encoding.md)** | Every quality in both: AV1 looks the same with up to half the data, H.264 plays everywhere. HEVC optional |
| **CPU or graphics card** | x264, SVT-AV1 and x265, or NVIDIA, Intel and AMD cards, detected at boot. Codecs, encoder and quality are set per server or per video through the API |
| **Modern packaging** | 6-second fragmented MP4 segments, keyframes aligned across qualities, real measured `BANDWIDTH` / `RESOLUTION` / `CODECS` in the master playlist |
| **Difficult sources** | 10-bit, HEVC, ProRes, portrait, interlaced and variable frame rate files; HDR (PQ, HLG) is tone-mapped to SDR BT.709 |
| **Thumbnails** | Poster frame plus a bounded seek-preview sprite with a WebVTT timeline |
| **MP4 download** | One `download.mp4` remuxed from the best rendition, opt-in per video |
| **Hardware-adaptive** | Concurrency, encoder threads, memory per job and pool sizes derive from the CPU/RAM budget — cgroup v2 limits included |
| **Resilient jobs** | Idempotent transcodes, deterministic job ids, automatic retry with backoff, real FFmpeg stderr in `errorMessage`, a Retry button for anything that got stuck |

### Analytics

Session-based, no third-party tracker, no cookie banner needed.

Views (playback actually started, deduplicated per session, owner previews excluded), unique viewers, watch time, average watched, completion rate, a 10-point retention curve, engagement score, hourly/daily time series, peak hour, devices, quality distribution, buffering ratio, errors and top referrers — every tile answering the same `7d` / `30d` / `90d` / `all` window.

### AI (optional)

Point Hovod at any Whisper-compatible endpoint and any OpenAI-compatible LLM — hosted or **entirely local** (see [local setup](docs/ai.md#local-setup)):

- **Transcription** with timestamped segments (long files are chunked automatically)
- **WebVTT subtitles**, rendered by the player and editable from the dashboard
- **Chapters** generated from the transcript, editable and shown in the player

### Sharing & engagement

| Feature | Details |
|---------|---------|
| **Embeddable player** | `<iframe src=".../embed/:playbackId">` — a standalone bundle, not the dashboard. Quality selector, seek previews, captions, keyboard and touch controls, fullscreen, automatic recovery from network errors |
| **Embed parameters** | `?autoplay=1&muted=1&loop=1&t=90&cc=1&color=%23ff0055&title=…` |
| **Watch page** | A ready-made public page at `/watch/:playbackId` |
| **Comments & reactions** | Timestamped comments and emoji reactions on public pages, toggleable per video |
| **Per-video controls** | Downloads, transcript, chapters and comments each on or off |

### Teams & API

| Feature | Details |
|---------|---------|
| **Accounts & organizations** | Email/password auth, several orgs per user, owner / admin / member roles |
| **Invitations** | Invite by email (7-day token); with no mail provider the invite link is simply handed to the inviter |
| **Password reset** | By email, or from the CLI (`hovod-cli reset-password <email>`) when self-hosting without mail |
| **API keys** | Per-org keys with `read` / `read+write` scopes and optional expiry; revoked automatically when their creator leaves |
| **REST API** | Paginated listing, presigned and multipart uploads, URL import, playback, analytics, webhooks |
| **[AI assistants (MCP)](docs/mcp.md)** | Connect Claude, ChatGPT, Claude Code, VS Code, Codex and other MCP clients at `/mcp`, with OAuth sign-in, per-connection access levels and confirmation of irreversible actions |
| **Branding** | Organization logo, primary colour and theme, applied to the player and the public pages |
| **i18n** | Dashboard, sign-in and watch pages in 25 complete languages, with the language saved on each account |

---

## Documentation

| | Guides |
|---|---|
| Get started | [Introduction](docs/introduction.md) · [Quickstart](docs/quickstart.md) · [Self-host vs Cloud](docs/self-host-vs-cloud.md) |
| Deploy | [Deployment modes](docs/deployment.md) · [Configuration](docs/configuration.md) · [Video encoding](docs/encoding.md) · [Scaling and hardware](docs/scaling.md) · [Backups and restore](docs/backups.md) · [Upgrading](docs/upgrading.md) · [Troubleshooting](docs/troubleshooting.md) |
| Storage | [AWS S3](docs/storage/aws-s3.md) · [Cloudflare R2](docs/storage/cloudflare-r2.md) · [Backblaze B2](docs/storage/backblaze-b2.md) · [MinIO](docs/storage/minio.md) · [RustFS](docs/storage/rustfs.md) |
| Build | [API reference](docs/api-reference.md) · [Uploads](docs/uploads.md) · [Player and embed parameters](docs/player.md) · [Webhooks](docs/webhooks.md) · [Analytics](docs/analytics.md) · [AI captions and chapters](docs/ai.md) · [MCP](docs/mcp.md) · [Export](docs/export.md) |
| Architecture | [Architecture](docs/architecture.md) · [Local development](docs/deployment.md#local-development-without-docker-for-the-apps) |
| Run your own Cloud | [Operator guide](docs/cloud.md) |

---

## Roadmap

v2.1 ships what is in this README and nothing more — the list below is what we intend to build next, not what you are buying today.

| | Status |
|---|---|
| **Private videos** — playback restricted to signed-in viewers | Planned |
| **Signed playback URLs** — expiring, per-viewer tokens | Planned |
| **Custom player domain** — serve embeds from your own hostname | Planned |
| **Webhook retries** — durable delivery with backoff and a delivery log | Planned |
| **Yearly billing (cloud)** — two months free | Planned |

Playback ids are 16 random characters, so a video is unlisted-by-default today, but it is not access-controlled. Want to shape what comes next? [Open an issue](https://github.com/Synapsr/Hovod/issues).

---

## Contributing

Contributions are welcome — see **[CONTRIBUTING.md](CONTRIBUTING.md)** for the workflow, the coding conventions and how to add a database migration.

Security issues: please follow [SECURITY.md](SECURITY.md) rather than opening a public issue.

---

## License

[MIT](LICENSE) — free for personal and commercial use, self-hosted without limits.

---

<div align="center">

**If Hovod is useful to you, consider giving it a star!**

[![Star on GitHub](https://img.shields.io/github/stars/Synapsr/Hovod?style=social)](https://github.com/Synapsr/Hovod)

---

Built with FFmpeg, Fastify, and open-source spirit by [Synapsr](https://github.com/synapsr)

[Report Bug](https://github.com/Synapsr/Hovod/issues) &bull; [Request Feature](https://github.com/Synapsr/Hovod/issues) &bull; [Docker Guide](DOCKER.md) &bull; [Hovod Cloud](https://hovod.dev/pricing/)

</div>
