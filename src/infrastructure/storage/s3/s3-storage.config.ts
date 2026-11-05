import {
  plainToInstance,
  Transform,
} from 'class-transformer';

import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  validateSync,
} from 'class-validator';

import { registerAs } from '@nestjs/config';
import { type S3StorageOptions } from '../storage.interface.js';

class S3StorageEnvironment {
  @Transform(({ value }) => value || null)
  @IsOptional()
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
    require_tld: false,
  })
  S3_ENDPOINT: string | null = null;

  @IsString()
  @IsNotEmpty()
  S3_REGION: string;

  @IsString()
  @IsNotEmpty()
  S3_BUCKET: string;

  @Transform(({ value }) =>
    value === 'true'
      ? true
      : value === 'false' || value === ''
        ? false
        : value,
  )
  @IsBoolean()
  S3_FORCE_PATH_STYLE: boolean = false;

  @Transform(({ value }) => typeof value === 'string'
    ? value.replace(/\/+$/, '')
    : value
  )
  @IsUrl({
    protocols: ['http', 'https'],
    require_protocol: true,
    require_tld: false,
  })
  @Matches(/^[^?#]*$/, {
    message: 'STORAGE_PUBLIC_BASE_URL must not have a query string or fragment',
  })
  STORAGE_PUBLIC_BASE_URL: string;
}

export default registerAs('s3', (): S3StorageOptions => {
  const env = plainToInstance(S3StorageEnvironment, process.env);

  const errors = validateSync(env);

  if (errors.length > 0) {
    const messages = errors.flatMap((error) => Object.values(error.constraints ?? {}));

    throw new Error(`Invalid S3 storage config:\n- ${messages.join('\n- ')}`);
  }

  return {
    provider: 's3',
    publicBaseUrl: env.STORAGE_PUBLIC_BASE_URL,
    options: {
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      bucket: env.S3_BUCKET,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
    },
  };
});
