# Docker Deployment Guide

Hovod ships as **one Docker image** — `synapsr/hovod` (also `ghcr.io/synapsr/hovod`) — that runs everything in a single container by default and can be split into API and worker containers for larger deployments. Start with the [quickstart](docs/quickstart.md).

## Deployment and operations

- [Deployment modes, ports and building from source](docs/deployment.md)
- [Environment variables, storage providers and secrets](docs/configuration.md)
- [Video encoding and graphics cards](docs/encoding.md)
- [Scaling and hardware](docs/scaling.md)
- [Backups and restore](docs/backups.md)
- [Upgrading](docs/upgrading.md)
- [Health checks and troubleshooting](docs/troubleshooting.md)
- [Inside the image](docs/architecture.md#inside-the-image)

## Upgrading a local stack

Moving from MinIO to RustFS? [Preserve credentials, back up and migrate your objects](docs/upgrading.md#upgrading-a-local-stack) before starting the new stack.
