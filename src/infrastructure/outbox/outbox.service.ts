import { Injectable } from '@nestjs/common';
import { IntegrationEvent } from '../../common/events/integration-event.js';
import { IntegrationEventPublisher } from '../../common/events/integration-event-publisher.js';
import { OutboxAdapter } from './outbox.adapter.js';

@Injectable()
export class OutboxService implements IntegrationEventPublisher {
  constructor(private readonly outboxAdapter: OutboxAdapter) {}

  async publish(event: IntegrationEvent): Promise<void> {
    await this.outboxAdapter.publish(event);
  }
}
