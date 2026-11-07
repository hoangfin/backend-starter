---
paths:
  - "src/**"
  - "test/**"
---

# Project Structure Rules

## 1. Root layout

```text
src/
  main.ts                 # bootstrap only
  configure-app.ts        # app-wide setup shared by main.ts and e2e tests
  app.module.ts           # composition root
  mikro-orm.config.ts     # ORM config, loaded by the MikroORM CLI from here
  config/                 # app-wide configuration
  migrations/             # all MikroORM migrations
  common/                 # cross-cutting concerns
    dto/
    exceptions/
      app.exception.ts    # base class for custom transport-neutral exceptions
    utils/
      *.util.ts
    events/
      domain-event.ts     # base class for domain events
      domain-event-dispatcher.ts # port for local dispatch
      integration-event.ts # base class for integration messages
      integration-event-publisher.ts # port for durable publication
    http/
      decorators/ filters/ guards/ interceptors/ middleware/ pipes/
  infrastructure/         # provider environment configuration (infrastructure.md)
  modules/                # business and operational modules (see modules.md)
test/                     # e2e tests
```

- Business and shared operational capabilities, including their entities and database repositories, go in `modules/` (`modules.md` section 1). Do not create other top-level folders under `src/` without asking for permission.
- Application data persistence and provider-backed capabilities such as mail and storage belong to their owning modules, including their runtime adapters and clients. Provider environment configuration belongs in `infrastructure/<provider>/`; native integrations are wired in `AppModule`. Being shared or accessing a database does not determine placement.
- Put a new file in the folder whose purpose matches it (section 10). Outside `common/utils/`, do not create generic `utils/`, `helpers/` or `misc/` folders.

## 2. Every Nest module

These apply to Nest modules (`modules.md`). Provider configuration uses the separate layout in `infrastructure.md`.

- Each has its own kebab-case folder named after what it does, holding `<name>.module.ts`. Configuration-only providers use a direct infrastructure folder with config and tests, without a wrapper module.
- Module-owned application settings live in `<name>.config.ts`. Default-export `registerAs('<name>', …)` and validate `process.env` inside the factory, throwing on invalid values. Load it with `ConfigModule.forFeature(<name>Config)` and inject `@Inject(<name>Config.KEY)` typed as `ConfigType<typeof <name>Config>`. These module configs remain private. External provider settings instead live in the public `infrastructure/<provider>/<provider>.config.ts` entry point, registered once in `AppModule` (`infrastructure.md` section 3). Keep provider runtime implementations private under `modules/<name>/providers/<provider>/`; do not add a capability config wrapper around provider settings. App-wide settings live in `config/` (section 7).
- Prefer one root `<name>.exception.ts` for a capability's related transport-neutral exceptions. Split a large file into `exceptions/`, with one class per descriptive `<name>.exception.ts` exporting `<Name>Exception`. Each extends `AppException` (section 6) and declares a stable `code`. Extend another of its own exceptions only when callers handle both the same way.
- Exception contracts follow responsibility (`services.md`): shared provider-backed capabilities such as mail and storage expose their declared transport-neutral exceptions; HTTP-facing application services translate application exceptions into Nest's built-in HTTP exceptions. A public exception file permits importing its types, but callers can catch an original application exception only at a boundary that exposes it. Use built-in HTTP exceptions directly without requiring an `AppException` subclass ([NestJS exceptions](https://docs.nestjs.com/exception-filters#built-in-http-exceptions)).
- Unit tests sit next to the file they test as `*.spec.ts`.
- Do not add barrel files (`index.ts`).
- No circular dependencies between modules or areas. If `forwardRef()` is needed, treat it as a boundary mistake and fix the design. Cycles between entities inside one module are expected for bidirectional relations (`mikroorm.md`).
- `npm run lint` enforces part of these boundaries (section 3 lists which). No CI runs it yet, so run it before finishing. Fix a violation in the design rather than adding an exception.

## 3. Dependency direction

