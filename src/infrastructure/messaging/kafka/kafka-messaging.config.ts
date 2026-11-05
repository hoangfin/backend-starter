import {
  ArrayNotEmpty,
  IsArray,
  IsNotEmpty,
  IsString,
  IsUrl,
  Matches,
  validateSync
} from 'class-validator';

import {
  plainToInstance,
  Transform
} from 'class-transformer';

import {
  type KafkaOptions,
  Transport
} from '@nestjs/microservices';

import { registerAs } from '@nestjs/config';

class KafkaMessagingEnvironment {
  @Transform(({ value }) => value
    .split(',')
    .map((broker: string) => broker.trim())
  )
  @IsArray()
  @ArrayNotEmpty()
  @IsUrl(
    {
      require_protocol: false,
      require_tld: false,
      require_port: true,
      disallow_auth: true
    },
    { each: true }
  )
  @Matches(/^[^:/?#@\s]+:\d+$/, {
    each: true,
    message: 'KAFKA_BROKERS must use hostname:port or IPv4:port; IPv6 literals are not supported by KafkaJS 2.2.4'
  })
  KAFKA_BROKERS = ['localhost:9092'];

  @Transform(({ value }) => value.trim())
  @IsString()
  @IsNotEmpty()
  KAFKA_CLIENT_ID = 'backend-starter';

  @Transform(({ value }) => value.trim())
  @IsString()
  @IsNotEmpty()
  KAFKA_GROUP_ID = 'backend-starter';
}

export default registerAs('kafka', (): KafkaOptions => {
  const env = plainToInstance(KafkaMessagingEnvironment, process.env);

  const errors = validateSync(env);

  if (errors.length > 0) {
    const messages = errors.flatMap((error) => Object.values(error.constraints ?? {}));

    throw new Error(`Invalid Kafka messaging config:\n- ${messages.join('\n- ')}`);
  }

  return {
    transport: Transport.KAFKA,
    options: {
      client: {
        brokers: env.KAFKA_BROKERS,
        clientId: env.KAFKA_CLIENT_ID,
        connectionTimeout: 5_000,
        requestTimeout: 30_000
      },
      consumer: { groupId: env.KAFKA_GROUP_ID }
    }
  };
});
