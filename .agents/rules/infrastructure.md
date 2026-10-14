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
    exceptions/                       # the area's exceptions
      *.exception.ts
    <area>.module.ts
    <area>.config.ts                  # registerAs('<area>', …) for this area
    <area>.service.ts                 # provider-neutral API that modules inject
    <area>.adapter.ts                 # abstract class every provider adapter implements
    <area>.interface.ts               # types the service takes and returns
    <area>-<concept>.ts               # value object for one of the area's concepts, private
    *.spec.ts                         # unit tests for area-level source files
    <provider>/                       # one folder per provider (section 4)
      <provider>-<area>.adapter.ts    # provider-specific implementation
      <provider>-<area>.client.ts     # creates the SDK client and provides it under its own token
      *.spec.ts                       # unit tests for provider source files
```

Which files an area has depends on its kind (section 3). A service area has all of them, except `<provider>-<area>.client.ts` when the provider's SDK has no client object to create, and `<area>-<concept>.ts` unless a concept has rules of its own (validation, normalization): such a value object has a private constructor and a static `parse()`, so an invalid value can't exist. A shared-contract implementation area has no `<area>.service.ts`, `<area>.adapter.ts` or `<area>.interface.ts`: its adapters implement the `common/` contract instead. A configured third-party module has only `<area>.module.ts` and `<area>.config.ts`.

## 3. Public surface

Each area is one of three kinds:

- Service area: wraps an external service or library behind the app's own API. Modules call only `<area>.service.ts`. They import `<area>.module.ts` only into an `imports` array, `<area>.interface.ts` only for the types of values they pass to or get back from the service, and `exceptions/` only to catch what the service throws. Everything else is private, and the module exports only the service. The service's methods take and return the app's own types from `<area>.interface.ts`, never the provider SDK's request or response types, so switching provider doesn't change callers.
- Shared-contract implementation area: implements a contract defined in `common/` whose purpose is independent of a particular infrastructure area. `<area>.module.ts` and `exceptions/` are public. The module binds the shared contract's token to its adapter and exports the token. Callers inject the shared contract, never the adapter. Keep area-owned contracts, such as `StorageAdapter`, inside their service area.
- Configured third-party module: configures a third-party Nest module through its `forRootAsync()` and adds no API of its own. If that module registers global providers, only `AppModule` imports the area, the area exports nothing, and modules use the library's own feature API (its `forFeature()`), never the area. Otherwise the area's module re-exports the configured module, and the modules that use it import the area's module.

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
- Test the config factory in `<area>.config.spec.ts`: valid values parse, and each invalid value throws.
