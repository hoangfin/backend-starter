import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import kafkaMessagingConfig from './kafka/kafka-messaging.config.js';
import { MESSAGING_OPTIONS } from './messaging.constants.js';

@Module({
  imports: [ConfigModule.forFeature(kafkaMessagingConfig)],
  providers: [
    {
      provide: MESSAGING_OPTIONS,
      useExisting: kafkaMessagingConfig.KEY
    }
  ],
  exports: [MESSAGING_OPTIONS]
})
export class MessagingModule {}
