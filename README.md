

## Description


## Project setup

```bash
$ npm install

# local config, read by the app and docker compose
$ cp .env.example .env

# start infrastructure and wait for service readiness
$ docker compose up -d --wait

# initialize application resources and start the API in watch mode
$ npm run start:dev
```

Compose starts the infrastructure services. `npm run start:dev` automatically runs `scripts/bootstrap.mjs` through
the `prestart:dev` hook to build the project and initialize application resources before starting the API watcher.
It stops if any preparation step fails.

Bootstrap and every script in `scripts/init/` require `NODE_ENV=development`.
Set it in your local `.env`, as shown in `.env.example`. Missing values and other
environments, including `test`, `staging`, and `production`, cause an error before
building or initializing resources. This also applies when running an individual
initialization script directly. The scripts preserve an existing environment
value; npm commands do not force it to development. Production migrations run
through the separate migration commands.

Initialization scripts live in `scripts/init/`:

- `001.database.mjs` waits up to 60 seconds for PostgreSQL, applies pending migrations, and runs `DatabaseSeeder` from
  compiled JavaScript.
- `010.debezium.mjs` prepares PostgreSQL replication for Debezium after database initialization.
- `015.outbox.mjs` prepares the outbox publication and registers its Debezium connector.
- `050.storage.mjs` waits for S3, creates the configured bucket if missing, and applies
  the public-read policy for objects under `public/`.

Compose starts SeaweedFS and checks that its S3 API responds. Development storage
is provisioned on the host by `050.storage.mjs` during application bootstrap,
using the S3 settings and AWS credentials from `.env`. Existing objects are
preserved, and the API watcher starts only after initialization succeeds. See
[storage setup](docs/storage.md).

## Kafka and Debezium

The development stack includes a transactional outbox backed by PostgreSQL, Debezium, and Kafka for durable event publishing. See the [Kafka and Debezium guide](docs/kafka-and-debezium.md) for usage and operation.

The [event contracts guide](docs/events.md) describes domain events, integration events, and their dispatch and publication guarantees.

## Background jobs

BullMQ and Redis connection settings are configured for feature queues. See the [BullMQ and Redis guide](docs/bullmq-and-redis.md) for setup, worker registration, and automated verification.

## Database seeding

Development startup runs the default seeder, which currently has no seed data. The [users module](docs/user-account-lifecycle.md) and its sample user seeder are inactive.

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

Swagger UI is available at `/api/docs`, and the OpenAPI JSON document at `/api/docs-json`. Both use the same host and
port as the app. The documented API routes include the `/api/v1` prefix.

Run this command while the app is running to generate TypeScript types from the OpenAPI document.

```bash
npm run contract:generate -- http://127.0.0.1:3000/api/docs-json
```

The command writes `packages/api-client/src/generated/schema.d.ts`. You can import the generated types from
`@backend-starter/api-client`. Use the running app's port if it differs from `3000`.

Mail delivery uses Resend; see [mail setup](docs/mail.md) for API keys, sender verification, retries, and manually run live tests.

## Formatting

```bash
# format TypeScript source and tests with Oxfmt
$ npm run format

# check formatting without changing files
$ npm run format:check
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

## Stay in touch

- Author - [Hoang Tran](https://www.linkedin.com/in/hoangfin/)
- Website - [Portfolio](https://hoangfin.com)

## License
