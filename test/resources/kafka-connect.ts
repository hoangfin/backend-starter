import {
  GenericContainer,
  type StartedTestContainer,
  Wait
} from 'testcontainers';

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { type TestResources } from './types.js';

const execFileAsync = promisify(execFile);

export interface KafkaConnectSetup {
  resources: TestResources;
  brokers: string;
  clientUrl: string;
}

export async function startKafkaConnect(input: KafkaConnectSetup): Promise<StartedTestContainer> {
  const { resources, brokers, clientUrl } = input;

  const connect = await new GenericContainer('quay.io/debezium/connect:3.7.0.Final')
    .withNetwork(resources.network)
    .withNetworkAliases('kafka-connect')
    .withEnvironment({
      BOOTSTRAP_SERVERS: brokers,
      GROUP_ID: 'test-connect',
      CONFIG_STORAGE_TOPIC: 'test-connect-configs',
      OFFSET_STORAGE_TOPIC: 'test-connect-offsets',
      STATUS_STORAGE_TOPIC: 'test-connect-status',
      CONNECT_CONFIG_STORAGE_REPLICATION_FACTOR: '1',
      CONNECT_OFFSET_STORAGE_REPLICATION_FACTOR: '1',
      CONNECT_STATUS_STORAGE_REPLICATION_FACTOR: '1',
      CONNECT_OFFSET_STORAGE_PARTITIONS: '1',
      CONNECT_STATUS_STORAGE_PARTITIONS: '1',
      OFFSET_FLUSH_INTERVAL_MS: '1000',
      REST_HOST_NAME: '0.0.0.0',
      ADVERTISED_HOST_NAME: 'kafka-connect',
      KEY_CONVERTER: 'org.apache.kafka.connect.storage.StringConverter',
      VALUE_CONVERTER: 'org.apache.kafka.connect.json.JsonConverter',
      HEAP_OPTS: '-Xms128m -Xmx384m'
    })
    .withExposedPorts(8083)
    .withWaitStrategy(Wait.forHttp('/connector-plugins', 8083).forStatusCode(200))
    .withStartupTimeout(120_000)
    .start();

  resources.containers.push(connect);

  const connectUrl = `http://${connect.getHost()}:${connect.getMappedPort(8083)}`;

  for (const script of ['010.debezium.mjs', '015.outbox.mjs', '015.outbox.mjs']) {
    // Initialization order matters, and the repeat verifies idempotency.
    // oxlint-disable-next-line no-await-in-loop
    await execFileAsync(process.execPath, [`./scripts/init/${script}`], {
      env: {
        ...process.env,
        NODE_ENV: 'development',
        DATABASE_URL: clientUrl,
        KAFKA_CONNECT_URL: connectUrl
      }
    });
  }

  return connect;
}
