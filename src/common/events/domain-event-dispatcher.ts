import { DomainEvent } from './domain-event.js';

export abstract class DomainEventDispatcher {
  abstract dispatch(event: DomainEvent): Promise<void>;
}
