import { IntegrationEvent } from '../../common/events/integration-event.js';
import { IntegrationEventPublisher } from '../../common/events/integration-event-publisher.js';

export abstract class OutboxAdapter implements IntegrationEventPublisher {
  abstract publish(event: IntegrationEvent): Promise<void>;
}
