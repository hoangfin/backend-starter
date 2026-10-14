import { AppException } from '../../../common/exceptions/app.exception.js';

export class InvalidStorageKeyException extends AppException {
  readonly code = 'STORAGE_INVALID_KEY';

  constructor(reason: string) {
    super(`Invalid storage object key: ${reason}`);
  }
}
