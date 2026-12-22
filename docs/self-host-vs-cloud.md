# Self-host vs Hovod Cloud

Hovod is one codebase and one Docker image. **Hovod Cloud is that image run with `HOVOD_CLOUD=true`** on infrastructure we operate. The video features are the same in both; Cloud adds subscriptions and plan quotas.

So the question is not *which product* but *who runs the servers*.

## What is identical

Everything a viewer or an editor touches:

- The HLS ladder up to 4320p (8K), based on your source, in H.264 and AV1, with HDR tone-mapping, scrubber previews and MP4 download.
- The dashboard, in all 25 languages, with every page and every setting.
- AI assistants (Claude, ChatGPT and other MCP clients), with the same permissions as the dashboard.
- The embeddable player and the `/watch` page, with all embed parameters, captions, chapters and branding.
- Session-based analytics, with the same metrics.
- AI transcription, subtitles and chapters. Self-hosters point Hovod at their own Whisper-compatible and language-model endpoints; Hovod Cloud has them configured.
- Comments and reactions.
- Organizations, roles, invitations, API keys and scopes.
- The video REST API, with the same routes and the same shapes. The only endpoints that do not exist in self-host are `/v1/billing/*`.
- The MIT licence. You can [export your library](export.md) from Hovod Cloud and upload it to your own instance, which re-encodes the files and assigns new playback IDs; update your embeds and watch links afterwards.

## What differs

| | Self-hosted | Hovod Cloud |
|---|---|---|
| **Who runs it** | You: one container (MariaDB and Redis included) and S3-compatible storage. Add a CDN or an email service as needed | We do, on managed hosting in the EU |
| **Quotas** | No plan quotas. File-size and API rate limits still apply | Monthly encoding and AI minutes, storage, API keys and seats per plan. See [pricing](https://hovod.dev/pricing/) |
| **Billing** | None | A monthly subscription per organization. When it lapses (7 days after a failed payment, or once canceled), the organization becomes read-only: videos keep playing, new uploads and processing are refused |
| **Storage and delivery** | Your bucket, optionally behind your CDN | Cloudflare R2 (EU jurisdiction) behind the Cloudflare CDN. Delivery is included in the plan |
| **Encoding settings** | Codecs, encoder (CPU or graphics card), quality and highest resolution, for the server or [one video at a time](encoding.md) | Chosen by us |
| **Backups and upgrades** | Yours: see [backups](backups.md) and [upgrading](upgrading.md) | Managed for you |
| **Email** | Optional ([Resend](configuration.md#email-optional-in-self-host)); without it, invitations are shared as links and password resets use the CLI | Configured |
| **Availability and support** | GitHub issues | 99.99% availability and email support, with priority on Business |

## Which one should you pick?

**Self-host** if you already run servers, want your videos and data on your own infrastructure, or prefer to own the stack. It is free under the MIT licence, with no plan quotas.

**Hovod Cloud** if you would rather not run encoding workers, database backups and a CDN yourself. Compare storage, encoding and AI allowances on the [pricing page](https://hovod.dev/pricing/).

**Both** is fine too: a self-hosted staging instance and a cloud production one run the same image and the same API, so a client written against one works against the other unchanged.

## Running your own paid service

`HOVOD_CLOUD=true` is not reserved for us — it is part of the MIT-licensed code, and [docs/cloud.md](cloud.md) is the complete operator guide: Stripe products and prices, the customer portal, Stripe webhook events, dunning policy, Resend, R2 + CDN, reconcile and a go-live checklist. Bring your own Stripe account and you can run a Hovod service of your own.

## See also

- [Quickstart](quickstart.md) — self-host in one `docker run`
- [Deployment modes](deployment.md) — every deployment mode
- [docs/cloud.md](cloud.md) — the operator guide for paid mode
- [docs/configuration.md](configuration.md) — every environment variable