```text
app.module.ts     -> modules/*/*.module.ts, infrastructure provider configs, config/
modules/          -> common/, config/, other modules' public surface, selected provider config
infrastructure/   -> common/, config/
common/           -> nothing in modules/ or infrastructure/
common/events/    -> nothing else in src/ (leaf)
```

Public surfaces are listed in `modules.md` section 3 and `infrastructure.md` section 3.

Forbidden:
- `infrastructure/` importing `modules/`
- `common/` importing `modules/` or `infrastructure/`
- Importing another module's private files (entities, repositories, adapter contracts, provider implementations or module config). Public infrastructure configuration is consumed by composition roots, the corresponding integration and focused integration tests (`infrastructure.md` section 3).

`npm run lint` (`.oxlintrc.json`) catches import cycles and the first two dependency violations. It also restricts imports from infrastructure subfolders, with public Resend and S3 configuration exceptions and native configuration exceptions for the BullMQ and Kafka E2E tests. It cannot distinguish one module's files from another's, so review cross-module private imports yourself.

## 4. main.ts and configure-app.ts

- `main.ts` is bootstrap only: create the app, enable shutdown hooks, call `configureApp()`, listen.
- App-wide setup (route prefix, versioning, eager connections) lives in `configureApp()` in `configure-app.ts`, never in `main.ts`, so tests that boot the app call the same function (`testing.md`).
- Native transport bootstrap settings live in direct provider directories under `src/infrastructure/`, such as `src/infrastructure/kafka/`. `AppModule` registers their `registerAs()` factories once through `ConfigModule.forRoot({ load: [kafkaConfig] })`; `configure-app.ts` resolves the registered options with `app.get<ConfigType<typeof kafkaConfig>>(kafkaConfig.KEY)` and connects the transport. Bootstrap does not call config factories. `.KEY` is a dependency injection token, not a configuration path for `ConfigService`. Nest retains ownership of the transport lifecycle.
- Process-level concerns that tests must not repeat, such as shutdown hooks and listening on a port, stay in `main.ts`.
- No business logic and no wiring of providers in either file.

## 5. app.module.ts (composition root)

- Imports `ConfigModule.forRoot({ isGlobal: true, load: [...] })` with the selected Kafka, Resend and S3 namespaces. Registers BullMQ once with `BullModule.forRootAsync(bullmqConfig.asProvider())`, without loading that namespace again. Native integrations use their library modules rather than custom infrastructure wrappers (`infrastructure.md` section 3).
- Imports application and shared capability modules, and configures the ORM through `MikroOrmModule.forRootAsync()` using `mikro-orm.config.ts`. Module-owned provider clients and adapters are registered by their capability modules.
- Registers app-wide enhancers (`APP_PIPE`, `APP_GUARD`, `APP_INTERCEPTOR`, `APP_FILTER`), as `dto.md` does for the `ValidationPipe`.
- Contains no business logic.

## 6. common/

### common/events/
- The event contracts: `DomainEvent` and `DomainEventDispatcher` for local dispatch, and the independent `IntegrationEvent` and `IntegrationEventPublisher` for durable publication. See [Event contracts](../../docs/events.md) for their guarantees and `modules.md` for module usage.
- Types and abstractions only. No business logic, no database, no Kafka, no Nest providers with real behavior.
- Implementations live in their owning capability modules (`modules.md` section 1). The outbox publisher implementation belongs to the shared outbox module; external provider implementations stay private to their capability.

### common/exceptions/
- `app.exception.ts` holds the abstract `AppException` that custom, transport-neutral application exceptions extend. It extends `Error`, declares an abstract `code`, and sets `name` to the subclass's name. Nest's built-in HTTP exceptions belong to their own hierarchy.
- Nothing else goes here: each capability's exceptions live in its root exception file or `exceptions/` folder (section 2).

### common/http/
- HTTP plumbing shared by several modules, one folder per kind: `decorators/`, `filters/`, `guards/`, `interceptors/`, `middleware/`, `pipes/`.
- These HTTP providers may use dependency injection and implement Nest interfaces. For example, a shared interceptor may inject `Reflector` and implement `NestInterceptor`; register it through Nest's dependency-injection system ([Interceptors](https://docs.nestjs.com/interceptors#binding-interceptors)).
- Contains no business rules.
- If something is specific to one module, it belongs in that module's folder.

