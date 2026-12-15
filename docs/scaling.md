# Scaling and hardware

The worker logs its computed configuration at startup. Override the defaults with `WORKER_CONCURRENCY`, `FFMPEG_THREADS` and `DB_POOL_SIZE`.

## How auto-detection works

The worker reads the CPU core count and total RAM at startup, capped by cgroup v2 limits when available. RAM is measured in GiB.

```
Concurrency    = max(1, min( floor((RAM - 1 GiB) / 2.25 GiB), floor(cores / 4) ))
FFmpeg threads = max(1, floor(cores / concurrency))
DB pool        = max(5, concurrency * 2 + 2)
```

| Machine | Concurrency | FFmpeg threads | DB pool |
|---------|-------------|----------------|---------|
| 2 cores, 4 GiB | 1 job | 2 | 5 |
| 4 cores, 8 GiB | 1 job | 4 | 5 |
| 8 cores, 16 GiB | 2 jobs | 4 | 6 |
| 16 cores, 32 GiB | 4 jobs | 4 | 10 |
| 32 cores, 64 GiB | 8 jobs | 4 | 18 |
| 8 cores, 4 GiB | 1 job | 8 | 5 |
| 16 cores, 8 GiB | 3 jobs | 5 | 8 |

The memory budget is 2.25 GiB per job: a 4K transcode peaks at about 2 GB of RAM, so when the worker runs several jobs, concurrent 4K jobs fit in memory. The worker always runs at least one job, so a host with less than about 3.25 GiB (1 GiB reserve + one job) can still run short on a single 4K transcode: give 4K workloads more memory, or set `WORKER_CONCURRENCY` yourself. Hosts whose concurrency is set by the CPU term (4 cores per job), as in the usual sizes above, keep the same number of jobs, so their 1080p throughput does not change; a host with many cores and little memory runs fewer jobs than before.

## Scratch space

Give each worker its own `WORK_DIR` (default `/data/tmp` in Docker). The worker checks for 3× the source size free before transcoding and 4× before downloading a source of known size. Allow for concurrent jobs.

## Horizontal scaling (multiple workers)

The [split Compose example](../docker-compose.prod.yml) shares `uploads` for direct uploads. It also mounts the same `worker-tmp` volume on all replicas. Before scaling, remove the `worker-tmp:/data/tmp` mount so each container uses its own scratch space, or provide a separate volume per worker. The image removes `hovod-*` entries in `WORK_DIR` at boot.

Run as many `HOVOD_ROLE=worker` containers as you like against the same Redis queue — each auto-detects its own hardware, heterogeneous machines are fine:

```bash
docker compose -f docker-compose.prod.yml up -d --scale worker=3
```

## API scaling

Run several `HOVOD_ROLE=api` replicas behind a load balancer with the **same `JWT_SECRET`**. Share [direct uploads](uploads.md#direct-upload-archival) with all workers. The API pool defaults to `min(50, max(10, floor(RAM × 3)))` connections per replica, using `os.totalmem()` in GiB. Set `DB_POOL_SIZE` explicitly to stay within the database connection budget.
