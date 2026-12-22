# Introduction

Hovod is an open-source, self-hosted alternative to [Mux](https://mux.com). Upload a video, get adaptive HLS renditions up to 8K in H.264 and AV1, and deliver them from your own infrastructure — with analytics, AI transcription, comments, an embeddable player and a dashboard in 25 languages included. Connect Claude, ChatGPT and other AI assistants through [MCP](mcp.md) to manage your videos in plain words.

## Video pipeline

| | |
|:--|:--|
| **Upload** through the dashboard or the REST API | **Transcode** automatically to adaptive HLS (360p → 4320p) |
| **Stream** with any HLS player or the built-in embeddable one | **Measure** with session-based analytics, retention and referrers |

## Two ways to run it

Self-host with one container and an S3 bucket, or use Hovod Cloud. Both run the same code. See [Self-host vs Cloud](self-host-vs-cloud.md) for the feature-by-feature comparison.

## Next steps

- [Run Hovod](quickstart.md) and upload your first video.
- [Upload through the API](uploads.md) and [embed the player](player.md).
- [Choose how videos are encoded](encoding.md): codecs, quality, CPU or graphics card.
- [Explore the architecture](architecture.md) or [run your own Cloud](cloud.md).
