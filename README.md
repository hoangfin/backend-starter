

## Description


## Project setup

```bash
$ npm install

# local config, read by the app and docker compose
$ cp .env.example .env

# start infrastructure and wait for storage initialization
$ docker compose up -d --wait

# initialize application resources and start the API in watch mode
$ npm run start:dev
```

Compose starts the infrastructure services. `npm run start:dev` automatically runs `scripts/bootstrap.mjs` through
the `prestart:dev` hook to build the project and initialize application resources before starting the API watcher.
It stops if any preparation step fails.

Initialization scripts live in `scripts/init/`:

- `001.database.mjs` waits up to 60 seconds for PostgreSQL, applies pending migrations, and runs `DatabaseSeeder` from
  compiled JavaScript.
- `010.debezium.mjs` prepares PostgreSQL replication for Debezium after database initialization.
- `015.outbox.mjs` prepares the outbox publication and registers its Debezium connector.

Compose provisions development storage inside the SeaweedFS container through
its `post_start` hook. It runs `docker/seaweedfs/init.sh` to wait for the native
endpoints, create the configured bucket if missing, and apply public reads under
`public/`, preserving existing objects. The container becomes healthy only after
initialization succeeds. Provisioning reuses SeaweedFS's native shell and runs
independently of backend startup. See [storage setup](docs/storage.md).

## Kafka and Debezium

The development stack includes a transactional outbox backed by PostgreSQL, Debezium, and Kafka for durable event publishing. See the [Kafka and Debezium guide](docs/kafka-and-debezium.md) for usage and operation.

The [event contracts guide](docs/events.md) describes domain events, integration events, and their dispatch and publication guarantees.

## Background jobs

BullMQ and Redis connection settings are configured for feature queues. See the [BullMQ and Redis guide](docs/bullmq-and-redis.md) for setup, worker registration, and automated verification.

## Database seeding

Development startup seeds sample users automatically. Run `npm run seed:run` to seed manually. Seed definitions live
in [src/seeders/](src/seeders/).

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
