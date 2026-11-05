import {
  Test,
  type TestingModule,
} from '@nestjs/testing';

import { randomUUID } from 'node:crypto';
import { ConfigModule } from '@nestjs/config';
import { StorageException } from './../src/infrastructure/storage/storage.exception.js';
import { StorageModule } from './../src/infrastructure/storage/storage.module.js';
import { StorageService } from './../src/infrastructure/storage/storage.service.js';

async function createStorage(): Promise<TestingModule> {
  return Test
    .createTestingModule({
      imports: [ConfigModule.forRoot({ ignoreEnvFile: true }), StorageModule],
    })
    .compile();
}

function publicKey(name: string): string {
  return `public/e2e/${randomUUID()}/${name}`;
}

describe('Storage (e2e)', () => {
  let moduleRef: TestingModule;
  let storage: StorageService;

  beforeAll(async () => {
    moduleRef = await createStorage();
    storage = moduleRef.get(StorageService);
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  it('stores an object that its public URL serves with the given headers', async () => {
    const key = publicKey('hello.txt');

    await storage.putObject({
      key,
      body: Buffer.from('hello'),
      contentType: 'text/plain',
      cacheControl: 'public, max-age=60',
    });

    const response = await fetch(storage.buildPublicUrl(key));

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/plain');
    expect(response.headers.get('cache-control')).toBe('public, max-age=60');
    expect(await response.text()).toBe('hello');
  });

  it('serves a key with characters that need URL encoding', async () => {
    const key = publicKey('my file #1?.txt');

    await storage.putObject({
      key,
      body: Buffer.from('encoded'),
      contentType: 'text/plain',
      cacheControl: 'no-cache',
    });

    const response = await fetch(storage.buildPublicUrl(key));

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('encoded');
  });

  it('deletes an object so its public URL no longer serves it', async () => {
    const key = publicKey('deleted.txt');

    await storage.putObject({
      key,
      body: Buffer.from('bye'),
      contentType: 'text/plain',
      cacheControl: 'no-cache',
    });
    await storage.deleteObject(key);

    const response = await fetch(storage.buildPublicUrl(key));

    expect(response.status).toBe(404);
  });

  it('succeeds when deleting a key that does not exist', async () => {
    await expect(storage.deleteObject(publicKey('missing.txt'))).resolves.toBeUndefined();
  });

  it('wraps a provider failure in a StorageException that keeps the cause', async () => {
    vi.stubEnv('S3_BUCKET', `missing-${randomUUID()}`);
    let otherModuleRef: TestingModule | undefined;

    try {
      otherModuleRef = await createStorage();

      const result = otherModuleRef.get(StorageService).putObject({
        key: publicKey('orphan.txt'),
        body: Buffer.from('orphan'),
        contentType: 'text/plain',
        cacheControl: 'no-cache',
      });

      await expect(result).rejects.toBeInstanceOf(StorageException);
      await expect(result).rejects.toMatchObject({
        retryable: false,
        cause: { name: 'NoSuchBucket' },
      });
    } finally {
      vi.unstubAllEnvs();
      await otherModuleRef?.close();
    }
  });
});
