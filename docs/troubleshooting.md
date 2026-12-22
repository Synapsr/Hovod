# Troubleshooting

Start with `docker logs hovod` and `docker ps` for the [all-in-one image](deployment.md#all-in-one). For Compose, use `docker compose logs` with the service name.

## Common problems

| Symptom | What to check |
|---------|---------------|
| Container exits immediately, exit code 78 | Configuration error — `docker logs hovod` lists the missing variables |
| `docker ps` shows `(unhealthy)` | `curl http://localhost:3000/health/ready`; database down or unreachable (`docker logs hovod`) |
| `s6-rc: warning: unable to start service mariadb` | MariaDB did not become ready within `S6_CMD_WAIT_FOR_SERVICES_MAXTIME`; look for InnoDB errors above it, check disk space |
| `Stored root password does not match the data directory — repairing` | Expected once after upgrading from 0.1.0 or after changing `MARIADB_ROOT_PASSWORD`; harmless |
| Worker restarts in a loop | `docker logs hovod \| grep worker` — usually S3 credentials or `REDIS_URL` |
| Processing is slow, or a video has no AV1 | [Encoding troubleshooting](encoding.md#troubleshooting) |
| Uploads fail in a split deployment | `UPLOAD_DIR` is not shared between API and worker, or use pre-signed uploads |

Process status for the all-in-one container:

```bash
docker top hovod
for s in api worker mariadb redis; do docker exec hovod s6-svstat /run/service/$s; done
```

For the local RustFS stack, check [storage initialization](storage/rustfs.md). For missing originals, check [direct upload archival](uploads.md#direct-upload-archival).

## Health check & restart policy

The image declares a `HEALTHCHECK` (every 30 s, 90 s start period, 3 retries):

- `allinone` / `api`: `GET /health/ready` must return 200 — it returns 503 when the database is unreachable
- `worker`: the supervised worker process must be up

`docker ps` shows `(healthy)` / `(unhealthy)`; orchestrators and load balancers can use `/health/ready` (readiness) and `/health/live` (liveness).

Always run with a restart policy: `--restart unless-stopped` (or `restart: unless-stopped` in Compose). Note that Docker does **not** restart a container because it became unhealthy — s6 already restarts crashed processes inside the container, and the restart policy covers the container itself (host reboot, OOM kill of PID 1). A missing variable detected by the boot hook exits with code 78 and would loop under a restart policy: check `docker logs` if the container keeps restarting.

---

## Shutdown behaviour

`docker stop` sends `SIGTERM` to s6, which brings the services down in reverse dependency order:

1. `api` and `worker` get `SIGTERM` and up to **30 s** to finish (a transcoding job in progress is interrupted and retried later by BullMQ)
2. The embedded services can now stop. Redis saves its snapshot and MariaDB performs a **normal shutdown** (`docker logs` shows `mysqld: Normal shutdown` ... `Shutdown complete`)

Docker's own kill timeout must be longer than that: use `docker stop -t 60 hovod` / `--stop-timeout 60` on `docker run` / `stop_grace_period: 60s` in Compose. The default 10 s can hard-kill MariaDB mid-shutdown (InnoDB recovers at the next boot, but it is slower and avoidable).
