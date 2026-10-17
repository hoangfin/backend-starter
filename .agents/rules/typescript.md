---
paths:
  - "**/*.{ts,tsx}"
---

# TypeScript Rules

Write type-safe TypeScript that is consistent with the existing codebase. The compiler and linters remain authoritative for anything they can enforce mechanically; these rules cover what they can't.

## Type safety

- When a type is genuinely unknown, use `unknown` and narrow it with type guards or schema validation.
- Never weaken an existing type just to make compilation succeed.

## Inference and annotations

- Let TypeScript infer obvious types. Annotate where a type is a contract: exported values, public function parameters and return types, complex callbacks, and domain or external API boundaries.

## Assertions and `satisfies`

- Prefer narrowing (`instanceof`, type guards) over `as`. Never use `as any` or `as unknown as T` to bypass a real type mismatch.
- Use an assertion only for a fact the type system can't express but the surrounding code guarantees. Keep it local and explain non-obvious cases.
- To check an object against a type while keeping its specific inferred types, use `satisfies`, not `as`:

```ts
const handlers = {
  created: handleCreated,
  deleted: handleDeleted,
} satisfies Record<EventType, EventHandler>;
```

## Type design

- Use `interface` for extensible object contracts and class-facing APIs. Use `type` for unions, intersections, mapped, conditional, tuple, function, and derived types. Don't convert existing declarations without a concrete reason.
- Model the domain, not the storage or wire format. Don't make fields optional for convenience; use separate types for lifecycle states, such as `CreateUserInput` and `User`.
- Prefer the simplest type that models the problem. Avoid deeply nested conditional, recursive, or clever type-level code.
- Use generics only when they connect input and output types.

## Null and undefined

- Model absence explicitly and follow the project's convention, such as `Promise<User | null>` for lookups. Don't mix `null` and `undefined` for the same meaning.
- Never write `undefined` as a value; the linter rejects it. Use `null` for absence in our own code. Check values that may be `undefined` (env vars, optional parameters, `Map.get`) with `x == null`, `??` or `?.`. To leave out an optional field of a third-party API, omit the property instead of passing `undefined`: `...(endpoint && { endpoint })`.
- Don't collapse distinct domain states (missing, empty, unknown, invalid) into `null` or `undefined` when they mean different things.

## Unions and enums

- Model multiple known states as discriminated unions, not as objects with many optional properties, and handle them exhaustively.
- When runtime values define the allowed set, derive the type from them instead of maintaining both:

```ts
const userRoles = ['admin', 'member', 'viewer'] as const;
type UserRole = (typeof userRoles)[number];
```

- Prefer string literal unions over `enum`, unless the project already uses enums consistently or needs their runtime behavior. Don't refactor existing enums for this rule.

## Functions, async, and collections

- Use well-named intermediate variables to separate distinct steps when nested calls make an expression difficult to read. Keep straightforward expressions inline.
- For functions and methods we define, use positional parameters for one or two distinct inputs; combine three or more distinct inputs into a single object parameter. Count the fields being grouped, not the object parameter itself: `updatePasswordHash(id, passwordHash)` takes two inputs and must not wrap them in an input object. Keep an object that represents one domain value or DTO intact. Preserve signatures required by third-party APIs and frameworks, including dependency-injection constructors and callbacks.
- For object parameters we define, use a named input type and accept a parameter variable rather than destructuring in the signature, such as `async linkIdentity(input: LinkIdentityInput): Promise<User | null>`. Destructure inside the body when local names are useful: `const { id, provider, subject } = input;`. Avoid inline object type annotations in function signatures. Preserve parameter forms required by third-party APIs and frameworks.
- Run independent async work with `Promise.all`, after checking that ordering, rate limits, and transaction semantics allow it.
- Prefer non-mutating transformations for shared data, and use `Map` or `Set` where lookups matter.

## Expression layout

- Place each parameter decorator on its own line directly above the parameter. Separate decorated constructor parameters with one blank line.
- For chains of two or more method calls, put the receiver on its own line and each chained call on a separate indented line. Keep property access belonging to the receiver together, such as `this.users`. Keep any leading `return` or `await` on the receiver's line.
- Write object literals containing two or more properties across multiple lines, with one property per line. Single-property objects may remain inline.
- For function, method, or constructor calls with two or more object literal arguments, put each argument on its own line, with the closing parenthesis on a separate line. Apply this even when each object has only one property. Keep single-property objects inline on their argument lines.
- Write named imports containing two or more specifiers across multiple lines, with one specifier per line. Put the opening brace on the `import` line and the closing brace on the `from` line. Single-specifier imports may remain inline.
- Always write ternary expressions across multiple lines, even when short: keep the condition on the first line, then put `?` and `:` at the start of separate lines, indented one level. Keep any leading `return` or assignment on the condition's line.

