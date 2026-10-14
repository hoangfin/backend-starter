import 'reflect-metadata';
import storageConfig from './storage.config.js';

describe('storageConfig', () => {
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
    expect(storageConfig()).toEqual({
      endpoint: 'http://localhost:8333',
      region: 'us-east-1',
      bucket: 'uploads',
      forcePathStyle: true,
      publicBaseUrl: 'http://localhost:8333/uploads',
    });
  });

  it('treats an empty S3_ENDPOINT and S3_FORCE_PATH_STYLE as unset', () => {
    vi.stubEnv('S3_ENDPOINT', '');
    vi.stubEnv('S3_FORCE_PATH_STYLE', '');

    expect(storageConfig()).toMatchObject({
      endpoint: null,
      forcePathStyle: false,
    });
  });

  it('treats a missing S3_ENDPOINT as unset', () => {
    delete process.env.S3_ENDPOINT;

    expect(storageConfig()).toMatchObject({ endpoint: null });
  });

  it('treats a missing S3_FORCE_PATH_STYLE as false', () => {
    delete process.env.S3_FORCE_PATH_STYLE;

    expect(storageConfig()).toMatchObject({ forcePathStyle: false });
  });

  it('converts S3_FORCE_PATH_STYLE=false to false', () => {
    vi.stubEnv('S3_FORCE_PATH_STYLE', 'false');

    expect(storageConfig()).toMatchObject({ forcePathStyle: false });
  });

  it('rejects an S3_FORCE_PATH_STYLE other than true or false', () => {
    vi.stubEnv('S3_FORCE_PATH_STYLE', 'yes');

    expect(() => storageConfig()).toThrow(/S3_FORCE_PATH_STYLE/);
  });

  it('rejects an S3_ENDPOINT that is not an http(s) URL', () => {
    vi.stubEnv('S3_ENDPOINT', 'localhost:8333');

    expect(() => storageConfig()).toThrow(/S3_ENDPOINT/);
  });

  it('rejects an empty S3_REGION or S3_BUCKET', () => {
    vi.stubEnv('S3_REGION', '');
    vi.stubEnv('S3_BUCKET', '');

    expect(() => storageConfig()).toThrow(/S3_REGION[\s\S]*S3_BUCKET/);
  });

  it.each([
    ['a query string', 'https://cdn.example.com/uploads?token=abc'],
    ['a fragment', 'https://cdn.example.com/uploads#top'],
  ])('rejects a STORAGE_PUBLIC_BASE_URL with %s', (_, url) => {
    vi.stubEnv('STORAGE_PUBLIC_BASE_URL', url);

    expect(() => storageConfig()).toThrow(
      /STORAGE_PUBLIC_BASE_URL must not have a query string or fragment/,
    );
  });

  it('rejects an empty STORAGE_PUBLIC_BASE_URL', () => {
    vi.stubEnv('STORAGE_PUBLIC_BASE_URL', '');

    expect(() => storageConfig()).toThrow(/STORAGE_PUBLIC_BASE_URL/);
  });
});
