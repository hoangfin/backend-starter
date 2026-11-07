import {
  Inject,
  Injectable,
} from '@nestjs/common';

import { type ConfigType } from '@nestjs/config';
import { createHash } from 'node:crypto';
import { MailAdapter } from '../../mail.adapter.js';
import { MailException } from '../../mail.exception.js';
import { type SendMailInput } from '../../mail.interface.js';
import resendConfig from '../../../../infrastructure/resend/resend.config.js';
import { ResendMailClient } from './resend-mail.client.js';
import { RESEND_ERROR_NAMES } from './resend-mail.constants.js';

@Injectable()
export class ResendMailAdapter implements MailAdapter {
  constructor(
    @Inject(resendConfig.KEY)
    private readonly config: ConfigType<typeof resendConfig>,

    private readonly client: ResendMailClient,
  ) {}

  async send(input: SendMailInput): Promise<void> {
    const digest = createHash('sha256')
      .update(input.messageId)
      .digest('hex');

    await call(async () => {
      const result = await this.client.emails.send(
        {
          from: this.config.from,
          to: input.to,
          subject: input.subject,
          text: input.text,
          headers: { 'Message-ID': input.messageId },
        },
        { idempotencyKey: `mail-${digest}` },
      );

      if (result.error) {
        throw result.error;
      }

      if (typeof result.data?.id !== 'string' || result.data.id.length === 0) {
        throw new Error('Invalid Resend response');
      }
    });
  }
}

async function call<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    throw new MailException('Failed to send mail', {
      cause: error,
      retryable: isRetryable(error),
    });
  }
}

function isRetryable(error: unknown): boolean {
  if (
    typeof error !== 'object'
    || error === null
    || !('name' in error)
  ) {
    return false;
  }

  if (error.name === RESEND_ERROR_NAMES.applicationError) {
    if (!('statusCode' in error)) {
      return false;
    }

    const statusCode = error.statusCode;

    if (statusCode === null) {
      return true;
    }

    return (
      typeof statusCode === 'number'
      && (statusCode === 429 || statusCode >= 500)
    );
  }

  return (
    error.name === RESEND_ERROR_NAMES.rateLimitExceeded
    || error.name === RESEND_ERROR_NAMES.concurrentIdempotentRequests
    || error.name === RESEND_ERROR_NAMES.internalServerError
    || error.name === RESEND_ERROR_NAMES.serviceUnavailable
  );
}
