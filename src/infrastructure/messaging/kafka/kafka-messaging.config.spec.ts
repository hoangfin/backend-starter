import 'reflect-metadata';
import { Transport } from '@nestjs/microservices';
import loadKafkaMessagingConfig from './kafka-messaging.config.js';

interface UnsupportedBrokerCase {
  params: string;
}

interface InvalidEnvironmentCase {
  params: {
    variable: string;
    value: string;
  };
}

describe('loadKafkaMessagingConfig', () => {
  beforeEach(() => {
    vi.stubEnv('KAFKA_BROKERS', ' localhost:9092, kafka:29092 ');
    vi.stubEnv('KAFKA_CLIENT_ID', 'backend-test');
    vi.stubEnv('KAFKA_GROUP_ID', 'backend-test');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('loads Kafka settings and trims bootstrap addresses', () => {
    expect(loadKafkaMessagingConfig()).toEqual({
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

    expect(loadKafkaMessagingConfig()).toEqual({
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

    expect(() => loadKafkaMessagingConfig()).toThrow(/KAFKA_BROKERS/);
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

    expect(() => loadKafkaMessagingConfig()).toThrow(input.params.variable);
  });
});
