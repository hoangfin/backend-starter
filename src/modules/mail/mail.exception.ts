import { AppException } from '../../common/exceptions/app.exception.js';

export interface MailErrorOptions extends ErrorOptions {
  retryable: boolean;
}

export class MailException extends AppException {
  readonly code: string = 'MAIL_FAILED';
  readonly retryable: boolean;

  constructor(message: string, options: MailErrorOptions) {
    super(message, options);
    this.retryable = options.retryable;
  }
}
