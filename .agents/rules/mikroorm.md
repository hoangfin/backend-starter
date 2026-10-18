---
paths:
  - 'src/**'
  - 'test/**'
---

# MikroORM Rules

## Setup

- `@mikro-orm/nestjs` is maintained by MikroORM, not the Nest core team; its issues belong in the mikro-orm/nestjs repository.
- MikroORM v7 needs `@mikro-orm/decorators` next to `@mikro-orm/core`, `@mikro-orm/nestjs` and the driver, `@mikro-orm/postgresql`.
- Import decorators, including `@CreateRequestContext()`, `@EnsureRequestContext()` and `@Transactional()`, from `@mikro-orm/decorators/legacy`: v7 no longer exports them from `@mikro-orm/core`, and Nest uses legacy decorators. Import `EntityManager`, `EntityRepository`, `MikroORM` and `serialize()` from `@mikro-orm/postgresql`, and other types such as `Opt`, `Rel` and `EntityRepositoryType` from `@mikro-orm/core`.
- Configuration lives in `mikro-orm.config.ts`, built with the driver's `defineConfig()` and shared with the MikroORM CLI. `AppModule` passes it to `MikroOrmModule.forRoot(config)`, which takes the same options as `MikroORM.init()` and, since v7, no longer accepts an empty argument list. The config file sets `metadataProvider: ReflectMetadataProvider`, which v7 no longer uses by default.
- With `forRootAsync()`, set `driver` (and `contextName`, if any) next to `useFactory`, `useClass` or `useExisting`, not in the options they return; without `driver`, injecting the driver's `EntityManager` fails to resolve. A `useClass` or `useExisting` provider implements `MikroOrmOptionsFactory`.
- Entities are discovered by the `entities` (compiled JavaScript) and `entitiesTs` (TypeScript) globs, so entity files are named `*.entity.ts`. Leave `autoLoadEntities` off: it adds only entities registered with `forFeature()`, not those reached only through a relation, the CLI ignores it, and it's needed only when bundling breaks the globs.
- Keep `app.enableShutdownHooks()` in `main.ts`: the module closes the connection in `onApplicationShutdown()`, which runs on `SIGTERM` only with shutdown hooks enabled.
- Keep `await app.get(MikroORM).connect()` in `configureApp()` (`project-structure.md` section 4): v7 connects lazily, so this makes a bad `DATABASE_URL` fail at startup instead of on the first query. Until `connect()` runs, `orm.isConnected()` returns `false` even when the database is reachable, so anything that checks it reports the database as down.

## Entities

- Define entities with decorators. `defineEntity()` and `EntitySchema` are MikroORM's alternatives, not used here.
- Let `ReflectMetadataProvider` infer property types: `@Property() name: string`, without `!`. Always pass `type` when reflection loses the scalar type, including `T | null`, intersection types such as `Opt<T>` and `Hidden<T>`, and object (`json`) properties: reflection sees only `Object` there, and MikroORM silently maps them to a varchar column instead of throwing. `@Enum({ items })` needs no `type`, since its items set the column. Otherwise pass `type` only where the column differs from the default (`uuid`, `text`).
- Declare scalar array element types explicitly, for example `@Property({ type: 'integer[]' }) scores: number[]`. Reflection sees only `Array`, so an omitted element type can silently produce `text[]` instead of the intended column type.
- Set `nullable: true` explicitly for nullable scalar properties and relations, whether typed with `?` or `T | null`: `ReflectMetadataProvider` cannot infer nullability. A nullable scalar union also needs its explicit `type`, for example `@Property({ type: 'string', nullable: true }) name: string | null`; setting `type` alone leaves the column `NOT NULL`.
- Type relations as `Rel<Entity>` and name the target in the decorator: `@ManyToOne(() => Author) author: Rel<Author>`. Otherwise ESM entity cycles fail at startup with "Cannot access 'Author' before initialization". Use `Ref<Entity>` only for a lazy reference wrapper, and set `ref: true` in its relation decorator, for example `@ManyToOne(() => Author, { ref: true }) author: Ref<Author>`. The TypeScript annotation alone does not create the wrapper, so methods such as `.load()` would be missing at runtime.
- An entity has relations only to entities of its own module or area. It refers to another module's record by a plain id property, never a relation, so either module can be removed on its own.
- Timestamps are `Date` properties in `timestamptz` columns, MikroORM's PostgreSQL default for `Date` (also what `type: 'datetime'` maps to), so they hold UTC instants. Never store a timestamp as a string or in a column without a time zone.