### common/utils/
- Stateless functions that know nothing about any module or area (for example string, date or number handling), one file per concern as `<name>.util.ts`, with its spec next to it. What qualifies a function is that it's generic, not how many places use it: it belongs here even with one caller.
- A helper that knows about one module or area stays in that module's or area's folder, however many places use it.
- Utilities have no Nest providers, state or I/O. Place injectable code by responsibility: shared HTTP plumbing in `common/http/`, capability providers in their module, and SDK clients and adapters in that module's private `providers/<provider>/` folder.

### What must not go in common/
- Business logic, entities, repositories, or anything that knows about one module.
- Implementations of event contracts and provider-backed capabilities. Put them in the owning module; defining a contract in `common/` does not move its implementation into `common/` or infrastructure configuration.
- Code added only because "several modules use it". Shared use alone is not a reason.

## 7. config/

- App-wide settings read by `main.ts`, `app.module.ts` or more than one module (port, CORS). Settings owned by one module live in its `<name>.config.ts`; infrastructure settings live in the selected provider's config file (section 2).
- External provider and native transport configuration lives in direct provider directories under `infrastructure/`, such as BullMQ, Kafka, Resend and S3, with tests beside each config (`infrastructure.md` section 3). Registration location and reuse do not make provider settings app-wide configuration.
- Same `registerAs()` pattern as section 2. A config file may have a co-located `*.spec.ts`.
- No business logic.

## 8. migrations/

- MikroORM uses one migrations folder (`pathTs` in `mikro-orm.config.ts`). All migrations live here, including tables owned by shared modules such as the outbox and any integration-specific tables.
- Name or describe each migration so its owner is clear (module or area name).
- Entity files end in `.entity.ts`, wherever they live. The discovery glob `src/**/*.entity.ts` finds them; a file without the suffix is silently skipped.

## 9. test/

- Holds e2e tests: `<module>.e2e-spec.ts` per module, exercising its public interfaces (HTTP, Kafka or an exported capability service); native integration tests such as `bullmq.e2e-spec.ts` and `kafka.e2e-spec.ts`; and `<concern>.e2e-spec.ts` for other cross-cutting concerns. Provider-backed capability tests use local emulators or protocol servers (`modules.md` section 3).
- Unit tests live next to the code (`*.spec.ts`), not here.
- Shared test setup, such as containers, lives in `test/global-setup.ts`.
- E2E tests do not import private module files. Focused integration tests may load their corresponding public infrastructure configuration (`infrastructure.md` section 3).

## 10. Where does a new file go?

| It is...                                                              | Put it in                         |
|-----------------------------------------------------------------------|-----------------------------------|
| Business or shared operational capability, entity, repository, DTO, controller | `modules/<name>/`                 |
| An event a capability announces                                       | `modules/<name>/<name>.events.ts` |
| A handler reacting to another module's event                          | `modules/<consumer>/handlers/`    |
| Runtime provider adapter or client (S3, Resend)                       | `modules/<name>/providers/<provider>/` |
| Settings owned by one business or shared operational module          | `modules/<name>/<name>.config.ts` |
| External provider settings (S3, Resend)                               | `infrastructure/<provider>/<provider>.config.ts` |
| App-wide settings                                                     | `config/`                         |
| Config-only framework integration or transport (BullMQ, Kafka)       | `infrastructure/<provider>/<provider>.config.ts` |
| A capability's custom, transport-neutral exceptions                  | `<its folder>/<name>.exception.ts` or split `exceptions/` |
| The base class for custom, transport-neutral exceptions               | `common/exceptions/`              |
| Event base classes and dispatch/publication contracts                 | `common/events/`                  |
| A filter, guard, pipe, interceptor or decorator used by several modules | `common/http/<kind>/`           |
| A stateless helper that knows nothing about any module or area        | `common/utils/`                   |
| A schema change                                                       | `migrations/`                     |
| An e2e test                                                           | `test/`                           |

If it fits no row, ask before creating a new top-level folder.
