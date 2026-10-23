import {
  Entity,
  Enum,
  PrimaryKey,
  Property
} from '@mikro-orm/decorators/legacy';

import {
  type UserRole,
  type UserStatus
} from '../users.interface.js';

import {
  userRoles,
  userStatuses
} from '../users.constants.js';

import { randomUUID } from 'node:crypto';
import { type Opt } from '@mikro-orm/core';

@Entity()
export class User {
  @PrimaryKey({ type: 'uuid' })
  id: Opt<string> = randomUUID();

  @Property({ unique: true, check: 'email = lower(email)' })
  email: string;

  @Property({ type: 'boolean' })
  emailVerified: Opt<boolean> = false;

  @Property({ type: 'text', nullable: true, lazy: true, hidden: true })
  passwordHash: string | null = null;

  @Property({ type: 'string', nullable: true })
  name: string | null = null;

  @Property({ type: 'text', nullable: true })
  avatarKey: string | null = null;

  @Enum({ items: [...userStatuses] })
  status: Opt<UserStatus> = 'active';

  @Enum({ items: [...userRoles] })
  role: Opt<UserRole> = 'user';

  @Property({ type: 'datetime' })
  createdAt: Opt<Date> = new Date();

  @Property({ type: 'datetime', onUpdate: () => new Date() })
  updatedAt: Opt<Date> = new Date();
}
