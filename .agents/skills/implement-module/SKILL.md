---
name: implement-module
description: Create, complete, or scaffold NestJS feature modules and endpoints in this repository using its existing setup, project rules, and MikroORM integration. Use for requests such as completing a users module, adding a customers module, or implementing project CRUD endpoints.
---

# Implement a NestJS feature module

Work from the repository root. This is a standalone NestJS application; feature modules live in `src/modules/<name>/`. Confirm the current configuration and installed versions before choosing commands.

## 1. Inspect the module and load applicable rules

Read Git status, the requested module, nearby implementations and its callers before editing. Inspect `package.json`, `nest-cli.json` and the relevant application and test configuration. Preserve existing work and implement only the missing or requested behavior.

Read these rules explicitly, using the groups relevant to the change:

- Always: [general](../../rules/general.md), [project structure](../../rules/project-structure.md), [modules](../../rules/modules.md), [TypeScript](../../rules/typescript.md) and [layout](../../rules/typescript-layout.md).
- Application and persistence code: [services](../../rules/services.md), [repositories](../../rules/repositories.md), [mappers](../../rules/mappers.md) and [MikroORM](../../rules/mikroorm.md), as applicable.
- HTTP endpoints: [controllers](../../rules/controllers.md), [DTOs](../../rules/dto.md), [mappers](../../rules/mappers.md) and [security](../../rules/security.md).
- External integrations: [infrastructure](../../rules/infrastructure.md) and [adapters](../../rules/adapters.md).
- Tests: [testing](../../rules/testing.md).

Consult official documentation for the framework behavior being implemented, starting with [Modules](https://docs.nestjs.com/modules), [Providers](https://docs.nestjs.com/providers) and, for persistence, [NestJS MikroORM integration](https://docs.nestjs.com/recipes/mikroorm) and the installed version's [MikroORM documentation](https://mikro-orm.io/docs). Distinguish framework requirements from project conventions. Examples in the docs do not require unrelated file moves or refactors; report actual incompatibilities and resolve them within the authorized scope.

## 2. Establish scope and necessary prerequisites

Use the request, prior decisions and existing code to establish the endpoints or handlers, who may call them, business invariants, persistence changes and consumers. Ask only about missing decisions that materially affect behavior, and continue independent work while waiting.

- For HTTP work, inspect `AppModule`, `main.ts` and `configureApp()` for validation, routing, Swagger and access control. Use the existing setup. Client-contract generation applies only when an existing workflow and the requested scope require it.
- Determine every route's effective authentication and authorization policy using the configured mechanisms, whether custom implementations or packages. Account for controller and global defaults. Additional guards or policies are needed only when existing mechanisms cannot express the required checks.
- For persistence, inspect ORM configuration, entity discovery, migrations and the configured snapshot. For events or integrations, verify only the contracts and infrastructure needed by the feature's delivery modes, as described in the module and infrastructure rules.

Handle necessary setup within the authorized scope. If missing infrastructure requires separate work or a product decision, explain that dependency and continue unaffected work; unrelated features do not depend on it.

## 3. Generate missing parts and implement the behavior

Use the installed [Nest CLI](https://docs.nestjs.com/cli/usages#nest-generate) from the repository root. Preview generation before writing files. For example, for a new REST resource named `widgets`:

```bash
npx nest g resource modules/widgets --type rest --crud --dry-run
```

Replace `widgets` with the requested module name, verify the destination and module registration, then rerun without `--dry-run`. For an existing module, generate only missing parts, for example `npx nest g service modules/widgets --dry-run`; preserve existing implementations. Inspect generated imports, providers, tests and stubs before relying on them. Follow the formatting rules when editing generated code.

Build only the parts the feature needs: domain contracts, entities, repository operations, service use cases, DTOs, mappers, controllers and handlers. Apply their linked rules instead of copying generator defaults. In particular:

- Keep application inputs, persistence inputs and HTTP DTOs owned by their respective layers. Match update fields and nullability to the operation, following the DTO rules for mapped types.
- Keep the whole use case and its transaction boundary in the service. Follow the module rules for event delivery and transaction-critical listener completion when events are involved.
- Wire provider registration, exports and consuming-module imports explicitly. Register new feature modules in `AppModule` when the application needs them, and register their entities with MikroORM as required.
- Document response bodies, media types and actual status codes. Apply explicit field mapping to JSON objects while preserving supported explicit schemas and framework-managed responses, as the controller rules describe.

## 4. Create migrations when the schema changes

Use the configured migration script only when the persisted schema changes. With the current scripts, a named migration is created from the root with:

```bash
npm run migration:create -- --name widgets
```

Inspect the generated SQL and configured snapshot together. Keep the updated snapshot with the migration when snapshotting is enabled. A missing snapshot can make generation compare against a database; investigate unexpected diffs before accepting them. Keep changes limited to the feature's schema and preserve applied migrations. Follow the [MikroORM migration guidance](https://mikro-orm.io/docs/migrations) and project rules for the installed version.

## 5. Verify the feature

Follow the testing rules for meaningful tests and observing new tests fail before making them pass. Exercise repositories against the local test database. Tests that boot the app call `await configureApp(app)` before `await app.init()`, matching production setup rather than duplicating it.

Confirm available scripts before running checks. Current examples, with `widgets` replaced by the affected module or existing test path, are:

```bash
npx tsc --noEmit --incremental false
npm run lint
npm test -- src/modules/widgets
npm run test:e2e -- test/widgets.e2e-spec.ts
```

Run the relevant checks first; broaden coverage when shared changes or unresolved concerns warrant it. E2E tests use the existing container setup in `test/global-setup.ts` and need Docker. Use read-only formatting checks where applicable; formatting writes require an explicit user request. Report checks that cannot run and their concrete blockers.

## 6. Report the result

Describe the resulting behavior, important files changed, validation performed and any remaining limitations or decisions. Call out migration and snapshot changes when present. Cite relevant official documentation for non-obvious framework choices and identify project conventions separately.
