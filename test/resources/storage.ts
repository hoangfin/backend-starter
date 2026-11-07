import {
  GenericContainer,
  type StartedTestContainer,
  Wait
} from 'testcontainers';

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { type TestResources } from './types.js';

const execFileAsync = promisify(execFile);

export const s3 = {
  AWS_ACCESS_KEY_ID: 'test-s3-access-key',
  AWS_SECRET_ACCESS_KEY: 'test-s3-secret-key',
  S3_REGION: 'us-east-1',
  S3_BUCKET: 'uploads',
};

export async function startStorage(resources: TestResources): Promise<StartedTestContainer> {
  const seaweedfs = await new GenericContainer('chrislusf/seaweedfs:4.46')
    .withNetwork(resources.network)
    .withNetworkAliases('seaweedfs')
    .withEnvironment(s3)
    .withCommand([
      'server',
      '-ip=seaweedfs',
      '-ip.bind=0.0.0.0',
      '-s3',
      '-s3.autoCreateBucket=false'
    ])
    .withExposedPorts(8333)
    .withWaitStrategy(Wait.forHttp('/', 8333).forStatusCode(403))
    .start();

  resources.containers.push(seaweedfs);

  await initializeStorage(seaweedfs);

  // Repeat setup to verify provisioning is safe for an existing bucket.
  await initializeStorage(seaweedfs);

  return seaweedfs;
}

async function initializeStorage(container: StartedTestContainer): Promise<void> {
  const s3Endpoint = `http://${container.getHost()}:${container.getMappedPort(8333)}`;

  await execFileAsync(process.execPath, ['./scripts/init/050.storage.mjs'], {
    env: {
      ...process.env,
      NODE_ENV: 'development',
      ...s3,
      S3_ENDPOINT: s3Endpoint,
      S3_FORCE_PATH_STYLE: 'true'
    }
  });
}
