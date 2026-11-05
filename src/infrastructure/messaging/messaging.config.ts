import { type MicroserviceOptions } from '@nestjs/microservices';
import { registerAs } from '@nestjs/config';
import loadKafkaMessagingConfig from './kafka/kafka-messaging.config.js';

export default registerAs(
  'messaging',
  (): MicroserviceOptions => loadKafkaMessagingConfig()
);