## Migrations

- A feature module owns the migrations for its entities. One migration covers one module's changes and is named after that module.

## Repositories and the EntityManager

- `MikroORM` and `EntityManager` are injectable everywhere without importing a module. Inject the driver's classes for the full API. `@mikro-orm/sql`'s `EntityManager` also works, but only when `@mikro-orm/sql` is a direct dependency, which it isn't here. `@mikro-orm/core`'s generic classes are registered as tokens too.
- Register a module's entities with `MikroOrmModule.forFeature([...])` and inject their repositories with `@InjectRepository(Entity)` as `EntityRepository<Entity>`. Don't register base entities with `forFeature()`, since they have no repository, but keep them in the ORM configuration.
- A custom repository extends `EntityRepository`, is linked with `@Entity({ repository: () => XRepository })` and `[EntityRepositoryType]?: XRepository`, and, once its entity is in `forFeature()`, is injected by its class without `@InjectRepository()`.
- Repositories have no `persist()` or `flush()`: `repository.create()` marks a new entity for persistence, and writes go through the `EntityManager`, whose `em.flush()` writes every pending change in one transaction.
- Preserve MikroORM's type guarantees: keep the `Loaded<Entity, …>` type that `find()` and `findOne()` return with `populate` or `fields`, and never cast it to `Entity` or another shape the query doesn't guarantee.

## Request context

- Keep the default request-context middleware (`registerRequestContext`), which runs every HTTP request in its own `EntityManager` fork; narrow it with `forRoutesPath` if needed. Don't switch to `scope: Scope.REQUEST`: it makes every provider that depends on the `EntityManager` request-scoped, which costs performance.
- Outside a request context, the global `EntityManager` throws a `ValidationError` on identity-map operations such as `find()` and `flush()`. Queue consumers and cron jobs use `@CreateRequestContext()` (always a new context; formerly `@UseRequestContext()`) or `@EnsureRequestContext()` (only when none is active), in a class that exposes `orm` or `em`, placed directly above the method and below `@Cron()` and other Nest method decorators. The method must be declared `async`: one that only returns a promise makes the decorator throw when the class loads.

## Transactions

- For explicit transaction boundaries, use `em.transactional(async (em) => …)`: the callback gets a fork, which is flushed and committed when the callback returns and rolled back when it throws. `@Transactional()` wraps a method the same way, finding the `EntityManager` through the class's `em` or `orm` property, else the current context. Like the request-context decorators, it needs a method declared `async` and goes below `@Cron()` and other Nest method decorators.
- A nested `em.transactional()` opens a savepoint; `@Transactional()` joins the surrounding transaction by default.

## Serialization

- Controllers never return entities; they map to response DTOs. Wherever an entity is serialized anyway (`toJSON()`, `wrap(entity).toObject()`, `serialize(entity, { populate, exclude, fields, groups })`), MikroORM's rules apply: `hidden` omits a property (class-transformer's `@Exclude()`), `persist: false` serializes an in-memory one (`@Expose()`), `serializer` and `serializedName` transform one (`@Transform()`), and unpopulated relations become their primary keys.
- Mark secrets `hidden: true`, as `User.passwordHash` is, so anything that serializes the entity (`toJSON()`, `JSON.stringify()`, `serialize()`) leaves them out.
- Never use Nest's `ClassSerializerInterceptor` on entities: class-transformer serializes the internals of a `Reference` and recurses forever through a `Collection`.

## Multiple databases

- The app uses one connection. A second one means one `forRoot()` per database, each with a unique `contextName` and `registerRequestContext: false`, plus `MikroOrmModule.forMiddleware()` once; the name then goes to `forFeature([...], name)`, `@InjectRepository(Entity, name)`, `@InjectEntityManager(name)` and `@InjectMikroORM(name)`, and `@InjectMikroORMs()` injects every instance.

## Testing

- In unit tests, mock repositories with `getRepositoryToken(Entity)` (`getRepositoryToken(Entity, name)` for a named connection, or the custom repository class) and the `EntityManager` with a custom provider.
