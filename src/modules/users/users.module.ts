import { MikroOrmModule } from '@mikro-orm/nestjs';
import { Module } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { StorageModule } from '../storage/storage.module.js';
import { UserIdentity } from './entities/user-identity.entity.js';
import { User } from './entities/user.entity.js';
import { UsersAvatarService } from './users-avatar.service.js';
import { UsersController } from './users.controller.js';
import { UsersPolicy } from './users.policy.js';
import { UsersRepository } from './users.repository.js';
import { UsersService } from './users.service.js';
import { UsersAdminController } from './users-admin.controller.js';

@Module({
  imports: [
    MikroOrmModule.forFeature([User, UserIdentity]),
    StorageModule
  ],
  controllers: [UsersController, UsersAdminController],
  providers: [
    PasswordHasher,
    UsersRepository,
    UsersAvatarService,
    UsersService,
    UsersPolicy
  ],
  exports: [UsersService]
})
export class UsersModule {}
