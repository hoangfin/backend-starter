# User account lifecycle

`UsersModule` is inactive. The app does not register its routes or seed sample users. The source and tests remain in the repository, and MikroORM still discovers the user entities to preserve migration compatibility. Wire up authentication and authorization before re-enabling the module.

The users module owns account status, disabling authority, and restoration. Account status and the authority that disabled it determine whether the owner can restore access.

| Status | `disabledBy` | Restoration |
| --- | --- | --- |
| `active` | `null` | Already active. |
| `disabled` | `self` | The owner or an active administrator can restore it. |
| `disabled` | `admin` | An active administrator must restore it. |

The database rejects all other combinations. `disabled_by` defaults to SQL `NULL`; the server selects the disabling authority from the operation, rather than accepting it in a request body. This field identifies an actor category, not an individual administrator.

`disabledAt` is a nullable UTC timestamp, stored in `disabled_at` as `timestamptz`. Both `disabledBy` and `disabledAt` are internal lifecycle fields and are omitted from public application results and API responses. Applying a disabling action records its time; restoration clears both fields. Repeated idempotent requests preserve the existing timestamp. An administrator taking over a self-disabled account records the time of that administrator action. An active account must have both fields set to `null`. Existing disabled accounts whose historical disable time is unknown retain `disabledAt = null`.

## HTTP operations

All paths below are under `/api/v1`. All operations require authentication under the integration contract described below. Application-wide guard wiring and a production credential provider are still pending. `UsersController` handles self-service under `/users/me`; `UsersAdminController` handles administrator operations under `/admin/users`. Both controllers belong to `UsersModule` and use the same service and policy.

| Method and path | Authorization | Result |
| --- | --- | --- |
| `GET /users/me` | Any authenticated account, including disabled accounts. | Basic account information, including status. |
| `POST /users/me/disable` | Owner of an active or self-disabled account. | Disables the account with authority `self`; repeated requests are idempotent. |
| `POST /users/me/restore` | Owner of an active or self-disabled account. | Restores the account and clears the authority; repeated requests are idempotent. |
| `GET /admin/users` | Active administrator. | Lists users with pagination and filtering. |
| `POST /admin/users` | Active administrator. | Creates a user. |
| `POST /admin/users/:id/disable` | Active administrator acting on another account. | Disables the account with authority `admin`, including an already self-disabled account. |
| `POST /admin/users/:id/restore` | Active administrator acting on another account. | Restores the account and clears the authority. |

Status-changing endpoints return `204` without a response body. Invalid target UUIDs return `400`, policy denials return `403`, missing target accounts return `404`, and a conflicting state transition or an attempt to disable the last active administrator returns `409`.

Disabled accounts cannot update their name, email, password or avatar. Both self-service and administrator-disabled accounts can continue to read their own basic information. User creation and listing require a current active administrator. The policy reads persisted account state for each protected operation, so an existing authenticated session does not retain its previous mutation permissions after deactivation.

If a credential provider accepts an identity whose account no longer exists, the users policy denies self-service mutations with `403`, and reading its profile through `GET /users/me` returns `404`. A provider that rejects that identity can return `401` before the users controller or policy runs.

Administrator restoration is the supervised restoration path. This implementation does not introduce a pending-request queue or an approval entity.

## State integrity and concurrency

Status transitions run in service-owned transactions. A PostgreSQL transaction-scoped advisory lock serializes these transitions and the count of remaining active administrators. The last active administrator cannot deactivate their account, including when the last two administrators attempt to deactivate concurrently.

Self-restoration also includes the disabling authority in the update condition. A concurrent administrator restriction cannot be cleared by self-restoration. Self-deactivation updates only an active account, so a repeated owner request cannot overwrite an administrator restriction.

Administrator operations cannot target the authenticated administrator's own account. An administrator who wants to deactivate voluntarily uses `/me/disable` and can subsequently use `/me/restore`.

Services remain reusable business operations: an HTTP guard or the calling non-HTTP application flow must establish and authorize the actor before invoking them. Services enforce state transitions and last-administrator protection, rather than repeating caller-role checks.

## Authentication integration

The application composition root must register the global authentication guard before the authorization guard and supply a production credential provider. This integration is pending; the users module defines its controllers and policies but does not introduce a login method. The credential provider must be able to establish an identity for disabled accounts so they can access the restricted account area. Deactivation restrictions belong in authorization.

The lifecycle does not create, revoke or revive credential-provider sessions or API keys. Integrations must enforce current account eligibility for additional protected application operations and credentials they introduce. Account restoration does not by itself replace authentication or establish a new session.

## Migration

`Migration20261204162000_users` creates the users schema on fresh databases, including nullable `disabled_by` and `disabled_at` columns. Its checks allow only `self`, `admin`, or `null` as the disabling authority and enforce consistency with account status. Rollback on a fresh database drops `user_identity` before `user`.

On databases that applied the original users migration, the consolidated migration adds any missing lifecycle columns and constraints. Existing disabled accounts with unknown disabling authority require an administrator to restore them. The disable timestamp stays `null` when it is unknown. Rolling back the consolidated migration on these databases retains the existing tables and lifecycle data.

Apply migrations through the normal deployment migration process:

```bash
npm run migration:up
```

## Validation

The commands below describe the legacy suite. Restore its auth integration and remove the test exclusions before running it.

```bash
npm test -- src/modules/users --exclude '**/users.repository.spec.ts' --exclude '**/*.integration.spec.ts'
npm test -- src/modules/users/users.repository.spec.ts src/modules/users/users-account.integration.spec.ts
npm run test:e2e -- test/users.e2e-spec.ts
npx tsc --noEmit --incremental false
npm run lint
```

PostgreSQL integration tests exercise migration rollback and reapplication, database defaults and constraints, source precedence, restoration races, and concurrent last-administrator protection. E2E tests exercise authentication, policies, parameter validation, public response mapping, and the allowed operations of a disabled account using a test credential provider. They do not verify production credential integration and require application guard wiring. Both suites require a working container runtime.
