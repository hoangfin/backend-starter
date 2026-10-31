import {
  Check,
  Entity,
  Enum,
  PrimaryKey,
  Property
} from '@mikro-orm/decorators/legacy';

import {
  type UserDisabledBy,
  type UserRole,
  type UserStatus
} from '../users.interface.js';

import {
  userDisabledByValues,
  userRoles,
  userStatuses
} from '../users.constants.js';

import { randomUUID } from 'node:crypto';
import { type Opt } from '@mikro-orm/core';

@Entity()
@Check({
  name: 'user_status_disabled_by_check',
  expression: `(status = 'active' and disabled_by is null and disabled_at is null) or (status = 'disabled' and disabled_by is not null)`
})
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

  @Enum({
    items: [...userDisabledByValues],
    nullable: true
  })
  disabledBy: UserDisabledBy | null = null;

  @Property({ type: 'datetime', nullable: true })
  disabledAt: Date | null = null;

  @Enum({ items: [...userRoles] })
  role: Opt<UserRole> = 'user';

  @Property({ type: 'datetime' })
  createdAt: Opt<Date> = new Date();

  @Property({ type: 'datetime', onUpdate: () => new Date() })
  updatedAt: Opt<Date> = new Date();
}
