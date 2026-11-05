import {
  GenericContainer,
  getContainerRuntimeClient,
  type StartedTestContainer,
  Wait
} from 'testcontainers';

import { createServer } from 'node:net';
import { type TestResources } from './types.js';

export interface KafkaResource {
  kafka: StartedTestContainer;
  kafkaBrokers: string;
}

export async function startKafka(resources: TestResources): Promise<KafkaResource> {
  const kafka = await new GenericContainer('apache/kafka:4.3.1')
    .withNetwork(resources.network)
    .withNetworkAliases('kafka')
    .withEnvironment({
      KAFKA_NODE_ID: '1',
      KAFKA_PROCESS_ROLES: 'broker,controller',
      KAFKA_LISTENERS: 'HOST://0.0.0.0:9092,INTERNAL://0.0.0.0:29092,CONTROLLER://0.0.0.0:9093',
      KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: 'HOST:PLAINTEXT,INTERNAL:PLAINTEXT,CONTROLLER:PLAINTEXT',
      KAFKA_INTER_BROKER_LISTENER_NAME: 'INTERNAL',
      KAFKA_CONTROLLER_LISTENER_NAMES: 'CONTROLLER',
      KAFKA_CONTROLLER_QUORUM_VOTERS: '1@kafka:9093',
      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: '1',
      KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR: '1',
      KAFKA_TRANSACTION_STATE_LOG_MIN_ISR: '1',
      KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS: '0'
    })
    .withCommand([
      'sh', '-c',
      [
        'echo "Waiting for Kafka test configuration";',
        'while [ ! -f /tmp/kafka-test-listeners ]; do sleep 0.1; done;',
        'read -r KAFKA_ADVERTISED_LISTENERS < /tmp/kafka-test-listeners;',
        'export KAFKA_ADVERTISED_LISTENERS;',
        'exec /etc/kafka/docker/run'
      ].join(' ')
    ])
    .withExposedPorts(9092)
    .withWaitStrategy(Wait.forLogMessage('Waiting for Kafka test configuration'))
    .withStartupTimeout(120_000)
    .start();

  resources.containers.push(kafka);

  const kafkaBrokers = `${kafka.getHost()}:${kafka.getMappedPort(9092)}`;

  // Docker assigns the host port before Kafka can advertise it and start.
  await kafka.copyContentToContainer([
    {
      content: `HOST://${kafkaBrokers},INTERNAL://kafka:29092\n`,
      target: '/tmp/kafka-test-listeners'
    }
  ]);

  const runtime = await getContainerRuntimeClient();

  await Wait
    .forSuccessfulCommand('/opt/kafka/bin/kafka-broker-api-versions.sh --bootstrap-server kafka:29092')
    .withStartupTimeout(120_000)
    .waitUntilReady(runtime.container.getById(kafka.getId()));

  return {
    kafka,
    kafkaBrokers
  };
}

export async function startRejectingKafkaBroker(resources: TestResources): Promise<string> {
  const server = createServer((socket) => socket.destroy());

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  resources.servers.push(server);
  const address = server.address();

  if (address === null || typeof address === 'string') {
    throw new Error('The rejecting broker server did not bind a TCP port.');
  }

  return `127.0.0.1:${address.port}`;
}
