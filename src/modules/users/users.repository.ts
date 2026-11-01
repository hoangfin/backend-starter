import {
  type FilterQuery,
  type Loaded,
  LockMode,
  type RequiredEntityData,
  UniqueConstraintViolationException
} from '@mikro-orm/core';

import {
  type PagePaginationOptions,
  type PagePaginatedResult
} from '../../common/interfaces/pagination.interface.js';

import {
  type UserDisabledBy,
  type UserStatus
} from './users.interface.js';

import { InjectRepository } from '@mikro-orm/nestjs';
import { EntityRepository } from '@mikro-orm/postgresql';
import { Injectable } from '@nestjs/common';
import { UserIdentity } from './entities/user-identity.entity.js';
import { User as UserEntity } from './entities/user.entity.js';
import { EmailAlreadyInUseException } from './users.exception.js';

interface FindUsersPageOptions extends PagePaginationOptions {
  search?: string;
  status?: UserStatus;
}

interface ReplacePasswordHashData {
  id: string;
  currentPasswordHash: string;
  passwordHash: string;
}

interface LinkIdentityData {
  id: string;
  provider: string;
  subject: string;
}

interface AvatarKeyReplacement {
  user: UserEntity;
  previousAvatarKey: string | null;
}

@Injectable()
export class UsersRepository {
  constructor(
    @InjectRepository(UserEntity)
    private readonly userEntityRepository: EntityRepository<UserEntity>,

    @InjectRepository(UserIdentity)
    private readonly userIdentityRepository: EntityRepository<UserIdentity>
  ) {}

  async create(data: RequiredEntityData<UserEntity>): Promise<UserEntity> {
    const email = typeof data.email === 'string'
      ? normalizeEmail(data.email)
      : data.email;

    const user = this.userEntityRepository.create(
      {
        ...data,
        email
      },
      { persist: false }
    );

    try {
      await this.userEntityRepository.insert(user);
    } catch (error: unknown) {
      translateEmailAlreadyInUseError(error);
    }

    return user;
  }

  async findById(id: string): Promise<UserEntity | null> {
    const user = await this.userEntityRepository.findOne(
      { id },
      { disableIdentityMap: true }
    );

    return user;
  }

  async findPage(options: FindUsersPageOptions): Promise<PagePaginatedResult<UserEntity>> {
    const { page, limit, search, status } = options;
    const filter: FilterQuery<UserEntity> = {};

    const searchTerm = search
      ?.trim()
      .normalize('NFC');

    if (typeof status !== 'undefined' && status !== null) {
      filter.status = status;
    }

    if (searchTerm) {
      const pattern = `%${searchTerm.replace(/[\\%_]/g, '\\$&')}%`;

      filter.$or = [
        { email: { $ilike: pattern } },
        { name: { $ilike: pattern } }
      ];
    }

    const [users, total] = await this.userEntityRepository.findAndCount(filter, {
      limit,
      offset: (page - 1) * limit,
      orderBy: {
        createdAt: 'DESC',
        id: 'ASC'
      },
      disableIdentityMap: true
    });

    const totalPages = Math.ceil(total / limit);

    return {
      mode: 'page',
      items: users,
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1
    };
  }

  async isAdministrator(id: string): Promise<boolean> {
    const count = await this.userEntityRepository.count({
      id,
      role: 'admin',
      status: 'active'
    });

    return count > 0;
  }

  async isActive(id: string): Promise<boolean> {
    const count = await this.userEntityRepository.count({
      id,
      status: 'active'
    });

    return count > 0;
  }

  async lockAccountStatusChanges(): Promise<void> {
    // Serialize status transitions so two administrators cannot disable the last two accounts together.
    await this.userEntityRepository
      .getEntityManager()
      .execute('select pg_advisory_xact_lock(614839201)');
  }

  async countActiveAdministrators(): Promise<number> {
    return this.userEntityRepository.count({
      role: 'admin',
      status: 'active'
    });
  }

  async disableAccount(id: string, disabledBy: UserDisabledBy): Promise<boolean> {
    const filter: FilterQuery<UserEntity> = { id };

    if (disabledBy === 'self') {
      filter.status = 'active';
    }

    const disabledAt = new Date();

    const rowsAffected = await this.userEntityRepository.nativeUpdate(filter, {
      status: 'disabled',
      disabledBy,
      disabledAt,
      updatedAt: disabledAt
    });

    return rowsAffected > 0;
  }

  async restoreAccount(id: string, disabledBy: UserDisabledBy): Promise<boolean> {
    const filter: FilterQuery<UserEntity> = {
      id,
      status: 'disabled'
    };

    if (disabledBy === 'self') {
      filter.disabledBy = 'self';
    }

    const rowsAffected = await this.userEntityRepository.nativeUpdate(filter, {
      status: 'active',
      disabledBy: null,
      disabledAt: null,
      updatedAt: new Date()
    });

    return rowsAffected > 0;
  }

