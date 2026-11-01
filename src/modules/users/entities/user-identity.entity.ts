import { randomUUID } from 'node:crypto';
import { type Opt, type Rel } from '@mikro-orm/core';
import { Entity, ManyToOne, PrimaryKey, Property, Unique } from '@mikro-orm/decorators/legacy';
import { User } from './user.entity.js';

@Entity()
@Unique({ properties: ['provider', 'subject'] })
export class UserIdentity {
  @PrimaryKey({ type: 'uuid' })
  id: Opt<string> = randomUUID();

  @ManyToOne(() => User, { deleteRule: 'cascade', index: true })
  user: Rel<User>;

  @Property()
  provider: string;

  @Property()
  subject: string;

  @Property({ type: 'datetime' })
  createdAt: Opt<Date> = new Date();
}
