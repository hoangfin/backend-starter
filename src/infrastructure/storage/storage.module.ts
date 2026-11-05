import {
  Inject,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';

import {
  S3_STORAGE_CLIENT,
  s3StorageClientProvider,
} from './s3/s3-storage.client.js';

import { ConfigModule } from '@nestjs/config';
import { S3StorageAdapter } from './s3/s3-storage.adapter.js';
import { StorageAdapter } from './storage.adapter.js';
import s3StorageConfig from './s3/s3-storage.config.js';
import { StorageService } from './storage.service.js';

@Module({
  imports: [ConfigModule.forFeature(s3StorageConfig)],
  providers: [
    StorageService,
    {
      provide: StorageAdapter,
      useClass: S3StorageAdapter,
    },
    s3StorageClientProvider,
  ],
  exports: [StorageService],
})
export class StorageModule implements OnApplicationShutdown {
  constructor(
    @Inject(S3_STORAGE_CLIENT)
    private readonly client: { destroy(): void },
  ) {}

  onApplicationShutdown(): void {
    this.client.destroy();
  }
}
