import { setTimeout as delay } from 'node:timers/promises';

if (process.env.NODE_ENV !== 'development') {
  throw new Error('Initialization requires NODE_ENV=development.');
}

const { MikroORM } = await import('@mikro-orm/postgresql');
const { default: config } = await import('../../dist/mikro-orm.config.js');

const DATABASE_READY_TIMEOUT_MS = 60_000;
const DATABASE_RETRY_INTERVAL_MS = 1_000;

const orm = await MikroORM.init({
  ...config,
  preferTs: false,
  driverOptions: {
    ...config.driverOptions,
    connectionTimeoutMillis: DATABASE_RETRY_INTERVAL_MS
  }
});

try {
  console.log('Waiting for the development database...');
  await waitForDatabase(orm, Date.now() + DATABASE_READY_TIMEOUT_MS);
  console.log('Applying pending migrations...');
  await orm.migrator.up();
  console.log('Running the development seed entry point...');
  await orm.seeder.seedString(orm.config.get('seeder').defaultSeeder);
  console.log('Development database is ready.');
} finally {
  await orm.close();
}

async function waitForDatabase(orm, deadline) {
  try {
    await orm.em
      .getConnection()
      .execute('select 1');
  } catch (error) {
    if (Date.now() >= deadline) {
      throw new Error('The development database was not ready within 60 seconds', {
        cause: error
      });
    }

    await delay(DATABASE_RETRY_INTERVAL_MS);
    await waitForDatabase(orm, deadline);
  }
}
