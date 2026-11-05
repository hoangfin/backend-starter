import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { OutboxEvent } from './entities/outbox-event.entity.js';
import { OutboxRepository } from './outbox.repository.js';
import { OutboxService } from './outbox.service.js';
import outboxConfig from './outbox.config.js';

@Module({
  imports: [
    ConfigModule.forFeature(outboxConfig),
    MikroOrmModule.forFeature([OutboxEvent])
  ],
  providers: [OutboxService, OutboxRepository],
  exports: [OutboxService]
})
export class OutboxModule {}
