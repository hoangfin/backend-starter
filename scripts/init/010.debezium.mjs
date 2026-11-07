if (process.env.NODE_ENV !== 'development') {
  throw new Error('Initialization requires NODE_ENV=development.');
}

const { MikroORM } = await import('@mikro-orm/postgresql');
const { default: config } = await import('../../dist/mikro-orm.config.js');

const orm = await MikroORM.init({
  ...config,
  preferTs: false,
  driverOptions: {
    ...config.driverOptions,
    connectionTimeoutMillis: 5_000
  }
});

try {
  console.log('Preparing the development Debezium replication account...');

  const replicationSql = `
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dev-only-debezium-user') THEN
    CREATE ROLE "dev-only-debezium-user" WITH LOGIN REPLICATION PASSWORD 'dev-only-debezium-password';
  END IF;

  EXECUTE format('GRANT CONNECT ON DATABASE %I TO "dev-only-debezium-user"', current_database());

END
$$;

GRANT USAGE ON SCHEMA public TO "dev-only-debezium-user";
`;

  await orm.em
    .getConnection()
    .execute(replicationSql);

  console.log('Development Debezium database setup is ready.');
} finally {
  await orm.close();
}
