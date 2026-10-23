import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateUserDto } from './create-user.dto.js';

function createInput(
  overrides: Partial<CreateUserDto> = {},
): Pick<CreateUserDto, 'email' | 'name'> {
  return {
    email: 'alice@example.com',
    name: 'Alice',
    ...overrides
  };
}

const maximumLengthEmail = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${
  'd'.repeat(61)
}`;

describe('CreateUserDto', () => {
  it.each([
    {
      scenario: 'a valid user',
      input: createInput()
    },
    {
      scenario: 'a one-character name',
      input: createInput({ name: 'A' })
    },
    {
      scenario: 'a 100-character name',
      input: createInput({ name: 'A'.repeat(100) })
    },
    {
      scenario: 'a Unicode name',
      input: createInput({ name: 'Nguyễn Thị Ánh' })
    },
    {
      scenario: 'a 254-character email',
      input: createInput({ email: maximumLengthEmail })
    },
  ])('accepts $scenario', ({ input }) => {
    expect(validateSync(plainToInstance(CreateUserDto, input))).toEqual([]);
  });

  it('rejects an omitted email', () => {
    const errors = validateSync(plainToInstance(CreateUserDto, { name: 'Alice' }));

    expect(errors).toEqual(
      expect.arrayContaining([expect.objectContaining({
        property: 'email',
        constraints: expect.objectContaining({ isEmail: expect.any(String) })
      })]),
    );
  });

  it('rejects an omitted name', () => {
    const errors = validateSync(plainToInstance(CreateUserDto, { email: 'alice@example.com' }));

    expect(errors).toEqual(
      expect.arrayContaining([expect.objectContaining({
        property: 'name',
        constraints: expect.objectContaining({ isString: expect.any(String) })
      })]),
    );
  });

  it.each([
    {
      scenario: 'a null email',
      input: { email: null },
      property: 'email',
      constraint: 'isEmail'
    },
    {
      scenario: 'a numeric email',
      input: { email: 42 },
      property: 'email',
      constraint: 'isEmail'
    },
    {
      scenario: 'an empty email',
      input: { email: '' },
      property: 'email',
      constraint: 'isEmail'
    },
    {
      scenario: 'an email without @',
      input: { email: 'alice.example.com' },
      property: 'email',
      constraint: 'isEmail'
    },
    {
      scenario: 'an email without a domain',
      input: { email: 'alice@' },
      property: 'email',
      constraint: 'isEmail'
    },
    {
      scenario: 'an email with a 65-character local part',
      input: { email: `${'a'.repeat(65)}@example.com` },
      property: 'email',
      constraint: 'isEmail'
    },
    {
      scenario: 'a 255-character email',
      input: { email: `${maximumLengthEmail}d` },
      property: 'email',
      constraint: 'maxLength'
    },
    {
      scenario: 'a null name',
      input: { name: null },
      property: 'name',
      constraint: 'isString'
    },
    {
      scenario: 'a numeric name',
      input: { name: 42 },
      property: 'name',
      constraint: 'isString'
    },
    {
      scenario: 'an array name',
      input: { name: ['Alice'] },
      property: 'name',
      constraint: 'isString'
    },
    {
      scenario: 'an empty name',
      input: { name: '' },
      property: 'name',
      constraint: 'minLength'
    },
    {
      scenario: 'a name containing only spaces',
      input: { name: '   ' },
      property: 'name',
      constraint: 'matches'
    },
    {
      scenario: 'a name containing only tabs and newlines',
      input: { name: '\t\n' },
      property: 'name',
      constraint: 'matches'
    },
    {
      scenario: 'a name containing only Unicode whitespace',
      input: { name: '\u00a0\u3000' },
      property: 'name',
      constraint: 'matches'
    },
    {
      scenario: 'a 101-character name',
      input: { name: 'A'.repeat(101) },
      property: 'name',
      constraint: 'maxLength'
    },
  ])('rejects $scenario', ({ input, property, constraint }) => {
    const errors = validateSync(plainToInstance(CreateUserDto, {
      ...createInput(),
      ...input
    }));

    expect(errors).toEqual(
      expect.arrayContaining([expect.objectContaining({
        property,
        constraints: expect.objectContaining({ [constraint]: expect.any(String) })
      })]),
    );
  });

  it('rejects unknown fields through the validation pipe', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true
    });

    await expect(
      pipe.transform(
        {
          ...createInput(),
          isAdmin: true
        },
        {
          type: 'body',
          metatype: CreateUserDto
        },
      ),
    ).rejects.toMatchObject({
      response: {
        statusCode: 400,
        message: expect.arrayContaining(['property isAdmin should not exist'])
      }
    });
  });
});
