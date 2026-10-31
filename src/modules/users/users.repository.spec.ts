import {
  CheckConstraintViolationException,
  type RequiredEntityData,
  UniqueConstraintViolationException
} from '@mikro-orm/core';

import {
  type EntityManager,
  MikroORM
} from '@mikro-orm/postgresql';

import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer
} from '@testcontainers/postgresql';

import { type UserDisabledBy } from './users.interface.js';
import { randomUUID } from 'node:crypto';
import { ReflectMetadataProvider } from '@mikro-orm/decorators/legacy';
import { vi } from 'vitest';
import { type PagePaginationOptions } from '../../common/interfaces/pagination.interface.js';
import { UserIdentity } from './entities/user-identity.entity.js';
import { User as UserEntity } from './entities/user.entity.js';
import { EmailAlreadyInUseException } from './users.exception.js';
import { UsersRepository } from './users.repository.js';

type CreateUserOverrides = Partial<Parameters<UsersRepository['create']>[0]>;

describe('UsersRepository', () => {
  let postgres: StartedPostgreSqlContainer;
  let orm: MikroORM;
  let em: EntityManager;
  let usersRepository: UsersRepository;

  beforeAll(async () => {
    postgres = await new PostgreSqlContainer('postgres:18-alpine').start();

    orm = await MikroORM.init({
      clientUrl: postgres.getConnectionUri(),
      entities: [UserEntity, UserIdentity],
      metadataProvider: ReflectMetadataProvider
    });

    await orm.schema.create();

    await orm.em.execute(`
      create unique index user_password_hash_test_unique on "user" (password_hash);
      create unique index user_identity_user_provider_test_unique on user_identity (user_id, provider);
      create function wait_for_identity_insert() returns trigger language plpgsql as $$
      begin
        if current_setting('test.wait_for_identity_insert', true) = 'on' then
          perform pg_advisory_xact_lock(6134438);
        end if;
        return new;
      end;
      $$;
      create trigger wait_for_identity_insert before insert on user_identity
        for each row execute function wait_for_identity_insert();
    `);
  }, 60_000);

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

  beforeEach(() => {
    em = orm.em.fork();
    usersRepository = createRepository(em);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await orm.em.execute('truncate table "user" cascade');
  });

  function createRepository(manager: EntityManager): UsersRepository {
    return new UsersRepository(
      manager.getRepository(UserEntity),
      manager.getRepository(UserIdentity)
    );
  }

  function createUser(overrides: CreateUserOverrides = {}): Promise<UserEntity> {
    return usersRepository.create({
      email: `${randomUUID()}@example.com`,
      ...overrides
    });
  }

  function userFields(user: UserEntity): Omit<UserEntity, 'passwordHash' | 'updatedAt'> {
    return {
      id: user.id,
      email: user.email,
      emailVerified: user.emailVerified,
      name: user.name,
      avatarKey: user.avatarKey,
      status: user.status,
      disabledBy: user.disabledBy,
      disabledAt: user.disabledAt,
      role: user.role,
      createdAt: user.createdAt
    };
  }

  it('persists a name on creation and updates the profile without changing the email', async () => {
    const user = await createUser({ name: 'Initial name' });
    expect(user.name).toBe('Initial name');

    await expect(usersRepository.updateProfile(user.id, 'New name')).resolves.toMatchObject({
      ...userFields(user),
      name: 'New name'
    });

    await expect(createRepository(orm.em.fork()).findById(user.id)).resolves.toMatchObject({
      email: user.email,
      name: 'New name'
    });
  });

  it('allows an empty profile patch and returns null for a missing user', async () => {
    const user = await createUser({ name: 'Ada' });
    await expect(usersRepository.updateProfile(user.id)).resolves.toMatchObject(userFields(user));
    await expect(usersRepository.updateProfile(randomUUID(), 'Ada')).resolves.toBeNull();
  });

  it('loads credentials by ID and conditionally replaces only the verified password hash', async () => {
    const user = await createUser({ passwordHash: 'old-hash' });

    await expect(usersRepository.findCredentialsById(user.id)).resolves.toEqual(user);

    await expect(usersRepository.replacePasswordHash({
      id: user.id,
      currentPasswordHash: 'old-hash',
      passwordHash: 'new-hash'
    })).resolves.toBe(true);

    await expect(usersRepository.replacePasswordHash({
      id: user.id,
      currentPasswordHash: 'old-hash',
      passwordHash: 'stale-hash'
    })).resolves.toBe(false);

    await expect(usersRepository.findCredentialsById(user.id)).resolves.toMatchObject({ passwordHash: 'new-hash' });
    await expect(usersRepository.findCredentialsById(randomUUID())).resolves.toBeNull();
  });

  it('does not install a password through conditional replacement on a passwordless user', async () => {
    const user = await createUser();

    await expect(usersRepository.replacePasswordHash({
      id: user.id,
      currentPasswordHash: 'unmatched-hash',
      passwordHash: 'new-hash'
    })).resolves.toBe(false);

    await expect(usersRepository.findCredentialsById(user.id)).resolves.toEqual(user);
  });

  const missingBooleanCases: Array<{
    scenario: string;
    data?: CreateUserOverrides;
    run: (repository: UsersRepository, id: string) => Promise<boolean>;
  }> = [
    {
      scenario: 'checking whether a missing user is active',
      run: (repository, id) => repository.isActive(id)
    },
    {
      scenario: 'self-disabling a missing user',
      run: (repository, id) => repository.disableAccount(id, 'self')
    },
    {
      scenario: 'administrator-disabling a missing user',
      run: (repository, id) => repository.disableAccount(id, 'admin')
    },
    {
      scenario: 'self-restoring a missing user',
      data: {
        status: 'disabled',
        disabledBy: 'self',
        disabledAt: new Date('2026-01-01T00:00:00Z')
      },
      run: (repository, id) => repository.restoreAccount(id, 'self')
    },
    {
      scenario: 'administrator-restoring a missing user',
      data: {
        status: 'disabled',
        disabledBy: 'admin',
        disabledAt: new Date('2026-01-01T00:00:00Z')
      },
      run: (repository, id) => repository.restoreAccount(id, 'admin')
    },
    {
      scenario: 'conditionally replacing a missing user password',
      run: (repository, id) => repository.replacePasswordHash({
        id,
        currentPasswordHash: 'stored-hash',
        passwordHash: 'new-hash'
      })
    }
  ];

  it.each(missingBooleanCases)('returns false when $scenario without changing another user', async ({ data, run }) => {
    const user = await createUser({
      passwordHash: 'stored-hash',
      ...data
    });

    await expect(run(usersRepository, randomUUID())).resolves.toBe(false);
    await expect(usersRepository.findCredentialsById(user.id)).resolves.toEqual(user);
  });

  const pageFilterCases: Array<{
    scenario: string;
    options: Pick<Parameters<UsersRepository['findPage']>[0], 'search' | 'status'>;
    expectedEmails: Array<string>;
  }> = [
    {
      scenario: 'active status',
      options: { status: 'active' },
      expectedEmails: ['ada@example.com', 'other@example.com']
    },
    {
      scenario: 'disabled status',
      options: { status: 'disabled' },
      expectedEmails: ['disabled@example.com', 'unmatched@example.com']
    },
    {
      scenario: 'combined status and name search',
      options: {
        status: 'disabled',
        search: 'Ada'
      },
      expectedEmails: ['disabled@example.com']
    },
    {
      scenario: 'case-insensitive email search',
      options: { search: 'ADA@EXAMPLE' },
      expectedEmails: ['ada@example.com']
    },
    {
      scenario: 'trimmed name search',
      options: { search: '  unrelated  ' },
      expectedEmails: ['other@example.com']
    },
    {
      scenario: 'Unicode-normalized name search',
      options: { search: 'E\u0301lodie' },
      expectedEmails: ['ada@example.com']
    },
    {
      scenario: 'whitespace-only search',
      options: { search: ' \t ' },
      expectedEmails: ['ada@example.com', 'disabled@example.com', 'other@example.com', 'unmatched@example.com']
    },
    {
      scenario: 'a search with no matches',
      options: { search: 'not-present' },
      expectedEmails: []
    }
  ];

  it.each(pageFilterCases)('filters page items and totals for $scenario', async ({ options, expectedEmails }) => {
    await Promise.all([
      createUser({
        email: 'ada@example.com',
        name: 'Ada Élodie'
      }),
      createUser({
        email: 'disabled@example.com',
        name: 'Ada',
        status: 'disabled',
        disabledBy: 'admin'
      }),
      createUser({
        email: 'other@example.com',
        name: 'Unrelated'
      }),
      createUser({
        email: 'unmatched@example.com',
        name: 'Grace',
        status: 'disabled',
        disabledBy: 'self'
      })
    ]);

    const result = await usersRepository.findPage({
      page: 1,
      limit: 20,
      ...options
    });

    expect(result.items.map((user) => user.email).sort()).toEqual(expectedEmails);
    expect(result.total).toBe(expectedEmails.length);
  });

  it('orders users by newest creation timestamp before applying pagination', async () => {
    const [oldest, newest, middle] = await Promise.all([
      createUser({ createdAt: new Date('2026-01-01T00:00:00Z') }),
      createUser({ createdAt: new Date('2026-01-03T00:00:00Z') }),
      createUser({ createdAt: new Date('2026-01-02T00:00:00Z') })
    ]);

    const firstPage = await usersRepository.findPage({
      page: 1,
      limit: 2
    });

    const secondPage = await usersRepository.findPage({
      page: 2,
      limit: 2
    });

    expect(firstPage.items.map((user) => user.id)).toEqual([newest.id, middle.id]);
    expect(secondPage.items.map((user) => user.id)).toEqual([oldest.id]);
  });

  it('searches literal wildcard characters and orders equal timestamps by ID across pages', async () => {
    const matching = await createUser({ name: 'A%_\\B' });
    await createUser({ name: 'AnythingB' });
    const second = await createUser({ name: 'a%_\\b second' });

    await em.nativeUpdate(UserEntity, {}, { createdAt: new Date('2026-01-01T00:00:00Z') });

    const firstPage = await usersRepository.findPage({
      page: 1,
      limit: 1,
      search: '%_\\b'
    });

    const secondPage = await usersRepository.findPage({
      page: 2,
      limit: 1,
      search: '%_\\B'
    });

    const expectedIds = [matching.id, second.id].sort();

    expect(firstPage.total).toBe(2);
    expect(secondPage.total).toBe(2);
    expect([firstPage.items[0]?.id, secondPage.items[0]?.id]).toEqual(expectedIds);
  });

  const literalSearchCases: Array<{
    scenario: string;
    params: {
      search: string;
      matchingName: string;
      decoyName: string;
    };
  }> = [
    {
      scenario: 'percent',
      params: {
        search: 'marker%end',
        matchingName: 'marker%end',
        decoyName: 'markerXYZend'
      }
    },
    {
      scenario: 'underscore',
      params: {
        search: 'marker_end',
        matchingName: 'marker_end',
        decoyName: 'markerXend'
      }
    },
    {
      scenario: 'backslash',
      params: {
        search: 'marker\\end',
        matchingName: 'marker\\end',
        decoyName: 'markerend'
      }
    }
  ];

  it.each(literalSearchCases)('treats $scenario literally in search', async ({ params }) => {
    const matching = await createUser({ name: params.matchingName });
    await createUser({ name: params.decoyName });

    const result = await usersRepository.findPage({
      page: 1,
      limit: 20,
      search: params.search
    });

    expect(result.items.map((user) => user.id)).toEqual([matching.id]);
    expect(result.total).toBe(1);
  });

  const pageMetadataCases: {
    scenario: string;
    params: PagePaginationOptions;
    expected: {
      totalPages: number;
      hasNextPage: boolean;
      hasPreviousPage: boolean;
    };
  }[] = [
    {
      scenario: 'first page',
      params: {
        page: 1,
        limit: 2
      },
      expected: {
        totalPages: 2,
        hasNextPage: true,
        hasPreviousPage: false
      }
    },
    {
      scenario: 'last page',
      params: {
        page: 2,
        limit: 2
      },
      expected: {
        totalPages: 2,
        hasNextPage: false,
        hasPreviousPage: true
      }
    },
    {
      scenario: 'page beyond the last page',
      params: {
        page: 3,
        limit: 2
      },
      expected: {
        totalPages: 2,
        hasNextPage: false,
        hasPreviousPage: true
      }
    }
  ];

  it.each(pageMetadataCases)('returns navigation metadata for the $scenario', async (input) => {
    await Promise.all([createUser(), createUser(), createUser()]);

    const result = await usersRepository.findPage(input.params);

    expect(result).toMatchObject({
      mode: 'page',
      page: input.params.page,
      limit: input.params.limit,
      total: 3,
      totalPages: input.expected.totalPages,
      hasNextPage: input.expected.hasNextPage,
      hasPreviousPage: input.expected.hasPreviousPage
    });
  });

  it('returns zero pages and no navigation for an empty collection', async () => {
    await expect(usersRepository.findPage({
      page: 1,
      limit: 20
    })).resolves.toEqual({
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

  it('checks the persisted admin role and account status for the requested user', async () => {
    const user = await createUser();
    await createUser({ role: 'admin' });

    await expect(usersRepository.isAdministrator(user.id)).resolves.toBe(false);
    await expect(usersRepository.isAdministrator(randomUUID())).resolves.toBe(false);

    await em.nativeUpdate(UserEntity, { id: user.id }, { role: 'admin' });
    await expect(usersRepository.isAdministrator(user.id)).resolves.toBe(true);

    await em.nativeUpdate(
      UserEntity,
      { id: user.id },
      {
        status: 'disabled',
        disabledBy: 'admin'
      }
    );
    await expect(usersRepository.isAdministrator(user.id)).resolves.toBe(false);
    await expect(usersRepository.isAdministrator(randomUUID())).resolves.toBe(false);
  });

  const activeStatusCases: Array<{
    scenario: string;
    data: CreateUserOverrides;
    expected: boolean;
  }> = [
    {
      scenario: 'an active user',
      data: {},
      expected: true
    },
    {
      scenario: 'a self-disabled user',
      data: {
        status: 'disabled',
        disabledBy: 'self'
      },
      expected: false
    },
    {
      scenario: 'an administrator-disabled user',
      data: {
        status: 'disabled',
        disabledBy: 'admin'
      },
      expected: false
    }
  ];

  it.each(activeStatusCases)('checks persisted activity for $scenario', async ({ data, expected }) => {
    const user = await createUser(data);

    await expect(usersRepository.isActive(user.id)).resolves.toBe(expected);
  });

  const administratorCountCases: Array<{
    scenario: string;
    data: Array<CreateUserOverrides>;
    expected: number;
  }> = [
    {
      scenario: 'no users',
      data: [],
      expected: 0
    },
    {
      scenario: 'only regular users and disabled administrators',
      data: [
        {},
        {
          role: 'admin',
          status: 'disabled',
          disabledBy: 'admin'
        }
      ],
      expected: 0
    },
    {
      scenario: 'multiple active administrators mixed with other accounts',
      data: [
        { role: 'admin' },
        { role: 'admin' },
        {},
        {
          role: 'admin',
          status: 'disabled',
          disabledBy: 'self'
        }
      ],
      expected: 2
    }
  ];

  it.each(administratorCountCases)('counts active administrators with $scenario', async ({ data, expected }) => {
    await Promise.all(data.map((overrides) => createUser(overrides)));

    await expect(usersRepository.countActiveAdministrators()).resolves.toBe(expected);
  });

  const disableCases: Array<{
    scenario: string;
    data: CreateUserOverrides;
    disabledBy: UserDisabledBy;
  }> = [
    {
      scenario: 'self-disabling an active account',
      data: {},
      disabledBy: 'self'
    },
    {
      scenario: 'administrator-disabling an active account',
      data: {},
      disabledBy: 'admin'
    },
    {
      scenario: 'replacing self-deactivation with administrator supervision',
      data: {
        status: 'disabled',
        disabledBy: 'self',
        disabledAt: new Date('2026-01-01T00:00:00Z')
      },
      disabledBy: 'admin'
    }
  ];

  it.each(disableCases)('persists the authority and timestamps when $scenario', async ({ data, disabledBy }) => {
    const user = await createUser(data);
    const changedAt = new Date('2026-02-01T00:00:00Z');
    vi.setSystemTime(changedAt);

    await expect(usersRepository.disableAccount(user.id, disabledBy)).resolves.toBe(true);

    const stored = await createRepository(orm.em.fork()).findById(user.id);

    expect(stored).toMatchObject({
      ...userFields(user),
      status: 'disabled',
      disabledBy,
      disabledAt: expect.any(Date)
    });

    expect(stored?.disabledAt?.getTime()).toBe(changedAt.getTime());
    expect(stored?.updatedAt.getTime()).toBe(changedAt.getTime());
  });

  const rejectedDisableCases: Array<{
    scenario: string;
    disabledBy: UserDisabledBy;
  }> = [
    {
      scenario: 'a self-disabled account',
      disabledBy: 'self'
    },
    {
      scenario: 'an administrator-disabled account',
      disabledBy: 'admin'
    }
  ];

  it.each(rejectedDisableCases)('does not self-disable $scenario again or change its timestamps', async ({ disabledBy }) => {
    const user = await createUser({
      status: 'disabled',
      disabledBy,
      disabledAt: new Date('2026-01-01T00:00:00Z')
    });

    vi.setSystemTime(new Date('2026-02-01T00:00:00Z'));

    await expect(usersRepository.disableAccount(user.id, 'self')).resolves.toBe(false);

    const stored = await createRepository(orm.em.fork()).findById(user.id);
    expect(stored).toMatchObject(userFields(user));
    expect(stored?.disabledAt?.getTime()).toBe(user.disabledAt?.getTime());
    expect(stored?.updatedAt.getTime()).toBe(user.updatedAt.getTime());
  });

  const restoreCases: Array<{
    scenario: string;
    previousDisabledBy: UserDisabledBy;
    disabledBy: UserDisabledBy;
  }> = [
    {
      scenario: 'self-restoring a self-disabled account',
      previousDisabledBy: 'self',
      disabledBy: 'self'
    },
    {
      scenario: 'administrator-restoring a self-disabled account',
      previousDisabledBy: 'self',
      disabledBy: 'admin'
    },
    {
      scenario: 'administrator-restoring an administrator-disabled account',
      previousDisabledBy: 'admin',
      disabledBy: 'admin'
    }
  ];

  it.each(restoreCases)('clears disable metadata and updates the timestamp when $scenario', async ({ previousDisabledBy, disabledBy }) => {
    const user = await createUser({
      status: 'disabled',
      disabledBy: previousDisabledBy,
      disabledAt: new Date('2026-01-01T00:00:00Z')
    });

    const bystander = await createUser({
      status: 'disabled',
      disabledBy: previousDisabledBy,
      disabledAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z')
    });

    const changedAt = new Date('2026-02-01T00:00:00Z');
    vi.setSystemTime(changedAt);

    await expect(usersRepository.restoreAccount(user.id, disabledBy)).resolves.toBe(true);

    const stored = await createRepository(orm.em.fork()).findById(user.id);

    expect(stored).toMatchObject({
      ...userFields(user),
      status: 'active',
      disabledBy: null,
      disabledAt: null
    });

    expect(stored?.updatedAt.getTime()).toBe(changedAt.getTime());

    const storedBystander = await createRepository(orm.em.fork()).findById(bystander.id);
    expect(storedBystander).toMatchObject(userFields(bystander));
    expect(storedBystander?.disabledAt?.getTime()).toBe(bystander.disabledAt?.getTime());
    expect(storedBystander?.updatedAt.getTime()).toBe(bystander.updatedAt.getTime());
  });

  const rejectedRestoreCases: Array<{
    scenario: string;
    data: CreateUserOverrides;
    disabledBy: UserDisabledBy;
  }> = [
    {
      scenario: 'self-restoring an administrator-disabled account',
      data: {
        status: 'disabled',
        disabledBy: 'admin',
        disabledAt: new Date('2026-01-01T00:00:00Z')
      },
      disabledBy: 'self'
    },
    {
      scenario: 'self-restoring an active account',
      data: {},
      disabledBy: 'self'
    },
    {
      scenario: 'administrator-restoring an active account',
      data: {},
      disabledBy: 'admin'
    }
  ];

  it.each(rejectedRestoreCases)('returns false and preserves the account when $scenario', async ({ data, disabledBy }) => {
    const user = await createUser(data);
    vi.setSystemTime(new Date('2026-02-01T00:00:00Z'));

    await expect(usersRepository.restoreAccount(user.id, disabledBy)).resolves.toBe(false);

    const stored = await createRepository(orm.em.fork()).findById(user.id);
    expect(stored).toMatchObject(userFields(user));
    expect(stored?.disabledAt?.getTime()).toBe(user.disabledAt?.getTime());
    expect(stored?.updatedAt.getTime()).toBe(user.updatedAt.getTime());
  });

  const statusLockCases: Array<{
    scenario: string;
    finish: (manager: EntityManager) => Promise<void>;
  }> = [
    {
      scenario: 'commit',
      finish: (manager) => manager.commit()
    },
    {
      scenario: 'rollback',
      finish: (manager) => manager.rollback()
    }
  ];

  it.each(statusLockCases)('holds the status lock until $scenario and then releases it', async ({ finish }) => {
    const firstManager = orm.em.fork();
    const applicationName = `account-status-${randomUUID()}`;
    await firstManager.begin();

    try {
      await createRepository(firstManager).lockAccountStatusChanges();

      const secondResult = Promise.allSettled([
        orm.em.fork().transactional(async (manager) => {
          await manager.execute("select set_config('application_name', ?, true)", [applicationName]);
          await manager.execute("set local lock_timeout = '6s'");
          await createRepository(manager).lockAccountStatusChanges();

          return true;
        })
      ]);

      try {
        await vi.waitFor(async () => {
          const waiting = await orm.em.execute<Array<{ count: number }>>(
            "select count(*)::int as count from pg_stat_activity where application_name = ? and wait_event_type = 'Lock'",
            [applicationName]
          );

          expect(waiting[0]?.count).toBe(1);
        }, { timeout: 5_000 });

        await finish(firstManager);

        await expect(secondResult).resolves.toEqual([
          {
            status: 'fulfilled',
            value: true
          }
        ]);
      } finally {
        if (firstManager.isInTransaction()) {
          await firstManager.rollback();
        }

        await secondResult;
      }
    } finally {
      if (firstManager.isInTransaction()) {
        await firstManager.rollback();
      }
    }
  }, 10_000);

  it('creates a normalized user entity with persisted defaults', async () => {
    const user = await createUser({ email: '  E\u0301XAMPLE@EXAMPLE.COM  ' });

    expect(user).toBeInstanceOf(UserEntity);

    expect(user).toMatchObject({
      id: expect.any(String),
      email: 'éxample@example.com',
      emailVerified: false,
      name: null,
      avatarKey: null,
      status: 'active',
      role: 'user',
      passwordHash: null,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date)
    });

    await expect(createRepository(orm.em.fork()).findById(user.id)).resolves.toMatchObject(userFields(user));
  });

  it('persists explicit ORM creation fields without mutating the input', async () => {
    const data = {
      id: randomUUID(),
      email: '  ADMIN@EXAMPLE.COM  ',
      role: 'admin',
      status: 'disabled',
      disabledBy: 'admin',
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-02T00:00:00Z')
    } satisfies RequiredEntityData<UserEntity>;

    const user = await usersRepository.create(data);

    const expected = {
      ...data,
      email: 'admin@example.com'
    };

    expect(user).toMatchObject(expected);
    expect(data.email).toBe('  ADMIN@EXAMPLE.COM  ');

    await expect(createRepository(orm.em.fork()).findById(data.id)).resolves.toMatchObject(expected);
  });

  const creationAvatarCases: {
    scenario: string;
    avatarKey: string | null;
  }[] = [
    {
      scenario: 'a previously uploaded avatar',
      avatarKey: 'public/avatars/registration/avatar.webp'
    },
    {
      scenario: 'an explicitly absent avatar',
      avatarKey: null
    }
  ];

  it.each(creationAvatarCases)('persists $scenario when creating a user', async ({ avatarKey }) => {
    const user = await createUser({ avatarKey });

    expect(user.avatarKey).toBe(avatarKey);

    await expect(createRepository(orm.em.fork()).findById(user.id)).resolves.toMatchObject({
      id: user.id,
      avatarKey
    });
  });

  const entityResultCases: {
    scenario: string;
    run: (repository: UsersRepository, user: UserEntity) => Promise<UserEntity | null>;
  }[] = [
    {
      scenario: 'finding by ID',
      run: (repository, user) => repository.findById(user.id)
    },
    {
      scenario: 'finding by email',
      run: (repository, user) => repository.findByEmail(user.email)
    },
    {
      scenario: 'listing a page',
      run: async (repository) => {
        const page = await repository.findPage({
          page: 1,
          limit: 20
        });

        return page.items[0] ?? null;
      }
    },
    {
      scenario: 'updating a profile',
      run: (repository, user) => repository.updateProfile(user.id, 'Updated name')
    },
    {
      scenario: 'changing an email',
      run: (repository, user) => repository.updateEmail(user.id, 'updated@example.com')
    },
    {
      scenario: 'loading credentials by ID',
      run: (repository, user) => repository.findCredentialsById(user.id)
    },
    {
      scenario: 'loading credentials by email',
      run: (repository, user) => repository.findCredentials(user.email)
    },
    {
      scenario: 'replacing an avatar key',
      run: async (repository, user) => {
        const replacement = await repository.replaceAvatarKey(user.id, 'public/avatars/new.webp');

        return replacement?.user ?? null;
      }
    },
    {
      scenario: 'linking an identity',
      run: (repository, user) => repository.linkIdentity({
        id: user.id,
        provider: 'test',
        subject: user.id
      })
    },
    {
      scenario: 'finding by identity',
      run: async (repository, user) => {
        await repository.linkIdentity({
          id: user.id,
          provider: 'test',
          subject: user.id
        });

        return repository.findByIdentity('test', user.id);
      }
    }
  ];

  it.each(entityResultCases)('returns a user entity when $scenario', async ({ run }) => {
    const user = await createUser();
    const result = await run(usersRepository, user);

    expect(result).toBeInstanceOf(UserEntity);
    expect(result?.id).toBe(user.id);
  });

  it('finds the current user by ID even when the entity manager has cached an older profile', async () => {
    const user = await createUser({ passwordHash: 'stored-password-hash' });
    await em.findOneOrFail(UserEntity, { id: user.id });

    await orm.em
      .fork()
      .nativeUpdate(
        UserEntity,
        { id: user.id },
        { name: 'Updated profile' }
      );

    await expect(usersRepository.findById(user.id)).resolves.toMatchObject({
      ...userFields(user),
      name: 'Updated profile'
    });
  });

  it('normalizes an email when finding a user', async () => {
    const user = await createUser({ email: 'éxample@example.com' });

    await expect(usersRepository.findByEmail('  E\u0301XAMPLE@EXAMPLE.COM  ')).resolves.toMatchObject(userFields(user));
  });

  it('normalizes Unicode after lowercasing so equivalent addresses find the same user', async () => {
    const user = await createUser({ email: 'J\u030C@example.com' });

    await expect(usersRepository.findByEmail('\u01F0@example.com')).resolves.toMatchObject(userFields(user));
    expect(user.email).toBe('\u01F0@example.com');
  });

  it('loads password credentials using a normalized email', async () => {
    const passwordHash = 'stored-password-hash';

    const user = await createUser({
      email: 'éxample@example.com',
      passwordHash
    });

    await expect(usersRepository.findCredentials('  E\u0301XAMPLE@EXAMPLE.COM  ')).resolves.toEqual(user);
  });

  it('returns a null password hash for a passwordless user', async () => {
    const user = await createUser();

    await expect(usersRepository.findCredentials(user.email)).resolves.toEqual(user);
  });

  it('persists a replacement password hash', async () => {
    const user = await createUser({ passwordHash: 'old-password-hash' });
    await usersRepository.updatePasswordHash(user.id, 'new-password-hash');

    await expect(createRepository(orm.em.fork()).findCredentials(user.email)).resolves.toMatchObject({
      ...userFields(user),
      passwordHash: 'new-password-hash'
    });
  });

  const writeTimestampCases: Array<{
    scenario: string;
    run: (repository: UsersRepository, user: UserEntity) => Promise<unknown>;
  }> = [
    {
      scenario: 'updating a profile',
      run: (repository, user) => repository.updateProfile(user.id, 'Changed')
    },
    {
      scenario: 'conditionally replacing a password',
      run: (repository, user) => repository.replacePasswordHash({
        id: user.id,
        currentPasswordHash: 'stored-hash',
        passwordHash: 'new-hash'
      })
    },
    {
      scenario: 'updating a password',
      run: (repository, user) => repository.updatePasswordHash(user.id, 'new-hash')
    },
    {
      scenario: 'changing an email',
      run: (repository, user) => repository.updateEmail(user.id, 'changed@example.com')
    },
    {
      scenario: 'verifying an email',
      run: (repository, user) => repository.markEmailVerified(user.id, user.email)
    },
    {
      scenario: 'replacing an avatar',
      run: (repository, user) => repository.replaceAvatarKey(user.id, 'public/avatars/new.webp')
    }
  ];

  it.each(writeTimestampCases)('persists updatedAt when $scenario', async ({ run }) => {
    const user = await createUser({
      passwordHash: 'stored-hash',
      updatedAt: new Date('2026-01-01T00:00:00Z')
    });

    const changedAt = new Date('2026-02-01T00:00:00Z');
    vi.setSystemTime(changedAt);
    await run(usersRepository, user);

    const stored = await createRepository(orm.em.fork()).findById(user.id);
    expect(stored?.updatedAt.getTime()).toBe(changedAt.getTime());
  });

  it('normalizes a changed email and resets verification while preserving credentials', async () => {
    const passwordHash = 'stored-password-hash';

    const user = await createUser({
      passwordHash,
      emailVerified: true
    });

    const expected = {
      ...userFields(user),
      email: 'éxample@example.com',
      emailVerified: false
    };

    await expect(usersRepository.updateEmail(user.id, '  E\u0301XAMPLE@EXAMPLE.COM  ')).resolves.toMatchObject(expected);
    await expect(usersRepository.findByEmail(user.email)).resolves.toBeNull();

    await expect(createRepository(orm.em.fork()).findCredentials(expected.email)).resolves.toMatchObject({
      ...expected,
      passwordHash
    });
  });

  it('verifies the current email using a normalized address', async () => {
    const user = await createUser({ email: 'éxample@example.com' });

    await expect(usersRepository.markEmailVerified(user.id, '  E\u0301XAMPLE@EXAMPLE.COM  ')).resolves.toBe(true);

    await expect(usersRepository.findById(user.id)).resolves.toMatchObject({
      ...userFields(user),
      emailVerified: true
    });
  });

  it('does not verify a replacement email using the previous address', async () => {
    const user = await createUser({ emailVerified: true });
    const newEmail = 'replacement@example.com';
    await usersRepository.updateEmail(user.id, newEmail);

    await expect(usersRepository.markEmailVerified(user.id, user.email)).resolves.toBe(false);

    await expect(usersRepository.findById(user.id)).resolves.toMatchObject({
      ...userFields(user),
      email: newEmail,
      emailVerified: false
    });
  });

  it('does not verify another user who has a different email', async () => {
    const [user, other] = await Promise.all([createUser(), createUser()]);

    await expect(usersRepository.markEmailVerified(other.id, user.email)).resolves.toBe(false);
    await expect(usersRepository.findById(other.id)).resolves.toMatchObject(userFields(other));
  });

  const missingUserCases: {
    scenario: string;
    run: (repository: UsersRepository) => Promise<unknown>;
  }[] = [
    {
      scenario: 'finding a missing ID',
      run: (repository) => repository.findById(randomUUID())
    },
    {
      scenario: 'finding a missing email',
      run: (repository) => repository.findByEmail('missing@example.com')
    },
    {
      scenario: 'loading missing credentials',
      run: (repository) => repository.findCredentials('missing@example.com')
    },
    {
      scenario: 'changing a missing user email',
      run: (repository) => repository.updateEmail(randomUUID(), 'missing@example.com')
    },
    {
      scenario: 'applying an empty profile patch to a missing user',
      run: (repository) => repository.updateProfile(randomUUID())
    },
    {
      scenario: 'replacing a missing user avatar',
      run: (repository) => repository.replaceAvatarKey(randomUUID(), 'public/avatars/new.webp')
    },
    {
      scenario: 'finding a missing identity',
      run: (repository) => repository.findByIdentity('test', 'missing-subject')
    },
    {
      scenario: 'linking an identity to a missing user',
      run: (repository) => repository.linkIdentity({
        id: randomUUID(),
        provider: 'test',
        subject: 'missing-subject'
      })
    }
  ];

  it.each(missingUserCases)('returns null when $scenario', async ({ run }) => {
    await expect(run(usersRepository)).resolves.toBeNull();
  });

  it('returns false when verifying a missing user', async () => {
    await expect(usersRepository.markEmailVerified(randomUUID(), 'missing@example.com')).resolves.toBe(false);
  });

  const avatarCases: {
    scenario: string;
    previousAvatarKey: string | null;
    avatarKey: string | null;
  }[] = [
    {
      scenario: 'setting the first avatar',
      previousAvatarKey: null,
      avatarKey: 'public/avatars/first.webp'
    },
    {
      scenario: 'replacing an existing avatar',
      previousAvatarKey: 'public/avatars/old.webp',
      avatarKey: 'public/avatars/new.webp'
    },
    {
      scenario: 'removing an avatar',
      previousAvatarKey: 'public/avatars/old.webp',
      avatarKey: null
    },
    {
      scenario: 'removing an absent avatar',
      previousAvatarKey: null,
      avatarKey: null
    }
  ];

  it.each(avatarCases)('returns the previous key and persists the new key when $scenario', async ({ previousAvatarKey, avatarKey }) => {
    const user = await createUser();

    await em.nativeUpdate(
      UserEntity,
      { id: user.id },
      { avatarKey: previousAvatarKey }
    );

    await expect(usersRepository.replaceAvatarKey(user.id, avatarKey)).resolves.toMatchObject({
      user: {
        ...userFields(user),
        avatarKey
      },
      previousAvatarKey
    });

    await expect(createRepository(orm.em.fork()).findById(user.id)).resolves.toMatchObject({
      ...userFields(user),
      avatarKey
    });
  });

  it('refreshes a cached avatar after another manager removes it before reusing the same key', async () => {
    const user = await createUser();
    const avatarKey = 'public/avatars/cached.webp';
    await usersRepository.replaceAvatarKey(user.id, avatarKey);

    const cached = await em.findOneOrFail(UserEntity, { id: user.id });
    expect(cached.avatarKey).toBe(avatarKey);

    const otherUsersRepository = createRepository(orm.em.fork());
    await otherUsersRepository.replaceAvatarKey(user.id, null);

    const result = await usersRepository.replaceAvatarKey(user.id, avatarKey);
    const stored = await otherUsersRepository.findById(user.id);

    const expectedUser = {
      ...userFields(user),
      avatarKey
    };

    expect({ result, stored }).toMatchObject({
      result: {
        user: expectedUser,
        previousAvatarKey: null
      },
      stored: expectedUser
    });
  });

  it('preserves pending profile changes when replacing an avatar inside a transaction', async () => {
    const user = await createUser({
      name: 'Original',
      avatarKey: 'public/avatars/old.webp'
    });

    const result = await em.transactional(async (manager) => {
      const managedUser = await manager.findOneOrFail(UserEntity, { id: user.id });
      managedUser.name = 'Changed';

      return createRepository(manager).replaceAvatarKey(user.id, 'public/avatars/new.webp');
    });

    const stored = await createRepository(orm.em.fork()).findById(user.id);

    expect({ result, stored }).toMatchObject({
      result: {
        user: {
          name: 'Changed',
          avatarKey: 'public/avatars/new.webp'
        },
        previousAvatarKey: 'public/avatars/old.webp'
      },
      stored: {
        name: 'Changed',
        avatarKey: 'public/avatars/new.webp'
      }
    });
  });

  it('serializes concurrent avatar replacements and returns the last committed key', async () => {
    const user = await createUser();
    const firstManager = orm.em.fork();
    const secondManager = orm.em.fork();
    const applicationName = `avatar-replacement-${randomUUID()}`;
    await firstManager.begin();

    try {
      await createRepository(firstManager).replaceAvatarKey(user.id, 'public/avatars/first.webp');

      const secondReplacement = secondManager.transactional(async (manager) => {
        await manager.execute("select set_config('application_name', ?, true)", [applicationName]);

        return createRepository(manager).replaceAvatarKey(user.id, 'public/avatars/second.webp');
      });

      try {
        await vi.waitFor(async () => {
          const waiting = await orm.em.execute<{ count: number }[]>(
            "select count(*)::int as count from pg_stat_activity where application_name = ? and wait_event_type = 'Lock'",
            [applicationName]
          );

          expect(waiting[0]?.count).toBe(1);
        }, { timeout: 5_000 });

        await firstManager.commit();

        await expect(secondReplacement).resolves.toMatchObject({
          user: {
            ...userFields(user),
            avatarKey: 'public/avatars/second.webp'
          },
          previousAvatarKey: 'public/avatars/first.webp'
        });

        await expect(usersRepository.findById(user.id)).resolves.toMatchObject({
          avatarKey: 'public/avatars/second.webp'
        });
      } finally {
        if (firstManager.isInTransaction()) {
          await firstManager.rollback();
        }

        await secondReplacement;
      }
    } finally {
      if (firstManager.isInTransaction()) {
        await firstManager.rollback();
      }
    }
  }, 10_000);

  it('links an identity and finds its user by the exact provider and subject', async () => {
    const user = await createUser();

    await expect(usersRepository.linkIdentity({
      id: user.id,
      provider: 'test',
      subject: 'linked-subject'
    })).resolves.toMatchObject(userFields(user));

    await expect(createRepository(orm.em.fork()).findByIdentity('test', 'linked-subject')).resolves.toMatchObject(userFields(user));
    await expect(usersRepository.findByIdentity('other', 'linked-subject')).resolves.toBeNull();
    await expect(usersRepository.findByIdentity('test', 'other-subject')).resolves.toBeNull();
  });

  it('returns flushed profile changes when linking an identity inside a transaction', async () => {
    const user = await createUser({ name: 'Original' });

    const linked = await em.transactional(async (manager) => {
      const managedUser = await manager.findOneOrFail(UserEntity, { id: user.id });
      managedUser.name = 'Changed';

      return createRepository(manager).linkIdentity({
        id: user.id,
        provider: 'test',
        subject: user.id
      });
    });

    const stored = await createRepository(orm.em.fork()).findById(user.id);

    expect({ returnedName: linked?.name, storedName: stored?.name }).toEqual({
      returnedName: 'Changed',
      storedName: 'Changed'
    });
  });

  it('returns the existing user when linking the same identity again without duplicating it', async () => {
    const user = await createUser();

    const input = {
      id: user.id,
      provider: 'test',
      subject: 'linked-subject'
    };

    await usersRepository.linkIdentity(input);
    await expect(usersRepository.linkIdentity(input)).resolves.toMatchObject(userFields(user));

    await expect(em.count(UserIdentity, {
      provider: input.provider,
      subject: input.subject
    })).resolves.toBe(1);
  });

  const uuidSpellingCases: {
    scenario: string;
    formatId: (id: string) => string;
  }[] = [
    {
      scenario: 'uppercase UUID',
      formatId: (id) => id.toUpperCase()
    },
    {
      scenario: 'UUID without hyphens',
      formatId: (id) => id.replaceAll('-', '')
    },
    {
      scenario: 'UUID surrounded by braces',
      formatId: (id) => `{${id}}`
    }
  ];

  it.each(uuidSpellingCases)('links the same identity idempotently using an equivalent $scenario', async ({ formatId }) => {
    const user = await createUser();

    const data = {
      id: formatId(user.id),
      provider: 'test',
      subject: user.id
    };

    await expect(usersRepository.linkIdentity(data)).resolves.toMatchObject(userFields(user));
    await expect(usersRepository.linkIdentity(data)).resolves.toMatchObject(userFields(user));

    await expect(em.count(UserIdentity, {
      provider: data.provider,
      subject: data.subject
    })).resolves.toBe(1);
  });

  it('returns null without moving an identity already linked to another user', async () => {
    const [owner, other] = await Promise.all([createUser(), createUser()]);

    await usersRepository.linkIdentity({
      id: owner.id,
      provider: 'test',
      subject: 'linked-subject'
    });

    await expect(usersRepository.linkIdentity({
      id: other.id,
      provider: 'test',
      subject: 'linked-subject'
    })).resolves.toBeNull();

    await expect(usersRepository.findByIdentity('test', 'linked-subject')).resolves.toMatchObject(userFields(owner));
  });

  it('serializes concurrent transactions that link identities and then update credentials', async () => {
    const user = await createUser();
    const firstManager = orm.em.fork();
    const applicationName = `identity-credentials-${randomUUID()}`;
    let secondLinked = false;
    let releaseUpdates: () => void = () => {};

    const updatesAllowed = new Promise<void>((resolve) => {
      releaseUpdates = resolve;
    });

    await firstManager.begin();

    try {
      await expect(createRepository(firstManager).linkIdentity({
        id: user.id,
        provider: 'first',
        subject: user.id
      })).resolves.toMatchObject(userFields(user));

      const secondTransaction = orm.em
        .fork()
        .transactional(async (manager) => {
          await manager.execute("select set_config('application_name', ?, true)", [applicationName]);
          const repository = createRepository(manager);

          const linked = await repository.linkIdentity({
            id: user.id,
            provider: 'second',
            subject: user.id
          });

          secondLinked = true;
          await updatesAllowed;
          await repository.updatePasswordHash(user.id, 'second-password-hash');

          return linked;
        });

      try {
        await vi.waitFor(async () => {
          const waiting = await orm.em.execute<{ count: number }[]>(
            "select count(*)::int as count from pg_stat_activity where application_name = ? and wait_event_type = 'Lock'",
            [applicationName]
          );

          expect(secondLinked || waiting[0]?.count === 1).toBe(true);
        }, { timeout: 5_000 });

        const firstTransaction = (async () => {
          try {
            await createRepository(firstManager).updatePasswordHash(user.id, 'first-password-hash');
            await firstManager.commit();

            return null;
          } finally {
            if (firstManager.isInTransaction()) {
              await firstManager.rollback();
            }
          }
        })();

        const transactions = Promise.allSettled([firstTransaction, secondTransaction]);
        releaseUpdates();

        await expect(transactions).resolves.toEqual([
          {
            status: 'fulfilled',
            value: null
          },
          {
            status: 'fulfilled',
            value: expect.objectContaining(userFields(user))
          }
        ]);

        await expect(usersRepository.findCredentialsById(user.id)).resolves.toMatchObject({
          passwordHash: 'second-password-hash'
        });

        await expect(em.count(UserIdentity, { user: user.id })).resolves.toBe(2);
      } finally {
        releaseUpdates();

        if (firstManager.isInTransaction()) {
          await firstManager.rollback();
        }

        await Promise.allSettled([secondTransaction]);
      }
    } finally {
      if (firstManager.isInTransaction()) {
        await firstManager.rollback();
      }
    }
  }, 10_000);

  it('translates the email constraint on creation and preserves the cause', async () => {
    const existing = await createUser();

    await expect(createUser({ email: existing.email })).rejects.toMatchObject({
      constructor: EmailAlreadyInUseException,
      cause: {
        constructor: UniqueConstraintViolationException,
        constraint: 'user_email_unique'
      }
    });
  });

  it('translates the email constraint when changing an address', async () => {
    const [existing, user] = await Promise.all([createUser(), createUser()]);

    await expect(usersRepository.updateEmail(user.id, existing.email)).rejects.toMatchObject({
      constructor: EmailAlreadyInUseException,
      cause: {
        constructor: UniqueConstraintViolationException,
        constraint: 'user_email_unique'
      }
    });
  });

  it('preserves an unrelated database failure when changing an email without changing the stored account', async () => {
    const user = await createUser({ emailVerified: true });

    await em.execute(`
      alter table "user" add constraint user_email_domain_test_check
        check (email not like '%@blocked.example')
    `);

    try {
      await expect(usersRepository.updateEmail(user.id, 'new@blocked.example')).rejects.toMatchObject({
        constructor: CheckConstraintViolationException,
        constraint: 'user_email_domain_test_check'
      });

      await expect(createRepository(orm.em.fork()).findById(user.id)).resolves.toMatchObject({
        ...userFields(user),
        updatedAt: user.updatedAt
      });
    } finally {
      await em.execute('alter table "user" drop constraint user_email_domain_test_check');
    }
  });

  it('preserves an unrelated uniqueness failure when creating a user', async () => {
    const passwordHash = randomUUID();
    await createUser({ passwordHash });

    await expect(createUser({ passwordHash })).rejects.toMatchObject({
      constructor: UniqueConstraintViolationException,
      constraint: 'user_password_hash_test_unique'
    });
  });

  it('preserves an unrelated uniqueness failure when linking an identity', async () => {
    const user = await createUser();

    await usersRepository.linkIdentity({
      id: user.id,
      provider: 'test',
      subject: randomUUID()
    });

    await expect(usersRepository.linkIdentity({
      id: user.id,
      provider: 'test',
      subject: randomUUID()
    })).rejects.toMatchObject({
      constructor: UniqueConstraintViolationException,
      constraint: 'user_identity_user_provider_test_unique'
    });
  });

  const raceCases: {
    scenario: string;
    winnerMatches: boolean;
    uppercaseId: boolean;
  }[] = [
    {
      scenario: 'returns the user when the competing link belongs to that user',
      winnerMatches: true,
      uppercaseId: false
    },
    {
      scenario: 'returns null when the competing link belongs to another user',
      winnerMatches: false,
      uppercaseId: false
    },
    {
      scenario: 'returns the user with an uppercase UUID when the competing link belongs to that user',
      winnerMatches: true,
      uppercaseId: true
    }
  ];

  it.each(raceCases)('$scenario and keeps the outer transaction usable', async ({ winnerMatches, uppercaseId }) => {
    const user = await createUser();

    const callerId = uppercaseId
      ? user.id.toUpperCase()
      : user.id;

    const winner = winnerMatches
      ? user
      : await createUser();

    const subject = randomUUID();
    const passwordHash = randomUUID();
    let releaseGate: () => void = () => {};
    let signalReady: () => void = () => {};

    const released = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });

    const ready = new Promise<void>((resolve) => {
      signalReady = resolve;
    });

    const gate = orm.em
      .fork()
      .transactional(async (manager) => {
        await manager.execute("set local statement_timeout = '6s'");
        await manager.execute('select pg_advisory_xact_lock(6134438)');
        signalReady();
        await released;
      });

    const pendingOperations: Array<Promise<unknown>> = [];

    async function insertCompetingLink(): Promise<void> {
      try {
        await vi.waitFor(async () => {
          const waiting = await orm.em.execute<{ count: number }[]>(`
            select count(*)::int as count from pg_locks
            where locktype = 'advisory' and objid = 6134438 and not granted
          `);

          expect(waiting[0]?.count).toBe(1);
        }, { timeout: 5_000 });

        await orm.em.fork().transactional(async (manager) => {
          await manager.execute("set local statement_timeout = '3s'");

          await manager.execute(
            'insert into user_identity (id, user_id, provider, subject, created_at) values (?, ?, ?, ?, current_timestamp)',
            [randomUUID(), winner.id, 'test', subject]
          );
        });
      } finally {
        releaseGate();
      }
    }

    try {
      await Promise.race([ready, gate]);

      const linking = em.transactional(async (manager) => {
        await manager.execute("set local statement_timeout = '6s'");
        await manager.execute("select set_config('test.wait_for_identity_insert', 'on', true)");
        const transactionalUsersRepository = createRepository(manager);

        const result = await transactionalUsersRepository.linkIdentity({
          id: callerId,
          provider: 'test',
          subject
        });

        await transactionalUsersRepository.updatePasswordHash(user.id, passwordHash);

        return result;
      });

      const competingLink = insertCompetingLink();
      pendingOperations.push(linking, competingLink);
      const [linked] = await Promise.all([linking, competingLink]);

      const expected = winnerMatches
        ? expect.objectContaining(userFields(user))
        : null;

      expect(linked).toEqual(expected);

      await expect(usersRepository.findCredentials(user.email)).resolves.toMatchObject({ passwordHash });
    } finally {
      releaseGate();
      await Promise.allSettled(pendingOperations);
      await gate;
    }
  }, 10_000);
});
