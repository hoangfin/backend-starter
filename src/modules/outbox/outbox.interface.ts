import { type IntegrationEvent } from '../../common/events/integration-event.js';

/** @internal */
export interface OutboxPayloadSize {
  bytes: number;
}

/** @internal */
export type OutboxEventRoutingMetadata = Pick<IntegrationEvent, 'aggregateType' | 'aggregateId' | 'type' | 'version'>;
