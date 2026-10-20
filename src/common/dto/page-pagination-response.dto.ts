import { ApiProperty } from '@nestjs/swagger';

import {
  MAX_PAGINATION_LIMIT,
  MIN_PAGINATION_LIMIT,
  MIN_PAGINATION_PAGE
} from '../constants/pagination.constants.js';

import { type PagePaginationMetadata } from '../interfaces/pagination.interface.js';

export class PagePaginationResponseDto implements PagePaginationMetadata {
  @ApiProperty({
    enum: ['page'],
    enumName: 'PagePaginationMode'
  })
  mode: 'page';

  @ApiProperty({
    type: 'integer',
    minimum: 0
  })
  total: number;

  @ApiProperty({
    type: 'integer',
    minimum: MIN_PAGINATION_PAGE
  })
  page: number;

  @ApiProperty({
    type: 'integer',
    minimum: MIN_PAGINATION_LIMIT,
    maximum: MAX_PAGINATION_LIMIT
  })
  limit: number;

  @ApiProperty({
    type: 'integer',
    minimum: 0
  })
  totalPages: number;

  @ApiProperty()
  hasNextPage: boolean;

  @ApiProperty()
  hasPreviousPage: boolean;
}
