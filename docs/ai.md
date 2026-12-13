# AI captions and chapters

Point Hovod at a Whisper-compatible endpoint and a language model for chapter generation. Transcoding, transcription and chapter generation can all happen locally.

## Enable transcription and chapters

Set `AI_ENABLED=true`, `WHISPER_API_URL` and `WHISPER_API_KEY` on the API and worker. Use the full transcription endpoint. The worker requests segment timestamps and merges 10-minute audio chunks. Set `WHISPER_MODEL` on the worker if your server needs a model other than `whisper-1`.

For chapters, set `LLM_PROVIDER` and `LLM_API_KEY` on both services and `LLM_MODEL` on the worker. For a local OpenAI-compatible server set `LLM_PROVIDER=custom` and supply the base URL in `LLM_API_URL`. See [configuration](configuration.md#ai-processing-optional).

## Process a video

Check `aiAvailable` and `chaptersAvailable` in `GET /v1/config`. The API advertises chapters from the provider and key alone. The worker also needs a model. To override organization defaults, send this body to [`POST /v1/assets/:id/process`](api-reference.md#processing):

```json
{ "aiOptions": { "transcription": true, "subtitles": true, "chapters": true } }
```

The player renders WebVTT subtitles and chapters. Edit the transcript and chapters from the dashboard. Reprocessing a ready asset re-encodes the video and temporarily interrupts playback.

## Local setup

This example requires a source checkout. Set `HOVOD_PORT` and `S3_PORT` to unused host ports if needed. Save this file in the repository root and run `node scripts/dev-env.mjs` once for a fresh checkout. This local example builds the current Hovod image, including the bucket initializer. It keeps the database, Redis, model servers and storage console off the host network. Hovod generates its own persistent JWT and database secrets in `hovod-data`.

```yaml
# docker-compose.sovereign.yml
x-storage: &storage
  S3_REGION: us-east-1
  S3_BUCKET: hovod-vod
  S3_ACCESS_KEY_ID: ${S3_ACCESS_KEY_ID:?Run node scripts/dev-env.mjs}
  S3_SECRET_ACCESS_KEY: ${S3_SECRET_ACCESS_KEY:?Run node scripts/dev-env.mjs}

services:
  hovod:
    build: .
    stop_grace_period: 60s
    ports:
      - "127.0.0.1:${HOVOD_PORT:-3000}:3000"
    volumes:
      - hovod-data:/data
    environment:
      <<: *storage
      APP_URL: http://localhost:${HOVOD_PORT:-3000}
      CORS_ORIGIN: http://localhost:${HOVOD_PORT:-3000}
      S3_ENDPOINT: http://rustfs:9000
      S3_PUBLIC_BASE_URL: http://localhost:${S3_PORT:-9000}/hovod-vod
      S3_PUBLIC_ENDPOINT: http://localhost:${S3_PORT:-9000}
      S3_FORCE_PATH_STYLE: "true"
      S3_PUBLIC_ACL: "false"
      AI_ENABLED: "true"
      WHISPER_API_URL: http://whisper:8000/v1/audio/transcriptions
      WHISPER_API_KEY: sk-local
      WHISPER_MODEL: Systran/faster-distil-whisper-large-v3
      LLM_PROVIDER: custom
      LLM_API_KEY: ollama
      LLM_MODEL: llama3.1
      LLM_API_URL: http://ollama:11434/v1
    depends_on:
      storage-init:
        condition: service_completed_successfully
      whisper:
        condition: service_started
      ollama:
        condition: service_started
    restart: unless-stopped

  rustfs:
    image: rustfs/rustfs:1.0.7@sha256:69bd3c4d8d79b74723bfd68c9fbd9085155d4d4b44a5a136d87502f3075cc68c
    ports:
      - "127.0.0.1:${S3_PORT:-9000}:9000"
    volumes:
      - rustfs-data:/data
    environment:
      RUSTFS_ACCESS_KEY: ${S3_ACCESS_KEY_ID}
      RUSTFS_SECRET_KEY: ${S3_SECRET_ACCESS_KEY}
      RUSTFS_CONSOLE_ENABLE: "false"
    restart: unless-stopped

  # Anonymous GetObject only under playback/* and settings/*.
  storage-init:
    build: .
    entrypoint: ["node", "apps/api/dist/init-dev-storage.js"]
    healthcheck:
      disable: true
    environment: *storage
    depends_on:
      - rustfs

  # ── Local Whisper (speech-to-text) ─────────────────────────
  whisper:
    image: fedirz/faster-whisper-server:latest-cpu
    # For GPU: image: fedirz/faster-whisper-server:latest-cuda
    volumes:
      - whisper-models:/root/.cache/huggingface
    # Uncomment for NVIDIA GPU acceleration:
    # deploy:
    #   resources:
    #     reservations:
    #       devices:
    #         - driver: nvidia
    #           count: 1
    #           capabilities: [gpu]
    restart: unless-stopped

  # ── Local LLM (chapter generation) ─────────────────────────
  ollama:
    image: ollama/ollama
    volumes:
      - ollama-models:/root/.ollama
    restart: unless-stopped

  # Pull the LLM model on first run
  ollama-init:
    image: ollama/ollama
    entrypoint: >
      sh -c "
        sleep 5 &&
        ollama pull llama3.1
      "
    environment:
      - OLLAMA_HOST=http://ollama:11434
    depends_on:
      ollama:
        condition: service_started

volumes:
  hovod-data:
  rustfs-data:
  whisper-models:
  ollama-models:
```

```bash
docker compose -p hovod-sovereign -f docker-compose.sovereign.yml up -d --build
```

Image builds and initial model downloads require network access. Wait for the model pull to finish (`docker compose -p hovod-sovereign -f docker-compose.sovereign.yml logs ollama-init`). Open **http://localhost:3000** and upload a video with transcription, subtitles and chapters enabled.

**GPU acceleration**: install the [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/install-guide.html), switch the whisper image to `fedirz/faster-whisper-server:latest-cuda` and uncomment the `deploy.resources` block.

**Model choices** include `Systran/faster-whisper-tiny`, `Systran/faster-distil-whisper-large-v3` and `Systran/faster-whisper-large-v3`. If you change the chapter model, update both `LLM_MODEL` and the `ollama pull` command.
