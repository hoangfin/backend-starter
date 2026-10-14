import { DeleteObjectCommand, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import { Inject, Injectable } from '@nestjs/common';
import { type ConfigType } from '@nestjs/config';
import { isThrottlingError, isTransientError } from '@smithy/core/retry';
import { StorageException } from '../exceptions/storage.exception.js';
import { StorageAdapter } from '../storage.adapter.js';
import storageConfig from '../storage.config.js';
import { type PutObjectInput } from '../storage.interface.js';
import { S3_STORAGE_CLIENT } from './s3-storage.client.js';

@Injectable()
export class S3StorageAdapter implements StorageAdapter {
  constructor(
    @Inject(storageConfig.KEY)
    private readonly config: ConfigType<typeof storageConfig>,
    @Inject(S3_STORAGE_CLIENT)
    private readonly client: S3Client,
  ) {}

  async putObject({
    key,
    body,
    contentType,
    cacheControl,
  }: Required<PutObjectInput>): Promise<void> {
    const putObjectCommand = new PutObjectCommand({
      Bucket: this.config.bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: cacheControl,
    });

    await call('Failed to store object', () => this.client.send(putObjectCommand));
  }

  async deleteObject(key: string): Promise<void> {
    const deleteObjectCommand = new DeleteObjectCommand({
      Bucket: this.config.bucket,
      Key: key,
    });

    await call('Failed to delete object', () => this.client.send(deleteObjectCommand));
  }
}

async function call<T>(failure: string, s3ClientOperation: () => Promise<T>): Promise<T> {
  try {
    return await s3ClientOperation();
  } catch (error) {
    throw new StorageException(failure, {
      cause: error,
      retryable: isRetryable(error),
    });
  }
}

function isRetryable(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const sdkError = error as Parameters<typeof isTransientError>[0];

  // isTransientError throws on a null error cause. Don't let that error replace
  // the original: treat it as not retryable.
  try {
    return isThrottlingError(sdkError) || isTransientError(sdkError);
  } catch {
    return false;
  }
}