  async updateProfile(id: string, name?: string): Promise<UserEntity | null> {
    if (typeof name !== 'undefined' && name !== null) {
      const updated = await this.userEntityRepository.nativeUpdate(
        { id },
        {
          name,
          updatedAt: new Date()
        }
      );

      if (updated === 0) {
        return null;
      }
    }

    return this.findById(id);
  }

  async findCredentialsById(id: string): Promise<Loaded<UserEntity, 'passwordHash'> | null> {
    return this.userEntityRepository.findOne(
      { id },
      {
        populate: ['passwordHash'],
        disableIdentityMap: true
      }
    );
  }

  async replacePasswordHash(data: ReplacePasswordHashData): Promise<boolean> {
    const updated = await this.userEntityRepository.nativeUpdate(
      {
        id: data.id,
        passwordHash: data.currentPasswordHash
      },
      {
        passwordHash: data.passwordHash,
        updatedAt: new Date()
      }
    );

    return updated > 0;
  }

  async findByEmail(email: string): Promise<UserEntity | null> {
    const user = await this.userEntityRepository.findOne(
      { email: normalizeEmail(email) },
      { disableIdentityMap: true }
    );

    return user;
  }

  async findCredentials(email: string): Promise<Loaded<UserEntity, 'passwordHash'> | null> {
    return this.userEntityRepository.findOne(
      { email: normalizeEmail(email) },
      {
        populate: ['passwordHash'],
        disableIdentityMap: true
      }
    );
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.userEntityRepository.nativeUpdate(
      { id },
      {
        passwordHash,
        updatedAt: new Date()
      }
    );
  }

  async updateEmail(id: string, email: string): Promise<UserEntity | null> {
    let updated: number;

    try {
      updated = await this.userEntityRepository.nativeUpdate(
        { id },
        {
          email: normalizeEmail(email),
          emailVerified: false,
          updatedAt: new Date()
        }
      );
    } catch (error: unknown) {
      translateEmailAlreadyInUseError(error);
    }

    return updated > 0
      ? this.findById(id)
      : null;
  }

  async markEmailVerified(id: string, email: string): Promise<boolean> {
    const updated = await this.userEntityRepository.nativeUpdate(
      {
        id,
        email: normalizeEmail(email)
      },
      {
        emailVerified: true,
        updatedAt: new Date()
      }
    );

    return updated > 0;
  }

  async replaceAvatarKey(id: string, avatarKey: string | null): Promise<AvatarKeyReplacement | null> {
    return this.userEntityRepository
      .getEntityManager()
      .transactional(async (em) => {
        // Persist inherited changes before the refresh overwrites managed values.
        await em.flush();

        const user = await em.findOne(
          UserEntity,
          { id },
          {
            lockMode: LockMode.PESSIMISTIC_WRITE,
            refresh: true
          }
        );

        if (!user) {
          return null;
        }

        const previousAvatarKey = user.avatarKey;
        user.avatarKey = avatarKey;

        return {
          user,
          previousAvatarKey
        };
      });
  }

  async findByIdentity(provider: string, subject: string): Promise<UserEntity | null> {
    const identity = await this.userIdentityRepository.findOne(
      {
        provider,
        subject
      },
      {
        populate: ['user'],
        disableIdentityMap: true
      }
    );

    return identity
      ? identity.user
      : null;
  }

  async linkIdentity(data: LinkIdentityData): Promise<UserEntity | null> {
    const { id, provider, subject } = data;

    // A savepoint keeps an outer transaction usable after a uniqueness violation.
    return this.userIdentityRepository
      .getEntityManager()
      .transactional(async (em) => {
        const [lockedUser] = await em.execute<{ id: string }[]>(
          'select id from "user" where id = ? for no key update',
          [id]
        );

        if (!lockedUser) {
          return null;
        }

        const identity = em.create(
          UserIdentity,
          {
            user: lockedUser.id,
            provider,
            subject
          },
          { persist: false }
        );

        const insert = em
          .createQueryBuilder(UserIdentity)
          .insert(identity)
          .onConflict(['provider', 'subject'])
          .ignore();

        await em.execute(insert.getNativeQuery(), [], 'run');
        await em.flush();

        const linkedIdentity = await em.findOne(
          UserIdentity,
          {
            provider,
            subject,
            user: lockedUser.id
          },
          {
            populate: ['user'],
            disableIdentityMap: true
          }
        );

        return linkedIdentity?.user ?? null;
      });
  }
}

function normalizeEmail(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .normalize('NFC');
}

function translateEmailAlreadyInUseError(error: unknown): never {
  if (
    error instanceof UniqueConstraintViolationException
    && 'constraint' in error
    && error.constraint === 'user_email_unique'
  ) {
    throw new EmailAlreadyInUseException({ cause: error });
  }

  throw error;
}
