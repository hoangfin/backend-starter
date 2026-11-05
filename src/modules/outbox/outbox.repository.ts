import { type RequiredEntityData } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { OutboxEvent } from './entities/outbox-event.entity.js';
import { type OutboxPayloadSize } from './outbox.interface.js';

@Injectable()
export class OutboxRepository {
  constructor(private readonly entityManager: EntityManager) {}

  async measurePayloadBytes(serializedPayload: string): Promise<number> {
    // Debezium emits JSONB text, which can expand whitespace and number notation.
    const [size] = await this.entityManager.execute<Array<OutboxPayloadSize>>(
      'select octet_length(?::jsonb::text) as bytes',
      [serializedPayload]
    );

    return size.bytes;
  }

  enqueue(data: RequiredEntityData<OutboxEvent>): void {
    // A fresh entity makes duplicate IDs fail rather than updating a managed row.
    const row = Object.assign(new OutboxEvent(), data);

    this.entityManager.persist(row);
  }
}
