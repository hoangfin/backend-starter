import { PickType } from '@nestjs/swagger';
import { CreateUserDto } from './create-user.dto.js';

export class ChangeEmailDto extends PickType(CreateUserDto, ['email'] as const) {}
