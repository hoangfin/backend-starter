import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

import {
  IsInt,
  IsOptional,
  Max,
  Min
} from 'class-validator';

import {
  DEFAULT_PAGINATION_LIMIT,
  DEFAULT_PAGINATION_PAGE,
  MAX_PAGINATION_LIMIT,
  MAX_PAGINATION_PAGE,
  MIN_PAGINATION_LIMIT,
  MIN_PAGINATION_PAGE
} from '../constants/pagination.constants.js';

import { type PagePaginationOptions } from '../interfaces/pagination.interface.js';

export class PagePaginationQueryDto implements PagePaginationOptions {
  @ApiPropertyOptional({
    type: 'integer',
    minimum: MIN_PAGINATION_PAGE,
    maximum: MAX_PAGINATION_PAGE,
    default: DEFAULT_PAGINATION_PAGE
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(MIN_PAGINATION_PAGE)
  @Max(MAX_PAGINATION_PAGE)
  page: number = DEFAULT_PAGINATION_PAGE;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: MIN_PAGINATION_LIMIT,
    maximum: MAX_PAGINATION_LIMIT,
    default: DEFAULT_PAGINATION_LIMIT
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(MIN_PAGINATION_LIMIT)
  @Max(MAX_PAGINATION_LIMIT)
  limit: number = DEFAULT_PAGINATION_LIMIT;
}
