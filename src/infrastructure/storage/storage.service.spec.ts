import 'reflect-metadata';
import { Test, type TestingModule } from '@nestjs/testing';
import { InvalidStorageKeyException } from './exceptions/invalid-storage-key.exception.js';
import { StorageAdapter } from './storage.adapter.js';
import storageConfig from './storage.config.js';
import { StorageService } from './storage.service.js';

describe('StorageService', () => {
  let moduleRef: TestingModule;
  let storage: StorageService;

  const adapter = {
    putObject: vi.fn<StorageAdapter['putObject']>(),
    deleteObject: vi.fn<StorageAdapter['deleteObject']>(),
  } satisfies StorageAdapter;

  beforeEach(async () => {
    moduleRef = await Test.createTestingModule({
      providers: [
        StorageService,
        {
          provide: storageConfig.KEY,
          useValue: { publicBaseUrl: 'https://cdn.example.com/uploads' },
        },
        { provide: StorageAdapter, useValue: adapter },
      ],
    }).compile();

    storage = moduleRef.get(StorageService);
  });

  afterEach(async () => {
    vi.resetAllMocks();
    await moduleRef.close();
  });

  it('builds the public URL from the base URL and the encoded key', () => {
    expect(storage.buildPublicUrl('public/my photos/a.png')).toBe(
      'https://cdn.example.com/uploads/public/my%20photos/a.png',
    );
  });

  it('has no public URL for a key outside the public prefix', () => {
    expect(() => storage.buildPublicUrl('private/report.pdf')).toThrow(
      'only keys under "public/" are publicly readable',
    );
  });

  it('rejects an invalid key when building a public URL', () => {
    expect(() => storage.buildPublicUrl('public/../private/a.txt')).toThrow(
      InvalidStorageKeyException,
    );
  });

  it('stores a key outside the public prefix', async () => {
    await storage.putObject({
      key: 'private/report.pdf',
      body: Buffer.from('data'),
      contentType: 'application/pdf',
    });

    expect(adapter.putObject).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'private/report.pdf' }),
    );
  });

  describe('with a key in decomposed Unicode form', () => {
    const composed = 'public/café.png'.normalize('NFC');
    const decomposed = composed.normalize('NFD');

    it('differs from the composed form', () => {
      expect(decomposed).not.toBe(composed);
    });

    it('stores the object under the composed form', async () => {
      await storage.putObject({
        key: decomposed,
        body: Buffer.from('data'),
        contentType: 'image/png',
      });

      expect(adapter.putObject).toHaveBeenCalledWith(expect.objectContaining({ key: composed }));
    });

    it('deletes the object under the composed form', async () => {
      await storage.deleteObject(decomposed);

      expect(adapter.deleteObject).toHaveBeenCalledWith(composed);
    });
  });

  it('stores an object with no-cache when no cache policy is given', async () => {
    await storage.putObject({
      key: 'public/a.txt',
      body: Buffer.from('a'),
      contentType: 'text/plain',
    });

    expect(adapter.putObject).toHaveBeenCalledWith(
      expect.objectContaining({ cacheControl: 'no-cache' }),
    );
  });

  it('stores an object with the cache policy it is given', async () => {
    await storage.putObject({
      key: 'public/a.txt',
      body: Buffer.from('a'),
      contentType: 'text/plain',
      cacheControl: 'public, max-age=60',
    });

    expect(adapter.putObject).toHaveBeenCalledWith(
      expect.objectContaining({ cacheControl: 'public, max-age=60' }),
    );
  });

  it('rejects an invalid key on put without calling the provider', async () => {
    await expect(
      storage.putObject({
        key: 'public/../private/a.txt',
        body: Buffer.from('data'),
        contentType: 'text/plain',
      }),
    ).rejects.toBeInstanceOf(InvalidStorageKeyException);

    expect(adapter.putObject).not.toHaveBeenCalled();
  });

  it('rejects an invalid key on delete without calling the provider', async () => {
    await expect(storage.deleteObject('')).rejects.toBeInstanceOf(InvalidStorageKeyException);

    expect(adapter.deleteObject).not.toHaveBeenCalled();
  });
});
