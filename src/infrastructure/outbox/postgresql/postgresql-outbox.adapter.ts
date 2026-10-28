import {
  Inject,
  Injectable
} from '@nestjs/common';

import {
  isMap,
  isSet
} from 'node:util/types';

import { type ConfigType } from '@nestjs/config';
import { EntityManager } from '@mikro-orm/postgresql';
import { IntegrationEvent } from '../../../common/events/integration-event.js';
import { OutboxAdapter } from '../outbox.adapter.js';
import { OutboxException } from '../outbox.exception.js';
import { OutboxEvent } from '../entities/outbox-event.entity.js';
import outboxConfig from '../outbox.config.js';

interface PayloadSize {
  bytes: number;
}

type EventRoutingMetadata = Pick<IntegrationEvent, 'aggregateType' | 'aggregateId' | 'type' | 'version'>;

@Injectable()
export class PostgresqlOutboxAdapter implements OutboxAdapter {
  constructor(
    private readonly entityManager: EntityManager,

    @Inject(outboxConfig.KEY)
    private readonly config: ConfigType<typeof outboxConfig>
  ) {}

  async publish(event: IntegrationEvent): Promise<void> {
    if (!this.entityManager.isInTransaction()) {
      throw new OutboxException('Publishing an event requires an active database transaction.');
    }

    const { id, aggregateType, aggregateId, type, version } = event;

    if (isInvalidEventRoutingMetadata({
      aggregateType,
      aggregateId,
      type,
      version
    })) {
      throw new OutboxException('Event routing metadata or version is invalid.');
    }

    try {
      const occurredAt = new Date(event.occurredAt);

      const serializedPayload = JSON.stringify(event.payload, (_key, value: unknown) => {
        if (typeof value === 'number' && !Number.isFinite(value)) {
          throw new Error('Event payload numbers must be finite.');
        }

        if (
          typeof value === 'undefined' || typeof value === 'bigint' ||
          typeof value === 'function' || typeof value === 'symbol'
        ) {
          throw new Error('Event payload must contain JSON values only.');
        }

        if (isMap(value) || isSet(value)) {
          throw new Error('Event payload maps and sets must be converted to JSON values explicitly.');
        }

        return value;
      });

      const payload: unknown = JSON.parse(serializedPayload);

      if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new Error('Event payload must be a JSON object.');
      }

      // Debezium emits JSONB text, which can expand whitespace and number notation.
      const [size] = await this.entityManager.execute<Array<PayloadSize>>(
        'select octet_length(?::jsonb::text) as bytes',
        [serializedPayload]
      );

      if (size.bytes > this.config.maxPayloadBytes) {
        throw new Error(`Event payload exceeds the configured limit of ${this.config.maxPayloadBytes} bytes.`);
      }

      const row = new OutboxEvent();
      row.id = id;
      row.aggregateType = aggregateType;
      row.aggregateId = aggregateId;
      row.type = type;
      row.payload = payload;
      row.version = version;
      row.occurredAt = occurredAt;
      this.entityManager.persist(row);
    } catch (error) {
      throw new OutboxException('Could not enqueue the outbox event.', { cause: error });
    }
  }
}

function isInvalidEventRoutingMetadata(metadata: EventRoutingMetadata): boolean {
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
