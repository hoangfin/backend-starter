import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { ConfigService } from '@nestjs/config';
import { configureApp } from './configure-app.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  await configureApp(app);
  await app.init();
  await app.startAllMicroservices();

  const config = app.get(ConfigService);
  await app.listen(config.getOrThrow<number>('PORT'));
}

await bootstrap();
