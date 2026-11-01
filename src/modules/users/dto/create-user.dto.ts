import { ApiProperty } from '@nestjs/swagger';

import {
  IsEmail,
  IsString,
  Matches,
  MaxLength,
  MinLength
} from 'class-validator';

export class CreateUserDto {
  @ApiProperty({
    format: 'email',
    maxLength: 254
  })
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({
    minLength: 1,
    maxLength: 100,
    pattern: '\\S'
  })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  @Matches(/\S/, { message: 'name must contain a non-whitespace character' })
  name: string;
}
