import { setTimeout as delay } from 'node:timers/promises';

if (process.env.NODE_ENV !== 'development') {
  throw new Error('Initialization requires NODE_ENV=development.');
}

const {
  BucketAlreadyOwnedByYou,
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketPolicyCommand,
  S3Client
} = await import('@aws-sdk/client-s3');

const STORAGE_READY_TIMEOUT_MS = 60_000;
const STORAGE_RETRY_INTERVAL_MS = 1_000;
const bucket = requireEnvironment('S3_BUCKET');

const client = new S3Client({
  endpoint: requireEnvironment('S3_ENDPOINT'),
  region: requireEnvironment('S3_REGION'),
  forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
  maxAttempts: 1,
  requestHandler: {
    connectionTimeout: STORAGE_RETRY_INTERVAL_MS,
    requestTimeout: STORAGE_RETRY_INTERVAL_MS,
    throwOnRequestTimeout: true
  }
});

try {
  console.log('Waiting for development storage...');
  const bucketExists = await waitForStorage(Date.now() + STORAGE_READY_TIMEOUT_MS);

  if (!bucketExists) {
    try {
      await client.send(new CreateBucketCommand({ Bucket: bucket }));
    } catch (error) {
      if (!(error instanceof BucketAlreadyOwnedByYou)) {
        throw error;
      }
    }
  }

  await client.send(new PutBucketPolicyCommand({
    Bucket: bucket,
    Policy: JSON.stringify({
      Version: '2012-10-17',
      Statement: [{
        Effect: 'Allow',
        Principal: '*',
        Action: ['s3:GetObject'],
        Resource: [`arn:aws:s3:::${bucket}/public/*`]
      }]
    })
  }));

  console.log(`Bucket ${bucket} is ready`);
} finally {
  client.destroy();
}

function requireEnvironment(name) {
  const value = process.env[name];

  if (!value?.trim()) {
    throw new Error(`${name} is required for storage initialization`);
  }

  return value;
}

async function waitForStorage(deadline) {
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
    return true;
  } catch (error) {
    const status = error.$metadata?.httpStatusCode;

    if (status === 404) {
      return false;
    }

    if (status != null && status < 500 && status !== 429) {
      throw error;
    }

    if (Date.now() >= deadline) {
      throw new Error('Development storage was not ready within 60 seconds', {
        cause: error
      });
    }

    await delay(STORAGE_RETRY_INTERVAL_MS);
    return waitForStorage(deadline);
  }
}
