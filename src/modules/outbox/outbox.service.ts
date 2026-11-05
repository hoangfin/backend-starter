import {
  BadRequestException,
  Inject,
  Injectable,
  InternalServerErrorException
} from '@nestjs/common';

import {
  isMap,
  isSet
} from 'node:util/types';

import { EntityManager } from '@mikro-orm/postgresql';
import { type ConfigType } from '@nestjs/config';
import { IntegrationEvent } from '../../common/events/integration-event.js';
import { IntegrationEventPublisher } from '../../common/events/integration-event-publisher.js';
import { type OutboxEventRoutingMetadata } from './outbox.interface.js';
import { OutboxRepository } from './outbox.repository.js';
import outboxConfig from './outbox.config.js';

@Injectable()
export class OutboxService implements IntegrationEventPublisher {
  constructor(
    private readonly entityManager: EntityManager,
    private readonly outboxRepository: OutboxRepository,

    @Inject(outboxConfig.KEY)
    private readonly config: ConfigType<typeof outboxConfig>
  ) {}

  async publish(event: IntegrationEvent): Promise<void> {
    if (!this.entityManager.isInTransaction()) {
      throw new InternalServerErrorException('Publishing an event requires an active database transaction.');
    }

    const { id, aggregateType, aggregateId, type, version } = event;

    if (isInvalidEventRoutingMetadata({
      aggregateType,
      aggregateId,
      type,
      version
    })) {
      throw new BadRequestException('Event routing metadata or version is invalid.');
    }

    const occurredAt = new Date(event.occurredAt);
    let serializedPayload: string;
    let payload: object;

    try {
      serializedPayload = JSON.stringify(event.payload, validatePayloadValue);
      const parsed: unknown = JSON.parse(serializedPayload);

      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Event payload must be a JSON object.');
      }

      payload = parsed;
    } catch (error) {
      throw new BadRequestException('Could not enqueue the outbox event.', { cause: error });
    }

    let payloadBytes: number;

    try {
      payloadBytes = await this.outboxRepository.measurePayloadBytes(serializedPayload);
    } catch (error) {
      throw new InternalServerErrorException('Could not enqueue the outbox event.', { cause: error });
    }

    if (payloadBytes > this.config.maxPayloadBytes) {
      const cause = new Error(`Event payload exceeds the configured limit of ${this.config.maxPayloadBytes} bytes.`);

      throw new BadRequestException('Could not enqueue the outbox event.', { cause });
    }

    try {
      this.outboxRepository.enqueue({
        id,
        aggregateType,
        aggregateId,
        type,
        version,
        occurredAt,
        payload
      });
    } catch (error) {
      throw new InternalServerErrorException('Could not enqueue the outbox event.', { cause: error });
    }
  }
}

function validatePayloadValue(_key: string, value: unknown): unknown {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new Error('Event payload numbers must be finite.');
  }

  if (
    typeof value === 'undefined'
    || typeof value === 'bigint'
    || typeof value === 'function'
    || typeof value === 'symbol'
  ) {
    throw new Error('Event payload must contain JSON values only.');
  }

  if (isMap(value) || isSet(value)) {
    throw new Error('Event payload maps and sets must be converted to JSON values explicitly.');
  }

  return value;
}

function isInvalidEventRoutingMetadata(metadata: OutboxEventRoutingMetadata): boolean {
  const { aggregateType, aggregateId, type, version } = metadata;

  return !/^[a-zA-Z0-9-]{1,236}$/.test(aggregateType)
    || aggregateId.length === 0
    || aggregateId.length > 255
    || type.length === 0
    || type.length > 255
    || !Number.isInteger(version)
    || version < 1
    || version > 2_147_483_647;
}
