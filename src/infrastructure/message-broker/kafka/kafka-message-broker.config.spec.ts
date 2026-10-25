import 'reflect-metadata';
import { Transport } from '@nestjs/microservices';
import loadKafkaConfig from './kafka-message-broker.config.js';

describe('loadKafkaMessageBrokerConfig', () => {
  beforeEach(() => {
    vi.stubEnv('KAFKA_BROKERS', ' localhost:9092, kafka:29092 ');
    vi.stubEnv('KAFKA_CLIENT_ID', 'backend-test');
    vi.stubEnv('KAFKA_GROUP_ID', 'backend-test');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('loads Kafka settings and trims bootstrap addresses', () => {
    expect(loadKafkaConfig()).toEqual({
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

    expect(loadKafkaConfig()).toEqual({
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

  const unsupportedBrokers = [
    { brokers: '[::1]:9092' },
    { brokers: '::1:9092' },
    { brokers: 'localhost:9092,[2001:db8::1]:9092' }
  ];

  it.each(unsupportedBrokers)('rejects unsupported IPv6 bootstrap addresses: $brokers', (input) => {
    vi.stubEnv('KAFKA_BROKERS', input.brokers);

    expect(() => loadKafkaConfig()).toThrow(/KAFKA_BROKERS/);
  });

  const cases = [
    {
      variable: 'KAFKA_BROKERS',
      value: ''
    },
    {
      variable: 'KAFKA_BROKERS',
      value: 'localhost:9092,'
    },
    {
      variable: 'KAFKA_BROKERS',
      value: 'http://localhost:9092'
    },
    {
      variable: 'KAFKA_BROKERS',
      value: 'localhost'
    },
    {
      variable: 'KAFKA_BROKERS',
      value: 'localhost:99999'
    },
    {
      variable: 'KAFKA_BROKERS',
      value: 'localhost:9092/topic'
    },
    {
      variable: 'KAFKA_CLIENT_ID',
      value: ' '
    },
    {
      variable: 'KAFKA_GROUP_ID',
      value: ' '
    }
  ];

  it.each(cases)('rejects invalid $variable="$value" at startup', (input) => {
    vi.stubEnv(input.variable, input.value);

    expect(() => loadKafkaConfig()).toThrow(input.variable);
  });
});
