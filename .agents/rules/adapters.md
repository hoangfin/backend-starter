---
paths:
  - 'src/modules/*/providers/*/*.adapter.ts'
  - 'src/modules/*/providers/*/*.client.ts'
---

# Adapter Rules

An adapter is a capability module's provider-specific code (`modules.md` section 3). In these rules, the area is the owning capability, such as mail or storage. It turns the area's own API into calls to one provider's SDK, and adds no decisions of its own. "SDK" here means the provider's client library, or the HTTP client used to call the provider when it has none.

## Files

- Each provider lives in `src/modules/<area>/providers/<provider>/`, holding `<provider>-<area>.adapter.ts` (class `<Provider><Area>Adapter`) and, when the SDK has a client object, `<provider>-<area>.client.ts`. The area in the names keeps them unique when two areas use the same provider.
- Runtime imports of the provider's SDK belong only in the adapter and client files. The provider's `<provider>-<area>.constants.ts` may use type-only SDK imports to check constant values against public SDK types.
- Put provider-owned named constants in `<provider>-<area>.constants.ts` (`modules.md` section 3) and import them where needed. Prefer SDK-exported constants when available; check local constant maps against the SDK's public types when those types exist.

## The client

- For an application-owned client wrapper with behavior such as timeouts, export an `@Injectable()` `<Provider><Area>Client` class from `<provider>-<area>.client.ts`. Inject its registered configuration token from `infrastructure/<provider>/<provider>.config.ts` in the constructor and register the class directly in the area's module. Use the class as its injection token; do not add a factory provider or symbol for the same wrapper.
- For a raw SDK instance or initialization that must complete asynchronously before injection, export `create<Provider><Area>Client(config)` and a factory provider under the area's own symbol token. Keep SDK construction in the client file. Use an async factory when connection setup must finish before consumers receive the client.
- Set explicit connection and request timeouts. Many SDKs set none, and a stalled connection then hangs the caller forever. Check that an exceeded timeout fails the call: some SDKs only log a warning unless told to throw. For operations whose duration grows with the payload (uploads, downloads, streams), use an inactivity timeout rather than a fixed total, which would cap the payload size by link speed.
- Configure immediate retries (number of attempts, backoff) in exactly one place: the SDK's retry settings when it has them, otherwise a retry policy on the client. They are the only immediate retries: neither the adapter's operations nor its callers retry an operation right away, because retries stacked at several levels multiply the load on a provider that is already failing.
- If factory-created clients need an explicit connection, connect before returning them from the async factory.
- The area's module releases the client on shutdown (`modules.md` section 3).

## The adapter

- For a capability with its own API, the adapter implements the area's contract with `implements <Area>Adapter`, not `extends`, so it inherits nothing (`modules.md` section 3). When implementing a shared `common/` contract directly, it implements that contract instead.
- Inject an application-owned injectable client by its concrete class, using a regular import so Nest receives runtime metadata. Inject factory-created SDK clients with `@Inject(<PROVIDER>_<AREA>_CLIENT)`.
- Take and return app-owned types, never the SDK's request, response or error types. Use `<area>.interface.ts` for a capability with its own API; when implementing a shared contract directly, use the types defined by the `common/` contract.
- Map the provider's values (statuses, states, codes) to the area's own. A value the area doesn't know, such as a status the provider added later, becomes an explicit unknown or an error, never passed through.
- Catch SDK failures in one wrapper that every SDK call goes through, not in a `try`/`catch` per operation, and rethrow each as the area's exception from `<area>.exception.ts` or its split `exceptions/` files (`modules.md` section 3). Make the wrapper a module-level function when it uses no instance state, and a private method when it does. Use a fixed message naming the operation (`Failed to store object`), never the key or other input, and keep the original as `cause`.
- Mark whether a later attempt can succeed (throttling, transient server faults, timeouts, dropped connections) or can't (permissions, missing resources, invalid input). Immediate retries have already happened by then, so this tells callers whether to try again later, not now. Classify with the SDK's own public error classifiers when it has them, declaring their package as a direct dependency, rather than a hand-written list of codes, so the classification agrees with the SDK's own retries. If classification itself throws, mark the failure as not retryable: never let the classifier's error replace the original.
- Retry only idempotent operations. For one that isn't (charging a payment, sending a message), pass the provider's idempotency key when it supports one, and otherwise turn immediate retries off for that call. A timeout on such a call has an unknown outcome: mark it not retryable unless an idempotency key makes a repeat safe.

## Events from the provider

Providers report events, such as a completed payment or a delivered email, through a webhook (an HTTP request to the app), a queue or topic the app reads, a long-lived connection the app keeps open, or the app polling the provider's API.

- Whatever the channel, the adapter turns each event into the area's own event type, so switching provider or channel doesn't reach the area's callers.
- For queues, subscriptions, or polling APIs with resumable positions, acknowledge events or advance the saved cursor, offset, or event ID only after the required effects are durably committed or the event is durably handed off for later processing. When processing concurrently, never advance a position past an unfinished event. A crash before acknowledgement can cause redelivery, so processing must be idempotent. Reconnect dropped connections with backoff and resume from the last committed position when the provider supports it.
- Webhooks are the only channel the app doesn't open itself, so the adapter verifies each webhook's signature against the raw request body, and rejects it if the signature doesn't match or its timestamp is older than the provider allows, so a captured request can't be replayed.

## Testing

- Test the adapter through the owning capability's module and exported service against a local emulator of the provider when one exists (`modules.md` section 3). Load its public provider configuration in the testing composition root. When none does, use the real client against a local server that speaks the provider's protocol.
- For failures the emulator can't produce, use the real client against a local server that returns those responses. Only if the client can't be pointed at a local endpoint, override its class or symbol token with a fake.
- Ask before testing against the provider's hosted sandbox or the real provider.
