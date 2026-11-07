# Storage setup

Compose starts SeaweedFS with its normal entrypoint and a persistent data volume.
Its healthcheck waits for the S3 API to respond with `403` to an unsigned root
request. This confirms service readiness; application bootstrap provisions the
bucket and its public-read policy afterward.

Start infrastructure, then initialize application resources and run the API:

```bash
docker compose up -d --wait
npm run start:dev
```

The `prestart:dev` hook runs `scripts/bootstrap.mjs`, which executes the `.mjs`
files in `scripts/init/` in filename order. `050.storage.mjs` waits for S3 with a
60-second readiness deadline, creates `S3_BUCKET` if missing, and applies a bucket
policy allowing anonymous `s3:GetObject` only under `public/*`. Existing objects
and their metadata are preserved. Initialization errors stop bootstrap before
the API watcher starts.

To repeat storage setup without building or starting the application:

```bash
node --env-file-if-exists=.env ./scripts/init/050.storage.mjs
```

Set `NODE_ENV=development` in your local `.env` before running bootstrap or the
individual initializer. Other values and an unset `NODE_ENV` are rejected before
the S3 SDK loads or any storage requests are sent.

The script uses the installed AWS SDK and reads `S3_ENDPOINT`, `S3_REGION`,
`S3_BUCKET`, and `S3_FORCE_PATH_STYLE` from the environment. Credentials use the
SDK's normal credential resolution, including `AWS_ACCESS_KEY_ID` and
`AWS_SECRET_ACCESS_KEY` from `.env`.

Backend settings and validation live in `src/infrastructure/s3/s3.config.ts`.
Runtime operations live in `src/modules/storage/`, with the S3 implementation
under `providers/s3/`. Production resources and policies must be provisioned
before starting the production backend; production startup does not execute
development bootstrap.

The storage E2E fixture runs `scripts/init/050.storage.mjs` from the host against
its isolated SeaweedFS container. It repeats initialization to verify that an
existing bucket is supported. Neither Compose nor the fixture depends on files
under `docker/`.

The fixture sets `NODE_ENV=development` only for the initializer subprocess;
Vitest's own environment remains `test`.
