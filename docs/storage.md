# Storage setup

Compose mounts `docker/seaweedfs/init.sh` into the SeaweedFS container and invokes
it through `post_start`, keeping the image's normal entrypoint. This requires
Docker Compose 2.30 or later.

The script waits up to 60 seconds for the local master, filer, and S3 endpoints.
It creates `S3_BUCKET` when absent and attaches an IAM policy to the anonymous
identity granting only `s3:GetObject` under `public/*`. Existing objects and
bucket metadata are preserved. No separate setup service, AWS CLI image, or
backend Node dependencies are required.

Start infrastructure and wait for readiness:

```bash
docker compose up -d --wait
```

The healthcheck requires both a responding S3 API and the readiness marker written
only after successful initialization. The script removes that marker before each
attempt, so failed setup cannot report healthy. To explicitly repeat setup:

```bash
docker compose exec seaweedfs /bin/sh /setup/init.sh
```

The script reads `S3_BUCKET` from the container environment and connects to the
master at `localhost:9333` and filer at `localhost:8888`. The backend's S3 endpoint
and credentials remain configured independently.

Backend settings and validation live in `src/infrastructure/s3/s3.config.ts`.
Runtime operations live in `src/modules/storage/`, with the S3 implementation
under `providers/s3/`. Backend startup does not provision storage. Production
resources and policies must be supplied by production infrastructure setup before
the backend uses them.

The storage E2E suite invokes the same script inside its single SeaweedFS container
and repeats initialization to verify an existing bucket is supported.
