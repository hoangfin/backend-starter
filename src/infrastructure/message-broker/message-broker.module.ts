import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import messageBrokerConfig from './message-broker.config.js';

@Module({
  imports: [ConfigModule.forFeature(messageBrokerConfig)]
})
export class MessageBrokerModule {}
