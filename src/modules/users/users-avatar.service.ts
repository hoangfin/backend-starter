import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException
} from '@nestjs/common';

import {
  AVATAR_MAX_INPUT_PIXELS,
  AVATAR_SIZE,
  avatarInputFormats
} from './users.constants.js';

import { type User as UserEntity } from './entities/user.entity.js';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import { UsersRepository } from './users.repository.js';

@Injectable()
export class UsersAvatarService {
  private readonly logger = new Logger(UsersAvatarService.name);

  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly storageService: StorageService
  ) {}

  async setAvatar(userId: string, image: Buffer): Promise<UserEntity> {
    const avatar = await encodeAvatar(image, AVATAR_MAX_INPUT_PIXELS);
    const key = `public/avatars/${userId}/${randomUUID()}.webp`;

    // Every upload gets a new key, so its URL can be cached forever.
    await this.storageService.putObject({
      key,
      body: avatar,
      contentType: 'image/webp',
      cacheControl: 'public, max-age=31536000, immutable'
    });

    let replaced: Awaited<ReturnType<UsersRepository['replaceAvatarKey']>>;

    try {
      replaced = await this.usersRepository.replaceAvatarKey(userId, key);
    } catch (error: unknown) {
      await this.deleteStoredAvatar(key);
      throw error;
    }

    if (!replaced) {
      await this.deleteStoredAvatar(key);
      throw new NotFoundException('User not found');
    }

    await this.deleteStoredAvatar(replaced.previousAvatarKey);

    return replaced.user;
  }

  async removeAvatar(userId: string): Promise<UserEntity> {
    const replaced = await this.usersRepository.replaceAvatarKey(userId, null);

    if (!replaced) {
      throw new NotFoundException('User not found');
    }

    await this.deleteStoredAvatar(replaced.previousAvatarKey);

    return replaced.user;
  }

  // The avatar has already changed, so a failed cleanup must not fail the request.
  private async deleteStoredAvatar(key: string | null): Promise<void> {
    if (!key) {
      return;
    }

    try {
      await this.storageService.deleteObject(key);
    } catch (error) {
      this.logger.warn(`Failed to delete avatar ${key}`, error);
    }
  }
}

async function encodeAvatar(image: Buffer, limitInputPixels?: number | boolean): Promise<Buffer> {
  try {
    const pipeline = sharp(image, {
      limitInputPixels,
      failOn: 'error'
    });

    const { format } = await pipeline.metadata();

    if (!avatarInputFormats.has(format)) {
      throw new Error(`Unsupported image format: ${format}`);
    }

    // Re-encoding drops EXIF data, such as the GPS position of phone photos.
    return await pipeline
      .autoOrient()
      .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover' })
      .webp({ quality: 80 })
      .toBuffer();
  } catch (error) {
    throw new BadRequestException('The file is not a valid avatar image', {
      cause: error
    });
  }
}
