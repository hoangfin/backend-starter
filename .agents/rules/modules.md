---
paths:
  - 'src/modules/**'
---

# Module Rules

## 1. What a module is

A module is a business capability (users, billing, orders) or a shared operational capability (mail, storage, health, metrics, outbox event persistence). It lives in `src/modules/<name>/` and owns its code, data and events. Shared modules follow the same ownership and public-surface rules as other modules; reuse alone does not determine placement.

Modules may own entities and access the application database through repositories using the configured ORM. Code that decides what the app does with a request, message or event lives in a module: every controller and every handler.

Provider environment configuration belongs in `infrastructure/<provider>/<provider>.config.ts` (`infrastructure.md`). Application-owned APIs for external capabilities, such as mail and storage, belong in modules, including their services, contracts, exceptions and provider implementations. Application data persistence through the configured ORM belongs to the owning module.

For example, outbox event persistence belongs in `modules/outbox/`: its service owns enqueueing rules and transaction requirements, and its repository handles database access. Use the normal service/repository layout rather than a provider adapter solely because it persists to PostgreSQL. Native broker connection options belong in infrastructure configuration; Nest owns the transport lifecycle.

## 2. Module layout

`<name>` is the module folder name and the prefix for its root files, such as
`users` in the `users` module.

```text
src/modules/<name>/
  <name>.module.ts
  <name>.config.ts      # registerAs('<name>', …) for this module
  <name>.events.ts      # events module <name> owns and publishes
  <name>.controller.ts
  <name>.service.ts
  <name>.repository.ts
  <name>.mapper.ts      # pure conversion functions (mappers.md)
  <name>.interface.ts   # application contracts and explicitly marked internal types
  <name>.adapter.ts     # abstract provider contract, when needed
  <name>.exception.ts   # related transport-neutral exceptions, when needed
  *.spec.ts
  dto/
    *.dto.ts
  entities/
    *.entity.ts
  exceptions/
    *.exception.ts      # public (project-structure.md section 2)
  handlers/             # event handlers (in-process and Kafka consumers)
  providers/            # private implementations for provider-backed capabilities
    <provider>/
      <provider>-<name>.adapter.ts
      <provider>-<name>.client.ts
      <provider>-<name>.constants.ts
      *.spec.ts
```

Prefer one root mapper and one root interface file, such as `users/users.mapper.ts`
and `users/users.interface.ts`, with mapper tests beside the mapper. When a large
root file contains multiple cohesive concerns, split those concerns into
`mappers/` or `interfaces/` respectively, with tests beside each mapper. Keep
module-internal types explicitly marked when they share a file with public
application contracts.

## 3. Public surface

Input flows from `Controller (HTTP DTO) -> Service (Application Input) -> Repository (Persistence Input)`. Each layer owns its contract; structurally compatible values may pass without unnecessary mapping. These are project conventions. See [dto.md](dto.md), [services.md](services.md), [repositories.md](repositories.md) and the parameter rules in [typescript.md](typescript.md).

- Other modules may import only `<name>.service.ts`, `<name>.events.ts`, `<name>.exception.ts`, `exceptions/`, and public application inputs, results and supporting contract types. Import those contract types through type-only imports from `<name>.interface.ts` or its split equivalents in `interfaces/`. This permission excludes persistence contracts, provider configuration options, ORM-derived types and entity-accepting mapper inputs, even when they share a file with public types.
- `<name>.module.ts` may be imported only by `app.module.ts` or by another module's `imports` array for Nest wiring.
- File-import permissions do not make a provider injectable. The owning module registers a shared service in `providers` and exposes it through `exports`; the consuming module imports that owning module, directly or through a module that re-exports it. Importing both modules into `AppModule` alone does not share their providers. Do not register the service again in the consumer's `providers` ([Shared modules](https://docs.nestjs.com/modules#shared-modules)).
- Provider implementations may import their selected provider's public infrastructure configuration entry point, such as `infrastructure/resend/resend.config.ts` or `infrastructure/s3/s3.config.ts`, and inject its registered token (`infrastructure.md` section 3). Capability services and their callers use the module's contracts, not provider configuration or SDK types. Other modules never import a capability's `providers/` files or root adapter contract.

