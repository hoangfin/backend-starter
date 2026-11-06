import {
  type INestApplication,
  VersioningType
} from '@nestjs/common';

import {
  DocumentBuilder,
  SwaggerModule
} from '@nestjs/swagger';

import { MikroORM } from '@mikro-orm/postgresql';
import { type ConfigType } from '@nestjs/config';
import { type MicroserviceOptions } from '@nestjs/microservices';
import kafkaConfig from './infrastructure/kafka/kafka.config.js';

export async function configureApp(app: INestApplication): Promise<void> {
  configureRouting(app);
  configureSwagger(app);
  await connectDatabase(app);
  configureKafkaTransport(app);
}

function configureRouting(app: INestApplication): void {
  app.setGlobalPrefix('api');

  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1'
  });
}

function configureSwagger(app: INestApplication): void {
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Backend Starter API')
    .setDescription('Backend Starter REST API')
    .setVersion('1.0')
    .addGlobalResponse({
      status: 'default',
      description: 'An error occurred while processing the request.',
      schema: {
        type: 'object',
        required: ['statusCode', 'message'],
        properties: {
          statusCode: { type: 'integer' },
          message: {
            oneOf: [
              { type: 'string' },
              {
                type: 'array',
                items: { type: 'string' }
              }
            ],
          },
          error: { type: 'string' },
        },
      },
    })
    .build();

  const documentFactory = () => SwaggerModule.createDocument(app, swaggerConfig);

  SwaggerModule.setup(
    'docs',
    app,
    documentFactory,
    { useGlobalPrefix: true }
  );
}

async function connectDatabase(app: INestApplication): Promise<void> {
  await app
    .get(MikroORM)
    .connect();
}

function configureKafkaTransport(app: INestApplication): void {
  const kafkaOptions = app.get<ConfigType<typeof kafkaConfig>>(kafkaConfig.KEY);

  app.connectMicroservice<MicroserviceOptions>(kafkaOptions);
}
