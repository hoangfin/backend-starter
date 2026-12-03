import {
  Module,
  ValidationPipe
} from '@nestjs/common';

import {
  ConfigModule,
  ConfigService
} from '@nestjs/config';

import {
  APP_GUARD,
  APP_PIPE
} from '@nestjs/core';

import {
  ThrottlerGuard,
  ThrottlerModule
} from '@nestjs/throttler';

import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { PostgreSqlDriver } from '@mikro-orm/postgresql';
import { HealthModule } from './modules/health/health.module.js';
import { UsersModule } from './modules/users/users.module.js';
import mikroOrmConfig from './mikro-orm.config.js';
import { OutboxModule } from './modules/outbox/outbox.module.js';
import kafkaConfig from './infrastructure/kafka/kafka.config.js';
import { BullModule } from '@nestjs/bullmq';
import bullmqConfig from './infrastructure/bullmq/bullmq.config.js';
import resendConfig from './infrastructure/resend/resend.config.js';
import s3Config from './infrastructure/s3/s3.config.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [kafkaConfig, resendConfig, s3Config]
    }),
    ThrottlerModule.forRoot({
      throttlers: [
        {
          limit: 100,
          ttl: 60_000,
          blockDuration: 0
        }
      ],
      skipIf: (context) => context.getType() !== 'http'
    }),
    BullModule.forRootAsync(bullmqConfig.asProvider()),
    MikroOrmModule.forRootAsync({
      driver: PostgreSqlDriver,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        ...mikroOrmConfig,
        clientUrl: config.getOrThrow<string>('DATABASE_URL'),
      }),
    }),
    OutboxModule,
    HealthModule,
    UsersModule
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard
    },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
  ],
})
export class AppModule {}
