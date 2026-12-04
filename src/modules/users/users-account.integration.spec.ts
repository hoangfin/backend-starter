import {
  CheckConstraintViolationException,
  type RequiredEntityData
} from '@mikro-orm/core';

import {
  EntityManager,
  MikroORM
} from '@mikro-orm/postgresql';

import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer
} from '@testcontainers/postgresql';

import {
  Test,
  type TestingModule
} from '@nestjs/testing';

import { randomUUID } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { vi } from 'vitest';
import config from '../../mikro-orm.config.js';
import { StorageService } from '../storage/storage.service.js';
import { User } from './entities/user.entity.js';
import { UserIdentity } from './entities/user-identity.entity.js';
import { UsersRepository } from './users.repository.js';
import { UsersAvatarService } from './users-avatar.service.js';
import { UsersService } from './users.service.js';

describe('User account lifecycle (PostgreSQL integration)', () => {
  let postgres: StartedPostgreSqlContainer;
  let orm: MikroORM;
  const modules: Array<TestingModule> = [];

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:18-alpine').start();

    orm = await MikroORM.init({
      ...config,
      clientUrl: postgres.getConnectionUri(),
      preferTs: false,
      migrations: {
        ...config.migrations,
        snapshot: false
      }
    });

    await orm.migrator.up();
  }, 60_000);

  beforeEach(async () => {
    await orm.em.execute('truncate table "user" cascade');
  });

  afterEach(async () => {
    await Promise.all(modules.splice(0).map((moduleRef) => moduleRef.close()));
  });

  afterAll(async () => {
    try {
      if (orm) {
        await orm.close();
      }
    } finally {
      if (postgres) {
        await postgres.stop();
      }
    }
  });

  function repository(): UsersRepository {
    const em = orm.em.fork();

    return new UsersRepository(em.getRepository(User), em.getRepository(UserIdentity));
  }

  async function createUser(overrides: Partial<RequiredEntityData<User>> = {}): Promise<User> {
    return repository().create({
      email: `${randomUUID()}@example.com`,
      ...overrides
    });
  }

  async function service(): Promise<UsersService> {
    const em = orm.em.fork({ useContext: true });

    const avatars = {
      setAvatar: vi.fn<UsersAvatarService['setAvatar']>(),
      removeAvatar: vi.fn<UsersAvatarService['removeAvatar']>()
    };

    const storage = { buildPublicUrl: vi.fn<StorageService['buildPublicUrl']>() };

    const moduleRef = await Test
      .createTestingModule({
        providers: [
          UsersService,
          {
            provide: EntityManager,
            useValue: em
          },
          {
            provide: UsersRepository,
            useValue: new UsersRepository(em.getRepository(User), em.getRepository(UserIdentity))
          },
          {
            provide: PasswordHasher,
            useValue: new PasswordHasher({ logN: 10 })
          },
          {
            provide: UsersAvatarService,
            useValue: avatars
          },
          {
            provide: StorageService,
            useValue: storage
          }
        ]
      })
      .compile();

    modules.push(moduleRef);

    return moduleRef.get(UsersService);
  }

  async function raceStatusChanges(
    first: () => Promise<void>,
    second: () => Promise<void>
  ): Promise<PromiseSettledResult<void>[]> {
    const blocker = orm.em.fork();
    let results: Promise<PromiseSettledResult<void>[]> | undefined;
    await blocker.begin();

    try {
      const usersRepository = new UsersRepository(blocker.getRepository(User), blocker.getRepository(UserIdentity));
      await usersRepository.lockAccountStatusChanges();
      results = Promise.allSettled([first(), second()]);

      await vi.waitFor(async () => {
        const waiting = await orm.em.execute<Array<{ count: number }>>(
          `select count(*)::int as count from pg_stat_activity
           where datname = current_database() and wait_event_type = 'Lock' and wait_event = 'advisory'`
        );

        expect(waiting[0]?.count).toBe(2);
      }, { timeout: 5_000 });

      await blocker.commit();

      return await results;
    } finally {
      try {
        if (blocker.isInTransaction()) {
          await blocker.rollback();
        }
      } finally {
        await results;
      }
    }
  }

  it('rolls back the users tables and recreates the complete schema', async () => {
    await orm.migrator.down({ to: 0 });

    try {
      const tables = await orm.em.execute<Array<{ users: string | null; identities: string | null }>>(
        `select to_regclass('public.user') as users, to_regclass('public.user_identity') as identities`
      );

      expect(tables).toEqual([{ users: null, identities: null }]);
    } finally {
      await orm.migrator.up();
    }

    const id = randomUUID();

    await orm.em.execute(
      `insert into "user" (id, email, created_at, updated_at) values (?, ?, now(), now())`,
      [id, `${id}@example.com`]
    );

    await expect(repository().findById(id)).resolves.toMatchObject({
      status: 'active',
      disabledBy: null,
      disabledAt: null,
      role: 'user'
    });
  });

  it('upgrades a database that applied the original users migration', async () => {
    const id = randomUUID();
    const em = orm.em.fork();
    await em.begin();

    try {
      await em.execute('alter table "user" drop column "disabled_by", drop column "disabled_at"');

      await em.execute(
        'update "mikro_orm_migrations" set "name" = ? where "name" = ?',
        ['Migration20261006170005_users', 'Migration20261204162000_users']
      );

      await em.execute(
        `insert into "user" (id, email, status, created_at, updated_at) values (?, ?, 'disabled', now(), now())`,
        [id, `${id}@example.com`]
      );

      await orm.migrator.up({ transaction: em.getTransactionContext() });

      await expect(em.findOne(User, id)).resolves.toMatchObject({
        status: 'disabled',
        disabledBy: 'admin',
        disabledAt: null
      });
    } finally {
      await em.rollback();
    }
  });

  it.each(['self', 'admin'] as const)('stores the %s disabling authority and timestamp directly', async (disabledBy) => {
    const id = randomUUID();
    const disabledAt = new Date('2026-10-30T21:59:12.000Z');

    await orm.em.execute(
      `insert into "user" (id, email, status, disabled_by, disabled_at, created_at, updated_at)
       values (?, ?, 'disabled', ?, ?, now(), now())`,
      [id, `${id}@example.com`, disabledBy, disabledAt]
    );

    await expect(repository().findById(id)).resolves.toMatchObject({
      status: 'disabled',
      disabledBy,
      disabledAt
    });
  });

  const invalidStates = [
    {
      status: 'active',
      source: 'self'
    },
    {
      status: 'active',
      source: 'admin'
    },
    {
      status: 'disabled',
      source: null
    },
    {
      status: 'disabled',
      source: 'user'
    },
    {
      status: 'disabled',
      source: 'unknown'
    }
  ];

  it.each(invalidStates)('rejects invalid persisted state $status/$source', async ({ status, source }) => {
    const user = await createUser();

    await expect(orm.em.execute(
      'update "user" set status = ?, disabled_by = ? where id = ?',
      [status, source, user.id]
    )).rejects.toBeInstanceOf(CheckConstraintViolationException);
  });

  it('rejects a disable timestamp on an active account', async () => {
    const user = await createUser();

    await expect(orm.em.execute(
      'update "user" set disabled_at = now() where id = ?',
      [user.id]
    )).rejects.toBeInstanceOf(CheckConstraintViolationException);
  });

  it('persists self-deactivation and clears its source on restoration', async () => {
    const user = await createUser();
    const usersService = await service();
    await usersService.disableSelf(user.id);

    await expect(repository().findById(user.id)).resolves.toMatchObject({
      status: 'disabled',
      disabledBy: 'self',
      disabledAt: expect.any(Date)
    });

    await usersService.restoreSelf(user.id);

    await expect(repository().findById(user.id)).resolves.toMatchObject({
      status: 'active',
      disabledBy: null,
      disabledAt: null
    });
  });

  it('rolls back account changes when the surrounding transaction fails', async () => {
    const user = await createUser();
    const usersService = await service();
    const failure = new Error('Transaction aborted');
    const em = orm.em.fork();

    await expect(em.transactional(async () => {
      await usersService.disableSelf(user.id);

      throw failure;
    })).rejects.toBe(failure);

    await expect(repository().findById(user.id)).resolves.toMatchObject({
      status: 'active',
      disabledBy: null,
      disabledAt: null
    });
  });

  it('lets administrator restrictions override self-deactivation without a self-service escape', async () => {
    const user = await createUser();
    const usersService = await service();
    await usersService.disableSelf(user.id);
    await usersService.disable(user.id);

    await expect(usersService.disableSelf(user.id)).rejects.toBeInstanceOf(ConflictException);
    await expect(usersService.restoreSelf(user.id)).rejects.toBeInstanceOf(ConflictException);
    await expect(repository().restoreAccount(user.id, 'self')).resolves.toBe(false);
    await expect(repository().disableAccount(user.id, 'self')).resolves.toBe(false);

    await usersService.restore(user.id);

    await expect(repository().findById(user.id)).resolves.toMatchObject({
      status: 'active',
      disabledBy: null,
      disabledAt: null
    });
  });

  it('preserves administrator precedence when self-restoration races with administrator deactivation', async () => {
    const user = await createUser({
      status: 'disabled',
      disabledBy: 'self'
    });
    const [owner, administrator] = await Promise.all([service(), service()]);

    const [restoration, deactivation] = await raceStatusChanges(
      () => owner.restoreSelf(user.id),
      () => administrator.disable(user.id)
    );

    expect(deactivation).toMatchObject({ status: 'fulfilled' });

    expect(restoration).toBeOneOf([
      expect.objectContaining({ status: 'fulfilled' }),
      expect.objectContaining({
        status: 'rejected',
        reason: expect.any(ConflictException)
      })
    ]);

    await expect(repository().findById(user.id)).resolves.toMatchObject({
      status: 'disabled',
      disabledBy: 'admin'
    });
  }, 10_000);

  it('keeps one active administrator when the last two administrators disable themselves concurrently', async () => {
    const first = await createUser({ role: 'admin' });
    const second = await createUser({ role: 'admin' });
    const [firstService, secondService] = await Promise.all([service(), service()]);

    const results = await raceStatusChanges(
      () => firstService.disableSelf(first.id),
      () => secondService.disableSelf(second.id)
    );

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const failures = results.filter((result) => result.status === 'rejected');
    expect(failures).toHaveLength(1);
    expect(failures[0]?.reason).toBeInstanceOf(ConflictException);
    await expect(repository().countActiveAdministrators()).resolves.toBe(1);
  }, 10_000);
});
