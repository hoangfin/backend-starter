import { type User } from './users.interface.js';
import { type PagePaginatedResult } from '../../common/interfaces/pagination.interface.js';
import { type UserResponseDto } from './dto/user-response.dto.js';
import { type ListUsersResponseDto } from './dto/list-users-response.dto.js';
import { type User as UserEntity } from './entities/user.entity.js';

export function toUser(entity: UserEntity, avatarUrl: string | null): User {
  return {
    id: entity.id,
    email: entity.email,
    emailVerified: entity.emailVerified,
    name: entity.name,
    avatarUrl,
    status: entity.status
  };
}

export function toUserResponse(user: User): UserResponseDto {
  return {
    id: user.id,
    email: user.email,
    emailVerified: user.emailVerified,
    name: user.name,
    avatarUrl: user.avatarUrl,
    status: user.status
  };
}

export function toUserPageResponse(page: PagePaginatedResult<User>): ListUsersResponseDto {
  return {
    mode: page.mode,
    items: page.items.map(toUserResponse),
    total: page.total,
    page: page.page,
    limit: page.limit,
    totalPages: page.totalPages,
    hasNextPage: page.hasNextPage,
    hasPreviousPage: page.hasPreviousPage
  };
}
