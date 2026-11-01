import {
  BadRequestException,
  ConflictException,
  NotFoundException
} from '@nestjs/common';

import {
  Test,
  type TestingModule
} from '@nestjs/testing';

import {
  EntityManager,
  MikroORM
} from '@mikro-orm/postgresql';

import { User as UserEntity } from './entities/user.entity.js';
import { randomUUID } from 'node:crypto';
import { vi } from 'vitest';
import { PasswordHasher } from '@nestjs/authentication';
import { type UserDisabledBy } from './users.interface.js';
import { type PagePaginatedResult } from '../../common/interfaces/pagination.interface.js';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import { EmailAlreadyInUseException } from './users.exception.js';
import { UsersAvatarService } from './users-avatar.service.js';
import { UsersRepository } from './users.repository.js';
import { UsersService } from './users.service.js';

describe('UsersService', () => {
  let orm: MikroORM;
  let moduleRef: TestingModule;
  let usersService: UsersService;

  const usersRepository = {
    create: vi.fn<UsersRepository['create']>(),
    findById: vi.fn<UsersRepository['findById']>(),
    findPage: vi.fn<UsersRepository['findPage']>(),
    updateProfile: vi.fn<UsersRepository['updateProfile']>(),
    findCredentialsById: vi.fn<UsersRepository['findCredentialsById']>(),
    replacePasswordHash: vi.fn<UsersRepository['replacePasswordHash']>(),
    findByEmail: vi.fn<UsersRepository['findByEmail']>(),
    updateEmail: vi.fn<UsersRepository['updateEmail']>(),
    lockAccountStatusChanges: vi.fn<UsersRepository['lockAccountStatusChanges']>(),
    countActiveAdministrators: vi.fn<UsersRepository['countActiveAdministrators']>(),
    disableAccount: vi.fn<UsersRepository['disableAccount']>(),
    restoreAccount: vi.fn<UsersRepository['restoreAccount']>()
  };

  const usersAvatarService = {
    setAvatar: vi.fn<UsersAvatarService['setAvatar']>(),
    removeAvatar: vi.fn<UsersAvatarService['removeAvatar']>()
  };

  const passwordHasher = new PasswordHasher({ logN: 10 });

  const storageService = {
    putObject: vi.fn<StorageService['putObject']>(),
    deleteObject: vi.fn<StorageService['deleteObject']>(),
    buildPublicUrl: vi.fn<StorageService['buildPublicUrl']>()
  };

  const ada = Object.assign(new UserEntity(), {
    id: randomUUID(),
    email: 'ada@example.com',
    emailVerified: true,
    name: 'Ada',
    avatarKey: null,
    status: 'active'
  });

  beforeAll(async () => {
    orm = await MikroORM.init({
      dbName: 'users_service_unit_tests',
      entities: [],
      discovery: { warnWhenNoEntities: false }
    });
  });

  afterAll(async () => {
    await orm.close();
  });

  beforeEach(async () => {
    vi.resetAllMocks();

    const transactional: EntityManager['transactional'] = async (work) => work(orm.em);

    moduleRef = await Test
      .createTestingModule({
        providers: [
          UsersService,
          {
            provide: EntityManager,
            useValue: { transactional }
          },
          {
            provide: UsersAvatarService,
            useValue: usersAvatarService
          },
          {
            provide: PasswordHasher,
            useValue: passwordHasher
          },
          {
            provide: UsersRepository,
            useValue: usersRepository
          },
          {
            provide: StorageService,
            useValue: storageService
          }
        ]
      })
      .compile();

    usersService = moduleRef.get(UsersService);
  });

  afterEach(async () => {
    await moduleRef.close();
  });

  it('disables an active account on its owner request', async () => {
    usersRepository.findById.mockResolvedValue(ada);
    usersRepository.disableAccount.mockResolvedValue(true);

    await expect(usersService.disableSelf(ada.id)).resolves.toBeUndefined();
    expect(usersRepository.disableAccount).toHaveBeenCalledExactlyOnceWith(ada.id, 'self');
  });

  it('restores a self-disabled account on its owner request', async () => {
    usersRepository.findById.mockResolvedValue(Object.assign(new UserEntity(), ada, {
      status: 'disabled',
      disabledBy: 'self'
    }));

    usersRepository.restoreAccount.mockResolvedValue(true);

    await expect(usersService.restoreSelf(ada.id)).resolves.toBeUndefined();
    expect(usersRepository.restoreAccount).toHaveBeenCalledExactlyOnceWith(ada.id, 'self');
  });

  const selfStatusMethods = ['disableSelf', 'restoreSelf'] as const;

  it.each(selfStatusMethods)('%s cannot override an administrator restriction', async (method) => {
    usersRepository.findById.mockResolvedValue(Object.assign(new UserEntity(), ada, {
      status: 'disabled',
      disabledBy: 'admin'
    }));

    usersRepository.disableAccount.mockResolvedValue(true);
    usersRepository.restoreAccount.mockResolvedValue(true);

    await expect(usersService[method](ada.id)).rejects.toBeInstanceOf(ConflictException);
    expect(usersRepository.disableAccount).not.toHaveBeenCalled();
    expect(usersRepository.restoreAccount).not.toHaveBeenCalled();
  });

  it.each(selfStatusMethods)('%s reports a missing account', async (method) => {
    usersRepository.findById.mockResolvedValue(null);

    await expect(usersService[method](ada.id)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps a repeated self-disable request idempotent', async () => {
    usersRepository.findById.mockResolvedValue(Object.assign(new UserEntity(), {
      status: 'disabled',
      disabledBy: 'self'
    }));

    await expect(usersService.disableSelf(ada.id)).resolves.toBeUndefined();
    expect(usersRepository.disableAccount).not.toHaveBeenCalled();
  });

  it('keeps restoration of an active account idempotent', async () => {
    usersRepository.findById.mockResolvedValue(ada);

    await expect(usersService.restoreSelf(ada.id)).resolves.toBeUndefined();
    expect(usersRepository.restoreAccount).not.toHaveBeenCalled();
  });

  const administratorDisableCases: Array<{
    method: 'disableSelf' | 'disable';
    expected: UserDisabledBy;
  }> = [
    {
      method: 'disableSelf',
      expected: 'self'
    },
    {
      method: 'disable',
      expected: 'admin'
    }
  ];

  it.each(administratorDisableCases)('$method protects the last active administrator', async ({ method }) => {
    usersRepository.findById.mockResolvedValue(Object.assign(new UserEntity(), ada, { role: 'admin' }));
    usersRepository.countActiveAdministrators.mockResolvedValue(1);
    usersRepository.disableAccount.mockResolvedValue(true);

    await expect(usersService[method](ada.id)).rejects.toBeInstanceOf(ConflictException);
    expect(usersRepository.disableAccount).not.toHaveBeenCalled();
  });

  it.each(administratorDisableCases)('$method deactivates an administrator when two administrators are active', async ({ method, expected }) => {
    usersRepository.findById.mockResolvedValue(Object.assign(new UserEntity(), ada, { role: 'admin' }));
    usersRepository.countActiveAdministrators.mockResolvedValue(2);
    usersRepository.disableAccount.mockResolvedValue(true);

    await expect(usersService[method](ada.id)).resolves.toBeUndefined();
    expect(usersRepository.disableAccount).toHaveBeenCalledExactlyOnceWith(ada.id, expected);
  });

  it('allows an administrator to take control of a self-disabled account', async () => {
    usersRepository.findById.mockResolvedValue(Object.assign(new UserEntity(), ada, {
      status: 'disabled',
      disabledBy: 'self'
    }));

    usersRepository.disableAccount.mockResolvedValue(true);

    await expect(usersService.disable(ada.id)).resolves.toBeUndefined();
    expect(usersRepository.disableAccount).toHaveBeenCalledExactlyOnceWith(ada.id, 'admin');
  });

  it('allows supervised restoration of an administrator-disabled account', async () => {
    usersRepository.findById.mockResolvedValue(Object.assign(new UserEntity(), ada, {
      status: 'disabled',
      disabledBy: 'admin'
    }));

    usersRepository.restoreAccount.mockResolvedValue(true);

    await expect(usersService.restore(ada.id)).resolves.toBeUndefined();
    expect(usersRepository.restoreAccount).toHaveBeenCalledExactlyOnceWith(ada.id, 'admin');
  });

  const statusWriteCases: Array<{
    method: 'disableSelf' | 'disable' | 'restoreSelf' | 'restore';
    repositoryMethod: 'disableAccount' | 'restoreAccount';
    data: Pick<UserEntity, 'status' | 'disabledBy'>;
  }> = [
    {
      method: 'disableSelf',
      repositoryMethod: 'disableAccount',
      data: {
        status: 'active',
        disabledBy: null
      }
    },
    {
      method: 'disable',
      repositoryMethod: 'disableAccount',
      data: {
        status: 'active',
        disabledBy: null
      }
    },
    {
      method: 'restoreSelf',
      repositoryMethod: 'restoreAccount',
      data: {
        status: 'disabled',
        disabledBy: 'self'
      }
    },
    {
      method: 'restore',
      repositoryMethod: 'restoreAccount',
      data: {
        status: 'disabled',
        disabledBy: 'admin'
      }
    }
  ];

  it.each(statusWriteCases)('$method reports a conflict when the status write loses a race', async ({ method, repositoryMethod, data }) => {
    usersRepository.findById.mockResolvedValue(Object.assign(new UserEntity(), ada, data));
    usersRepository[repositoryMethod].mockResolvedValue(false);

    await expect(usersService[method](ada.id)).rejects.toBeInstanceOf(ConflictException);
  });

  it.each(statusWriteCases)('$method propagates the status write rejection', async ({ method, repositoryMethod, data }) => {
    const failure = new Error('Account status update failed');
    usersRepository.findById.mockResolvedValue(Object.assign(new UserEntity(), ada, data));
    usersRepository[repositoryMethod].mockRejectedValue(failure);

    await expect(usersService[method](ada.id)).rejects.toBe(failure);
  });

  it('creates a user without caller authorization context', async () => {
    usersRepository.create.mockResolvedValue(ada);

    await expect(usersService.create({
      email: ada.email,
      name: 'Ada'
    })).resolves.toStrictEqual({
      id: ada.id,
      email: ada.email,
      emailVerified: ada.emailVerified,
      name: ada.name,
      avatarUrl: null,
      status: ada.status
    });
  });

  it('lists users without caller authorization context', async () => {
    const page: PagePaginatedResult<UserEntity> = {
      mode: 'page',
      items: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false
    };

    usersRepository.findPage.mockResolvedValue(page);

    await expect(usersService.findPage({
      page: 1,
      limit: 20
    })).resolves.toStrictEqual(page);
  });

  const avatarCases = [
    {
      scenario: 'an existing avatar',
      avatarKey: 'public/avatars/ada/avatar.webp',
      avatarUrl: 'https://cdn.example.com/public/avatars/ada/avatar.webp'
    },
    {
      scenario: 'no avatar',
      avatarKey: null,
      avatarUrl: null
    }
  ] satisfies {
    scenario: string;
    avatarKey: string | null;
    avatarUrl: string | null;
  }[];

  it.each(avatarCases)('creates a user with $scenario and resolves its avatar URL', async ({ avatarKey, avatarUrl }) => {
    usersRepository.create.mockResolvedValue(Object.assign(new UserEntity(), ada, {
      avatarKey
    }));

    storageService.buildPublicUrl.mockImplementation((key) => `https://cdn.example.com/${key}`);

    await expect(usersService.create({
      email: ada.email,
      name: 'Ada'
    })).resolves.toStrictEqual({
      id: ada.id,
      email: ada.email,
      emailVerified: ada.emailVerified,
      name: ada.name,
      status: ada.status,
      avatarUrl
    });
  });

  it.each(avatarCases)('returns a resolved user with $scenario', async ({ avatarKey, avatarUrl }) => {
    usersRepository.findById.mockResolvedValue(Object.assign(new UserEntity(), ada, {
      avatarKey
    }));

    storageService.buildPublicUrl.mockImplementation((key) => `https://cdn.example.com/${key}`);

    await expect(usersService.findById(ada.id)).resolves.toStrictEqual({
      id: ada.id,
      email: ada.email,
      emailVerified: ada.emailVerified,
      name: ada.name,
      avatarUrl,
      status: ada.status
    });
  });

  it.each(avatarCases)('updates the requested profile and returns the new name with $scenario', async ({ avatarKey, avatarUrl }) => {
    const name = 'Ada Lovelace';

    const updated = Object.assign(new UserEntity(), ada, {
      name,
      avatarKey
    });

    usersRepository.updateProfile.mockResolvedValue(updated);
    storageService.buildPublicUrl.mockImplementation((key) => `https://cdn.example.com/${key}`);

    await expect(usersService.updateProfile(ada.id, name)).resolves.toStrictEqual({
      id: ada.id,
      email: ada.email,
      emailVerified: ada.emailVerified,
      name,
      avatarUrl,
      status: ada.status
    });

    expect(usersRepository.updateProfile).toHaveBeenCalledExactlyOnceWith(ada.id, name);
  });

  it('propagates a profile update failure', async () => {
    const failure = new Error('Profile update failed');
    usersRepository.updateProfile.mockRejectedValue(failure);

    await expect(usersService.updateProfile(ada.id, 'Ada Lovelace')).rejects.toBe(failure);
  });

  it('sets an avatar using the requested account and image and returns the mapped user', async () => {
    const image = Buffer.from('avatar image');
    const avatarKey = 'public/avatars/ada/new.webp';

    const updated = Object.assign(new UserEntity(), ada, {
      avatarKey,
      passwordHash: 'stored-password-hash'
    });

    usersAvatarService.setAvatar.mockResolvedValue(updated);
    storageService.buildPublicUrl.mockImplementation((key) => `https://cdn.example.com/${key}`);

    await expect(usersService.setAvatar(ada.id, image)).resolves.toStrictEqual({
      id: ada.id,
      email: ada.email,
      emailVerified: ada.emailVerified,
      name: ada.name,
      avatarUrl: 'https://cdn.example.com/public/avatars/ada/new.webp',
      status: ada.status
    });

    expect(usersAvatarService.setAvatar).toHaveBeenCalledExactlyOnceWith(ada.id, image);
  });

  it('removes the avatar from the requested account and returns the mapped user', async () => {
    const updated = Object.assign(new UserEntity(), ada, {
      avatarKey: null,
      passwordHash: 'stored-password-hash'
    });

    usersAvatarService.removeAvatar.mockResolvedValue(updated);

    await expect(usersService.removeAvatar(ada.id)).resolves.toStrictEqual({
      id: ada.id,
      email: ada.email,
      emailVerified: ada.emailVerified,
      name: ada.name,
      avatarUrl: null,
      status: ada.status
    });

    expect(usersAvatarService.removeAvatar).toHaveBeenCalledExactlyOnceWith(ada.id);
  });

  const avatarOperationCases: Array<{
    method: 'setAvatar' | 'removeAvatar';
    run: (service: UsersService) => ReturnType<UsersService['setAvatar']>;
  }> = [
    {
      method: 'setAvatar',
      run: (service) => service.setAvatar(ada.id, Buffer.from('avatar image'))
    },
    {
      method: 'removeAvatar',
      run: (service) => service.removeAvatar(ada.id)
    }
  ];

  it.each(avatarOperationCases)('$method propagates the avatar service failure', async ({ method, run }) => {
    const failure = new Error('Avatar update failed');
    usersAvatarService[method].mockRejectedValue(failure);

    await expect(run(usersService)).rejects.toBe(failure);
  });

  it('resolves each page item and preserves pagination metadata', async () => {
    const page: PagePaginatedResult<UserEntity> = {
      mode: 'page',
      items: [
        ada,
        Object.assign(new UserEntity(), ada, {
          id: 'another-user',
          avatarKey: 'public/avatars/another-user/avatar.webp'
        })
      ],
      total: 3,
      page: 1,
      limit: 2,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false
    };

    usersRepository.findPage.mockResolvedValue(page);
    storageService.buildPublicUrl.mockImplementation((key) => `https://cdn.example.com/${key}`);

    await expect(usersService.findPage({
      page: 1,
      limit: 2
    })).resolves.toStrictEqual({
      mode: 'page',
      items: [
        {
          id: ada.id,
          email: ada.email,
          emailVerified: ada.emailVerified,
          name: ada.name,
          avatarUrl: null,
          status: ada.status
        },
        {
          id: 'another-user',
          email: ada.email,
          emailVerified: ada.emailVerified,
          name: ada.name,
          avatarUrl: 'https://cdn.example.com/public/avatars/another-user/avatar.webp',
          status: ada.status
        }
      ],
      total: 3,
      page: 1,
      limit: 2,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false
    });
  });

  it('creates a user using only application fields even when the caller supplies persistence fields', async () => {
    const input = {
      email: ada.email,
      name: 'Ada',
      emailVerified: true,
      passwordHash: 'caller-controlled-hash',
      role: 'admin'
    };

    usersRepository.create.mockResolvedValue(ada);

    await expect(usersService.create(input)).resolves.toStrictEqual({
      id: ada.id,
      email: ada.email,
      emailVerified: ada.emailVerified,
      name: ada.name,
      status: ada.status,
      avatarUrl: null
    });

    expect(usersRepository.create).toHaveBeenCalledExactlyOnceWith({
      email: ada.email,
      name: 'Ada'
    });
  });

  it('translates a creation email conflict and preserves its cause', async () => {
    const error = new EmailAlreadyInUseException();
    usersRepository.create.mockRejectedValue(error);

    const creation = usersService.create({
      email: ada.email,
      name: 'Ada'
    });

    await expect(creation).rejects.toBeInstanceOf(ConflictException);
    await expect(creation).rejects.toHaveProperty('cause', error);
  });

  it('returns 404 for a missing profile read or update', async () => {
    usersRepository.findById.mockResolvedValue(null);
    usersRepository.updateProfile.mockResolvedValue(null);

    await expect(usersService.findById(ada.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(usersService.updateProfile(ada.id, 'Ada')).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('changePassword', () => {
    it('verifies the current password and persists a hash of the new password', async () => {
      const oldHash = await passwordHasher.hash('old-password');

      usersRepository.findCredentialsById.mockResolvedValue(Object.assign(new UserEntity(), ada, {
        passwordHash: oldHash
      }));

      usersRepository.replacePasswordHash.mockImplementation(async (data) => {
        expect(data.id).toBe(ada.id);
        expect(data.currentPasswordHash).toBe(oldHash);
        await expect(passwordHasher.verify('new-password', data.passwordHash)).resolves.toBe(true);

        return true;
      });

      await expect(usersService.changePassword(ada.id, {
        currentPassword: 'old-password',
        newPassword: 'new-password'
      })).resolves.toBeUndefined();

      expect(usersRepository.replacePasswordHash).toHaveBeenCalledOnce();
    });

    it('rejects the wrong current password without updating credentials', async () => {
      usersRepository.findCredentialsById.mockResolvedValue(Object.assign(new UserEntity(), ada, {
        passwordHash: await passwordHasher.hash('old-password')
      }));

      await expect(usersService.changePassword(ada.id, {
        currentPassword: 'wrong-password',
        newPassword: 'new-password'
      })).rejects.toBeInstanceOf(BadRequestException);

      expect(usersRepository.replacePasswordHash).not.toHaveBeenCalled();
    });

    it('rejects a concurrent credential change instead of overwriting it', async () => {
      usersRepository.findCredentialsById.mockResolvedValue(Object.assign(new UserEntity(), ada, {
        passwordHash: await passwordHasher.hash('old-password')
      }));

      usersRepository.replacePasswordHash.mockResolvedValue(false);

      await expect(usersService.changePassword(ada.id, {
        currentPassword: 'old-password',
        newPassword: 'new-password'
      })).rejects.toBeInstanceOf(ConflictException);
    });

    it('reports a user that no longer exists', async () => {
      usersRepository.findCredentialsById.mockResolvedValue(null);

      await expect(usersService.changePassword(ada.id, {
        currentPassword: 'old-password',
        newPassword: 'new-password'
      })).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('changeEmail', () => {
    it('changes the address and returns the updated user', async () => {
      const updated = Object.assign(new UserEntity(), ada, {
        email: 'ada@new.example',
        emailVerified: false
      });

      usersRepository.findByEmail.mockResolvedValue(null);
      usersRepository.updateEmail.mockResolvedValue(updated);

      await expect(usersService.changeEmail(ada.id, 'ada@new.example')).resolves.toStrictEqual({
        id: ada.id,
        email: 'ada@new.example',
        emailVerified: false,
        name: ada.name,
        status: ada.status,
        avatarUrl: null
      });

      expect(usersRepository.updateEmail).toHaveBeenCalledWith(ada.id, 'ada@new.example');
    });

    it('rejects an address another user has', async () => {
      usersRepository.findByEmail.mockResolvedValue(Object.assign(new UserEntity(), ada, {
        id: randomUUID()
      }));

      await expect(usersService.changeEmail(ada.id, 'bob@example.com')).rejects.toBeInstanceOf(
        ConflictException
      );

      expect(usersRepository.updateEmail).not.toHaveBeenCalled();
    });

    it('rejects the address the user already has', async () => {
      usersRepository.findByEmail.mockResolvedValue(ada);

      await expect(usersService.changeEmail(ada.id, 'ADA@example.com')).rejects.toBeInstanceOf(
        ConflictException
      );

      expect(usersRepository.updateEmail).not.toHaveBeenCalled();
    });

    it('rejects an address taken between the check and the update', async () => {
      const taken = new EmailAlreadyInUseException();
      usersRepository.findByEmail.mockResolvedValue(null);
      usersRepository.updateEmail.mockRejectedValue(taken);

      const changeEmail = usersService.changeEmail(ada.id, 'bob@example.com');

      await expect(changeEmail).rejects.toBeInstanceOf(ConflictException);
      await expect(changeEmail).rejects.toHaveProperty('cause', taken);
    });

    it('reports a user that no longer exists', async () => {
      usersRepository.findByEmail.mockResolvedValue(null);
      usersRepository.updateEmail.mockResolvedValue(null);

      await expect(usersService.changeEmail(ada.id, 'ada@new.example')).rejects.toBeInstanceOf(
        NotFoundException
      );
    });

    it('lets other repository errors through', async () => {
      const outage = new Error('connection lost');
      usersRepository.findByEmail.mockResolvedValue(null);
      usersRepository.updateEmail.mockRejectedValue(outage);

      await expect(usersService.changeEmail(ada.id, 'ada@new.example')).rejects.toBe(outage);
    });
  });
});
