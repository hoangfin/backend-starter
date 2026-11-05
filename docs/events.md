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

Modules import `OutboxModule` from `src/modules/outbox/`, inject `OutboxService`,
and call `publish()` with
an `IntegrationEvent` intended for other contexts or systems. `OutboxService`
implements the shared `IntegrationEventPublisher` contract. `OutboxModule`
exports only `OutboxService`; its repository, configuration and entities are private.
The service validates events and requires an active transaction; the repository
measures the PostgreSQL JSONB payload size and stages the event for persistence.
Validation failures are Nest `BadRequestException`s, and failures to enqueue an
event are `InternalServerErrorException`s with the original cause preserved.
Errors raised by a later flush or commit belong to the caller that performs it.

Call `publish()` inside the business transaction. A successful call stages the
event; the outermost transaction must commit before the business changes and
outbox event become durable. Completion does not imply that the relay has
delivered the event or that downstream consumers have processed it. Consumers
must tolerate duplicate delivery.
