import {
  Inject,
  Injectable,
} from '@nestjs/common';

import { type ConfigType } from '@nestjs/config';
import { Resend } from 'resend';
import resendMailConfig from './resend-mail.config.js';

@Injectable()
export class ResendMailClient extends Resend {
  constructor(
    @Inject(resendMailConfig.KEY)
    private readonly config: ConfigType<typeof resendMailConfig>,
  ) {
    super(config.options.apiKey, {
      baseUrl: config.options.baseUrl
    });
  }

  override fetchRequest<T>(path: string, options: RequestInit = {}) {
    const timeout = AbortSignal.timeout(this.config.options.timeoutMs ?? 10_000);

    const signal = options.signal
      ? AbortSignal.any([options.signal, timeout])
      : timeout;

    return super.fetchRequest<T>(path, {
      ...options,
      signal,
      redirect: 'error',
    });
  }
}
