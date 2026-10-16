---
paths:
  - 'src/**/*.mapper.ts'
  - 'src/**/*.controller.ts'
  - 'src/**/*.repository.ts'
---

# NestJS Mapper Rules

- A module keeps all of its mappings in `<module>/mappers/<module>.mapper.ts`, named after the module like its service and repository. Mapper unit tests sit beside the mapper as `<module>.mapper.spec.ts`. Controllers call it instead of building response DTOs themselves or in private methods, so every route returns the same shape for the same object.
- Mappings are pure exported functions, not injectable classes: the output depends only on the supplied values. The caller computes any value that needs configuration or another provider before calling the mapper, and passes the resolved value, such as `avatarUrl: string | null`, instead of a provider or callback.
- When a mapping needs multiple inputs, combine them into one object parameter as required by `typescript.md`, for example `toUserResponse({ user, avatarUrl })`.
- Entity-to-domain functions (`to<Domain>(entity): <Domain>`) are called only by the module's repository, so entities never leave it. Domain-to-response functions (`to<Domain>Response(<domain>): <Domain>ResponseDto`) take domain types from `interfaces/`, never entities.
- Build a new object that names each field of the target type. Never spread the source (`{ ...source }`): a field added to it would reach the client, or leave the repository, unnoticed.
- Explicitly map every nested domain or response object and each object-valued array element, naming its allowed fields. Never pass source objects or entity relations through unchanged. Reuse dedicated mapper functions for nested structures.
- A mapping only converts values. It never loads data, calls a service or repository, or throws.
