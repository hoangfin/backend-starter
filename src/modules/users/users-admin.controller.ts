import {
  Body,
  Controller,
  type ExecutionContext,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query
} from '@nestjs/common';

import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger';

import {
  toUserPageResponse,
  toUserResponse
} from './users.mapper.js';

import { Can } from '@nestjs/authorization';
import { type Request } from 'express';
import { CreateUserDto } from './dto/create-user.dto.js';
import { ListUsersQueryDto } from './dto/list-users-query.dto.js';
import { ListUsersResponseDto } from './dto/list-users-response.dto.js';
import { UserResponseDto } from './dto/user-response.dto.js';
import { UsersPolicy } from './users.policy.js';
import { UsersService } from './users.service.js';

const resolveTargetUserId = (context: ExecutionContext): [string] => {
  const request = context.switchToHttp().getRequest<Request<{ id: string }>>();

  return [request.params.id];
};

@ApiTags('admin/users')
@Controller('admin/users')
export class UsersAdminController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @Can(UsersPolicy, 'list')
  @ApiOperation({ summary: 'List users (administrators only)' })
  @ApiOkResponse({ type: ListUsersResponseDto })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  async findPage(@Query() input: ListUsersQueryDto): Promise<ListUsersResponseDto> {
    const page = await this.usersService.findPage(input);

    return toUserPageResponse(page);
  }

  @Post()
  @Can(UsersPolicy, 'create')
  @ApiOperation({ summary: 'Create a user (administrators only)' })
  @ApiCreatedResponse({ type: UserResponseDto })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiConflictResponse({ description: 'Email address is already in use.' })
  async create(@Body() input: CreateUserDto): Promise<UserResponseDto> {
    const user = await this.usersService.create(input);

    return toUserResponse(user);
  }

  @Post(':id/disable')
  @Can(UsersPolicy, 'disable', resolveTargetUserId)
  @HttpCode(204)
  @ApiOperation({ summary: 'Disable another account as an administrator' })
  @ApiParam({
    name: 'id',
    format: 'uuid'
  })
  @ApiNoContentResponse()
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse({ description: 'The account status changed or this is the last active administrator.' })
  async disable(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.usersService.disable(id);
  }

  @Post(':id/restore')
  @Can(UsersPolicy, 'restore', resolveTargetUserId)
  @HttpCode(204)
  @ApiOperation({ summary: 'Restore another account as an administrator' })
  @ApiParam({
    name: 'id',
    format: 'uuid'
  })
  @ApiNoContentResponse()
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse({ description: 'The account status changed during restoration.' })
  async restore(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.usersService.restore(id);
  }
}
