---
paths:
  - 'src/infrastructure/**'
---

# Infrastructure Rules

## 1. Responsibilities

Provider environment configuration lives in `src/infrastructure/<provider>/`. It validates external connection settings and returns options consumed by Nest integrations or module-owned clients.

Application-owned capabilities, including mail, storage and outbox persistence, belong in `src/modules/<name>/`. Their services, contracts, exceptions, adapters and clients stay with the capability (`modules.md`). Native integrations such as BullMQ and Kafka use their library APIs directly; configuration alone does not require a wrapper module, service or adapter.

## 2. Provider configuration layout

```text
src/infrastructure/
  bullmq/
    bullmq.config.ts
    bullmq.config.spec.ts
  kafka/
    kafka.config.ts
    kafka.config.spec.ts
  resend/
    resend.config.ts
    resend.config.spec.ts
  s3/
    s3.config.ts
    s3.config.spec.ts
```

- Use `<provider>/<provider>.config.ts`, with tests beside it. Keep environment settings, defaults, normalization and validation together in that file. Shared fields such as `MAIL_FROM` and `STORAGE_PUBLIC_BASE_URL` belong to the selected provider's configuration too.
- Default-export `registerAs('<provider>', () => options)`. Read `process.env` inside the factory, so registration controls when validation runs. Do not construct SDK clients, open connections or provision external resources in configuration factories.
- Use the existing `plainToInstance()` and `class-validator` pattern for typed defaults and startup validation. Convert environment strings explicitly where needed; reject malformed numbers, booleans and URLs instead of silently accepting them. Throw on invalid settings, naming the variables without including secrets or raw credential-bearing values.
- Return the native library options for framework integrations, such as `BullRootModuleOptions` and `KafkaOptions`. For module-owned clients, return an application-owned object with the concrete `provider` discriminator and client settings under `options`, plus shared capability fields when needed. Keep it compatible with the module's options contract without importing that contract from `modules/`.
- App-wide settings such as port and CORS belong in `src/config/`. Settings owned solely by a module belong in its `<name>.config.ts`. Provider configuration does not move to either location merely because several consumers use it.

## 3. Registration and public surface

These provider configuration files are public entry points for composition roots and the integrations that consume their options. Environment classes and validation helpers remain private.

- Register each selected provider namespace once in `AppModule`. Kafka, Resend and S3 are loaded through `ConfigModule.forRoot({ isGlobal: true, load: [kafkaConfig, resendConfig, s3Config] })`. BullMQ is wired through `BullModule.forRootAsync(bullmqConfig.asProvider())`; do not also add it to `load`.
- Module-owned clients inject `@Inject(providerConfig.KEY)` with `ConfigType<typeof providerConfig>`. Registering configuration globally makes its token available; importing its file alone does not register it. Do not reload these namespaces with `ConfigModule.forFeature()` in mail or storage, or introduce provider-neutral config wrappers.
- `configure-app.ts` resolves the registered Kafka options with `app.get<ConfigType<typeof kafkaConfig>>(kafkaConfig.KEY)` and passes them to `connectMicroservice()`. It does not call the factory. `.KEY` is a DI token, not a configuration path for `ConfigService`. Nest owns the transport lifecycle.
- Provider implementations may import their corresponding configuration entry point. Capability services and other modules' callers use the owning module's public API instead of reading provider settings directly.
- Focused integration tests may load the corresponding public configuration in their testing composition root. Keep those tests on native library APIs or the capability's exported service; this does not permit importing private module providers.
- Register only implemented, selected providers. Do not load inactive providers' namespaces or add an environment-based selector for providers the application does not implement.

## 4. Runtime provider implementations

- Mail implementations live in `modules/mail/providers/resend/`; storage implementations live in `modules/storage/providers/s3/`. Their adapters and clients follow `adapters.md` and the provider-backed capability rules in `modules.md` section 3.
- The owning capability module binds its abstract adapter contract, registers its client, exports its service and owns any required client cleanup. Provider SDK types and failures do not escape through the service API.
- Keep application persistence, entities and repositories in their owning modules. Configuring an external connection does not make the application's data or use cases infrastructure.

## 5. Dependencies

- Never import from `modules/` into `infrastructure/`, including type-only imports. Configuration must remain independent of the capabilities that consume it.
- Infrastructure may use `common/` and app-wide configuration where appropriate. `common/` does not import infrastructure or modules (`project-structure.md` section 3).
- Keep provider-specific validation helpers inside their configuration file unless they have an independently useful generic purpose. Do not create service hierarchies or generic helper folders to register settings.

## 6. Testing

- Test each provider factory in `<provider>/<provider>.config.spec.ts`: valid settings, defaults, normalization and rejection of malformed values. Stub environment variables per test and restore them afterward.
- Test DI registration when it is relevant: compile a testing module with the configuration registered, resolve its `.KEY`, and verify invalid settings reject compilation. Close the testing module afterward.
- Config tests need no external services and do not provision resources. Integration E2E tests exercise the native library or owning capability against local containers or protocol servers. Shared E2E resources belong in `test/global-setup.ts`; adapter failure tests may own a local server with cleanup in their hooks (`adapters.md`). Ask before testing against a hosted provider.
