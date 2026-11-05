import { S3Client } from '@aws-sdk/client-s3';
import { type FactoryProvider } from '@nestjs/common';
import { type ConfigType } from '@nestjs/config';
import s3StorageConfig from './s3-storage.config.js';

export const S3_STORAGE_CLIENT = Symbol('S3_STORAGE_CLIENT');

export const createS3StorageClient = (config: ConfigType<typeof s3StorageConfig>): S3Client =>
  new S3Client({
    // S3-compatible providers often reject the SDK's default checksums, so send
    // and check them only where an operation requires it. An AWS endpoint set
    // here loses those integrity checks too.
    ...(config.options.endpoint && {
      endpoint: config.options.endpoint,
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    }),
    region: config.options.region,
    forcePathStyle: config.options.forcePathStyle,
    // An inactivity timeout, not requestTimeout: requestTimeout only logs a
    // warning by default, and as a fixed total it would cap upload size.
    requestHandler: {
      connectionTimeout: 3_000,
      socketTimeout: 30_000,
    },
    maxAttempts: 3,
    retryMode: 'standard',
  });

export const s3StorageClientProvider: FactoryProvider<S3Client> = {
  provide: S3_STORAGE_CLIENT,
  useFactory: createS3StorageClient,
  inject: [s3StorageConfig.KEY],
};
