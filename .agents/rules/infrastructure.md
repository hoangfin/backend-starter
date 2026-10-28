---
paths:
  - 'src/infrastructure/**'
---

# Infrastructure Rules

## 1. What infrastructure is

An infrastructure area is a technical integration (storage, database, messaging, mailer, ...etc), not a business capability. It lives in `src/infrastructure/<area>/`.

## 2. Layout

```text
src/infrastructure/
  <area>/                             # one folder per area
    <area>.entity.ts                  # preferred when the area has one entity file
    entities/                         # use when the area has multiple entity files
      *.entity.ts
    <area>.module.ts
    <area>.exception.ts               # the area's exceptions
    <area>.config.ts                  # shared settings, provider selection and registration
    <area>.service.ts                 # provider-neutral API that modules inject
    <area>.adapter.ts                 # abstract class every provider adapter implements
    <area>.interface.ts               # types the service takes and returns
    <area>-<concept>.ts               # value object for one of the area's concepts, private
    *.spec.ts                         # unit tests for area-level source files
    <provider>/                       # one folder per provider (section 4)
      <provider>-<area>.config.ts     # provider settings and validation, when needed
      <provider>-<area>.adapter.ts    # provider-specific implementation
      <provider>-<area>.client.ts     # creates the SDK client and provides it under its own token
      *.spec.ts                       # unit tests for provider source files
```

For area-owned entities, prefer `<area>.entity.ts` at the area root when there is a single entity file. When the area has multiple entity files, place them in `entities/` with descriptive `*.entity.ts` names.

Which files an area has depends on its kind (section 3). A service area has the root service, adapter and interface files. A provider client file is needed when the SDK exposes a client object; provider config files are needed when the provider has settings. Add `<area>-<concept>.ts` only when a concept has rules of its own (validation, normalization): such a value object has a private constructor and a static `parse()`, so an invalid value can't exist. A shared-contract implementation area has no `<area>.service.ts`, `<area>.adapter.ts` or `<area>.interface.ts`: its adapters implement the `common/` contract instead. A configured third-party module has `<area>.module.ts`, `<area>.config.ts` and provider-specific config factories as needed; it does not need a custom service or adapter hierarchy.

The area config owns shared settings and provider selection. Each provider owns its environment settings, defaults and validation in `<provider>/<provider>-<area>.config.ts`, with tests beside it. Provider config factories return typed settings or native framework transport options; the area's `registerAs('<area>', …)` factory invokes only the selected provider's factory and composes the registered configuration. Keep a simple mapping from validated settings to transport options in the provider config factory rather than creating a separate options file. Provider helpers need no separate Nest namespace. Loading an area must not validate or require settings for an inactive provider. Config files remain private to the area except for native transport bootstrap access described in section 3.

## 3. Public surface

Each area is one of three kinds:

- Service area: wraps an external service or library behind the app's own API. Modules call only `<area>.service.ts`. They import `<area>.module.ts` only into an `imports` array, `<area>.interface.ts` only for the types of values they pass to or get back from the service, and `exceptions/` only to catch what the service throws. Everything else is private, and the module exports only the service. The service's methods take and return the app's own types from `<area>.interface.ts`, never the provider SDK's request or response types, so switching provider doesn't change callers.
- Shared-contract implementation area: implements a contract defined in `common/` whose purpose is independent of a particular infrastructure area. `<area>.module.ts` and `exceptions/` are public. The module binds the shared contract's token to its adapter and exports the token. Callers inject the shared contract, never the adapter. Keep area-owned contracts, such as `StorageAdapter`, inside their service area.
- Configured third-party module: configures a third-party Nest module through its `forRootAsync()` or supplies the framework's native transport options, and adds no API of its own. If the configured module registers global providers, only `AppModule` imports the area, the area exports nothing, and modules use the library's own feature API (its `forFeature()`), never the area. If the configured module is not global, the area's module re-exports it, and the modules that use it import the area's module. For native transports, provider config factories return the transport options. `configure-app.ts` may import the area's root `<area>.config.ts` to resolve its registered options with `app.get<ConfigType<typeof areaConfig>>(areaConfig.KEY)`. Only the area's module registers the factory; bootstrap does not call it or import provider config files. Nest retains ownership of the transport lifecycle.

## 4. Provider adapters

- The provider subfolder's files, the adapter and its client, follow `adapters.md`.
- In a service area, `<area>.adapter.ts` declares the contract every provider adapter implements, as an abstract class `<Area>Adapter` that holds only abstract method signatures, with no fields or method bodies. Being a class, it exists at runtime, so it is both the type and the injection token.
- The service injects `<Area>Adapter`, never a provider's adapter class, and adds nothing provider-specific itself. `<area>.module.ts` binds the contract to one provider (`{ provide: <Area>Adapter, useClass: <Provider><Area>Adapter }`), so switching provider changes only that line.
- In a shared-contract implementation area there is no service: the adapter implements the `common/` contract and is bound to its token (section 3).
- `<area>.module.ts` registers the client provider and releases the client in its `onApplicationShutdown()`: the module that registers a provider owns it. It types the client only by the method it calls to release it, so the module never imports the SDK.

## 5. Dependencies

- Never import from `modules/`. An area has no business logic and no knowledge of its callers.
- An area may import `common/` and another area's public surface, never its provider subfolders.
- An area owns no business entities. Business data lives in the module that owns it. An area may own the technical tables it needs itself.
- Do not mark area modules `@Global()`. A module that needs a service area or shared-contract implementation area imports the area's module, so its dependencies stay visible. The only global providers come from third-party modules that register them that way, and only `AppModule` imports those areas.

## 6. Testing

- Unit-test a service area's service with a fake adapter.
- Test the area against a local emulator or container of the provider when one exists, otherwise against a local server that speaks the provider's protocol (`adapters.md`), never the provider's hosted sandbox or the real provider without asking, in `test/<area>.e2e-spec.ts`. The test builds a testing module from `<area>.module.ts` and calls the service, or for a shared-contract implementation area the bound token, so it stays on the public surface (`project-structure.md` section 9) while still exercising the adapter.
- Start emulators and local servers used by area e2e tests in `test/global-setup.ts`, and stop them in its teardown. These tests run only through the e2e configuration. Adapter failure tests may start and stop their own local protocol server in a co-located `*.spec.ts`, with cleanup in test hooks.
- Failures the emulator can't produce are tested at the adapter (`adapters.md`).
- Test shared settings and provider selection in `<area>.config.spec.ts`. Test each provider's settings and validation in `<provider>/<provider>-<area>.config.spec.ts`: valid values parse, and each invalid value throws. Verify that rejecting an unsupported provider does not load another provider's settings.
