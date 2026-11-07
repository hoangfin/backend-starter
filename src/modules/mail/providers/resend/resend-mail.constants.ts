import { type ErrorResponse } from 'resend';

// Resend 6.37.0 omits this documented API error from its type union.
type ResendErrorName = ErrorResponse['name'] | 'service_unavailable';

export const RESEND_ERROR_NAMES = {
  applicationError: 'application_error',
  rateLimitExceeded: 'rate_limit_exceeded',
  concurrentIdempotentRequests: 'concurrent_idempotent_requests',
  internalServerError: 'internal_server_error',
  serviceUnavailable: 'service_unavailable',
} as const satisfies Record<string, ResendErrorName>;
