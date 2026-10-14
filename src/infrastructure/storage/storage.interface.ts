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
