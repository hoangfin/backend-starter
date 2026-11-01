import {
  toUser,
  toUserPageResponse,
  toUserResponse
} from './users.mapper.js';

import { randomUUID } from 'node:crypto';
import { User as UserEntity } from './entities/user.entity.js';
import { type User } from './users.interface.js';

describe('toUser', () => {
  it('maps an entity to a public result without its key, role, password hash or internal timestamps', () => {
    const entity = Object.assign(new UserEntity(), {
      email: 'ada@example.com',
      name: 'Ada',
      passwordHash: 'secret',
      role: 'admin',
      avatarKey: 'avatars/a.webp'
    });

    expect(toUser(entity, 'https://cdn.example.com/avatars/a.webp')).toStrictEqual({
      id: entity.id,
      email: 'ada@example.com',
      emailVerified: false,
      name: 'Ada',
      avatarUrl: 'https://cdn.example.com/avatars/a.webp',
      status: 'active'
    });
  });

  it('keeps disabling authority and timestamp out of application results', () => {
    const disabledAt = new Date('2026-10-30T10:15:00.000Z');

    const entity = Object.assign(new UserEntity(), {
      email: 'ada@example.com',
      status: 'disabled',
      disabledBy: 'self',
      disabledAt
    });

    const user = toUser(entity, null);

    expect(user).toStrictEqual({
      id: entity.id,
      email: entity.email,
      emailVerified: false,
      name: null,
      avatarUrl: null,
      status: 'disabled'
    });
  });
});

describe('toUserResponse', () => {
  const ada: User = {
    id: randomUUID(),
    email: 'ada@example.com',
    emailVerified: true,
    name: 'Ada',
    avatarUrl: null,
    status: 'active'
  };

  it('maps every response field and no others', () => {
    const user = {
      ...ada,
      status: 'disabled' as const,
      disabledBy: 'self',
      disabledAt: new Date('2026-10-30T10:15:00.000Z'),
      avatarKey: 'public/avatars/ada/avatar.webp',
      passwordHash: 'secret'
    };

    const userResponse = toUserResponse(user);

    expect(userResponse).toStrictEqual({
      id: ada.id,
      email: 'ada@example.com',
      emailVerified: true,
      name: 'Ada',
      avatarUrl: null,
      status: 'disabled'
    });
  });

  it('uses the supplied avatar URL', () => {
    const avatarKey = `avatars/${ada.id}/a.webp`;
    const avatarUrl = `https://cdn.example.com/${avatarKey}`;

    const user = {
      ...ada,
      avatarUrl
    };

    const response = toUserResponse(user);

    expect(response.avatarUrl).toBe(avatarUrl);
  });

  it('maps page metadata and strips extra fields from every item', () => {
    const user = {
      ...ada,
      avatarUrl: 'https://cdn.example.com/avatar.webp',
      passwordHash: 'secret',
      role: 'admin'
    };

    const response = toUserPageResponse({
      mode: 'page',
      items: [user],
      total: 21,
      page: 2,
      limit: 20,
      totalPages: 2,
      hasNextPage: false,
      hasPreviousPage: true
    });

    expect(response).toStrictEqual({
      mode: 'page',
      items: [{
        id: ada.id,
        email: ada.email,
        emailVerified: true,
        name: 'Ada',
        avatarUrl: 'https://cdn.example.com/avatar.webp',
        status: 'active'
      }],
      total: 21,
      page: 2,
      limit: 20,
      totalPages: 2,
      hasNextPage: false,
      hasPreviousPage: true
    });
  });

  it('maps an empty page with zero total pages', () => {
    expect(toUserPageResponse({
      mode: 'page',
      items: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false
    })).toStrictEqual({
      mode: 'page',
      items: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false
    });
  });
});
