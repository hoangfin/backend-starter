import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer
} from '@testcontainers/postgresql';

import { MikroORM } from '@mikro-orm/postgresql';
import { type TestResources } from './types.js';
import ormConfig from '../../src/mikro-orm.config.js';

export async function startPostgres(resources: TestResources): Promise<StartedPostgreSqlContainer> {
  const postgres = await new PostgreSqlContainer('postgres:18-alpine')
    .withNetwork(resources.network)
    .withNetworkAliases('postgres')
    .withCommand(['postgres', '-c', 'wal_level=logical'])
    .start();

  resources.containers.push(postgres);

  const orm = await MikroORM.init({
    ...ormConfig,
    clientUrl: postgres.getConnectionUri()
  });

  try {
    await orm.migrator.up();
  } finally {
    await orm.close();
  }

  return postgres;
}

