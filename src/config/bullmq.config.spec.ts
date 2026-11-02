import bullmqConfig from './bullmq.config.js';

describe('queues configuration', () => {
  beforeEach(() => {
    vi.stubEnv('REDIS_URL', 'redis://:test-password@localhost:6379/0');
    vi.stubEnv('QUEUE_PREFIX', 'test-app');
  });

  afterEach(() => vi.unstubAllEnvs());

  it('parses authenticated Redis connections with bounded producer retries', () => {
    expect(bullmqConfig()).toMatchObject({
      connection: {
        host: 'localhost',
        port: 6379,
        password: 'test-password',
        db: 0,
        connectTimeout: 5000,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false
      },
      prefix: 'test-app'
    });
  });

  it('enables TLS for rediss URLs', () => {
    vi.stubEnv('REDIS_URL', 'rediss://user:encoded%40password@redis.example.test:6380/2');

    expect(bullmqConfig().connection).toMatchObject({
      username: 'user',
      password: 'encoded@password',
      port: 6380,
      db: 2,
      tls: {}
    });
  });

  const invalidUrls = [
    '',
    'not-a-url',
    'https://redis.example.test',
    'redis://localhost/-1',
    'redis://localhost/abc',
    'redis://localhost/0?maxRetriesPerRequest=null',
    'redis://localhost/0#fragment',
    'redis://localhost:0/0'
  ];

  it.each(invalidUrls)('rejects invalid Redis URL %s without leaking credentials', (value) => {
    vi.stubEnv('REDIS_URL', value);
    expect(() => bullmqConfig()).toThrow('Invalid REDIS_URL');
  });

  it('rejects a prefix containing the Redis key separator', () => {
    vi.stubEnv('QUEUE_PREFIX', 'invalid:prefix');
    expect(() => bullmqConfig()).toThrow('Invalid QUEUE_PREFIX');
  });
});