```ts
import {
  LockMode,
  UniqueConstraintViolationException
} from '@mikro-orm/core';

const user = await em.findOne(
  UserEntity,
  { id },
  { lockMode: LockMode.PESSIMISTIC_WRITE }
);

return winner?.id === id
  ? winner
  : null;

return await pipeline
  .autoOrient()
  .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover' })
  .webp({ quality: 80 })
  .toBuffer();

const replaced = await this.users
  .replaceAvatarKey(userId, key)
  .catch(async (error: unknown) => {
    await this.deleteStoredAvatar(key);
    throw error;
  });

await this.storage.putObject({
  key,
  body: avatar,
  contentType: 'image/webp',
  cacheControl: 'public, max-age=31536000, immutable'
});
```

## Naming

- Prefer clarity over brevity: names should communicate a value's meaning and role. Name injected services and repositories after their provider class in camelCase, preserving the `Service` or `Repository` suffix, such as `usersAvatarService: UsersAvatarService` and `usersRepository: UsersRepository`. Avoid shortened names such as `avatars` or `users` for these dependencies. When several dependencies have the same provider type, distinguish them with descriptive role prefixes.
- Name functions and methods with a clear verb phrase that describes their behavior (`buildPublicUrl`, `parseKey`, `sendInvite`).
- Prefer a verb that says how the value is obtained over a generic `get`: `build` (assembled locally), `parse`, `find` (may return nothing), `fetch` or `load` (does I/O). A `getX()` method reads too much like a `get x` getter.
- Name boolean-returning functions and methods as predicates, usually with prefixes such as `is`, `has`, `can`, `should`, or `supports` (`isPublic`, `hasAccess`, `canRetry`, `shouldRetry`). Use established predicate names such as `contains`, `matches`, or `equals` where appropriate.
- Use `toX` for methods that return a converted representation of the object they are called on (`toUrlPath`, `toJSON`).
- Use a getter only for a cheap value with no side effects that can't fail, and name it like a property, using a noun or adjective (`get isPublic()`). Anything that takes an argument, does I/O or can throw is a method named with a verb (`buildPublicUrl(key)`).
- Preserve names required by frameworks, interfaces, or protocols, including lifecycle hooks, even when they don't follow these conventions.

## Errors

- Don't swallow errors (`catch { return null; }`) unless failure genuinely means absence, and don't catch just to rethrow unchanged.
- When translating an error, keep the original: `new DomainError('Failed to create user', { cause: error })`.
- When logging an error, pass the error object itself to the logger, not only its `message` or `stack`, so its own fields (such as `code`) and its `cause` chain are kept. Check that the logger prints them: `error.stack` and `JSON.stringify(error)` drop both.
- Don't let low-level infrastructure errors escape through a module's public boundary; translate them at the boundary where they become meaningful. Follow the project's error conventions.

## Runtime validation and configuration

- Types disappear at runtime. Validate untrusted input at system boundaries (network requests and responses, environment variables, URL and form input, browser storage, parsed JSON, files, messages), never with `as`.
- Derive TypeScript types from runtime schemas rather than maintaining both, so they can't drift.
- Treat configuration as external input: load and validate it centrally, once at startup, and don't read environment variables directly from business logic.

## Boundaries

- Don't leak infrastructure types (persistence models, request and response objects, framework types, third-party SDK models) into business logic where a domain type or adapter provides a meaningful boundary. Map explicitly between them.

## Imports and modules

- Files within a module may import each other directly. Across modules, import only from the other module's public API, never its internals, and avoid circular dependencies.
- No wildcard imports. Use a barrel file only to define a module's deliberate public API, never to shorten import paths or re-export everything; barrels invite circular dependencies and extra module loading.
- Import classes that Nest and MikroORM read from decorator metadata with a regular `import`, never `import type`: injected providers, DTO classes in route handler parameters, and classes used as decorated property types. `tsc` accepts `import type` there but emits `Function` in place of the class, so dependency injection fails at startup ("can't resolve dependencies") and `ValidationPipe` can't validate the DTO.
