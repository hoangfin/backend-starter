import { Inject, Injectable } from '@nestjs/common';
import { type ConfigType } from '@nestjs/config';
import { InvalidStorageKeyException } from './exceptions/invalid-storage-key.exception.js';
import { StorageAdapter } from './storage.adapter.js';
import storageConfig from './storage.config.js';
import { type PutObjectInput } from './storage.interface.js';
import { StorageKey } from './storage-key.js';

const DEFAULT_CACHE_CONTROL = 'no-cache';

@Injectable()
export class StorageService {
  constructor(
    @Inject(storageConfig.KEY)
    private readonly config: ConfigType<typeof storageConfig>,
    private readonly adapter: StorageAdapter,
  ) {}

  async putObject({
    key,
    cacheControl = DEFAULT_CACHE_CONTROL,
    ...object
  }: PutObjectInput): Promise<void> {
    await this.adapter.putObject({
      ...object,
      key: StorageKey.parse(key).value,
      cacheControl,
    });
  }

  async deleteObject(key: string): Promise<void> {
    await this.adapter.deleteObject(StorageKey.parse(key).value);
  }

  buildPublicUrl(key: string): string {
    const storageKey = StorageKey.parse(key);

    if (!storageKey.isPublic) {
      throw new InvalidStorageKeyException(
        `only keys under "${StorageKey.PUBLIC_PREFIX}" are publicly readable`,
      );
    }

    return `${this.config.publicBaseUrl}/${storageKey.toUrlPath()}`;
  }
}
