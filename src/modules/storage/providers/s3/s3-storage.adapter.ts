import {
  DeleteObjectCommand,
  PutObjectCommand,
  type S3Client,
} from '@aws-sdk/client-s3';

import {
  Inject,
  Injectable,
} from '@nestjs/common';

import {
  isThrottlingError,
  isTransientError,
} from '@smithy/core/retry';

import { type ConfigType } from '@nestjs/config';
import { StorageException } from '../../storage.exception.js';
import { StorageAdapter } from '../../storage.adapter.js';
import s3Config from '../../../../infrastructure/s3/s3.config.js';
import { type PutObjectInput } from '../../storage.interface.js';
import { S3_STORAGE_CLIENT } from './s3-storage.client.js';

@Injectable()
export class S3StorageAdapter implements StorageAdapter {
  constructor(
    @Inject(s3Config.KEY)
    private readonly config: ConfigType<typeof s3Config>,

    @Inject(S3_STORAGE_CLIENT)
    private readonly client: S3Client,
  ) {}

  async putObject(input: Required<PutObjectInput>, signal?: AbortSignal): Promise<void> {
    const { key, body, contentType, cacheControl } = input;

    const putObjectCommand = new PutObjectCommand({
      Bucket: this.config.options.bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: cacheControl,
    });

    await call('Failed to store object', () => signal
      ? this.client.send(putObjectCommand, { abortSignal: signal })
      : this.client.send(putObjectCommand));
  }

  async deleteObject(key: string, signal?: AbortSignal): Promise<void> {
    const deleteObjectCommand = new DeleteObjectCommand({
      Bucket: this.config.options.bucket,
      Key: key,
    });

    await call('Failed to delete object', () => signal
      ? this.client.send(deleteObjectCommand, { abortSignal: signal })
      : this.client.send(deleteObjectCommand));
  }

  buildPublicUrl(urlPath: string): string {
    return `${this.config.publicBaseUrl}/${urlPath}`;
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
