import {
  Module,
  ValidationPipe
} from '@nestjs/common';

import {
  ConfigModule,
  ConfigService
} from '@nestjs/config';

import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { APP_PIPE } from '@nestjs/core';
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
    BullModule.forRootAsync(bullmqConfig.asProvider()),
    AuthenticationModule.forRoot(),
    AuthorizationModule.forRoot(),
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
