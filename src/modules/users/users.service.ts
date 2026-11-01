import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException
} from '@nestjs/common';

import {
  type ChangePasswordInput,
  type CreateUserInput,
  type ListUsersInput,
  type UserDisabledBy,
  type User
} from './users.interface.js';

import { toUser } from './users.mapper.js';
import { type User as UserEntity } from './entities/user.entity.js';
import { PasswordHasher } from '@nestjs/authentication';
import { EntityManager } from '@mikro-orm/postgresql';
import { StorageService } from '../../infrastructure/storage/storage.service.js';
import { type PagePaginatedResult } from '../../common/interfaces/pagination.interface.js';
import { EmailAlreadyInUseException } from './users.exception.js';
import { UsersAvatarService } from './users-avatar.service.js';
import { UsersRepository } from './users.repository.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly usersAvatarService: UsersAvatarService,
    private readonly passwordHasher: PasswordHasher,
    private readonly storageService: StorageService,
    private readonly em: EntityManager
  ) {}

  async create(input: CreateUserInput): Promise<User> {
    let user: UserEntity;

    try {
      user = await this.usersRepository.create({
        email: input.email,
        name: input.name
      });
    } catch (error: unknown) {
      if (error instanceof EmailAlreadyInUseException) {
        throw new ConflictException(error.message, { cause: error });
      }

      throw error;
    }

    return toUser(user, this.resolveAvatar(user.avatarKey));
  }

  async findPage(input: ListUsersInput): Promise<PagePaginatedResult<User>> {
    const page = await this.usersRepository.findPage(input);

    const items = page.items.map((user) => toUser(user, this.resolveAvatar(user.avatarKey)));

    return {
      mode: page.mode,
      items,
      total: page.total,
      page: page.page,
      limit: page.limit,
      totalPages: page.totalPages,
      hasNextPage: page.hasNextPage,
      hasPreviousPage: page.hasPreviousPage
    };
  }

  async findById(id: string): Promise<User> {
    const user = await this.usersRepository.findById(id);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return toUser(user, this.resolveAvatar(user.avatarKey));
  }

  async updateProfile(id: string, name?: string): Promise<User> {
    const user = await this.usersRepository.updateProfile(id, name);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return toUser(user, this.resolveAvatar(user.avatarKey));
  }

  async changePassword(id: string, input: ChangePasswordInput): Promise<void> {
    const credentials = await this.usersRepository.findCredentialsById(id);

    if (!credentials) {
      throw new NotFoundException('User not found');
    }

    const currentPasswordHash = credentials.passwordHash;
    const matches = await this.passwordHasher.verify(input.currentPassword, currentPasswordHash);

    if (!matches || currentPasswordHash === null) {
      throw new BadRequestException('Current password is incorrect');
    }

    const passwordHash = await this.passwordHasher.hash(input.newPassword);

    const replaced = await this.usersRepository.replacePasswordHash({
      id,
      currentPasswordHash,
      passwordHash
    });

    if (!replaced) {
      throw new ConflictException('Credentials changed; retry with the current password');
    }
  }

  async changeEmail(userId: string, email: string): Promise<User> {
    if (await this.usersRepository.findByEmail(email)) {
      throw new ConflictException('Email address is already in use');
    }

    let user: UserEntity | null;

    try {
      user = await this.usersRepository.updateEmail(userId, email);
    } catch (error: unknown) {
      if (error instanceof EmailAlreadyInUseException) {
        throw new ConflictException(error.message, { cause: error });
      }

      throw error;
    }

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return toUser(user, this.resolveAvatar(user.avatarKey));
  }

  async setAvatar(userId: string, image: Buffer): Promise<User> {
    const user = await this.usersAvatarService.setAvatar(userId, image);

    return toUser(user, this.resolveAvatar(user.avatarKey));
  }

  async removeAvatar(userId: string): Promise<User> {
    const user = await this.usersAvatarService.removeAvatar(userId);

    return toUser(user, this.resolveAvatar(user.avatarKey));
  }

  async disableSelf(id: string): Promise<void> {
    return this.disableAccount(id, 'self');
  }

  async restoreSelf(id: string): Promise<void> {
    return this.restoreAccount(id, 'self');
  }

  async disable(id: string): Promise<void> {
    return this.disableAccount(id, 'admin');
  }

  async restore(id: string): Promise<void> {
    return this.restoreAccount(id, 'admin');
  }

  private async disableAccount(id: string, disabledBy: UserDisabledBy): Promise<void> {
    await this.em.transactional(async () => {
      await this.usersRepository.lockAccountStatusChanges();
      const user = await this.usersRepository.findById(id);

      if (user === null) {
        throw new NotFoundException('User not found');
      }

      if (disabledBy === 'self' && user.disabledBy === 'admin') {
        throw new ConflictException('Administrator supervision is required to change this account status');
      }

      if (user.status === 'disabled' && user.disabledBy === disabledBy) {
        return;
      }

      if (
        user.status === 'active'
        && user.role === 'admin'
        && await this.usersRepository.countActiveAdministrators() <= 1
      ) {
        throw new ConflictException('The last active administrator cannot be disabled');
      }

      if (!await this.usersRepository.disableAccount(id, disabledBy)) {
        throw new ConflictException('Account status changed; retry the request');
      }
    });
  }

  private async restoreAccount(id: string, disabledBy: UserDisabledBy): Promise<void> {
    await this.em.transactional(async () => {
      await this.usersRepository.lockAccountStatusChanges();
      const user = await this.usersRepository.findById(id);

      if (user === null) {
        throw new NotFoundException('User not found');
      }

      if (user.status === 'active') {
        return;
      }

      if (disabledBy === 'self' && user.disabledBy !== 'self') {
        throw new ConflictException('Administrator supervision is required to restore this account');
      }

      if (!await this.usersRepository.restoreAccount(id, disabledBy)) {
        throw new ConflictException('Account status changed; retry the request');
      }
    });
  }

  private resolveAvatar(avatarKey: string | null): string | null {
    return avatarKey === null
      ? null
      : this.storageService.buildPublicUrl(avatarKey);
  }
}
