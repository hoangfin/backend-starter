import { InvalidStorageKeyException } from './exceptions/invalid-storage-key.exception.js';

export class StorageKey {
  private static readonly MAX_BYTES = 1024;

  // An empty segment comes from a leading, trailing or doubled slash. A "." or
  // ".." segment would make the public URL resolve to another object.
  private static readonly FORBIDDEN_SEGMENTS = new Set(['', '.', '..']);

  // Only keys under this prefix are publicly readable (the bucket policy).
  static readonly PUBLIC_PREFIX = 'public/';

  private constructor(readonly value: string) {}

  static parse(raw: string): StorageKey {
    const value = raw.normalize('NFC');

    if (value === '') {
      throw new InvalidStorageKeyException('it is empty');
    }

    // UTF-8 encoding turns any lone surrogate into U+FFFD, so two different
    // keys would become the same object.
    if (/\p{Cs}/u.test(value)) {
      throw new InvalidStorageKeyException('it is not well-formed Unicode');
    }

    if (Buffer.byteLength(value) > StorageKey.MAX_BYTES) {
      throw new InvalidStorageKeyException(
        `it is longer than ${StorageKey.MAX_BYTES} bytes`,
      );
    }

    if (/\p{Cc}/u.test(value)) {
      throw new InvalidStorageKeyException('it contains a control character');
    }

    if (StorageKey.hasForbiddenSegment(value)) {
      throw new InvalidStorageKeyException(
        'it has an empty, "." or ".." path segment',
      );
    }

    return new StorageKey(value);
  }

  private static hasForbiddenSegment(value: string): boolean {
    const segments = value.split('/');

    return segments.some((segment) =>
      StorageKey.FORBIDDEN_SEGMENTS.has(segment),
    );
  }

  get isPublic(): boolean {
    return this.value.startsWith(StorageKey.PUBLIC_PREFIX);
  }

  toUrlPath(): string {
    return this.value.split('/').map(encodeURIComponent).join('/');
  }
}
