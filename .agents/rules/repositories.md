---
paths:
  - 'src/**/*.repository.ts'
---

# NestJS Repository Rules

- A repository holds only persistence code.
- Repository signatures use persistence contracts, never HTTP DTOs or service-owned application input types, including type-only imports or derived aliases. Services supply persistence-compatible data (`services.md`). Structural compatibility does not strip extra fields at runtime.
- Prefer MikroORM's existing types when they match the operation: `RequiredEntityData<Entity>` for creation, `EntityData<Entity>` for updates, and `FilterQuery<Entity>` or `FindOptions<Entity>` for queries where appropriate. Do not redeclare an identical persistence contract just to rename it.
- Use a narrower derived type, such as a `Pick` of an ORM input, or a custom persistence input when fields, constraints or operation semantics differ. An unrestricted entity input may be too broad when roles, IDs or timestamps must be excluded.
- Keep custom persistence inputs beside their repository; extract a persistence-only file when shared. Simple scalar parameters follow `typescript.md` and need no wrapper interface. Preserve service-owned transaction boundaries (`modules.md`) and repository-owned entity-to-domain mapping (`mappers.md`).
- Keep repositories independent of HTTP: never throw `HttpException` or its subclasses, such as `ConflictException` or `NotFoundException`. Translate failures into HTTP responses in an HTTP-facing service or exception filter. This is a project layering convention; Nest documents [HTTP exception handling](https://docs.nestjs.com/exception-filters), without prescribing a repository-specific exception hierarchy.
- A repository may let database exceptions propagate to its module's service, or translate selected failures into application exceptions that carry no HTTP semantics (`project-structure.md` section 2). Add a custom exception only when it provides a useful contract, such as hiding database-specific details from callers; it isn't required for every database error.
- Catch only failures the repository can meaningfully translate or recover from. Check the relevant constraint before reporting a specific conflict, preserve the original error as `cause` when wrapping it, and let unexpected failures propagate. Never turn all database errors into conflicts or successful results.
- For a lookup whose contract allows absence, return `null`. The service decides whether that absence means a required resource is missing; a database failure must not become `null`.
