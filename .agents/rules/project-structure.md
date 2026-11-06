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
  infrastructure/         # external integrations and connection setup (infrastructure.md)
  modules/                # business and operational modules (see modules.md)
test/                     # e2e tests
```

- Business and shared operational capabilities, including their entities and database repositories, go in `modules/` (`modules.md` section 1). Do not create other top-level folders under `src/` without asking for permission.
- Application data persistence through the configured ORM belongs to the owning module. External system integrations and database connection setup belong in `infrastructure/`. Being shared or accessing a database does not determine placement.
- Put a new file in the folder whose purpose matches it (section 10). Outside `common/utils/`, do not create generic `utils/`, `helpers/` or `misc/` folders.

## 2. Every Nest module

These apply to modules (`modules/`, see `modules.md`) and infrastructure areas (`infrastructure/`, see `infrastructure.md`) alike.

- Each has its own kebab-case folder named after what it does, holding `<name>.module.ts`. Config-only framework integrations are an exception: use a direct provider folder with its config and tests, without a wrapper module (`infrastructure.md` section 3).
- For a module under `modules/`, settings it alone reads live in `<name>.config.ts` in its folder. The default export is `registerAs('<name>', …)`; the factory validates `process.env` and throws on invalid values, so a misconfigured app fails at startup. The module loads it with `ConfigModule.forFeature(<name>Config)`, and its providers inject `@Inject(<name>Config.KEY)` typed as `ConfigType<typeof <name>Config>`. Under `infrastructure/`, only providers define config files: all settings, including shared settings, live in the selected provider's private `<provider>/<provider>-<area>.config.ts`, with tests beside it. A provider-backed area's module registers the selected provider's `registerAs()` namespace directly; it does not add a root config wrapper. No config files belong at a provider-neutral infrastructure area root. Config-only framework integrations use direct provider config entry points, such as `infrastructure/kafka/kafka.config.ts` (`infrastructure.md` section 3). Other module and infrastructure config files remain private; app-wide settings live in `config/` (section 7).
- Custom, transport-neutral exceptions live in the owning module's or area's `exceptions/` folder, one class per file, as `<name>.exception.ts` exporting `<Name>Exception`. Each extends `AppException` (section 6) and declares a stable `code`. Extend another of its own exceptions only when callers handle both the same way.
- Exception contracts follow the service boundary (`services.md`): infrastructure services expose their area's declared transport-neutral exceptions; module services translate application exceptions into Nest's built-in HTTP exceptions. Cross-module callers of those module services receive the translated HTTP exceptions. A public `exceptions/` folder permits importing its types, but callers can catch an original application exception only at a boundary that actually exposes it. Use built-in HTTP exceptions directly without requiring an `AppException` subclass ([NestJS exceptions](https://docs.nestjs.com/exception-filters#built-in-http-exceptions)).
- Unit tests sit next to the file they test as `*.spec.ts`.
- Do not add barrel files (`index.ts`).
- No circular dependencies between modules or areas. If `forwardRef()` is needed, treat it as a boundary mistake and fix the design. Cycles between entities inside one module are expected for bidirectional relations (`mikroorm.md`).
- `npm run lint` enforces part of these boundaries (section 3 lists which). No CI runs it yet, so run it before finishing. Fix a violation in the design rather than adding an exception.

## 3. Dependency direction

```text
app.module.ts     -> modules/*/*.module.ts, infrastructure public APIs, config/
modules/          -> common/, config/, other modules' public surface, areas' public surface
infrastructure/   -> common/, config/, other areas' public surface
common/           -> nothing in modules/ or infrastructure/
common/events/    -> nothing else in src/ (leaf)
```

Public surfaces are listed in `modules.md` section 3 and `infrastructure.md` section 3.

Forbidden:
- `infrastructure/` importing `modules/`
- `common/` importing `modules/` or `infrastructure/`
- Importing a module's or area's files outside its public surface (its entities, repositories, provider subfolders or private config files). Config-only framework integration entry points are public only to bootstrap and their integration E2E tests (`infrastructure.md` section 3).

`npm run lint` (`.oxlintrc.json`) catches import cycles, the first two, and `modules/` or `test/` importing an area's subfolders other than `exceptions/`, or its private config. The BullMQ and Kafka E2E tests may import their corresponding native configuration entry point. It can't tell one module's files from another's, so it doesn't catch a module importing another module's private files, or an area another area's. Check those yourself.

## 4. main.ts and configure-app.ts

- `main.ts` is bootstrap only: create the app, enable shutdown hooks, call `configureApp()`, listen.
- App-wide setup (route prefix, versioning, eager connections) lives in `configureApp()` in `configure-app.ts`, never in `main.ts`, so tests that boot the app call the same function (`testing.md`).
- Native transport bootstrap settings live in direct provider directories under `src/infrastructure/`, such as `src/infrastructure/kafka/`. `AppModule` registers their `registerAs()` factories once through `ConfigModule.forRoot({ load: [kafkaConfig] })`; `configure-app.ts` resolves the registered options with `app.get<ConfigType<typeof kafkaConfig>>(kafkaConfig.KEY)` and connects the transport. Bootstrap does not call config factories. `.KEY` is a dependency injection token, not a configuration path for `ConfigService`. Nest retains ownership of the transport lifecycle.
- Process-level concerns that tests must not repeat, such as shutdown hooks and listening on a port, stay in `main.ts`.
- No business logic and no wiring of providers in either file.

## 5. app.module.ts (composition root)

- Imports `ConfigModule.forRoot()`, each module, and the infrastructure areas set up once for the whole app (`database/`). Other areas are imported by the modules that use them.
- Registers app-wide enhancers (`APP_PIPE`, `APP_GUARD`, `APP_INTERCEPTOR`, `APP_FILTER`), as `dto.md` does for the `ValidationPipe`.
- Contains no business logic.

## 6. common/

### common/events/
- The event contracts: `DomainEvent` and `DomainEventDispatcher` for local dispatch, and the independent `IntegrationEvent` and `IntegrationEventPublisher` for durable publication. See [Event contracts](../../docs/events.md) for their guarantees and `modules.md` for module usage.
- Types and abstractions only. No business logic, no database, no Kafka, no Nest providers with real behavior.
- Implementations live in the owning module or external integration area according to their responsibility (`modules.md` section 1 and `infrastructure.md` section 1). The outbox publisher implementation belongs to the shared outbox module.

### common/exceptions/
- `app.exception.ts` holds the abstract `AppException` that custom, transport-neutral application exceptions extend. It extends `Error`, declares an abstract `code`, and sets `name` to the subclass's name. Nest's built-in HTTP exceptions belong to their own hierarchy.
- Nothing else goes here: each module's and area's exceptions live in its own `exceptions/` folder (section 2).

### common/http/
- HTTP plumbing shared by several modules, one folder per kind: `decorators/`, `filters/`, `guards/`, `interceptors/`, `middleware/`, `pipes/`.
- These HTTP providers may use dependency injection and implement Nest interfaces. For example, a shared interceptor may inject `Reflector` and implement `NestInterceptor`; register it through Nest's dependency-injection system ([Interceptors](https://docs.nestjs.com/interceptors#binding-interceptors)).
- Contains no business rules.
- If something is specific to one module, it belongs in that module's folder.

### common/utils/
- Stateless functions that know nothing about any module or area (for example string, date or number handling), one file per concern as `<name>.util.ts`, with its spec next to it. What qualifies a function is that it's generic, not how many places use it: it belongs here even with one caller.
- A helper that knows about one module or area stays in that module's or area's folder, however many places use it.
- Utilities have no Nest providers, state or I/O. Place injectable code by responsibility: shared HTTP plumbing in `common/http/`, feature-specific providers in their module, and external integrations in `infrastructure/`.

### What must not go in common/
- Business logic, entities, repositories, or anything that knows about one module.
- Implementations of event contracts and external integrations. Put them in the owning module or infrastructure area according to responsibility; defining a contract in `common/` does not require its implementation to live in `infrastructure/`.
- Code added only because "several modules use it". Shared use alone is not a reason.

## 7. config/

- App-wide settings read by `main.ts`, `app.module.ts` or more than one module (port, CORS). Settings owned by one module live in its `<name>.config.ts`; infrastructure settings live in the selected provider's config file (section 2).
- Framework integration and transport configuration lives in direct provider directories under `infrastructure/`, such as `infrastructure/bullmq/bullmq.config.ts` and `infrastructure/kafka/kafka.config.ts`, with tests beside each config (`infrastructure.md` section 3).
- Same `registerAs()` pattern as section 2. A config file may have a co-located `*.spec.ts`.
- No business logic.

## 8. migrations/

- MikroORM uses one migrations folder (`pathTs` in `mikro-orm.config.ts`). All migrations live here, including tables owned by shared modules such as the outbox and any integration-specific tables.
- Name or describe each migration so its owner is clear (module or area name).
- Entity files end in `.entity.ts`, wherever they live. The discovery glob `src/**/*.entity.ts` finds them; a file without the suffix is silently skipped.

## 9. test/

- Holds e2e tests: `<module>.e2e-spec.ts` per module, exercising the app through its public interfaces (HTTP, Kafka); `<area>.e2e-spec.ts` per infrastructure area, testing it through its public surface against an emulator (`infrastructure.md` section 6); and `<concern>.e2e-spec.ts` for other cross-cutting concerns.
- Unit tests live next to the code (`*.spec.ts`), not here.
- Shared test setup, such as containers, lives in `test/global-setup.ts`.
- E2E tests do not import a module's or area's files outside its public surface.

## 10. Where does a new file go?

| It is...                                                              | Put it in                         |
|-----------------------------------------------------------------------|-----------------------------------|
| Business or shared operational capability, entity, repository, DTO, controller | `modules/<name>/`                 |
| An event a capability announces                                       | `modules/<name>/<name>.events.ts` |
| A handler reacting to another module's event                          | `modules/<consumer>/handlers/`    |
| External system integration or connection setup (S3, mailer, database) | `infrastructure/<area>/`          |
| Settings owned by one business or shared operational module          | `modules/<name>/<name>.config.ts` |
| Infrastructure settings, including settings shared by providers       | `infrastructure/<area>/<provider>/<provider>-<area>.config.ts` |
| App-wide settings                                                     | `config/`                         |
| Config-only framework integration or transport (BullMQ, Kafka)       | `infrastructure/<provider>/<provider>.config.ts` |
| A custom, transport-neutral exception owned by a module or area       | `<its folder>/exceptions/`        |
| The base class for custom, transport-neutral exceptions               | `common/exceptions/`              |
| Event base classes and dispatch/publication contracts                 | `common/events/`                  |
| A filter, guard, pipe, interceptor or decorator used by several modules | `common/http/<kind>/`           |
| A stateless helper that knows nothing about any module or area        | `common/utils/`                   |
| A schema change                                                       | `migrations/`                     |
| An e2e test                                                           | `test/`                           |

If it fits no row, ask before creating a new top-level folder.
