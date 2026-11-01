import { Readable } from 'node:stream';

import {
  Test,
  type TestingModule
} from '@nestjs/testing';

import {
  DocumentBuilder,
  SwaggerModule
} from '@nestjs/swagger';

import { vi } from 'vitest';
import { type User } from './users.interface.js';
import { UsersController } from './users.controller.js';
import { UsersAdminController } from './users-admin.controller.js';
import { UsersService } from './users.service.js';

function createFile(): Express.Multer.File {
  const buffer = Buffer.from('avatar');

  return {
    fieldname: 'file',
    originalname: 'avatar.png',
    encoding: '7bit',
    mimetype: 'image/png',
    size: buffer.length,
    buffer,
    stream: Readable.from(buffer),
    destination: '',
    filename: '',
    path: ''
  };
}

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

describe('UsersController', () => {
  let moduleRef: TestingModule;
  let usersController: UsersController;

  const usersService = {
    findById: vi.fn<UsersService['findById']>(),
    updateProfile: vi.fn<UsersService['updateProfile']>(),
    changeEmail: vi.fn<UsersService['changeEmail']>(),
    changePassword: vi.fn<UsersService['changePassword']>(),
    setAvatar: vi.fn<UsersService['setAvatar']>(),
    removeAvatar: vi.fn<UsersService['removeAvatar']>(),
    disableSelf: vi.fn<UsersService['disableSelf']>(),
    restoreSelf: vi.fn<UsersService['restoreSelf']>()
  };

  const user = createUser();

  const serviceUser = {
    ...user,
    avatarKey: 'public/avatars/ada/avatar.webp',
    passwordHash: 'private-password-hash',
    role: 'admin'
  };

  beforeEach(async () => {
    vi.resetAllMocks();

    moduleRef = await Test
      .createTestingModule({
        controllers: [UsersController, UsersAdminController],
        providers: [
          {
            provide: UsersService,
            useValue: usersService
          }
        ]
      })
      .compile();

    usersController = moduleRef.get(UsersController);
  });

  afterEach(async () => {
    await moduleRef.close();
  });

  it('separates administrator operations from self-service in the API contract', async () => {
    const app = moduleRef.createNestApplication();

    try {
      const config = new DocumentBuilder()
        .setTitle('Users API')
        .setVersion('1.0')
        .build();

      const document = SwaggerModule.createDocument(app, config);

      expect(document.paths['/admin/users']?.get).toBeDefined();
      expect(document.paths['/admin/users']?.post).toBeDefined();
      expect(document.paths['/admin/users/{id}/disable']?.post).toBeDefined();
      expect(document.paths['/admin/users/{id}/restore']?.post).toBeDefined();
      expect(document.paths['/users/me']?.get).toBeDefined();
      expect(document.paths['/users/me/disable']?.post).toBeDefined();
      expect(document.paths['/users/me/restore']?.post).toBeDefined();
      expect(document.paths['/users']).toBeUndefined();
      expect(document.paths['/users/{id}/disable']).toBeUndefined();
      expect(document.paths['/users/{id}/restore']).toBeUndefined();
      expect(document.components?.schemas?.UserResponseDto).not.toHaveProperty('properties.disabledBy');
      expect(document.components?.schemas?.UserResponseDto).not.toHaveProperty('properties.disabledAt');
    } finally {
      await app.close();
    }
  });

  const selfStatusMethods = ['disableSelf', 'restoreSelf'] as const;

  it.each(selfStatusMethods)('%s targets the authenticated account', async (method) => {
    usersService[method].mockImplementation(async () => {});

    await expect(usersController[method]({ id: user.id })).resolves.toBeUndefined();
    expect(usersService[method]).toHaveBeenCalledExactlyOnceWith(user.id);
  });

  it('reads the authenticated profile and maps only response fields', async () => {
    usersService.findById.mockResolvedValue(serviceUser);

    await expect(usersController.findMe({ id: user.id })).resolves.toStrictEqual(user);
    expect(usersService.findById).toHaveBeenCalledExactlyOnceWith(user.id);
  });

  it('updates the authenticated profile with the supplied name and maps the result', async () => {
    const input = { name: 'Ada Lovelace' };

    usersService.updateProfile.mockResolvedValue({
      ...serviceUser,
      name: input.name
    });

    await expect(usersController.updateMe({ id: user.id }, input)).resolves.toStrictEqual(
      createUser({ name: input.name })
    );

    expect(usersService.updateProfile).toHaveBeenCalledExactlyOnceWith(user.id, input.name);
  });

  it('changes the authenticated email using the supplied address and maps the result', async () => {
    const input = { email: 'ada@new.example' };

    usersService.changeEmail.mockResolvedValue({
      ...serviceUser,
      email: input.email,
      emailVerified: false
    });

    await expect(usersController.changeEmail({ id: user.id }, input)).resolves.toStrictEqual(
      createUser({
        email: input.email,
        emailVerified: false
      })
    );

    expect(usersService.changeEmail).toHaveBeenCalledExactlyOnceWith(user.id, input.email);
  });

  it('changes the authenticated password using both supplied passwords', async () => {
    const input = {
      currentPassword: 'old-password',
      newPassword: 'new-password'
    };

    usersService.changePassword.mockImplementation(async () => {});

    await expect(usersController.changePassword({ id: user.id }, input)).resolves.toBeUndefined();
    expect(usersService.changePassword).toHaveBeenCalledExactlyOnceWith(user.id, input);
  });

  it('returns the resolved avatar URL after an upload without exposing the storage key', async () => {
    const file = createFile();
    usersService.setAvatar.mockResolvedValue(serviceUser);

    const response = await usersController.setAvatar({ id: user.id }, file);

    expect(response).toStrictEqual(user);
    expect(usersService.setAvatar).toHaveBeenCalledExactlyOnceWith(user.id, file.buffer);
  });

  it('returns a null avatar URL after removal', async () => {
    usersService.removeAvatar.mockResolvedValue({
      ...serviceUser,
      avatarUrl: null
    });

    const response = await usersController.removeAvatar({ id: user.id });

    expect(response).toStrictEqual(createUser({ avatarUrl: null }));
    expect(usersService.removeAvatar).toHaveBeenCalledExactlyOnceWith(user.id);
  });

  const serviceFailureCases: Array<{
    scenario: string;
    method: keyof typeof usersService;
    run: (controller: UsersController) => Promise<unknown>;
  }> = [
    {
      scenario: 'profile read',
      method: 'findById',
      run: (controller) => controller.findMe({ id: user.id })
    },
    {
      scenario: 'profile update',
      method: 'updateProfile',
      run: (controller) => controller.updateMe({ id: user.id }, { name: 'Ada Lovelace' })
    },
    {
      scenario: 'email change',
      method: 'changeEmail',
      run: (controller) => controller.changeEmail({ id: user.id }, { email: 'ada@new.example' })
    },
    {
      scenario: 'password change',
      method: 'changePassword',
      run: (controller) => controller.changePassword({ id: user.id }, {
        currentPassword: 'old-password',
        newPassword: 'new-password'
      })
    },
    {
      scenario: 'avatar upload',
      method: 'setAvatar',
      run: (controller) => controller.setAvatar({ id: user.id }, createFile())
    },
    {
      scenario: 'avatar removal',
      method: 'removeAvatar',
      run: (controller) => controller.removeAvatar({ id: user.id })
    },
    {
      scenario: 'self-deactivation',
      method: 'disableSelf',
      run: (controller) => controller.disableSelf({ id: user.id })
    },
    {
      scenario: 'self-restoration',
      method: 'restoreSelf',
      run: (controller) => controller.restoreSelf({ id: user.id })
    }
  ];

  it.each(serviceFailureCases)('propagates the service rejection for $scenario', async ({ method, run }) => {
    const failure = new Error('User operation failed');
    usersService[method].mockRejectedValue(failure);

    await expect(run(usersController)).rejects.toBe(failure);
  });
});
