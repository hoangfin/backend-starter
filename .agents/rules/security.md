---
paths:
  - 'src/**'
  - 'test/**'
---

# API Security Rules

## Authentication and authorization boundaries

- Use the installed `@nestjs/authentication` and `@nestjs/authorization` mechanisms for authentication and caller authorization. Express route requirements through their decorators and policies. Use built-in mechanisms where they express the requirement, and custom policies or providers for application-specific rules; add custom guards only when the configured mechanisms cannot express the required check.
- Before invoking a reusable business service for an operation that requires caller authorization, establish the authenticated actor or trusted system context and authorize the specific action and resource scope, including ownership. Obtain actor identity only from the authenticated or trusted context. Authorize each downstream operation that requires caller authorization for its own action and resource scope.
- Explicitly declare public routes using the configured access-control mechanism. A public flow may run without an authenticated actor. When the flow requires proof, such as a password reset token or a signed webhook, verify it before performing the protected operation.
- Controller decorators are enforced by guards at the transport boundary. They do not run again when one service directly calls another service, even across modules. Once the calling flow has authorized the required operation and scope, do not duplicate caller-role checks inside the reusable business service.
- For operations that require caller authorization, await `AuthorizationService.authorize()` at the application boundary if a guard has not already authorized that action and resource. Stop the protected operation if authorization rejects. This applies to jobs and message handlers acting on a user's behalf and to HTTP checks that need data unavailable to the guard. Establish a trusted actor context for background work. Trusted system operations use explicitly defined system permissions.
- When a write depends on mutable authorization data such as ownership or role membership, enforce the permission at the point of the write. Recheck inside the transaction with concurrency controls that keep the decision valid through the write, or include the permission check in a conditional write.
- Services continue to enforce business invariants for every caller, such as current-password verification, allowed state transitions and data integrity. These remain required after the application boundary authorizes the action (`services.md`).

## Secrets

- Treat credentials, values that can produce or redeem credentials (such as TOTP secrets and PKCE verifiers), and hashes of guessable credentials (such as passwords and recovery codes) as secrets. Omit secrets from logs, traces, audit payloads, and error messages.
- A SHA-256 digest of a cryptographically random 256-bit token may be treated as a non-secret identifier when it is used only for server-side lookup and credential verification requires the original token. Treat any digest accepted directly as a credential as a secret.