### Provider-backed capabilities

- Keep provider implementations under `providers/<provider>/`, as in mail and storage, and follow `adapters.md`. Provider SDK construction, calls and error classification stay there; environment loading and validation stay in infrastructure configuration.
- The root `<name>.adapter.ts` declares an abstract class `<Name>Adapter` with only abstract method signatures. It serves as the runtime injection token. The service injects that contract, and the module binds it with `{ provide: <Name>Adapter, useClass: <Provider><Name>Adapter }` and registers the provider's client. Implement the contract with `implements`, not `extends`.
- Export only the capability service from Nest. Its public methods use application-owned types and expose declared transport-neutral exceptions (`services.md`); callers translate those failures at their own application boundary.
- Register provider configuration once in `AppModule`, as described in `infrastructure.md` section 3. Do not load it again with `ConfigModule.forFeature()` in the capability module or add a root configuration wrapper. Module-owned application settings still follow the normal `<name>.config.ts` pattern.
- Define `<Name>Options` in `<name>.interface.ts` as a union of supported provider variants. With one provider, alias that variant, such as `type MailOptions = ResendMailOptions`. Each variant has a literal `provider` discriminator and provider-specific settings under `options`; shared fields may live in `Base<Name>Options`. Keep these configuration types internal to the module. Infrastructure factories return compatible objects without importing module types, preserving dependency direction. Use `ConfigType<typeof providerConfig>` when injecting concrete provider options. Native Nest integrations retain the library's options contracts.
- Put provider-owned fixed values in `providers/<provider>/<provider>-<name>.constants.ts`. Keep configuration loading, DI provider declarations and runtime-derived values in their owning files. Keep capability concepts with their own validation, such as `StorageKey`, at the module root as private `<name>-<concept>.ts` files.
- The module owns client resources and releases them in `onApplicationShutdown()` when cleanup is required. For cleanup injection, type the client by the method used, such as `{ destroy(): void }`, without importing the SDK into the module. Do not add no-op shutdown hooks.
- Unit-test the service with a fake adapter. Test the capability through its module and exported service against a local emulator or protocol server in `test/<name>.e2e-spec.ts`. Load the public provider configuration in the testing composition root; provider failure tests follow `adapters.md`.

## 4. Data ownership

- A module owns its entities and tables. No other module reads or writes them.
- Do not import another module's entities, repositories or ORM types.
- Do not use cross-module relations or joins. Reference other modules' data by ID only.
- If you need another module's data, call its service or react to its events.

## 5. Choosing how modules communicate

| Need                                                        | Use                                     |
|-------------------------------------------------------------|-----------------------------------------|
| Need an answer, or want the other module to act now         | Call the other module's `*.service.ts`  |
| Something happened; must stay consistent in this request    | `DomainEvent`, via awaited `DomainEventDispatcher` |
| Something happened; must be durable or leave the monolith   | `IntegrationEvent`, via `OutboxService` |

Borderline cases default to durable publication.

The event contracts live in `common/events/`; their guarantees are described in [Event contracts](../../docs/events.md). Before implementing a feature that dispatches, publishes or consumes events, verify that the required implementations exist and are wired. Local dispatch uses `DomainEventDispatcher`; durable publication uses `OutboxService` from `OutboxModule`, and durable consumption needs broker consumer wiring. Establish missing event-delivery components as separate work. Features that do not use events need none of these prerequisites, and local dispatch does not require the outbox module or a Kafka integration.

## 6. `<name>.events.ts` rules

