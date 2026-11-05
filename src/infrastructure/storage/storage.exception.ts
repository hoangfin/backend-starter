import { AppException } from '../../common/exceptions/app.exception.js';

export interface StorageErrorOptions extends ErrorOptions {
  retryable: boolean;
}

export class StorageException extends AppException {
  readonly code: string = 'STORAGE_FAILED';
  readonly retryable: boolean;

  constructor(message: string, options: StorageErrorOptions) {
    super(message, options);
    this.retryable = options.retryable;
  }
}

export class InvalidStorageKeyException extends AppException {
  readonly code = 'STORAGE_INVALID_KEY';

  constructor(reason: string) {
    super(`Invalid storage object key: ${reason}`);
  }
}
