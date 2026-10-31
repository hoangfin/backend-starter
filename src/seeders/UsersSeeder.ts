import { type RequiredEntityData } from '@mikro-orm/core';
import { type EntityManager } from '@mikro-orm/postgresql';
import { Seeder } from '@mikro-orm/seeder';
import { PasswordHasher } from '@nestjs/authentication';
import { User } from '../modules/users/entities/user.entity.js';

export class UsersSeeder extends Seeder {
  override async run(em: EntityManager): Promise<void> {
    const additionalUsers = Array.from({ length: 27 }, (_, index) => {
      const userNumber = index + 4;
      const userLabel = String(userNumber).padStart(2, '0');

      return {
        email: `user${userLabel}@example.com`,
        name: `Sample User ${userLabel}`,
        emailVerified: userNumber % 3 !== 0,
        status: userNumber % 5 === 0
          ? 'disabled'
          : 'active',
        disabledBy: userNumber % 5 === 0
          ? 'admin'
          : null
      } satisfies RequiredEntityData<User>;
    });

    const users = [
      {
        email: 'alice@example.com',
        name: 'Alice Morgan',
        emailVerified: true,
        status: 'active'
      },
      {
        email: 'bob@example.com',
        name: 'Bob Chen',
        emailVerified: false,
        status: 'active'
      },
      {
        email: 'charlie@example.com',
        name: 'Charlie Taylor',
        emailVerified: true,
        status: 'disabled',
        disabledBy: 'admin'
      },
      ...additionalUsers
    ] satisfies RequiredEntityData<User>[];

    const passwordHasher = new PasswordHasher();

    const recordPromises = users.map(async (user) => {
      const passwordHash = await passwordHasher.hash('DevOnlyPassword123!');

      return em.create(
        User,
        {
          ...user,
          passwordHash,
          disabledAt: user.status === 'disabled'
            ? new Date()
            : null
        },
        { persist: false }
      );
    });

    const records = await Promise.all(recordPromises);

    await em.upsertMany(User, records, {
      onConflictFields: ['email'],
      onConflictAction: 'ignore'
    });
  }
}
