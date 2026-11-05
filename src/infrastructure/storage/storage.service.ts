import { Injectable } from '@nestjs/common';
import { InvalidStorageKeyException } from './storage.exception.js';
import { StorageAdapter } from './storage.adapter.js';
import { type PutObjectInput } from './storage.interface.js';
import { StorageKey } from './storage-key.js';

const DEFAULT_CACHE_CONTROL = 'no-cache';

@Injectable()
export class StorageService {
  constructor(private readonly storageAdapter: StorageAdapter) {}

  async putObject(input: PutObjectInput): Promise<void> {
    const { key, cacheControl = DEFAULT_CACHE_CONTROL, ...object } = input;

    await this.storageAdapter.putObject({
      ...object,
      key: StorageKey.parse(key).value,
      cacheControl,
    });
  }

  async deleteObject(key: string): Promise<void> {
    await this.storageAdapter.deleteObject(StorageKey.parse(key).value);
  }

  buildPublicUrl(key: string): string {
    const storageKey = StorageKey.parse(key);

    if (!storageKey.isPublic) {
      throw new InvalidStorageKeyException(
        `only keys under "${StorageKey.PUBLIC_PREFIX}" are publicly readable`,
      );
    }

    return this.storageAdapter.buildPublicUrl(storageKey.toUrlPath());
  }
}
