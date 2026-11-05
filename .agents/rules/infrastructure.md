---
paths:
  - 'src/infrastructure/**'
---

# Infrastructure Rules

## 1. What infrastructure is

An infrastructure area owns connection setup or integration with an external system, such as storage providers, mail services, message brokers or database connections. It lives in `src/infrastructure/<area>/`.

Application data persistence through the configured ORM belongs to the owning module, including shared operational capabilities such as outbox event persistence. Accessing a database, implementing a shared contract or being reused by several modules does not by itself make a component infrastructure. Choose its location by responsibility (`modules.md` section 1).

## 2. Layout

```text
src/infrastructure/
  <area>/                             # one folder per area
    <area>.entity.ts                  # preferred when the area has one entity file
    entities/                         # use when the area has multiple entity files
      *.entity.ts
    <area>.module.ts
    <area>.constants.ts               # native transport bootstrap token, when needed
    <area>.exception.ts               # preferred: area's public exceptions in one file
    exceptions/                       # split into separate files when the single file grows too large
      *.exception.ts
    <area>.service.ts                 # provider-neutral API that modules inject
    <area>.adapter.ts                 # abstract class every provider adapter implements
    <area>.interface.ts               # public contracts and shared client options
    <area>-<concept>.ts               # value object for one of the area's concepts, private
    *.spec.ts                         # unit tests for area-level source files
    <provider>/                       # one folder per provider (section 4)
      <provider>-<area>.config.ts     # provider settings and validation, when needed
      <provider>-<area>.adapter.ts    # provider-specific implementation
      <provider>-<area>.client.ts     # injectable client wrapper or raw SDK factory provider
      <provider>-<area>.constants.ts  # provider-owned fixed values, when needed
      *.spec.ts                       # unit tests for provider source files
```

For area-owned entities, prefer `<area>.entity.ts` at the area root when there is a single entity file. When the area has multiple entity files, place them in `entities/` with descriptive `*.entity.ts` names.

Prefer one root `<area>.exception.ts` for the area's transport-neutral exceptions, including multiple related exception classes. When that file grows too large to navigate or maintain comfortably, split it into `exceptions/`, with one class per descriptive `<name>.exception.ts` file. Both the root exception file and the split exception files are public for callers that need to catch the area's exceptions.

Which files an area has depends on its kind (section 3). A service area has the root service, adapter and interface files. A provider client file is needed when the SDK exposes a client object; provider config files are needed when the provider has settings. Add `<area>-<concept>.ts` only when a concept has rules of its own (validation, normalization): such a value object has a private constructor and a static `parse()`, so an invalid value can't exist. A shared-contract implementation area has no `<area>.service.ts`, `<area>.adapter.ts` or `<area>.interface.ts`: its adapters implement the `common/` contract instead. A configured third-party module has `<area>.module.ts` and provider-owned config files as needed; it does not need a custom service or adapter hierarchy.

Place provider-owned named constants, such as error identifiers and protocol mappings, in `<provider>/<provider>-<area>.constants.ts`, even when only one provider file uses them. Keep this file private to the area and limited to fixed values. Configuration loading/validation, dependency-injection provider declarations and runtime-derived local variables stay in their owning files.

Only providers define config files under `infrastructure/`. All environment settings, defaults and validation, including settings shared across providers, belong in the selected provider's `<provider>/<provider>-<area>.config.ts`, with tests beside it. For provider-backed areas, including native transports, register the selected provider's `registerAs()` namespace once through `ConfigModule.forFeature()` in the owning area module and inject its `.KEY` within that module. Do not create any `*.config.ts` file at the area root, including wrappers that hold, select or compose provider configuration. The area module selects the provider and registers its config and any client or adapter together, as in the mail area. Fields shared by provider option variants still belong to the selected provider's validated configuration; a shared type does not require a separate configuration namespace.

Native transport settings follow the same provider ownership rule and are registered directly by the area module. Keep a simple mapping from validated settings to native transport options in that factory; do not add a root config wrapper or a separate options file. For bootstrap access, declare a provider-neutral options injection token in `<area>.constants.ts` and alias it to the registered provider config with `useExisting` (section 3).

Loading an area must not validate or require settings for an inactive provider. All config files remain private to the area. Native transport bootstrap may import only the public options token described in section 3.

### Shared options contracts

- For a service area's application-owned configuration, define `<Area>Options` in `<area>.interface.ts` as a union of all supported provider variants, following Nest's `MicroserviceOptions` pattern. With one supported provider, alias that single variant, such as `type MailOptions = ResendMailOptions`; extend the union when another provider is implemented.
- Define each `<Provider><Area>Options` variant in the same area interface file, with a literal `provider` discriminator and provider-specific client settings under `options`. Common fields may live in `Base<Area>Options`. Do not force one provider's credentials or settings onto every variant, add unsupported variants, or duplicate these contracts inside provider folders.
- Provider config factories validate their environment settings and return their concrete variant. Use the aggregate `<Area>Options` type where multiple variants are accepted; provider-specific clients consume their concrete variant, directly or through `ConfigType<typeof providerConfig>`. The union does not permit a root config factory.
- Configured third-party modules and native transports retain their library's options contracts, such as `KafkaOptions`; do not add an area interface file or duplicate a native contract solely to follow this naming convention.

