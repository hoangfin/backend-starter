import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength
} from 'class-validator';

import { ApiPropertyOptional } from '@nestjs/swagger';
import { PagePaginationQueryDto } from '../../../common/dto/page-pagination-query.dto.js';
import { type UserStatus } from '../users.interface.js';
import { userStatuses } from '../users.constants.js';

export class ListUsersQueryDto extends PagePaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Case-insensitive substring search across name and email.',
    maxLength: 100
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    enum: userStatuses,
    enumName: 'UserStatus'
  })
  @IsOptional()
  @IsIn(userStatuses)
  status?: UserStatus;
}
