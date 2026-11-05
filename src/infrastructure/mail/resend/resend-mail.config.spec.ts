import 'reflect-metadata';
import resendMailConfig from './resend-mail.config.js';

describe('Resend mail configuration', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('MAIL_PROVIDER', void 0);
    vi.stubEnv('MAIL_FROM', 'sender@example.com');
    vi.stubEnv('RESEND_API_KEY', 're_local_test');
    vi.stubEnv('RESEND_BASE_URL', void 0);
    vi.stubEnv('RESEND_TIMEOUT_MS', void 0);
    vi.stubEnv('RESEND_DEBUG', void 0);
  });

  afterEach(() => vi.unstubAllEnvs());

  it('registers the Resend namespace with validated mail settings', () => {
    expect(resendMailConfig()).toEqual({
      provider: 'resend',
      from: 'sender@example.com',
      options: {
        apiKey: 're_local_test',
        baseUrl: 'https://api.resend.com',
        timeoutMs: 10_000,
      },
    });
  });

  it.each(['resend', 'smtp', 'unsupported', ''])('uses the registered provider independently of obsolete MAIL_PROVIDER=%j', (provider) => {
    vi.stubEnv('MAIL_PROVIDER', provider);

    expect(resendMailConfig().provider).toBe('resend');
  });

  it.each([
    '',
    'invalid',
    'sender@example.com\r\nBcc: victim@example.com',
    '"sender\r"@example.com',
    '"sender\n"@example.com',
    '"sender\r\n"@example.com',
  ])('rejects invalid sender %j', (from) => {
    vi.stubEnv('MAIL_FROM', from);

    expect(() => resendMailConfig()).toThrow('MAIL_FROM');
    expect(() => resendMailConfig()).not.toThrow('victim@example.com');
  });

  it.each(['', ' ', 'invalid', 're_key\r\nsecret'])('rejects an invalid API key without revealing it', (key) => {
    vi.stubEnv('RESEND_API_KEY', key);

    expect(() => resendMailConfig()).toThrow('Invalid RESEND_API_KEY');
    expect(() => resendMailConfig()).not.toThrow('secret');
  });

  it('reports invalid settings together without including their values', () => {
    vi.stubEnv('RESEND_BASE_URL', 'https://private-endpoint-value@example.com');
    vi.stubEnv('RESEND_API_KEY', 'private-key-value');
    vi.stubEnv('RESEND_TIMEOUT_MS', '1.5');

    expect(() => resendMailConfig()).toThrow('RESEND_BASE_URL');
    expect(() => resendMailConfig()).toThrow('RESEND_API_KEY');
    expect(() => resendMailConfig()).toThrow('RESEND_TIMEOUT_MS');
    expect(() => resendMailConfig()).not.toThrow(/private-endpoint-value|private-key-value/);
  });

  it.each(['', ' ', '0', '-1', '1.5', 'NaN', '60001', '100ms', '1e3', '0x10', '+1'])('rejects invalid timeout %j', (timeout) => {
    vi.stubEnv('RESEND_TIMEOUT_MS', timeout);

    expect(() => resendMailConfig()).toThrow('RESEND_TIMEOUT_MS');
  });

  it.each(['1', '60000'])('accepts timeout boundary %s as a number', (timeout) => {
    vi.stubEnv('RESEND_TIMEOUT_MS', timeout);

    expect(resendMailConfig().options.timeoutMs).toBe(Number(timeout));
  });

  it.each([
    'http://api.resend.com',
    'http://localhost.example.com',
    'http://192.168.1.1:4321',
    'https://user:secret@api.resend.com',
    'https://api.resend.com/emails',
    'https://api.resend.com/path/..',
    'https://api.resend.com\\emails',
    'https://api.resend.com?token=secret',
    'https://api.resend.com#fragment',
    'ftp://api.resend.com',
    'invalid',
  ])('rejects unsafe endpoint %s', (url) => {
    vi.stubEnv('RESEND_BASE_URL', url);

    expect(() => resendMailConfig()).toThrow('RESEND_BASE_URL');
    expect(() => resendMailConfig()).not.toThrow('secret');
  });

  const httpCases = [
    'http://localhost:4321',
    'http://127.0.0.1:4321',
    'http://[::1]:4321',
  ].flatMap((baseUrl) => ['development', 'test', 'production'].map((nodeEnv) => ({
    baseUrl,
    nodeEnv,
  })));

  it.each(httpCases)('rejects HTTP endpoint $baseUrl in $nodeEnv', (testCase) => {
    vi.stubEnv('NODE_ENV', testCase.nodeEnv);
    vi.stubEnv('RESEND_BASE_URL', testCase.baseUrl);

    expect(() => resendMailConfig()).toThrow('RESEND_BASE_URL');
  });

  it.each([
    'https://api.resend.com',
    'https://proxy.example.com:8443/',
    'https://localhost:4321',
    'https://127.0.0.1:4321',
    'https://[::1]:4321',
  ])('accepts HTTPS origin %s in production', (baseUrl) => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('RESEND_BASE_URL', baseUrl);

    expect(resendMailConfig().options.baseUrl).toBe(new URL(baseUrl).origin);
  });

  it('rejects SDK debug logging that could disclose provider errors', () => {
    vi.stubEnv('RESEND_DEBUG', 'true');

    expect(() => resendMailConfig()).toThrow('RESEND_DEBUG');
  });
});
