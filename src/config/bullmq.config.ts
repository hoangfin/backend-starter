import {
  Matches,
  ValidateBy,
  validateSync
} from 'class-validator';

import { type BullRootModuleOptions } from '@nestjs/bullmq';
import { plainToInstance } from 'class-transformer';
import { registerAs } from '@nestjs/config';

class BullmqEnvironment {
  @ValidateBy(
    {
      name: 'isRedisConnectionUrl',
      validator: { validate: isRedisConnectionUrl }
    },
    { message: 'Invalid REDIS_URL: expected redis:// or rediss:// URL with a nonnegative database number' }
  )
  REDIS_URL: string;

  @Matches(/^[A-Za-z0-9_-]{1,64}$/, {
    message: 'Invalid QUEUE_PREFIX: expected 1-64 letters, digits, underscores or hyphens'
  })
  QUEUE_PREFIX = 'backend-starter';
}

export default registerAs('bullmq', () => {
  const env = plainToInstance(BullmqEnvironment, process.env);
  const errors = validateSync(env, {
    validationError: {
      target: false,
      value: false
    }
  });

  if (errors.length > 0) {
    const messages = errors.flatMap((error) => Object.values(error.constraints ?? {}));

    throw new Error(`Invalid BullMQ config:\n- ${messages.join('\n- ')}`);
  }

  const url = new URL(env.REDIS_URL);

  return {
    connection: {
      host: url.hostname.replace(/^\[|\]$/g, ''),
      port: Number(url.port || 6379),
      db: Number(url.pathname.slice(1) || 0),
      ...(url.username !== '' && { username: decodeURIComponent(url.username) }),
      ...(url.password !== '' && { password: decodeURIComponent(url.password) }),
      ...(url.protocol === 'rediss:' && { tls: {} }),
      connectTimeout: 5_000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false
    },
    prefix: env.QUEUE_PREFIX,
    defaultJobOptions: {
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 1_000
      },
      removeOnComplete: {
        age: 86_400,
        count: 1_000
      },
      removeOnFail: {
        age: 604_800,
        count: 5_000
      }
    }
  } satisfies BullRootModuleOptions;
});

function isRedisConnectionUrl(value: unknown): boolean {
  if (typeof value !== 'string') {
    return false;
  }

  let url: URL;

  try {
    url = new URL(value);
    decodeURIComponent(url.username);
    decodeURIComponent(url.password);
  } catch {
    return false;
  }

  return ['redis:', 'rediss:'].includes(url.protocol)
    && url.hostname !== ''
    && url.search === ''
    && url.hash === ''
    && /^\/(?:\d+)?$/.test(url.pathname || '/')
    && Number(url.port || 6379) >= 1
    && Number(url.pathname.slice(1) || 0) <= 2_147_483_647;
}
