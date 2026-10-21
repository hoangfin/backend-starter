---
paths:
  - 'src/**/*.service.ts'
---

# NestJS Service Rules

- Services own application input contracts: TypeScript interfaces or type aliases without HTTP validation, Swagger decorators or ORM-derived shapes. Services must not depend on HTTP DTO classes, including through type-only imports or derived aliases. These boundaries are project conventions; Nest's [examples](https://docs.nestjs.com/providers#services) also use DTOs directly.
- Keep private application inputs beside their service and types shared within the module in `interfaces/`. Respect the module's public surface for cross-module callers (`modules.md`). Follow `typescript.md` for parameter forms: simple scalar operations such as `findById(id)` need no input interface.
- Accept structurally compatible DTO values without unnecessary mapping. DTOs and application inputs may have identical fields to establish independent contracts; avoid redundant types within a layer and do not require an input interface for every method.
- Application inputs serve controllers, jobs, event handlers and internal callers. Services enforce business invariants for every caller; non-HTTP callers validate untrusted input at their own boundaries. TypeScript input types do not perform runtime validation.
- Services convert application inputs into repository persistence inputs (`repositories.md`), including transformations such as password hashing. Select persistence fields explicitly when inputs contain unrelated or caller-controlled fields; do not spread HTTP DTOs into entity data. Structurally compatible data needs no copy when all fields already belong to the persistence operation.
- A module's service throws Nest's built-in HTTP exceptions, translating the app's own exceptions (`AppException` subclasses, `project-structure.md` section 2) into them, and controllers don't catch them.
- An infrastructure area's service throws only the area's own exceptions, never HTTP exceptions, because it is also called outside HTTP requests.
- A service method that handles a provider event, from any channel, handles it idempotently by the provider's event id and never lets an older event overwrite newer state: providers deliver at least once and not always in order.
- Acknowledge a provider event (a 2xx response or queue ack) only after its required effects are durably committed or it is durably handed off for later processing (`adapters.md`). For work that can take more than a few seconds, persist a recoverable pending event with its payload, or an outbox/job record, before acknowledging; process it in the background and mark it processed only after successful handling. Recording an event ID alone is not a durable handoff.
