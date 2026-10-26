import { IntegrationEvent } from './integration-event.js';

export abstract class IntegrationEventPublisher {
  abstract publish(event: IntegrationEvent): Promise<void>;
}
