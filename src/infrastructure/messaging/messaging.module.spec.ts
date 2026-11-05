import 'reflect-metadata';

import {
  type MicroserviceOptions,
  Transport
} from '@nestjs/microservices';

import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { MESSAGING_OPTIONS } from './messaging.constants.js';
import { MessagingModule } from './messaging.module.js';

async function createMessagingModule() {
  return Test
    .createTestingModule({
      imports: [ConfigModule.forRoot({ ignoreEnvFile: true }), MessagingModule]
    })
    .compile();
}

describe('MessagingModule', () => {
  beforeEach(() => {
    vi.stubEnv('KAFKA_BROKERS', 'localhost:19092');
    vi.stubEnv('KAFKA_CLIENT_ID', 'messaging-test');
    vi.stubEnv('KAFKA_GROUP_ID', 'messaging-test');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('registers native Kafka options through MessagingModule for bootstrap', async () => {
    const moduleRef = await createMessagingModule();

    try {
      const options = moduleRef.get<MicroserviceOptions>(MESSAGING_OPTIONS);

      expect(options).toEqual({
        transport: Transport.KAFKA,
        options: {
          client: {
            brokers: ['localhost:19092'],
            clientId: 'messaging-test',
            connectionTimeout: 5_000,
            requestTimeout: 30_000
          },
          consumer: { groupId: 'messaging-test' }
        }
      });
    } finally {
      await moduleRef.close();
    }
  });

  it('rejects invalid provider settings while compiling MessagingModule', async () => {
    vi.stubEnv('KAFKA_BROKERS', 'http://localhost:19092');

    const compile = async (): Promise<void> => {
      const moduleRef = await createMessagingModule();
      await moduleRef.close();
    };

    await expect(compile()).rejects.toThrow(/KAFKA_BROKERS/);
  });
});
