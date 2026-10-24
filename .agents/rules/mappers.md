---
paths:
  - 'src/**/*.mapper.ts'
  - 'src/**/*.controller.ts'
  - 'src/**/*.service.ts'
---

# Mapper Rules

- A module prefers one root `<domain>.mapper.ts`, using the singular domain name (for example `users/users.mapper.ts`). Split mappings by cohesive purpose into `mappers/` only when that file becomes too large, following `modules.md`. Mapper unit tests sit beside each mapper as `<name>.mapper.spec.ts`. Controllers call it instead of building response DTOs themselves or in private methods, so every route returns the same shape for the same object.
- Mappings are pure exported functions, not injectable classes: the output depends only on the supplied values. Inputs contain already-resolved values, such as `avatarUrl: string | null`. Never pass a provider or a callback that resolves these values into a mapper.
- Application-result mappers (`to<Domain>(...): <Result>`) produce plain application types from supplied values, including ORM entities, persistence projections and computed values. Their result contracts remain independent of ORM entities and HTTP DTOs.
- Response mappers (`to<Domain>Response(result): <Domain>ResponseDto`) accept completed application results and produce response DTOs, never accepting ORM entities directly. Controllers call these mappers when converting service results into JSON object responses, following `controllers.md`.
- Declare result and mapper input types in the module's root `<domain>.interface.ts`, using `interfaces/` only under the splitting rule in `modules.md`. Keep mapper input types that expose persistence details module-internal.
- Build a new object that names each field of the target type. Never spread the source (`{ ...source }`): a field added to a source must not silently appear in a public service result or response.
- Explicitly map every nested application or response object and each object-valued array element, naming its allowed fields. Never pass source objects or entity relations through unchanged. Reuse dedicated mapper functions for nested structures.
- A mapping only converts values. It never loads data, calls a service or repository, or throws.
