import 'reflect-metadata';
import {
  ConfigModule,
  type ConfigType
} from '@nestjs/config';

import { Transport } from '@nestjs/microservices';
import { Test } from '@nestjs/testing';
import kafkaConfig from './kafka.config.js';

interface UnsupportedBrokerCase {
  params: string;
}

interface InvalidEnvironmentCase {
  params: {
    variable: string;
    value: string;
  };
}

describe('kafkaConfig', () => {
  beforeEach(() => {
    vi.stubEnv('KAFKA_BROKERS', ' localhost:9092, kafka:29092 ');
    vi.stubEnv('KAFKA_CLIENT_ID', 'backend-test');
    vi.stubEnv('KAFKA_GROUP_ID', 'backend-test');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('loads Kafka settings and trims bootstrap addresses', () => {
    expect(kafkaConfig()).toEqual({
      transport: Transport.KAFKA,
      options: {
        client: {
          brokers: ['localhost:9092', 'kafka:29092'],
          clientId: 'backend-test',
          connectionTimeout: 5_000,
          requestTimeout: 30_000
        },
        consumer: { groupId: 'backend-test' }
      }
    });
  });

  it('defaults to the local Compose broker when variables are absent', () => {
    delete process.env.KAFKA_BROKERS;
    delete process.env.KAFKA_CLIENT_ID;
    delete process.env.KAFKA_GROUP_ID;

    expect(kafkaConfig()).toEqual({
      transport: Transport.KAFKA,
      options: {
        client: {
          brokers: ['localhost:9092'],
          clientId: 'backend-starter',
          connectionTimeout: 5_000,
          requestTimeout: 30_000
        },
        consumer: { groupId: 'backend-starter' }
      }
    });
  });

  const unsupportedBrokerCases: Array<UnsupportedBrokerCase> = [
    { params: '[::1]:9092' },
    { params: '::1:9092' },
    { params: 'localhost:9092,[2001:db8::1]:9092' }
  ];

  it.each(unsupportedBrokerCases)('rejects unsupported IPv6 bootstrap addresses: $params', (input) => {
    vi.stubEnv('KAFKA_BROKERS', input.params);

    expect(() => kafkaConfig()).toThrow(/KAFKA_BROKERS/);
  });

  const cases: Array<InvalidEnvironmentCase> = [
    {
      params: {
        variable: 'KAFKA_BROKERS',
        value: ''
      }
    },
    {
      params: {
        variable: 'KAFKA_BROKERS',
        value: 'localhost:9092,'
      }
    },
    {
      params: {
        variable: 'KAFKA_BROKERS',
        value: 'http://localhost:9092'
      }
    },
    {
      params: {
        variable: 'KAFKA_BROKERS',
        value: 'localhost'
      }
    },
    {
      params: {
        variable: 'KAFKA_BROKERS',
        value: 'localhost:99999'
      }
    },
    {
      params: {
        variable: 'KAFKA_BROKERS',
        value: 'localhost:9092/topic'
      }
    },
    {
      params: {
        variable: 'KAFKA_CLIENT_ID',
        value: ' '
      }
    },
    {
      params: {
        variable: 'KAFKA_GROUP_ID',
        value: ' '
      }
    }
  ];

  it.each(cases)('rejects invalid $params.variable="$params.value" at startup', (input) => {
    vi.stubEnv(input.params.variable, input.params.value);

    expect(() => kafkaConfig()).toThrow(input.params.variable);
  });
});

async function createKafkaConfigModule() {
  return Test
    .createTestingModule({
      imports: [
        ConfigModule.forRoot({
          ignoreEnvFile: true,
          load: [kafkaConfig]
        })
      ]
    })
    .compile();
}

describe('Kafka config registration', () => {
  beforeEach(() => {
    vi.stubEnv('KAFKA_BROKERS', 'localhost:19092');
    vi.stubEnv('KAFKA_CLIENT_ID', 'kafka-test');
    vi.stubEnv('KAFKA_GROUP_ID', 'kafka-test');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('registers native Kafka options for bootstrap', async () => {
    const moduleRef = await createKafkaConfigModule();

    try {
      const options = moduleRef.get<ConfigType<typeof kafkaConfig>>(kafkaConfig.KEY);

      expect(options).toEqual({
        transport: Transport.KAFKA,
        options: {
          client: {
            brokers: ['localhost:19092'],
            clientId: 'kafka-test',
            connectionTimeout: 5_000,
            requestTimeout: 30_000
          },
          consumer: { groupId: 'kafka-test' }
        }
      });
    } finally {
      await moduleRef.close();
    }
  });

  it('rejects invalid Kafka settings while compiling the application config', async () => {
    vi.stubEnv('KAFKA_BROKERS', 'http://localhost:19092');

    const compile = async (): Promise<void> => {
      const moduleRef = await createKafkaConfigModule();
      await moduleRef.close();
    };

    await expect(compile()).rejects.toThrow(/KAFKA_BROKERS/);
  });
});
