import { ApiProperty } from '@nestjs/swagger';
import { PagePaginationResponseDto } from '../../../common/dto/page-pagination-response.dto.js';
import { type PagePaginatedResult } from '../../../common/interfaces/pagination.interface.js';
import { UserResponseDto } from './user-response.dto.js';

export class ListUsersResponseDto extends PagePaginationResponseDto implements PagePaginatedResult<UserResponseDto> {
  @ApiProperty({ type: [UserResponseDto] })
  items: UserResponseDto[];
}
