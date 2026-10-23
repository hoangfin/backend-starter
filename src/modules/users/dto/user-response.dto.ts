import { ApiProperty } from '@nestjs/swagger';
import { type UserStatus } from '../users.interface.js';
import { userStatuses } from '../users.constants.js';

export class UserResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'email' })
  email: string;

  @ApiProperty()
  emailVerified: boolean;

  @ApiProperty({
    type: String,
    nullable: true
  })
  name: string | null;

  @ApiProperty({
    type: String,
    nullable: true
  })
  avatarUrl: string | null;

  @ApiProperty({
    enum: userStatuses,
    enumName: 'UserStatus'
  })
  status: UserStatus;
}
