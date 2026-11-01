import {
  BadRequestException,
  Logger,
  NotFoundException
} from '@nestjs/common';

import {
  Test,
  type TestingModule
} from '@nestjs/testing';

import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { vi } from 'vitest';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import { User as UserEntity } from './entities/user.entity.js';
import { UsersRepository } from './users.repository.js';
import { UsersAvatarService } from './users-avatar.service.js';

describe('UsersAvatarService', () => {
  let moduleRef: TestingModule;
  let usersAvatarService: UsersAvatarService;

  const usersRepository = {
    replaceAvatarKey: vi.fn<UsersRepository['replaceAvatarKey']>()
  };

  const storageService = {
    putObject: vi.fn<StorageService['putObject']>(),
    deleteObject: vi.fn<StorageService['deleteObject']>()
  };

  const ada = Object.assign(new UserEntity(), {
    id: randomUUID(),
    email: 'ada@example.com',
    emailVerified: true,
    name: 'Ada',
    avatarKey: null,
    status: 'active'
  });

  beforeEach(async () => {
    vi.resetAllMocks();

    moduleRef = await Test
      .createTestingModule({
        providers: [
          UsersAvatarService,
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

    usersAvatarService = moduleRef.get(UsersAvatarService);
  });

  afterEach(async () => {
    await moduleRef.close();
  });

  describe('setAvatar', () => {
    const createPng = (): Promise<Buffer> =>
      sharp({
        create: {
          width: 64,
          height: 64,
          channels: 3,
          background: '#000'
        }
      })
        .png()
        .toBuffer();

    it('stores the image under a new key and deletes the previous one', async () => {
      const previousAvatarKey = `avatars/${ada.id}/previous.webp`;

      usersRepository.replaceAvatarKey.mockImplementation((_id, avatarKey) =>
        Promise.resolve({
          user: Object.assign(new UserEntity(), ada, {
            avatarKey
          }),
          previousAvatarKey
        })
      );

      const user = await usersAvatarService.setAvatar(ada.id, await createPng());

      expect(user.avatarKey).toMatch(new RegExp(`^public/avatars/${ada.id}/[0-9a-f-]{36}\\.webp$`));

      expect(storageService.putObject).toHaveBeenCalledWith(
        expect.objectContaining({
          key: user.avatarKey,
          contentType: 'image/webp'
        })
      );

      expect(usersRepository.replaceAvatarKey).toHaveBeenCalledExactlyOnceWith(ada.id, user.avatarKey);
      expect(storageService.deleteObject).toHaveBeenCalledWith(previousAvatarKey);
    });

    it('waits for the upload before replacing the key and deleting the previous image', async () => {
      const previousAvatarKey = `avatars/${ada.id}/previous.webp`;
      let finishUpload = () => {};

      const stored = new Promise<void>((resolve) => {
        finishUpload = resolve;
      });

      storageService.putObject.mockReturnValue(stored);

      usersRepository.replaceAvatarKey.mockImplementation((_id, avatarKey) =>
        Promise.resolve({
          user: Object.assign(new UserEntity(), ada, {
            avatarKey
          }),
          previousAvatarKey
        })
      );

      const uploadResult = Promise.allSettled([
        usersAvatarService.setAvatar(ada.id, await createPng())
      ]);

      try {
        await vi.waitFor(() => {
          expect(storageService.putObject).toHaveBeenCalledOnce();
        });

        expect(usersRepository.replaceAvatarKey).not.toHaveBeenCalled();
        expect(storageService.deleteObject).not.toHaveBeenCalled();
      } finally {
        finishUpload();
        await uploadResult;
      }

      const [{ key }] = storageService.putObject.mock.calls[0];

      await expect(uploadResult).resolves.toEqual([
        {
          status: 'fulfilled',
          value: expect.objectContaining({
            id: ada.id,
            avatarKey: key
          })
        }
      ]);

      expect(usersRepository.replaceAvatarKey).toHaveBeenCalledExactlyOnceWith(ada.id, key);
      expect(storageService.deleteObject).toHaveBeenCalledExactlyOnceWith(previousAvatarKey);
    });

    it('propagates an upload failure without replacing the key or deleting an image', async () => {
      const outage = new Error('storage down');
      storageService.putObject.mockRejectedValue(outage);

      const upload = usersAvatarService.setAvatar(ada.id, await createPng());

      await expect(upload).rejects.toBe(outage);

      expect(storageService.putObject).toHaveBeenCalledOnce();
      expect(usersRepository.replaceAvatarKey).not.toHaveBeenCalled();
      expect(storageService.deleteObject).not.toHaveBeenCalled();
    });

    it('rejects a file that is not an image without storing anything', async () => {
      const upload = usersAvatarService.setAvatar(ada.id, Buffer.from('not an image'));

      await expect(upload).rejects.toBeInstanceOf(BadRequestException);

      expect(storageService.putObject).not.toHaveBeenCalled();
      expect(usersRepository.replaceAvatarKey).not.toHaveBeenCalled();
    });

    it('deletes the stored image when the user no longer exists', async () => {
      usersRepository.replaceAvatarKey.mockResolvedValue(null);

      const upload = usersAvatarService.setAvatar(ada.id, await createPng());

      await expect(upload).rejects.toBeInstanceOf(NotFoundException);

      const [{ key }] = storageService.putObject.mock.calls[0];
      expect(storageService.deleteObject).toHaveBeenCalledWith(key);
    });

    it('deletes the stored image and rethrows when saving the key fails', async () => {
      const outage = new Error('connection lost');
      usersRepository.replaceAvatarKey.mockRejectedValue(outage);

      const upload = usersAvatarService.setAvatar(ada.id, await createPng());

      await expect(upload).rejects.toBe(outage);

      const [{ key }] = storageService.putObject.mock.calls[0];
      expect(storageService.deleteObject).toHaveBeenCalledWith(key);
    });

    it('logs instead of failing when the previous image cannot be deleted', async () => {
      const warn = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => {});

      try {
        usersRepository.replaceAvatarKey.mockImplementation((_id, avatarKey) =>
          Promise.resolve({
            user: Object.assign(new UserEntity(), ada, {
              avatarKey
            }),
            previousAvatarKey: `avatars/${ada.id}/previous.webp`
          })
        );

        storageService.deleteObject.mockRejectedValue(new Error('storage down'));

        const upload = usersAvatarService.setAvatar(ada.id, await createPng());

        await expect(upload).resolves.toMatchObject({ id: ada.id });

        expect(warn).toHaveBeenCalledOnce();
      } finally {
        warn.mockRestore();
      }
    });
  });

  describe('removeAvatar', () => {
    it('clears the key and deletes the stored image', async () => {
      const previousAvatarKey = `avatars/${ada.id}/previous.webp`;

      usersRepository.replaceAvatarKey.mockResolvedValue({
        user: ada,
        previousAvatarKey
      });

      await expect(usersAvatarService.removeAvatar(ada.id)).resolves.toBe(ada);

      expect(usersRepository.replaceAvatarKey).toHaveBeenCalledWith(ada.id, null);

      expect(storageService.deleteObject).toHaveBeenCalledWith(previousAvatarKey);
    });

    it('deletes nothing when the user had no avatar', async () => {
      usersRepository.replaceAvatarKey.mockResolvedValue({
        user: ada,
        previousAvatarKey: null
      });

      await usersAvatarService.removeAvatar(ada.id);

      expect(storageService.deleteObject).not.toHaveBeenCalled();
    });

    it('reports a user that no longer exists', async () => {
      usersRepository.replaceAvatarKey.mockResolvedValue(null);

      await expect(usersAvatarService.removeAvatar(ada.id)).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
