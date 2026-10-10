import { MikroORM } from '@mikro-orm/postgresql';
import { type INestApplication, VersioningType } from '@nestjs/common';

export async function configureApp(app: INestApplication): Promise<void> {
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  await app.get(MikroORM).connect();
}
