import '@nestjs/authentication';
import type { AuthenticatedUser } from './common/interfaces/authenticated-user.interface.ts';

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthenticatedUser;
  }
}
