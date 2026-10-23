import { AppException } from '../../common/exceptions/app.exception.js';

export class EmailAlreadyInUseException extends AppException {
  readonly code = 'USERS_EMAIL_ALREADY_IN_USE';

  constructor(options?: ErrorOptions) {
    super('Email address is already in use', options);
  }
}
