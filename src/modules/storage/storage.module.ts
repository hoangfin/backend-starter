import {
  Inject,
  Module,
  type OnApplicationShutdown,
} from '@nestjs/common';

import {
  S3_STORAGE_CLIENT,
  s3StorageClientProvider,
} from './providers/s3/s3-storage.client.js';

import { S3StorageAdapter } from './providers/s3/s3-storage.adapter.js';
import { StorageAdapter } from './storage.adapter.js';
import { StorageService } from './storage.service.js';

@Module({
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
