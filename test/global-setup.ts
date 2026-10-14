import { MikroORM } from '@mikro-orm/postgresql';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { GenericContainer, Wait } from 'testcontainers';
import config from '../src/mikro-orm.config.js';

const s3 = {
  AWS_ACCESS_KEY_ID: 'test-s3-access-key',
  AWS_SECRET_ACCESS_KEY: 'test-s3-secret-key',
  S3_REGION: 'us-east-1',
  S3_BUCKET: 'uploads',
};

export async function setup() {
  const [postgres, seaweedfs] = await Promise.all([
    new PostgreSqlContainer('postgres:18-alpine').start(),
    new GenericContainer('chrislusf/seaweedfs:4.46')
      .withEnvironment(s3)
      .withCommand(['server', '-s3', '-s3.autoCreateBucket=false'])
      .withExposedPorts(8333)
      .withCopyFilesToContainer([
        {
          source: 'scripts/storage-init.sh',
          target: '/storage-init.sh',
        },
      ])
      .withWaitStrategy(Wait.forHttp('/', 8333).forStatusCode(403))
      .start(),
  ]);

  const clientUrl = postgres.getConnectionUri();
  const orm = await MikroORM.init({ ...config, clientUrl });

  try {
    await orm.migrator.up();
  } finally {
    await orm.close();
  }

  const createBucket = await seaweedfs.exec(['sh', '/storage-init.sh'], {
    env: { ...s3, S3_ENDPOINT: 'http://127.0.0.1:8333' },
  });

  if (createBucket.exitCode !== 0) {
    throw new Error(`Creating the test bucket failed: ${createBucket.output}`);
  }

  const s3Endpoint = `http://${seaweedfs.getHost()}:${seaweedfs.getMappedPort(8333)}`;

  Object.assign(process.env, s3, {
    DATABASE_URL: clientUrl,
    S3_ENDPOINT: s3Endpoint,
    S3_FORCE_PATH_STYLE: 'true',
    STORAGE_PUBLIC_BASE_URL: `${s3Endpoint}/${s3.S3_BUCKET}`,
  });

  return async () => {
    await Promise.all([postgres.stop(), seaweedfs.stop()]);
  };
}
