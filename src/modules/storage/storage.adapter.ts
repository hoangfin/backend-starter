import { type PutObjectInput } from './storage.interface.js';

export abstract class StorageAdapter {
  abstract putObject(input: Required<PutObjectInput>): Promise<void>;

  abstract deleteObject(key: string): Promise<void>;

  abstract buildPublicUrl(urlPath: string): string;
}
