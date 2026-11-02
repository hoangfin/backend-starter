import {
  GenericContainer,
  type StartedTestContainer,
  Wait
} from 'testcontainers';

import { type TestResources } from './types.js';

export async function startRedis(resources: TestResources): Promise<StartedTestContainer> {
  const redis = await new GenericContainer('redis:7-alpine')
    .withNetwork(resources.network)
    .withCommand(['redis-server', '--requirepass', 'test-redis-password', '--appendonly', 'yes', '--maxmemory-policy', 'noeviction'])
    .withExposedPorts(6379)
    .withWaitStrategy(Wait.forLogMessage('Ready to accept connections'))
    .start();

  resources.containers.push(redis);
  return redis;
}
