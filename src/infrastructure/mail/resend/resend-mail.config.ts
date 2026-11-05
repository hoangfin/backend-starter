import {
  Equals,
  IsEmail,
  IsInt,
  IsUrl,
  Matches,
  Max,
  Min,
  validateSync
} from 'class-validator';

import {
  plainToInstance,
  Transform
} from 'class-transformer';

import { type ResendMailOptions } from '../mail.interface.js';
import { registerAs } from '@nestjs/config';

class ResendMailEnvironment {
  @IsEmail({ blacklisted_chars: '\r\n' })
  MAIL_FROM = '';

  @Matches(
    /^re_[A-Za-z0-9_-]+$/,
    { message: 'Invalid RESEND_API_KEY: expected a Resend API key' }
  )
  RESEND_API_KEY = '';

  @IsUrl({
    protocols: ['https'],
    require_protocol: true,
    require_tld: false,
    disallow_auth: true,
    allow_query_components: false,
    allow_fragments: false
  })
  @Matches(
    /^https:\/\/[^/\\?#]+\/?$/i,
    { message: 'Invalid RESEND_BASE_URL: expected an HTTPS origin without a path' }
  )
  RESEND_BASE_URL = 'https://api.resend.com';

  @Transform(({ value }) => typeof value === 'string' && /^\d+$/.test(value)
    ? Number(value)
    : value
  )
  @IsInt()
  @Min(1)
  @Max(60_000)
  RESEND_TIMEOUT_MS = 10_000;

  @Equals('false', { message: 'Invalid RESEND_DEBUG: SDK debug logging must be disabled' })
  RESEND_DEBUG = 'false';
}

export default registerAs('resend', (): ResendMailOptions => {
  const env = plainToInstance(
    ResendMailEnvironment,
    process.env,
    { enableImplicitConversion: false }
  );

  const errors = validateSync(env, {
    validationError: {
      target: false,
      value: false
    }
  });

  if (errors.length > 0) {
    const messages = errors.flatMap((error) => Object.values(error.constraints ?? {}));

    throw new Error(`Invalid Resend mail config:\n- ${messages.join('\n- ')}`);
  }

  return {
    provider: 'resend',
    from: env.MAIL_FROM,
    options: {
      apiKey: env.RESEND_API_KEY,
      baseUrl: new URL(env.RESEND_BASE_URL).origin,
      timeoutMs: env.RESEND_TIMEOUT_MS
    }
  };
});
