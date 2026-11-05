import {
  Entity,
  PrimaryKey,
  Property
} from '@mikro-orm/decorators/legacy';

@Entity({ tableName: 'outbox_event' })
export class OutboxEvent {
  @PrimaryKey({ type: 'uuid' })
  id: string;

  @Property({
    fieldName: 'aggregatetype',
    length: 255
  })
  aggregateType: string;

  @Property({
    fieldName: 'aggregateid',
    length: 255
  })
  aggregateId: string;

  @Property({ length: 255 })
  type: string;

  @Property({ type: 'jsonb' })
  payload: object;

  @Property({ type: 'integer' })
  version: number;

  @Property({ type: 'timestamptz' })
  occurredAt: Date;
}
