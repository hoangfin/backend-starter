import {
  Entity,
  PrimaryKey,
  Property
} from '@mikro-orm/decorators/legacy';

@Entity({ tableName: 'outbox_heartbeat' })
export class OutboxHeartbeat {
  @PrimaryKey({ autoincrement: false })
  id: number;

  @Property()
  updatedAt: Date;
}
