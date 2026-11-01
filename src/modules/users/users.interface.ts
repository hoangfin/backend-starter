import {
  type userDisabledByValues,
  type userRoles,
  type userStatuses
} from './users.constants.js';

import { type PagePaginationOptions } from '../../common/interfaces/pagination.interface.js';

export type UserStatus = (typeof userStatuses)[number];
export type UserRole = (typeof userRoles)[number];
export type UserDisabledBy = (typeof userDisabledByValues)[number];

export interface User {
  id: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  avatarUrl: string | null;
  status: UserStatus;
}

export interface CreateUserInput {
  email: string;
  name: string;
}

export interface ListUsersInput extends PagePaginationOptions {
  search?: string;
  status?: UserStatus;
}

export interface ChangePasswordInput {
  currentPassword: string;
  newPassword: string;
}
