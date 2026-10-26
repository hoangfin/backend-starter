# Event contracts

`src/common/events/` separates internal business facts from integration messages:

| Contract | Responsibility |
| --- | --- |
| `DomainEvent` | Base class for internal business facts, with an ID, occurrence time, type, and payload. |
| `DomainEventDispatcher` | Port for dispatching domain events to local handlers. |
| `IntegrationEvent` | Independent base class for integration messages, adding aggregate routing and a schema version. |
| `IntegrationEventPublisher` | Port for submitting integration events for durable publication. |

Both event base classes generate an ID and occurrence time when instantiated.
Preserve these values when retrying publication of the same event. Integration
events are separate contracts: map selected domain events to the data intended
for other contexts or systems instead of forwarding every internal event.
Events carry business data, never ORM entities or framework objects. Version
integration payloads when making incompatible changes.

## Local dispatch

`DomainEventDispatcher.dispatch()` resolves after all invoked handlers complete
and rejects if a handler fails. An implementation must either invoke handlers
sequentially or wait for all started handlers to settle before rejecting.
For handlers that participate in the business transaction, the caller awaits
dispatch inside that transaction, and the handlers share its database context.
External side effects and work requiring recovery use a durable delivery path.

This change declares the dispatcher contract only. No implementation or Nest
provider binding exists yet; injecting it requires an implementation to be
registered first.

## Integration publication

Modules inject `IntegrationEventPublisher` and call `publish()` with an
`IntegrationEvent` intended for other contexts or systems. The port does not
prescribe a database, relay, or broker. Its implementation defines transaction
requirements and what successful completion of `publish()` guarantees;
completion does not imply that downstream consumers have processed the event.
Consumers must tolerate duplicate delivery.
