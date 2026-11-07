# Mail delivery

Import `MailModule` from `src/modules/mail/` and inject `MailService` to send plain-text email through Resend. Its client and adapter live in `providers/resend/` within the module. Resend settings and validation live in `src/infrastructure/resend/resend.config.ts`, alongside the other external-service configurations.

`AppModule` loads `resendConfig` once through the global `ConfigModule.forRoot({ load: [...] })`. `MailModule` consumes the registered configuration and owns its client and adapter. A standalone application or test that imports `MailModule` must also load `resendConfig` through its root configuration module.

## Setup

Create a Resend API key with sending access and verify your sender domain. See the [Resend setup guide](https://resend.com/docs/send-with-nodejs).

Configure the application:

```dotenv
MAIL_FROM=no-reply@your-verified-domain.com
RESEND_API_KEY=re_your_api_key
RESEND_BASE_URL=https://api.resend.com
RESEND_TIMEOUT_MS=10000
RESEND_DEBUG=false
```

`MAIL_FROM` must be one plain email address. `RESEND_BASE_URL` must be an HTTPS origin without credentials, paths, query strings, or fragments. The request timeout accepts 1–60,000 milliseconds and defaults to 10,000. Keep SDK debug logging disabled. Invalid configuration prevents startup.

## Delivery and retries

A successful `MailService.send()` means Resend accepted the message for processing. It does not confirm inbox arrival.

Give each logical message a unique `messageId`. Repeated attempts must reuse that ID and the same recipient, subject, and body. The adapter uses the ID for Resend idempotency; keys are [retained for 24 hours](https://resend.com/docs/dashboard/emails/idempotency-keys), so duplicate prevention is limited to that window.

Requests abort after the configured timeout, and redirects are rejected. Failures become `MailException`; its `retryable` flag indicates whether a later attempt is appropriate. The mail module performs no immediate retries. Avoid logging raw provider errors or message contents.

## Unit tests

```bash
npm test -- src/modules/mail src/infrastructure/resend
```

These tests cover service delegation and configuration validation without contacting Resend.

## Live tests

Supply a sending API key, a verified sender, and your recipient address for this command:

```bash
RESEND_API_KEY='re_your_key' \
MAIL_FROM='no-reply@your-verified-domain.com' \
MAIL_TEST_TO='you@example.com' \
npm run test:mail:live
```

All three inputs are required. The live suite does not load `.env` files or prompt for values. CI can supply the same variables through its job environment, with the API key stored as a secret. Ordinary unit/E2E commands exclude live tests.

The suite checks message acceptance and replay, changed-payload idempotency conflicts, and rejected API credentials. It uses the official Resend endpoint with a 10-second request timeout.

A successful run normally produces two distinct messages. Check your inbox and spam folder manually. Alternatively, use `MAIL_TEST_TO=delivered@resend.dev` to [simulate delivery](https://resend.com/docs/dashboard/emails/send-test-emails); this does not deliver to a real inbox. Test sends count toward your Resend quota.
