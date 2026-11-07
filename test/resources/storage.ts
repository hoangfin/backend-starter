import {
  GenericContainer,
  type StartedTestContainer,
  Wait
} from 'testcontainers';

import { type TestResources } from './types.js';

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
    .withCopyFilesToContainer([{
      source: './docker/seaweedfs/init.sh',
      target: '/setup/init.sh'
    }])
    .withHealthCheck({
      test: [
        'CMD-SHELL',
        'test -f /tmp/seaweedfs-initialized && curl -s --max-time 2 -o /dev/null -w "%{http_code}" http://127.0.0.1:8333/ | grep -qx 403'
      ],
      interval: 1_000,
      timeout: 3_000,
      retries: 60
    })
    .withWaitStrategy(Wait.forListeningPorts())
    .start();

  resources.containers.push(seaweedfs);

  await initializeStorage(seaweedfs);

  // Repeat setup to verify provisioning is safe for an existing bucket.
  await initializeStorage(seaweedfs);

  return seaweedfs;
}

async function initializeStorage(container: StartedTestContainer): Promise<void> {
  const result = await container.exec(['/bin/sh', '/setup/init.sh']);

  if (result.exitCode !== 0) {
    throw new Error(`SeaweedFS initialization failed: ${result.output}`);
  }
}
