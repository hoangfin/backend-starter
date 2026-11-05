import 'reflect-metadata';
import s3StorageConfig from './s3-storage.config.js';

interface InvalidPublicUrlCase {
  scenario: string;
  params: string;
}

const invalidPublicUrlCases: Array<InvalidPublicUrlCase> = [
  {
    scenario: 'a query string',
    params: 'https://cdn.example.com/uploads?token=abc',
  },
  {
    scenario: 'a fragment',
    params: 'https://cdn.example.com/uploads#top',
  },
];

describe('s3StorageConfig', () => {
  beforeEach(() => {
    vi.stubEnv('S3_ENDPOINT', 'http://localhost:8333');
    vi.stubEnv('S3_REGION', 'us-east-1');
    vi.stubEnv('S3_BUCKET', 'uploads');
    vi.stubEnv('S3_FORCE_PATH_STYLE', 'true');
    vi.stubEnv('STORAGE_PUBLIC_BASE_URL', 'http://localhost:8333/uploads/');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('reads and converts the storage variables', () => {
    expect(s3StorageConfig()).toEqual({
      provider: 's3',
      publicBaseUrl: 'http://localhost:8333/uploads',
      options: {
        endpoint: 'http://localhost:8333',
        region: 'us-east-1',
        bucket: 'uploads',
        forcePathStyle: true,
      },
    });
  });

  it('treats an empty S3_ENDPOINT and S3_FORCE_PATH_STYLE as unset', () => {
    vi.stubEnv('S3_ENDPOINT', '');
    vi.stubEnv('S3_FORCE_PATH_STYLE', '');

    expect(s3StorageConfig().options).toMatchObject({
      endpoint: null,
      forcePathStyle: false,
    });
  });

  it('treats a missing S3_ENDPOINT as unset', () => {
    delete process.env.S3_ENDPOINT;

    expect(s3StorageConfig().options).toMatchObject({ endpoint: null });
  });

  it('treats a missing S3_FORCE_PATH_STYLE as false', () => {
    delete process.env.S3_FORCE_PATH_STYLE;

    expect(s3StorageConfig().options).toMatchObject({ forcePathStyle: false });
  });

  it('converts S3_FORCE_PATH_STYLE=false to false', () => {
    vi.stubEnv('S3_FORCE_PATH_STYLE', 'false');

    expect(s3StorageConfig().options).toMatchObject({ forcePathStyle: false });
  });

  it('rejects an S3_FORCE_PATH_STYLE other than true or false', () => {
    vi.stubEnv('S3_FORCE_PATH_STYLE', 'yes');

    expect(() => s3StorageConfig()).toThrow(/S3_FORCE_PATH_STYLE/);
  });

  it('rejects an S3_ENDPOINT that is not an http(s) URL', () => {
    vi.stubEnv('S3_ENDPOINT', 'localhost:8333');

    expect(() => s3StorageConfig()).toThrow(/S3_ENDPOINT/);
  });

  it('rejects an empty S3_REGION or S3_BUCKET', () => {
    vi.stubEnv('S3_REGION', '');
    vi.stubEnv('S3_BUCKET', '');

    expect(() => s3StorageConfig()).toThrow(/S3_REGION[\s\S]*S3_BUCKET/);
  });

  it.each(invalidPublicUrlCases)('rejects a STORAGE_PUBLIC_BASE_URL with $scenario', ({ params }) => {
    vi.stubEnv('STORAGE_PUBLIC_BASE_URL', params);

    expect(() => s3StorageConfig()).toThrow(
      /STORAGE_PUBLIC_BASE_URL must not have a query string or fragment/,
    );
  });

  it('rejects an empty STORAGE_PUBLIC_BASE_URL', () => {
    vi.stubEnv('STORAGE_PUBLIC_BASE_URL', '');

    expect(() => s3StorageConfig()).toThrow(/STORAGE_PUBLIC_BASE_URL/);
  });
});
