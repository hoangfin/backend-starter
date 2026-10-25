import {
  type INestApplication,
  VersioningType
} from '@nestjs/common';

import {
  DocumentBuilder,
  SwaggerModule
} from '@nestjs/swagger';

import { MikroORM } from '@mikro-orm/postgresql';
import { ConfigService } from '@nestjs/config';
import { type MicroserviceOptions } from '@nestjs/microservices';

export async function configureApp(app: INestApplication): Promise<void> {
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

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
            oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }],
          },
          error: { type: 'string' },
        },
      },
    })
    .build();

  const documentFactory = () => SwaggerModule.createDocument(app, swaggerConfig);

  SwaggerModule.setup('docs', app, documentFactory, { useGlobalPrefix: true });

  await app.get(MikroORM).connect();

  const configService = app.get(ConfigService);

  app.connectMicroservice<MicroserviceOptions>(configService.getOrThrow<MicroserviceOptions>('message-broker'));
}
