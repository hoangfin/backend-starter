import 'reflect-metadata';

import {
  createServer,
  type Server,
} from 'node:http';

import {
  Test,
  type TestingModule,
} from '@nestjs/testing';

import {
  S3_STORAGE_CLIENT,
  s3StorageClientProvider,
} from './s3-storage.client.js';

import { type S3Client } from '@aws-sdk/client-s3';
import s3Config from '../../../../infrastructure/s3/s3.config.js';
import { S3StorageAdapter } from './s3-storage.adapter.js';

function s3Error(code: string, message: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Error><Code>${code}</Code><Message>${message}</Message></Error>`;
}

// Answers like an S3 endpoint that fails in the way each key names.
const failingEndpoint = createServer((request, response) => {
  const { pathname } = new URL(request.url ?? '/', 'http://localhost');

  if (pathname.endsWith('/slow-down')) {
    response.writeHead(503, { 'content-type': 'application/xml' });
    response.end(s3Error('SlowDown', 'Please reduce your request rate.'));
  } else if (pathname.endsWith('/too-many-requests')) {
    response.writeHead(429, { 'content-type': 'application/xml' });
    response.end(s3Error('TooManyRequests', 'Too many requests.'));
  } else if (pathname.endsWith('/access-denied')) {
    response.writeHead(403, { 'content-type': 'application/xml' });
    response.end(s3Error('AccessDenied', 'Access Denied'));
  } else if (pathname.endsWith('/stalled')) {
    // Accepts the request and never answers.
  } else {
    request.socket.destroy();
  }
});

function listen(server: Server): Promise<string> {
  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();

      if (address === null || typeof address === 'string') {
        reject(new Error('Expected the server to listen on a TCP port'));
      } else {
        resolve(`http://127.0.0.1:${address.port}`);
      }
    });
  });
}

// The Node.js handler's own API, which the client's config type doesn't expose.
interface ConfigurableHandler {
  httpHandlerConfigs(): { socketTimeout?: number };
  updateHttpClientConfig(key: 'socketTimeout', value: number | undefined): void;
}

function isConfigurable(handler: object): handler is ConfigurableHandler {
  return 'httpHandlerConfigs' in handler && 'updateHttpClientConfig' in handler;
}

function close(server: Server): Promise<void> {
  server.closeAllConnections();

  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}

describe('S3StorageAdapter', () => {
  let moduleRef: TestingModule | null = null;
  let adapter: S3StorageAdapter;
  let client: S3Client;

  beforeAll(async () => {
    vi.stubEnv('AWS_ACCESS_KEY_ID', 'test-access-key');
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'test-secret-key');

    const endpoint = await listen(failingEndpoint);

    const testingModule = await Test
      .createTestingModule({
        providers: [
          S3StorageAdapter,
          s3StorageClientProvider,
          {
            provide: s3Config.KEY,
            useValue: {
              provider: 's3',
              publicBaseUrl: `${endpoint}/uploads`,
              options: {
                endpoint,
                region: 'us-east-1',
                bucket: 'uploads',
                forcePathStyle: true,
              },
            },
          },
        ],
      })
      .compile();

    moduleRef = testingModule;
    adapter = testingModule.get(S3StorageAdapter);
    client = testingModule.get(S3_STORAGE_CLIENT);
  });

  afterAll(async () => {
    try {
      if (moduleRef) {
        moduleRef.get<S3Client>(S3_STORAGE_CLIENT).destroy();
        await moduleRef.close();
      }
    } finally {
      vi.unstubAllEnvs();
      await close(failingEndpoint);
    }
  });

  function put(key: string): Promise<void> {
    return adapter.putObject({
      key,
      body: Buffer.from('data'),
      contentType: 'text/plain',
      cacheControl: 'no-cache',
    });
  }

  it('marks a slow-down reply as retryable', async () => {
    await expect(put('slow-down')).rejects.toMatchObject({
      name: 'StorageException',
      message: 'Failed to store object',
      retryable: true,
      cause: { name: 'SlowDown' },
    });
  });

  // A 429 is retryable only through the throttling check, unlike a 503.
  it('marks a too-many-requests reply as retryable', async () => {
    await expect(put('too-many-requests')).rejects.toMatchObject({
      name: 'StorageException',
      message: 'Failed to store object',
      retryable: true,
      cause: { name: 'TooManyRequests' },
    });
  });

  it('marks access denied as not retryable', async () => {
    await expect(put('access-denied')).rejects.toMatchObject({
      name: 'StorageException',
      message: 'Failed to store object',
      retryable: false,
      cause: { name: 'AccessDenied' },
    });
  });

  it('marks a dropped connection as retryable', async () => {
    await expect(put('dropped')).rejects.toMatchObject({
      name: 'StorageException',
      message: 'Failed to store object',
      retryable: true,
    });
  });

  it('wraps a failed delete', async () => {
    await expect(adapter.deleteObject('access-denied')).rejects.toMatchObject({
      name: 'StorageException',
      message: 'Failed to delete object',
      retryable: false,
      cause: { name: 'AccessDenied' },
    });
  });

  it('fails a stalled request as retryable instead of hanging', async () => {
    const handler: object = client.config.requestHandler;

    if (!isConfigurable(handler)) {
      throw new Error('Expected the client to use the Node.js HTTP handler');
    }

    const { socketTimeout } = handler.httpHandlerConfigs();

    expect(socketTimeout).toBeGreaterThan(0);

    // Shortened so the SDK's attempts time out within the test's own timeout.
    handler.updateHttpClientConfig('socketTimeout', 100);

    try {
      await expect(put('stalled')).rejects.toMatchObject({
        name: 'StorageException',
        retryable: true,
        cause: { name: 'TimeoutError' },
      });
    } finally {
      handler.updateHttpClientConfig('socketTimeout', socketTimeout);
    }
  });
});