## 3. Public surface

Each area is one of three kinds:

- Service area: wraps an external system behind the app's own API. Modules call only `<area>.service.ts`. They import `<area>.module.ts` only into an `imports` array, `<area>.interface.ts` only for the types of values they pass to or get back from the service, and `<area>.exception.ts` or files under `exceptions/` only to catch what the service throws. Everything else is private, and the module exports only the service. The service's methods take and return the app's own types from `<area>.interface.ts`, never the provider SDK's request or response types, so switching provider doesn't change callers.
- Shared-contract implementation area: integrates an external system through a contract defined in `common/` whose purpose is independent of a particular infrastructure area. `<area>.module.ts`, `<area>.exception.ts` and files under `exceptions/` are public. The module binds the shared contract's token to its adapter and exports the token. Callers inject the shared contract, never the adapter. Keep area-owned contracts, such as `StorageAdapter`, inside their service area.
- Configured third-party module: configures a third-party Nest module through its `forRootAsync()` or supplies the framework's native transport options, and adds no API of its own. If the configured module registers global providers, only `AppModule` imports the area, the area exports nothing, and modules use the library's own feature API (its `forFeature()`), never the area. If the configured module is not global, the area's module re-exports it, and the modules that use it import the area's module. For native transports, the selected provider's registered config factory returns the framework's transport options. The area module binds a public options token from `<area>.constants.ts` with `{ provide: <AREA>_OPTIONS, useExisting: providerConfig.KEY }` and exports that token. Only `configure-app.ts` may import this constants file from outside the area, resolving options with `app.get<MicroserviceOptions>(<AREA>_OPTIONS)`. Bootstrap imports no area or provider config files and does not call their factories. Nest retains ownership of the transport lifecycle.

## 4. Provider adapters

- The provider subfolder's files, the adapter and its client, follow `adapters.md`.
- In a service area, `<area>.adapter.ts` declares the contract every provider adapter implements, as an abstract class `<Area>Adapter` that holds only abstract method signatures, with no fields or method bodies. Being a class, it exists at runtime, so it is both the type and the injection token.
- The service injects `<Area>Adapter`, never a provider's adapter class, and adds nothing provider-specific itself. `<area>.module.ts` binds the contract to one provider (`{ provide: <Area>Adapter, useClass: <Provider><Area>Adapter }`) and registers that provider's config and client, so switching providers stays within the module's wiring.
- In a shared-contract implementation area there is no service: the adapter implements the `common/` contract and is bound to its token (section 3).
- `<area>.module.ts` registers an application-owned injectable client class directly, or registers a factory provider for a raw SDK instance or asynchronous initialization (`adapters.md`). The module owns client resources and releases them in `onApplicationShutdown()` when cleanup is required. For cleanup injection, type the client only by the method called; the module never imports the SDK. Do not add a no-op shutdown hook for clients without owned resources to release.

## 5. Dependencies

- Never import from `modules/`. An area has no business logic and no knowledge of its callers.
- An area may import `common/` and another area's public surface, never its provider subfolders.
- Business and shared operational entities belong to their owning modules. An area may own technical tables only when they support its external integration; application persistence capabilities such as the outbox belong in `modules/`.
- Do not mark area modules `@Global()`. A module that needs a service area or shared-contract implementation area imports the area's module, so its dependencies stay visible. The only global providers come from third-party modules that register them that way, and only `AppModule` imports those areas.

## 6. Testing

- Unit-test a service area's service with a fake adapter.
- Test the area against a local emulator or container of the provider when one exists, otherwise against a local server that speaks the provider's protocol (`adapters.md`), never the provider's hosted sandbox or the real provider without asking, in `test/<area>.e2e-spec.ts`. The test builds a testing module from `<area>.module.ts` and calls the service, or for a shared-contract implementation area the bound token, so it stays on the public surface (`project-structure.md` section 9) while still exercising the adapter.
- Start emulators and local servers used by area e2e tests in `test/global-setup.ts`, and stop them in its teardown. These tests run only through the e2e configuration. Adapter failure tests may start and stop their own local protocol server in a co-located `*.spec.ts`, with cleanup in test hooks.
- Failures the emulator can't produce are tested at the adapter (`adapters.md`).
- Test each provider's settings and validation in `<provider>/<provider>-<area>.config.spec.ts`: valid values parse, and each invalid value throws. Test provider selection and registration in `<area>.module.spec.ts` through the area's module; when selection is configurable, verify that rejecting an unsupported provider does not load another provider's settings.
