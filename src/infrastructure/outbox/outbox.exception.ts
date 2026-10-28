import { AppException } from '../../common/exceptions/app.exception.js';

export class OutboxException extends AppException {
  readonly code = 'OUTBOX_PUBLICATION_FAILED';
}
