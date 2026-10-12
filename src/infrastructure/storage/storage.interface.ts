export interface PutObjectInput {
  key: string;
  body: Buffer;
  contentType: string;
  /** Defaults to `no-cache`. Pass a long max-age only for keys never overwritten. */
  cacheControl?: string;
}
