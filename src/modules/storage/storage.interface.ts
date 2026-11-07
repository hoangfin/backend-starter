export interface BaseStorageOptions {
  publicBaseUrl: string;
}

export interface S3StorageOptions extends BaseStorageOptions {
  provider: 's3';
  options: {
    endpoint: string | null;
    region: string;
    bucket: string;
    forcePathStyle: boolean;
  };
}

export type StorageOptions = S3StorageOptions;

export interface PutObjectInput {
  key: string;
  contentType: string;

  /**
   * A Buffer, not a stream: a stream can be read only once, so a caller couldn't
   * resend it after a retryable failure.
   */
  body: Buffer;

  /** Defaults to `no-cache`. Pass a long max-age only for keys never overwritten. */
  cacheControl?: string;
}
