import {
  type INestApplication,
  type INestMicroservice
} from '@nestjs/common';

import {
  ConfigModule,
  ConfigService
} from '@nestjs/config';

import {
  type Consumer,
  KafkaJSConnectionError,
  type Producer
} from 'kafkajs';

import { type MicroserviceOptions } from '@nestjs/microservices';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { MessageBrokerModule } from '../src/infrastructure/message-broker/message-broker.module.js';

interface BrokerApplication {
  app: INestApplication;
  microservice: INestMicroservice;
}

async function createBrokerApplication(brokers: string): Promise<BrokerApplication> {
  vi.stubEnv('KAFKA_BROKERS', brokers);
  vi.stubEnv('KAFKA_CLIENT_ID', `message-broker-test-${randomUUID()}`);
  vi.stubEnv('KAFKA_GROUP_ID', `message-broker-test-${randomUUID()}`);

  const moduleRef = await Test
    .createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true
        }),
        MessageBrokerModule
      ]
    })
    .compile();

  const app = moduleRef.createNestApplication({ logger: false });
  const configService = app.get(ConfigService);

  const microservice = app.connectMicroservice<MicroserviceOptions>(
    configService.getOrThrow<MicroserviceOptions>('message-broker')
  );

  try {
    await app.init();

    return {
      app,
      microservice
    };
  } catch (error) {
    await app.close();
    throw error;
  }
}

function readTestBroker(variable: string): string {
  const broker = process.env[variable];

  if (!broker) {
    throw new Error(`${variable} must be supplied by the e2e global setup.`);
  }

  return broker;
}

describe('Message broker (e2e)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('connects to Kafka and disconnects both clients when the app closes', async () => {
    const { app, microservice } = await createBrokerApplication(readTestBroker('TEST_KAFKA_BROKERS'));
    const statuses: Array<string> = [];
    const disconnectedClients: Array<string> = [];
    const removeListeners: Array<() => void> = [];
    const subscription = microservice.status.subscribe((status) => statuses.push(status));

    try {
      await app.startAllMicroservices();

      const [, consumer, producer] = microservice.unwrap<[unknown, Consumer, Producer]>();

      removeListeners.push(
        consumer.on(consumer.events.DISCONNECT, () => {
          disconnectedClients.push('consumer');
        }),
        producer.on(producer.events.DISCONNECT, () => {
          disconnectedClients.push('producer');
        })
      );

      expect(statuses).toContain('connected');
    } finally {
      try {
        await app.close();
      } finally {
        subscription.unsubscribe();

        for (const removeListener of removeListeners) {
          removeListener();
        }
      }
    }

    expect(statuses).toContain('disconnected');
    expect(disconnectedClients.toSorted()).toEqual(['consumer', 'producer']);
  }, 30_000);

  it('rejects startup when the configured Kafka broker is unavailable', async () => {
    const rejectingBrokerServer = createServer((socket) => socket.destroy());

    try {
      await new Promise<void>((resolve, reject) => {
        rejectingBrokerServer.once('error', reject);
        rejectingBrokerServer.listen(0, '127.0.0.1', resolve);
      });

      const address = rejectingBrokerServer.address();

      if (address === null || typeof address === 'string') {
        throw new Error('The rejecting broker server did not bind a TCP port.');
      }

      const { app } = await createBrokerApplication(`127.0.0.1:${address.port}`);

      try {
        await expect(app.startAllMicroservices()).rejects.toMatchObject({
          name: 'KafkaJSNumberOfRetriesExceeded',
          cause: expect.any(KafkaJSConnectionError)
        });
      } finally {
        await app.close();
      }
    } finally {
      if (rejectingBrokerServer.listening) {
        await new Promise<void>((resolve, reject) => {
          rejectingBrokerServer.close((error) => {
            if (error) {
              reject(error);
              return;
            }

            resolve();
          });
        });
      }
    }
  }, 45_000);
});
