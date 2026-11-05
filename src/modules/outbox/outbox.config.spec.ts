import 'reflect-metadata';
import outboxConfig from './outbox.config.js';

interface InvalidPayloadLimitCase {
  params: string;
}

describe('outboxConfig', () => {
  beforeEach(() => {
    vi.stubEnv('OUTBOX_MAX_PAYLOAD_BYTES', '32768');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('defaults to 900 KiB when the limit is absent', () => {
    delete process.env.OUTBOX_MAX_PAYLOAD_BYTES;

    expect(outboxConfig()).toEqual({ maxPayloadBytes: 921600 });
  });

  it('loads the configured byte limit', () => {
    expect(outboxConfig()).toEqual({ maxPayloadBytes: 32768 });
  });

  const cases: Array<InvalidPayloadLimitCase> = [
    { params: '' },
    { params: ' ' },
    { params: '0' },
    { params: '-1' },
    { params: '1.5' },
    { params: 'invalid' },
    { params: 'Infinity' },
    { params: '9007199254740992' }
  ];

  it.each(cases)('rejects invalid OUTBOX_MAX_PAYLOAD_BYTES="$params"', (input) => {
    vi.stubEnv('OUTBOX_MAX_PAYLOAD_BYTES', input.params);

    expect(() => outboxConfig()).toThrow(/OUTBOX_MAX_PAYLOAD_BYTES/);
  });
});
