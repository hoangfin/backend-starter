/// <reference types="multer" />

import {
  Body,
  Controller,
  Delete,
  FileTypeValidator,
  Get,
  HttpCode,
  Patch,
  ParseFilePipe,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';

import {
  ApiBadRequestResponse,
  ApiBody,
  type ApiBodyOptions,
  ApiConsumes,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { toUserResponse } from './users.mapper.js';
import { FileInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { type AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { UserResponseDto } from './dto/user-response.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { ChangeEmailDto } from './dto/change-email.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { UsersPolicy } from './users.policy.js';
import { UsersService } from './users.service.js';
import { AVATAR_MAX_FILE_BYTES } from './users.constants.js';

const setAvatarApiBodyOptions = {
  schema: {
    type: 'object',
    required: ['file'],
    properties: {
      file: {
        type: 'string',
        format: 'binary'
      }
    },
  },
} satisfies ApiBodyOptions;

const setAvatarFileInterceptor = FileInterceptor('file', {
  limits: {
    fileSize: AVATAR_MAX_FILE_BYTES,
    files: 1
  },
});

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @Can.Anyone()
  @ApiOkResponse({ type: UserResponseDto })
  @ApiUnauthorizedResponse()
  @ApiNotFoundResponse()
  async findMe(@CurrentUser() currentUser: AuthenticatedUser): Promise<UserResponseDto> {
    const user = await this.usersService.findById(currentUser.id);

    return toUserResponse(user);
  }

  @Patch('me')
  @Can(UsersPolicy, 'updateSelf')
  @ApiForbiddenResponse({ description: 'Disabled accounts cannot update their profile.' })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  @ApiNotFoundResponse()
  async updateMe(
    @CurrentUser()
    currentUser: AuthenticatedUser,

    @Body()
    input: UpdateUserDto
  ): Promise<UserResponseDto> {
    const user = await this.usersService.updateProfile(currentUser.id, input.name);

    return toUserResponse(user);
  }

  @Put('me/email')
  @Can(UsersPolicy, 'updateSelf')
  @ApiForbiddenResponse({ description: 'Disabled accounts cannot change their email.' })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiBadRequestResponse()
  @ApiUnauthorizedResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse({ description: 'Email address is already in use.' })
  async changeEmail(
    @CurrentUser()
    currentUser: AuthenticatedUser,

    @Body()
    input: ChangeEmailDto
  ): Promise<UserResponseDto> {
    const user = await this.usersService.changeEmail(currentUser.id, input.email);

    return toUserResponse(user);
  }

  @Put('me/password')
  @Can(UsersPolicy, 'updateSelf')
  @ApiForbiddenResponse({ description: 'Disabled accounts cannot change their password.' })
  @HttpCode(204)
  @ApiNoContentResponse()
  @ApiBadRequestResponse({ description: 'Invalid input or incorrect current password.' })
  @ApiUnauthorizedResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse({ description: 'Credentials changed during the request.' })
  async changePassword(
    @CurrentUser()
    currentUser: AuthenticatedUser,

    @Body()
    input: ChangePasswordDto
  ): Promise<void> {
    await this.usersService.changePassword(currentUser.id, input);
  }

  @Put('me/avatar')
  @Can(UsersPolicy, 'updateSelf')
  @ApiForbiddenResponse({ description: 'Disabled accounts cannot change their avatar.' })
  @ApiConsumes('multipart/form-data')
  @ApiBody(setAvatarApiBodyOptions)
  @ApiOkResponse({ type: UserResponseDto })
  @ApiBadRequestResponse({ description: 'The file is missing, or is not a JPEG, PNG or WebP image.' })
  @ApiUnauthorizedResponse()
  @ApiPayloadTooLargeResponse({ description: 'The file is larger than 10 MB.' })
  @UseInterceptors(setAvatarFileInterceptor)
  async setAvatar(
    @CurrentUser()
    currentUser: AuthenticatedUser,

    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new FileTypeValidator({ fileType: /^image\/(jpeg|png|webp)$/ }),
        ],
      }),
    )
    file: Express.Multer.File,
  ): Promise<UserResponseDto> {
    const user = await this.usersService.setAvatar(currentUser.id, file.buffer);

    return toUserResponse(user);
  }

  @Delete('me/avatar')
  @Can(UsersPolicy, 'updateSelf')
  @ApiForbiddenResponse({ description: 'Disabled accounts cannot change their avatar.' })
  @ApiOkResponse({ type: UserResponseDto })
  @ApiUnauthorizedResponse()
  async removeAvatar(@CurrentUser() currentUser: AuthenticatedUser): Promise<UserResponseDto> {
    const user = await this.usersService.removeAvatar(currentUser.id);

    return toUserResponse(user);
  }

  @Post('me/disable')
  @Can(UsersPolicy, 'manageOwnStatus')
  @HttpCode(204)
  @ApiOperation({ summary: 'Disable your own account' })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse()
  @ApiNotFoundResponse()
  @ApiConflictResponse({ description: 'The account status changed or this is the last active administrator.' })
  async disableSelf(@CurrentUser() currentUser: AuthenticatedUser): Promise<void> {
    await this.usersService.disableSelf(currentUser.id);
  }

  @Post('me/restore')
  @Can(UsersPolicy, 'manageOwnStatus')
  @HttpCode(204)
  @ApiOperation({ summary: 'Restore your self-disabled account' })
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse()
  @ApiForbiddenResponse({ description: 'The account was disabled by an administrator.' })
  @ApiNotFoundResponse()
  @ApiConflictResponse({ description: 'The account status changed during restoration.' })
  async restoreSelf(@CurrentUser() currentUser: AuthenticatedUser): Promise<void> {
    await this.usersService.restoreSelf(currentUser.id);
  }
}
