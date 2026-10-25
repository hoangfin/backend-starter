import { type MicroserviceOptions } from '@nestjs/microservices';
import { registerAs } from '@nestjs/config';
import loadKafkaConfig from './kafka/kafka-message-broker.config.js';

export default registerAs(
  'message-broker',
  (): MicroserviceOptions => loadKafkaConfig()
);
