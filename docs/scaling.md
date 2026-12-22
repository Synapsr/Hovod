# Scaling and hardware

The worker logs its computed configuration at startup. Override the defaults with `WORKER_CONCURRENCY`, `FFMPEG_THREADS` and `DB_POOL_SIZE`.

## How auto-detection works

The worker reads the CPU core count and total RAM at startup, capped by cgroup v2 limits when available. RAM is measured in GiB.

```
Concurrency    = max(1, min( floor((RAM - 1 GiB) / 2.25 GiB), floor(cores / 4) ))
FFmpeg threads = max(1, floor(cores / concurrency))
DB pool        = max(5, concurrency * 2 + 2)
```

These threads are the share of a job when every slot is busy. A job that starts while other slots are free takes their cores too, so a single upload uses the whole machine. `FFMPEG_THREADS` turns this off and sets the number yourself.

| Machine | Concurrency | FFmpeg threads | DB pool |
|---------|-------------|----------------|---------|
| 2 cores, 4 GiB | 1 job | 2 | 5 |
| 4 cores, 8 GiB | 1 job | 4 | 5 |
| 8 cores, 16 GiB | 2 jobs | 4 | 6 |
| 16 cores, 32 GiB | 4 jobs | 4 | 10 |
| 32 cores, 64 GiB | 8 jobs | 4 | 18 |
| 8 cores, 4 GiB | 1 job | 8 | 5 |
| 16 cores, 8 GiB | 3 jobs | 5 | 8 |

Each job may use `(RAM - 1 GiB) / concurrency` for its encoders. The worker estimates the memory of every rendition and groups them so that they fit. A 1080p video in H.264 and AV1 needs about 2 GB and is encoded in one FFmpeg run. A 4K one takes 6.5 GB in one run, or three to four smaller runs on a server with less memory. Fewer runs are faster, because each run decodes the source again.

A single rendition cannot be split, and the worker accepts every video whatever the machine: plan 4 GB per job for 4K sources and 14 GB for 8K ones, or set [`VIDEO_MAX_RESOLUTION`](encoding.md#server-settings).

## Scratch space

Give each worker its own `WORK_DIR` (default `/data/tmp` in Docker). The worker checks for 4× the source size free before transcoding and 5× before downloading a source of known size. Allow for concurrent jobs.

## Encoding faster

A graphics card encodes many times faster than the CPU and is used automatically once the container can see it. The quality preset and the list of codecs matter almost as much: see [video encoding](encoding.md).

## Horizontal scaling (multiple workers)

The [split Compose example](../docker-compose.prod.yml) shares `uploads` for direct uploads. It also mounts the same `worker-tmp` volume on all replicas. Before scaling, remove the `worker-tmp:/data/tmp` mount so each container uses its own scratch space, or provide a separate volume per worker. The image removes `hovod-*` entries in `WORK_DIR` at boot.

Run as many `HOVOD_ROLE=worker` containers as you like against the same Redis queue — each auto-detects its own hardware, heterogeneous machines are fine:

```bash
docker compose -f docker-compose.prod.yml up -d --scale worker=3
```

## API scaling

Run several `HOVOD_ROLE=api` replicas behind a load balancer with the **same `JWT_SECRET`**. Share [direct uploads](uploads.md#direct-upload-archival) with all workers. The API pool defaults to `min(50, max(10, floor(RAM × 3)))` connections per replica, using `os.totalmem()` in GiB. Set `DB_POOL_SIZE` explicitly to stay within the database connection budget.
