import { Injectable } from '@nestjs/common';
import { InvalidStorageKeyException } from './storage.exception.js';
import { StorageAdapter } from './storage.adapter.js';
import { type PutObjectInput } from './storage.interface.js';
import { StorageKey } from './storage-key.js';

const DEFAULT_CACHE_CONTROL = 'no-cache';

@Injectable()
export class StorageService {
  constructor(private readonly storageAdapter: StorageAdapter) {}

  async putObject(input: PutObjectInput, signal?: AbortSignal): Promise<void> {
    const { key, cacheControl = DEFAULT_CACHE_CONTROL, ...object } = input;

    const data = {
      ...object,
      key: StorageKey.parse(key).value,
      cacheControl,
    };
    return signal
      ? this.storageAdapter.putObject(data, signal)
      : this.storageAdapter.putObject(data);
  }

  async deleteObject(key: string, signal?: AbortSignal): Promise<void> {
    const canonicalKey = StorageKey.parse(key).value;
    return signal
      ? this.storageAdapter.deleteObject(canonicalKey, signal)
      : this.storageAdapter.deleteObject(canonicalKey);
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
