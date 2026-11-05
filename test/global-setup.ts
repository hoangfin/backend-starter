import {
  Network,
  type StartedTestContainer
} from 'testcontainers';

import {
  s3,
  startStorage
} from './resources/storage.js';

import {
  startKafka,
  startRejectingKafkaBroker
} from './resources/kafka.js';

import { type Server } from 'node:net';
import { startPostgres } from './resources/postgres.js';
import { startKafkaConnect } from './resources/kafka-connect.js';
import { type TestResources } from './resources/types.js';
import { startRedis } from './resources/redis.js';

export async function setup() {
  const network = await new Network().start();
  const containers: Array<StartedTestContainer> = [];

  const resources: TestResources = {
    network,
    containers,
    servers: []
  };

  try {
    const postgres = await startPostgres(resources);
    const redis = await startRedis(resources);
    const clientUrl = postgres.getConnectionUri();
    const seaweedfs = await startStorage(resources);
    const { kafka, kafkaBrokers } = await startKafka(resources);
    const rejectingKafkaBroker = await startRejectingKafkaBroker(resources);

    const connect = await startKafkaConnect({
      resources,
      brokers: 'kafka:29092',
      clientUrl
    });

    const connectUrl = `http://${connect.getHost()}:${connect.getMappedPort(8083)}`;
    const s3Endpoint = `http://${seaweedfs.getHost()}:${seaweedfs.getMappedPort(8333)}`;

    Object.assign(process.env, s3, {
      DATABASE_URL: clientUrl,
      REDIS_URL: `redis://:test-redis-password@${redis.getHost()}:${redis.getMappedPort(6379)}/0`,
      QUEUE_PREFIX: 'backend-starter-test',
      KAFKA_CONNECT_URL: connectUrl,
      TEST_KAFKA_CONTAINER_ID: kafka.getId(),
      TEST_KAFKA_BROKERS: kafkaBrokers,
      TEST_REJECTING_KAFKA_BROKER: rejectingKafkaBroker,
      S3_ENDPOINT: s3Endpoint,
      S3_FORCE_PATH_STYLE: 'true',
      STORAGE_PUBLIC_BASE_URL: `${s3Endpoint}/${s3.S3_BUCKET}`,
    });
  } catch (error) {
    await teardownWithFailure(resources, error);
  }

  return () => teardown(resources);
}

async function teardown(resources: TestResources): Promise<void> {
  const results = await Promise.allSettled([
    ...resources.containers.map(async (container) => container.stop()),
    ...resources.servers.map((server) => closeServer(server))
  ]);

  const errors: Array<unknown> = [];

  for (const result of results) {
    if (result.status === 'rejected') {
      errors.push(result.reason);
    }
  }

  try {
    await resources.network.stop();
  } catch (error) {
    errors.push(error);
  }

  if (errors.length > 0) {
    throw new AggregateError(errors, 'Failed to clean up e2e resources.', { cause: errors[0] });
  }
}

async function teardownWithFailure(resources: TestResources, error: unknown): Promise<never> {
  try {
    await teardown(resources);
  } catch (cleanupError) {
    throw new AggregateError(
      [error, cleanupError],
      'E2e setup failed and resource cleanup also failed.',
      { cause: error }
    );
  }

  throw error;
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}
