import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import messagingConfig from './messaging.config.js';

@Module({
  imports: [ConfigModule.forFeature(messagingConfig)]
})
export class MessagingModule {}
