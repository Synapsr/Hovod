# Player and embed parameters

`/embed/*` is served as a standalone, lightweight bundle — third-party pages never download the dashboard. The player uses [hls.js](https://github.com/video-dev/hls.js) and falls back to native HLS on iPhone Safari. It starts at the quality its bandwidth estimate allows (the browser's last measurement, else its network hint; a connection the browser currently reports as slow caps both), never above what the player's size can show, then adapts. A ready-made public page is also available at `/watch/:playbackId`; it accepts the same `t` parameter (e.g. `/watch/p1b2c3d4e5f6g7h8?t=90`, what its **Share** dialog's "Start at" option produces).

## Embed a video

```
<APP_URL>/embed/:playbackId
```

A playback is counted as a view only once one second has actually been played; opening a link with `t` and leaving without playing records nothing.

Size the iframe with the video's aspect ratio (the dashboard's **Share** dialog generates this snippet with the real ratio); the player fills the iframe and letterboxes anything of a different ratio, so the frame never scrolls:

```html
<iframe
  src="https://app.example.com/embed/p1b2c3d4e5f6g7h8"
  title="Video player"
  style="aspect-ratio:16/9;width:100%;border:0"
  allow="autoplay; fullscreen; picture-in-picture"
  allowfullscreen
></iframe>
```

## Embed parameters

All optional query-string parameters, e.g. `/embed/p1b2c3d4e5f6g7h8?autoplay=1&muted=1&t=42&cc=1`.

| Parameter | Value | Description |
|-----------|-------|-------------|
| `autoplay` | `1` | Attempt to start immediately. Browsers block unmuted autoplay without a user gesture — when blocked, the player retries **muted**. The host page must grant it with `allow="autoplay"` |
| `muted` | `1` | Start muted (recommended with `autoplay=1`) |
| `loop` | `1` | Restart when the video ends (the replay screen is not shown) |
| `t` | seconds | Start position, e.g. `t=90` starts at 1:30. Capped at 24 h |
| `cc` | `1` | Show captions by default when the asset has AI subtitles. Without it captions start off (the viewer's last choice is remembered for the browser session) |
| `color` | `#rrggbb` | Accent colour (progress bar, active quality). Overrides the organization's primary colour. URL-encode the `#` as `%23` |
| `title` | text | Title overlay shown while the controls are visible (≤ 200 characters, URL-encoded) |

Unknown values are ignored; `1` and `true` are both accepted for flags.

## Controls

**Controls**: play/pause, seek bar (segmented by chapters when the asset has some), volume, captions, playback speed (0.5×–2×), quality (Auto or a fixed rendition), picture-in-picture where the browser supports it, and fullscreen. On narrow players speed, quality and picture-in-picture move into the Settings menu.

**Keyboard shortcuts** (when the player is focused): `Space`/`K` play-pause, `←`/`→` ±5 s, `J`/`L` ±10 s, `↑`/`↓` volume, `M` mute, `F` fullscreen, `C` captions, `0`–`9` seek to 0–90 %. On touch devices the first tap reveals the controls and the second toggles playback.

See [configuration](configuration.md#application) to restrict embedding with `EMBED_FRAME_ANCESTORS` or opt in to watch page indexing with `PUBLIC_PAGES_INDEXABLE`.
