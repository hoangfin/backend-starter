---
paths:
  - 'src/infrastructure/*/*/*.adapter.ts'
  - 'src/infrastructure/*/*/*.client.ts'
---

# Adapter Rules

An adapter is an infrastructure area's provider-specific code (`infrastructure.md`). It turns the area's own API into calls to one provider's SDK, and adds no decisions of its own. "SDK" here means the provider's client library, or the HTTP client used to call the provider when it has none.

## Files

- Each provider has a subfolder named after it, holding `<provider>-<area>.adapter.ts` (class `<Provider><Area>Adapter`) and, when the SDK has a client object, `<provider>-<area>.client.ts`. The area in the names keeps them unique when two areas use the same provider.
- Only these files import the provider's SDK.

## The client

- `<provider>-<area>.client.ts` exports `create<Provider><Area>Client(config)` and a factory provider that supplies the client itself under its own symbol token: `{ provide: <PROVIDER>_<AREA>_CLIENT, useFactory: create<Provider><Area>Client, inject: [<area>Config.KEY] }`. A symbol keeps the clients of two areas apart even when they use the same SDK.
- Set explicit connection and request timeouts. Many SDKs set none, and a stalled connection then hangs the caller forever. Check that an exceeded timeout fails the call: some SDKs only log a warning unless told to throw. For operations whose duration grows with the payload (uploads, downloads, streams), use an inactivity timeout rather than a fixed total, which would cap the payload size by link speed.
- Configure immediate retries (number of attempts, backoff) in exactly one place: the SDK's retry settings when it has them, otherwise a retry policy on the client. They are the only immediate retries: neither the adapter's operations nor its callers retry an operation right away, because retries stacked at several levels multiply the load on a provider that is already failing.
- If the client needs an explicit connection, the factory is async and connects before returning it.
- The area's module releases the client on shutdown (`infrastructure.md` section 4).

## The adapter

- In a service area, the adapter implements the area's contract with `implements <Area>Adapter`, not `extends`, so it inherits nothing (`infrastructure.md` section 4). In a shared-contract implementation area, it implements the `common/` contract.
- Inject the client with `@Inject(<PROVIDER>_<AREA>_CLIENT)`.
- Take and return app-owned types, never the SDK's request, response or error types. In a service area, use `<area>.interface.ts`; in a shared-contract implementation area, use the types defined by the `common/` contract.
- Map the provider's values (statuses, states, codes) to the area's own. A value the area doesn't know, such as a status the provider added later, becomes an explicit unknown or an error, never passed through.
- Catch SDK failures in one wrapper that every SDK call goes through, not in a `try`/`catch` per operation, and rethrow each as the area's exception from `exceptions/`. Make the wrapper a module-level function when it uses no instance state, and a private method when it does. Use a fixed message naming the operation (`Failed to store object`), never the key or other input, and keep the original as `cause`.
- Mark whether a later attempt can succeed (throttling, transient server faults, timeouts, dropped connections) or can't (permissions, missing resources, invalid input). Immediate retries have already happened by then, so this tells callers whether to try again later, not now. Classify with the SDK's own public error classifiers when it has them, declaring their package as a direct dependency, rather than a hand-written list of codes, so the classification agrees with the SDK's own retries. If classification itself throws, mark the failure as not retryable: never let the classifier's error replace the original.
- Retry only idempotent operations. For one that isn't (charging a payment, sending a message), pass the provider's idempotency key when it supports one, and otherwise turn immediate retries off for that call. A timeout on such a call has an unknown outcome: mark it not retryable unless an idempotency key makes a repeat safe.

## Events from the provider

Providers report events, such as a completed payment or a delivered email, through a webhook (an HTTP request to the app), a queue or topic the app reads, a long-lived connection the app keeps open, or the app polling the provider's API.

- Whatever the channel, the adapter turns each event into the area's own event type, so switching provider or channel doesn't reach the area's callers.
- For queues, subscriptions, or polling APIs with resumable positions, acknowledge events or advance the saved cursor, offset, or event ID only after the required effects are durably committed or the event is durably handed off for later processing. When processing concurrently, never advance a position past an unfinished event. A crash before acknowledgement can cause redelivery, so processing must be idempotent. Reconnect dropped connections with backoff and resume from the last committed position when the provider supports it.
- Webhooks are the only channel the app doesn't open itself, so the adapter verifies each webhook's signature against the raw request body, and rejects it if the signature doesn't match or its timestamp is older than the provider allows, so a captured request can't be replayed.

## Testing

- Test the adapter through the area's module against a local emulator of the provider when one exists (`infrastructure.md` section 6). When none does, use the real client against a local server that speaks the provider's protocol.
- For failures the emulator can't produce, use the real client against a local server that returns those responses. Only if the client can't be pointed at a local endpoint, override its token with a fake (`overrideProvider(<PROVIDER>_<AREA>_CLIENT).useValue(fake)`).
- Ask before testing against the provider's hosted sandbox or the real provider.
