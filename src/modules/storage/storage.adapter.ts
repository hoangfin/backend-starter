import { type PutObjectInput } from './storage.interface.js';

export abstract class StorageAdapter {
  abstract putObject(input: Required<PutObjectInput>, signal?: AbortSignal): Promise<void>;

  abstract deleteObject(key: string, signal?: AbortSignal): Promise<void>;

  abstract buildPublicUrl(urlPath: string): string;
}
