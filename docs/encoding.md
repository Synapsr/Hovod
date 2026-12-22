# Video encoding

The worker turns every upload into adaptive HLS. By default it publishes each quality twice: in **H.264**, which every device plays, and in **AV1**, which looks the same with less data: about half in 1080p. The player picks what its browser supports, so viewers with a recent browser download less and everyone can watch.

You can change the codecs, the encoder, the quality and the highest resolution, for the whole server or for one video.

## Server settings

Set these on the worker. All are optional.

| Variable | Default | Values |
|----------|---------|--------|
| `VIDEO_CODECS` | `h264,av1` | Comma-separated list of `h264`, `av1` and `hevc`. H.264 is always produced, even when it is not listed |
| `VIDEO_ENCODER` | `auto` | `auto`, `software`, `nvenc` or `vaapi`: what does the encoding, see [below](#cpu-or-graphics-card) |
| `VIDEO_QUALITY` | `balanced` | `fast`, `balanced` or `high`, see [below](#quality) |
| `VIDEO_MAX_RESOLUTION` | — | `360p`, `480p`, `720p`, `1080p`, `1440p`, `2160p` or `4320p`: the highest quality to produce, even from a larger source |

An invalid value stops the worker at boot with the list of accepted ones.

## One video at a time

`POST /v1/assets/:id/process` accepts the same choices in `encoding`. A field you leave out uses the server's setting.

```bash
curl -X POST "$HOVOD_URL/v1/assets/$ASSET_ID/process" \
  -H "X-Api-Key: $HOVOD_API_KEY" -H "Content-Type: application/json" \
  -d '{ "encoding": { "codecs": ["h264", "av1", "hevc"], "encoder": "nvenc", "quality": "high", "maxResolution": "1080p" } }'
```

The choices stay with the video and apply again when it is reprocessed. Send `"encoding": null` to go back to the server's settings.

`GET /v1/config` lists the accepted values in `encoding`, and `customizable` says whether this server lets API clients choose. They can when self-hosting and cannot in cloud mode, where encoding is paid by the operator; `ENCODING_OVERRIDES` (`true` or `false`, on the API) changes that. A refused choice answers `403 encoding_options_disabled`.

## Which codec

Same 1080p video of a person talking, encoded on the CPU with the default settings. The picture quality is measured with VMAF (100 is identical to the source):

| Codec | Average bitrate | VMAF | CPU time |
|-------|-----------------|------|----------|
| H.264 | 2,520 kbps | 96.8 | 1× |
| AV1 | 1,270 kbps | 96.4 | 0.8× |
| HEVC | 1,380 kbps | 96.3 | 2.2× |

- **H.264** plays everywhere. It is the only codec a video cannot be published without.
- **AV1** plays in Chrome, Edge, Firefox and Android, and on Apple devices with an AV1 decoder (iPhone 15 Pro, M3 and later). The saving grows with the resolution: about a quarter of the data in 360p, half in 1080p.
- **HEVC** is worth adding when many viewers use older Apple devices: they play it and not AV1. It costs the most CPU, so it is off by default.

Each codec adds a full set of files. H.264 and AV1 together take about 1.5 times the storage of H.264 alone. Set `VIDEO_CODECS=h264` to keep storage and encoding time to a minimum.

## CPU or graphics card

With `auto`, the worker uses a graphics card when it finds one that works, and the CPU otherwise. At boot it encodes a short test clip with every encoder and logs the ones that work:

```
[worker] Encoders: libx264, libsvtav1, libx265, h264_nvenc, hevc_nvenc, av1_nvenc
```

| `VIDEO_ENCODER` | Encoders |
|---|---|
| `software` | x264, SVT-AV1 and x265, on the CPU. Smallest files for a given quality |
| `nvenc` | NVIDIA cards. AV1 needs a GeForce RTX 40 series or later |
| `vaapi` | Intel and AMD cards on Linux. Experimental: file sizes vary from one card to the next |

A codec or a size the card does not support is encoded on the CPU, and so is a video whose encoding fails on the card. A card makes files about as large as the CPU does for H.264, slightly larger for AV1, many times faster.

**NVIDIA.** Install the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html) on the host and give the worker the card, video capability included:

```bash
docker run --gpus all -e NVIDIA_DRIVER_CAPABILITIES=compute,video,utility … synapsr/hovod:latest
```

```yaml
  worker:
    environment:
      NVIDIA_DRIVER_CAPABILITIES: compute,video,utility
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: 1
              capabilities: [gpu]
```

**Intel and AMD.** Pass the render device with `--device /dev/dri` (`devices: [/dev/dri]` in Compose). The image gives the worker access to it.

## Quality

Every encoder aims at a constant quality, with a ceiling per resolution so that streaming stays smooth. An easy video therefore weighs less than a difficult one.

| `VIDEO_QUALITY` | When to use it |
|---|---|
| `fast` | Large backlogs or small servers: about a third less CPU time, files slightly larger or slightly less sharp |
| `balanced` | The default |
| `high` | Best picture. About twice the CPU time and larger files |

| Quality | Fits in | H.264 ceiling | AV1 ceiling | HEVC ceiling |
|---------|---------|---------------|-------------|--------------|
| 360p | 640 × 360 | 1,000 kbps | 600 kbps | 650 kbps |
| 480p | 854 × 480 | 1,800 kbps | 1,080 kbps | 1,170 kbps |
| 720p | 1280 × 720 | 3,000 kbps | 1,800 kbps | 1,950 kbps |
| 1080p | 1920 × 1080 | 6,000 kbps | 3,600 kbps | 3,900 kbps |
| 1440p | 2560 × 1440 | 10,000 kbps | 6,000 kbps | 6,500 kbps |
| 2160p | 3840 × 2160 | 20,000 kbps | 12,000 kbps | 13,000 kbps |
| 4320p | 7680 × 4320 | 40,000 kbps | 24,000 kbps | 26,000 kbps |

A video gets every quality it fills on at least one side, and is never enlarged. Portrait videos use the same sizes turned upright: a 1080 × 1920 phone video is published in 1080p at full size. Small videos get a single 360p quality at their own size.

## What else the worker takes care of

- Variable frame rates become constant. Above 60 fps the rate is divided (120 becomes 60), and the 360p and 480p versions of a 50 or 60 fps video play at half its rate.
- HDR (PQ and HLG) becomes standard BT.709, interlaced sources are deinterlaced, and rotation and non-square pixels are applied.
- Audio is AAC 128 kbps in stereo.
- The metadata of the source, such as the place a phone recorded, is left out of public files.

## Reprocessing

Reprocess an existing video to give it the new codecs. Nothing is encoded again by itself after an upgrade or a change of settings: earlier videos keep playing as they are.

The video cannot be opened while it is being reprocessed. Viewers who already have it open can finish: the new run writes its own files, and the replaced ones are deleted 6 hours after it ends.

## Troubleshooting

**The card is not in the boot log.** Run `docker exec <container> nvidia-smi`. If it fails, the container has no access to the card. If it works and only the encoders are missing, check that `NVIDIA_DRIVER_CAPABILITIES` includes `video`.

**The video is ready but has no AV1.** The worker publishes a video without an optional codec rather than failing it. Look for `[encode] av1` in its log. Very small videos (a side under 64 pixels) are published in H.264 only.

**Encoding is slow.** Use `VIDEO_QUALITY=fast`, `VIDEO_CODECS=h264`, a graphics card, or [more workers](scaling.md#horizontal-scaling-multiple-workers).
