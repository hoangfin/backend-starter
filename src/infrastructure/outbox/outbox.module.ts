import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { OutboxEvent } from './entities/outbox-event.entity.js';
import { OutboxAdapter } from './outbox.adapter.js';
import { OutboxService } from './outbox.service.js';
import { PostgresqlOutboxAdapter } from './postgresql/postgresql-outbox.adapter.js';
import outboxConfig from './outbox.config.js';

@Module({
  imports: [
    ConfigModule.forFeature(outboxConfig),
    MikroOrmModule.forFeature([OutboxEvent])
  ],
  providers: [
    OutboxService,
    {
      provide: OutboxAdapter,
      useClass: PostgresqlOutboxAdapter
    }
  ],
  exports: [OutboxService]
})
export class OutboxModule {}