- Declares the events this module owns (`UserCreated`). Internal business facts extend `DomainEvent`; integration messages independently extend `IntegrationEvent`, both from `common/events/`.
- Only the owning module dispatches or publishes its events. Others may only consume them.
- Name events in the past tense, for facts: `OrderPlaced`, not `PlaceOrder`.
- Payloads carry IDs and the minimal business data needed, never entities, EntityManagers or other modules' types.
- Within an existing integration event version, additions must be compatible with both stored payloads and existing consumers. New fields must be optional or have compatible defaults applied at runtime when older payloads are read; a TypeScript declaration alone supplies no default. Confirm existing consumers accept the additions.
- Incompatible integration payload changes, including new required fields without compatible runtime defaults, renames, removals or changed field meanings, require a new event version and explicit handling for older payloads.
- Dispatch domain events through `DomainEventDispatcher` and publish integration events through `OutboxService`, never via the emitter, outbox repository or Kafka client directly. `OutboxModule` exports only `OutboxService`; the shared `IntegrationEventPublisher` contract is not an injection token provided by the module.
- Map selected domain events to separate integration contracts with the data intended for other contexts or systems. Do not forward every internal event or add delivery flags to choose its path.
- Preserve an event's ID and occurrence time when retrying dispatch or publication of the same event.

## 7. Handlers

- For consistency-critical in-process events, the caller establishes the transaction and awaits `DomainEventDispatcher.dispatch()` inside it. Handlers use that transaction's EntityManager through injected, context-aware managers or repositories; they must not open an independent fork or transaction. Event payloads remain business data. Do only DB-local work ([MikroORM context propagation](https://mikro-orm.io/docs/transactions#context-propagation)).
- Handlers await or return all asynchronous work so the dispatcher can track completion, and consistency-critical listener failures propagate to the caller. When using Nest's `@OnEvent()`, set `suppressErrors: false` for consistency-critical listeners; its default logs and suppresses failures ([NestJS events](https://docs.nestjs.com/application/events)).
- The dispatcher invokes transaction-critical listeners sequentially, or collects each listener's completion promise and waits for every started listener to settle before propagating any failure and allowing the caller to roll back. Bare `emitAsync()` is insufficient: it aggregates through `Promise.all()`, which can reject while other listeners are still running. Awaiting that aggregate alone does not wait for all started listeners on failure ([EventEmitter2](https://github.com/EventEmitter2/EventEmitter2#emitteremitasyncevent--eventns-arg1-arg2-)).
- Slow or external work (email, HTTP, indexing) must go through the durable path.
- Kafka consumers must be idempotent, because delivery is at-least-once.
- Handlers live in the consuming module's `handlers/`.

## 8. Transactions

- A module's use case owns its transaction boundary.
- Outbox rows must be written in the same transaction as the state change
  (same MikroORM `EntityManager`/request context). Never publish to Kafka directly
  after commit.
- Never open a second fork/transaction to publish an event.

## 9. Dependencies between modules

- Dependencies point toward public surfaces only.
- If A needs B and B needs A, merge them or turn one direction into an event.
- Modules may depend on `common/` contracts and on infrastructure areas' public surface.

## 10. Testing

- Unit-test a module with fakes of the other modules' services and, when it uses events, a fake `DomainEventDispatcher` or `OutboxService` for each path it uses.
- Test event handlers for idempotency.
- For transaction-critical dispatch, test that listener failures reach the caller, all started listeners settle before rollback, and caller and handler writes roll back together.
- When changing an integration event contract, test older stored payloads and compatibility with existing consumers.
- Cross-module behavior is covered by e2e tests in `test/`.

## 11. Adding a new module (checklist)

1. Create `src/modules/<name>/` with the layout above.
2. Put entities in `entities/` as `*.entity.ts` (check the MikroORM discovery glob).
3. Add the module to `app.module.ts`.
4. Run `npm run lint`, which must pass with no new exceptions. It doesn't catch imports of another module's private files (`project-structure.md` section 3), so check those yourself.
