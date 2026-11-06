# BullMQ and Redis

BullMQ manages queueing, delayed jobs, retries, and worker coordination. Redis stores the queue data and coordination state. A running Node.js worker executes each job handler.

This project uses BullMQ's Redis backend through `@nestjs/bullmq`, with `ioredis` as the Redis client.

## Application integration

[AppModule](../src/app.module.ts) registers the native `BullModule.forRootAsync()` directly. It passes the validated [BullMQ configuration](../src/infrastructure/bullmq/bullmq.config.ts) using `BullModule.forRootAsync(bullmqConfig.asProvider())`. Nest's documented `.asProvider()` helper registers the `bullmq` configuration namespace and supplies its value to the options factory. There is no application wrapper module for BullMQ.

Feature modules register their own queues with `BullModule.registerQueue({ name: 'queue-name' })`. Producers use `@InjectQueue('queue-name')` and `Queue.add()`. Consumers extend `WorkerHost` and use `@Processor('queue-name')`. Both sides must use the same Redis database, queue prefix, and queue name.

Registering the shared configuration alone does not create a feature queue or start a worker. A processor registered in the API application runs in that API process. Running workers separately requires a dedicated entry point and Nest application context that imports the BullMQ configuration and the relevant consumer modules. That separate worker entry point has not been added by this setup.

## Local Redis connection

Install dependencies with `npm install`. For a new local environment, copy `.env.example` to `.env`; for an existing environment, add the missing settings:

```dotenv
REDIS_URL=redis://:dev-only-redis-password@localhost:6379/0
QUEUE_PREFIX=backend-starter
```

`6379` is the Redis port and `/0` selects logical database zero. The empty username uses Redis's default user with the supplied password. The example connects from the host machine. An application running in the Compose network uses `redis` as the hostname instead of `localhost`.

| Setting | Current behavior |
| --- | --- |
| `REDIS_URL` | Required. Accepts `redis://` or `rediss://` for TLS, optional credentials, and an optional nonnegative database number. Query parameters and fragments are rejected. URL-encode special characters in credentials. |
| `QUEUE_PREFIX` | Defaults to `backend-starter`. Accepts 1–64 letters, digits, underscores, or hyphens. Separate environments sharing Redis should use different prefixes. |

Start Redis:

```bash
docker compose up -d redis
```

The Compose service uses password authentication, AOF storage on the `redis-data` volume, `appendfsync everysec`, and `maxmemory-policy noeviction`.

## Connection and job defaults

The shared producer connection has a five-second connection timeout, `maxRetriesPerRequest: 1`, and `enableOfflineQueue: false`. These are Redis connection settings, separate from retrying a failed job. The connection timeout is not a deadline for executing a job.

Worker and `QueueEvents` connections use blocking operations and should use `maxRetriesPerRequest: null`. The consumer integration test explicitly sets this. Configure producer and consumer connection behavior for their respective roles rather than sharing a single client instance indiscriminately; see [BullMQ connections](https://docs.bullmq.io/guide/connections).

| Job option | Shared default |
| --- | --- |
| Attempts | Three total attempts: the first execution plus up to two retries. |
| Backoff | Exponential, starting with a one-second delay after the first failure. |
| Completed-job retention | Age threshold of 24 hours and count threshold of 1,000 per queue. |
| Failed-job retention | Age threshold of seven days and count threshold of 5,000 per queue. |

Retention cleanup runs lazily when jobs finish; the age settings are not exact deletion deadlines or a periodic cleanup service. See [BullMQ auto-removal](https://docs.bullmq.io/guide/queues/auto-removal-of-jobs).

Features may override these defaults. Handlers must account for repeated execution, and non-idempotent external operations need an appropriate retry policy. Keep secrets out of queue payloads and recorded errors.

## Tests

```bash
npm test -- src/infrastructure/bullmq/bullmq.config.spec.ts
npm run test:e2e -- test/bullmq.e2e-spec.ts
```

Configuration tests cover URL parsing, TLS, invalid settings, and producer connection defaults. The BullMQ e2e test checks that a job remains queued before a consumer starts, then verifies processing, retry, and completion through the Nest integration. It does not establish recovery after a Redis crash.

The e2e command uses the repository's shared Docker setup, which starts Redis and the other test infrastructure. Its Redis instance is isolated from the development Compose service.

## Deployment

Use deployment-specific credentials, network controls, TLS where required, and appropriate Redis persistence and recovery procedures. The example password is for local development. AOF with `everysec` can lose recent writes after a crash; the queue's Redis configuration alone does not guarantee lossless business delivery. See [BullMQ production guidance](https://docs.bullmq.io/guide/going-to-production).

See also [NestJS queue integration](https://docs.nestjs.com/application/queues).
