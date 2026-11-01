import {
  Test,
  type TestingModule
} from '@nestjs/testing';

import { vi } from 'vitest';
import { type User } from './users.interface.js';
import { UsersAdminController } from './users-admin.controller.js';
import { UsersService } from './users.service.js';

function createUser(overrides: Partial<User> = {}): User {
  return {
    id: 'caec8a93-ed79-4a43-9b59-dbb44e872c58',
    email: 'ada@example.com',
    emailVerified: true,
    name: 'Ada',
    avatarUrl: 'https://cdn.example.com/public/avatars/ada/avatar.webp',
    status: 'active',
    ...overrides
  };
}

describe('UsersAdminController', () => {
  let moduleRef: TestingModule;
  let usersAdminController: UsersAdminController;
  const targetId = 'caec8a93-ed79-4a43-9b59-dbb44e872c58';

  const usersService = {
    create: vi.fn<UsersService['create']>(),
    findPage: vi.fn<UsersService['findPage']>(),
    disable: vi.fn<UsersService['disable']>(),
    restore: vi.fn<UsersService['restore']>()
  };

  beforeEach(async () => {
    vi.resetAllMocks();

    moduleRef = await Test
      .createTestingModule({
        controllers: [UsersAdminController],
        providers: [
          {
            provide: UsersService,
            useValue: usersService
          }
        ]
      })
      .compile();

    usersAdminController = moduleRef.get(UsersAdminController);
  });

  afterEach(async () => {
    await moduleRef.close();
  });

  it('creates a user with the supplied body and maps only response fields', async () => {
    const input = {
      email: 'new@example.com',
      name: 'New user'
    };

    const user = createUser(input);

    const serviceUser = {
      ...user,
      passwordHash: 'private-password-hash',
      role: 'admin',
      avatarKey: 'public/avatars/new/avatar.webp'
    };

    usersService.create.mockResolvedValue(serviceUser);

    await expect(usersAdminController.create(input)).resolves.toStrictEqual(user);
    expect(usersService.create).toHaveBeenCalledExactlyOnceWith(input);
  });

  it('forwards every list filter and maps page metadata and items', async () => {
    const input = {
      page: 2,
      limit: 2,
      search: 'Ada',
      status: 'disabled' as const
    };

    const user = createUser({ status: 'disabled' });

    const serviceUser = {
      ...user,
      passwordHash: 'private-password-hash',
      role: 'admin',
      avatarKey: 'public/avatars/ada/avatar.webp'
    };

    usersService.findPage.mockResolvedValue({
      mode: 'page',
      items: [serviceUser],
      total: 5,
      page: 2,
      limit: 2,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true
    });

    await expect(usersAdminController.findPage(input)).resolves.toStrictEqual({
      mode: 'page',
      items: [user],
      total: 5,
      page: 2,
      limit: 2,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true
    });

    expect(usersService.findPage).toHaveBeenCalledExactlyOnceWith(input);
  });

  it('preserves an empty page', async () => {
    const input = {
      page: 1,
      limit: 20,
      search: 'No matching users'
    };

    usersService.findPage.mockResolvedValue({
      mode: 'page',
      items: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false
    });

    await expect(usersAdminController.findPage(input)).resolves.toStrictEqual({
      mode: 'page',
      items: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false
    });

    expect(usersService.findPage).toHaveBeenCalledExactlyOnceWith(input);
  });

  const serviceFailureCases: Array<{
    method: 'create' | 'findPage';
    run: (controller: UsersAdminController) => Promise<unknown>;
  }> = [
    {
      method: 'create',
      run: (controller) => controller.create({
        email: 'new@example.com',
        name: 'New user'
      })
    },
    {
      method: 'findPage',
      run: (controller) => controller.findPage({
        page: 2,
        limit: 2,
        search: 'Ada',
        status: 'disabled'
      })
    }
  ];

  it.each(serviceFailureCases)('$method propagates the service rejection', async ({ method, run }) => {
    const failure = new Error('Administrator operation failed');
    usersService[method].mockRejectedValue(failure);

    await expect(run(usersAdminController)).rejects.toBe(failure);
  });

  const administratorStatusMethods = ['disable', 'restore'] as const;

  it.each(administratorStatusMethods)('%s targets the account in the validated route parameters', async (method) => {
    usersService[method].mockImplementation(async () => {});

    await expect(usersAdminController[method](targetId)).resolves.toBeUndefined();
    expect(usersService[method]).toHaveBeenCalledExactlyOnceWith(targetId);
  });

  it.each(administratorStatusMethods)('%s propagates the service rejection', async (method) => {
    const failure = new Error('Account status update failed');
    usersService[method].mockRejectedValue(failure);

    await expect(usersAdminController[method](targetId)).rejects.toBe(failure);
  });
});
