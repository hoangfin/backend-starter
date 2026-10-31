import { Policy } from '@nestjs/authorization';
import { type AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { UsersRepository } from './users.repository.js';

@Policy()
export class UsersPolicy {
  constructor(private readonly usersRepository: UsersRepository) {}

  async create(user: AuthenticatedUser | null): Promise<boolean> {
    if (user === null) {
      return false;
    }

    return this.usersRepository.isAdministrator(user.id);
  }

  async list(user: AuthenticatedUser | null): Promise<boolean> {
    if (user === null) {
      return false;
    }

    return this.usersRepository.isAdministrator(user.id);
  }

  async updateSelf(user: AuthenticatedUser | null): Promise<boolean> {
    return user !== null && await this.usersRepository.isActive(user.id);
  }

  async manageOwnStatus(user: AuthenticatedUser | null): Promise<boolean> {
    if (user === null) {
      return false;
    }

    const account = await this.usersRepository.findById(user.id);

    return account !== null
      && (
        account.status === 'active'
        || account.disabledBy === 'self'
      );
  }

  async disable(user: AuthenticatedUser | null, targetId: string): Promise<boolean> {
    return user !== null
      && normalizeUserId(user.id) !== normalizeUserId(targetId)
      && await this.usersRepository.isAdministrator(user.id);
  }

  async restore(user: AuthenticatedUser | null, targetId: string): Promise<boolean> {
    return user !== null
      && normalizeUserId(user.id) !== normalizeUserId(targetId)
      && await this.usersRepository.isAdministrator(user.id);
  }
}

function normalizeUserId(id: string): string {
  return id
    .replace(/[{}-]/g, '')
    .toLowerCase();
}
