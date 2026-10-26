import 'reflect-metadata';
import outboxConfig from './outbox.config.js';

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

  const cases: Array<string> = [
    '',
    ' ',
    '0',
    '-1',
    '1.5',
    'invalid',
    'Infinity',
    '9007199254740992'
  ];

  it.each(cases)('rejects invalid OUTBOX_MAX_PAYLOAD_BYTES="%s"', (value) => {
    vi.stubEnv('OUTBOX_MAX_PAYLOAD_BYTES', value);

    expect(() => outboxConfig()).toThrow(/OUTBOX_MAX_PAYLOAD_BYTES/);
  });
});
