import {
  type INestApplication,
  type INestMicroservice
} from '@nestjs/common';

import {
  type Consumer,
  KafkaJSConnectionError,
  type Producer
} from 'kafkajs';

import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { MailService } from '../src/infrastructure/mail/mail.service.js';

interface MessagingApplication {
  app: INestApplication;
  microservice: INestMicroservice;
}

async function createMessagingApplication(brokers: string): Promise<MessagingApplication> {
  vi.stubEnv('MAIL_FROM', 'test@example.test');
  vi.stubEnv('RESEND_API_KEY', 're_local_test');
  vi.stubEnv('RESEND_BASE_URL', 'https://resend.invalid');
  vi.stubEnv('RESEND_DEBUG', 'false');
  vi.stubEnv('KAFKA_BROKERS', brokers);
  vi.stubEnv('KAFKA_CLIENT_ID', `messaging-test-${randomUUID()}`);
  vi.stubEnv('KAFKA_GROUP_ID', `messaging-test-${randomUUID()}`);

  const moduleRef = await Test
    .createTestingModule({
      imports: [AppModule]
    })
    .overrideProvider(MailService)
    .useValue({ send: vi.fn<MailService['send']>() } satisfies Pick<MailService, 'send'>)
    .compile();

  const app = moduleRef.createNestApplication({ logger: false });

  try {
    await configureApp(app);
    await app.init();

    const [microservice] = app.getMicroservices();

    if (!microservice) {
      throw new Error('Expected configureApp to register the messaging transport.');
    }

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

describe('Messaging (e2e)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('connects to Kafka and disconnects both clients when the app closes', async () => {
    const { app, microservice } = await createMessagingApplication(readTestBroker('TEST_KAFKA_BROKERS'));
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
    const { app } = await createMessagingApplication(readTestBroker('TEST_REJECTING_KAFKA_BROKER'));

    try {
      await expect(app.startAllMicroservices()).rejects.toMatchObject({
        name: 'KafkaJSNumberOfRetriesExceeded',
        cause: expect.any(KafkaJSConnectionError)
      });
    } finally {
      await app.close();
    }
  }, 45_000);
});
