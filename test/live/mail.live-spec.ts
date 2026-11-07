import 'reflect-metadata';

import {
  Test,
  type TestingModule
} from '@nestjs/testing';

import { randomUUID } from 'node:crypto';
import { isEmail } from 'class-validator';
import { ConfigModule } from '@nestjs/config';
import { MailModule } from '../../src/modules/mail/mail.module.js';
import { MailService } from '../../src/modules/mail/mail.service.js';
import { MailException } from '../../src/modules/mail/mail.exception.js';
import { type SendMailInput } from '../../src/modules/mail/mail.interface.js';
import resendConfig from '../../src/infrastructure/resend/resend.config.js';

async function createMailModule(): Promise<TestingModule> {
  return Test
    .createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [resendConfig]
        }),
        MailModule
      ]
    })
    .compile();
}

/*
 * Required environment variables:
 * RESEND_API_KEY: Resend API key with sending access.
 * MAIL_FROM: Sender address on a verified domain permitted by the key.
 * MAIL_TEST_TO: Your test inbox, or delivered@resend.dev for simulated delivery.
 *
 * Run with temporary values:
 * RESEND_API_KEY='re_your_key' \
 * MAIL_FROM='no-reply@your-verified-domain.com' \
 * MAIL_TEST_TO='you@example.com' \
 * npm run test:mail:live
 *
 * No .env file is loaded. Check inbox arrival manually after the tests pass.
 */
describe.sequential('MailService against live Resend', () => {
  let moduleRef: TestingModule;
  let mailService: MailService;

  beforeAll(async () => {
    const required = ['RESEND_API_KEY', 'MAIL_FROM', 'MAIL_TEST_TO'];
    const missingFields = required.filter((name) => !process.env[name]?.trim());

    if (missingFields.length > 0) {
      throw new Error(`Missing live mail inputs: ${missingFields.join(', ')}. Supply them as environment variables when running npm run test:mail:live.`);
    }

    if (!isEmail(process.env.MAIL_TEST_TO ?? '', { blacklisted_chars: '\r\n' })) {
      throw new Error('MAIL_TEST_TO must be one plain email address');
    }

    vi.stubEnv('RESEND_BASE_URL', 'https://api.resend.com');
    vi.stubEnv('RESEND_TIMEOUT_MS', '10000');
    vi.stubEnv('RESEND_DEBUG', 'false');
    moduleRef = await createMailModule();
    mailService = moduleRef.get(MailService);
  });

  afterAll(async () => {
    try {
      await moduleRef?.close();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('accepts a message and an identical replay with the same message ID', async () => {
    const input = createMailInput();
    await expect(mailService.send(input)).resolves.toBeUndefined();
    await expect(mailService.send(input)).resolves.toBeUndefined();
  });

  it('rejects a changed payload under the same message ID as a permanent mail failure', async () => {
    const input = createMailInput();
    await mailService.send(input);

    const result = mailService.send({
      ...input,
      text: 'Changed payload for the existing live-test message.'
    });

    await expect(result).rejects.toBeInstanceOf(MailException);

    await expect(result).rejects.toMatchObject({
      code: 'MAIL_FAILED',
      message: 'Failed to send mail',
      retryable: false,
      cause: { name: 'invalid_idempotent_request' }
    });
  });

  it('translates rejected API credentials to a permanent mail failure', async () => {
    let invalidModule: TestingModule | null = null;
    const apiKey = process.env.RESEND_API_KEY ?? '';
    vi.stubEnv('RESEND_API_KEY', 're_invalid_live_test_key');

    try {
      invalidModule = await createMailModule();
      const result = invalidModule.get(MailService).send(createMailInput());
      await expect(result).rejects.toBeInstanceOf(MailException);

      await expect(result).rejects.toMatchObject({
        code: 'MAIL_FAILED',
        message: 'Failed to send mail',
        retryable: false,
        cause: { name: 'validation_error' }
      });
    } finally {
      vi.stubEnv('RESEND_API_KEY', apiKey);
      await invalidModule?.close();
    }
  });
});

function createMailInput(): SendMailInput {
  return {
    to: process.env.MAIL_TEST_TO ?? '',
    subject: 'Backend starter live mail test',
    text: 'This message was sent by the manually invoked live Resend test suite.',
    messageId: `<${randomUUID()}@mail-live.example>`
  };
}
