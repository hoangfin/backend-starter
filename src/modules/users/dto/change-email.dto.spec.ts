import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ChangeEmailDto } from './change-email.dto.js';

function createInput(overrides: Partial<ChangeEmailDto> = {}): Pick<ChangeEmailDto, 'email'> {
  return {
    email: 'alice@example.com',
    ...overrides
  };
}

const maximumLengthEmail = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${
  'd'.repeat(61)
}`;

describe('ChangeEmailDto', () => {
  it('accepts an email without requiring the create-user name field', () => {
    expect(validateSync(plainToInstance(ChangeEmailDto, createInput()))).toEqual([]);
  });

  it.each([
    {
      scenario: 'an email with a plus tag',
      email: 'alice+work@example.com'
    },
    {
      scenario: 'an email with a subdomain',
      email: 'alice@mail.example.com'
    },
    {
      scenario: 'a 254-character email',
      email: maximumLengthEmail
    },
  ])(
    'accepts $scenario',
    ({ email }) => {
      expect(validateSync(plainToInstance(ChangeEmailDto, createInput({ email })))).toEqual([]);
    },
  );

  it('rejects an omitted email', () => {
    const errors = validateSync(plainToInstance(ChangeEmailDto, {}));

    expect(errors).toEqual(
      expect.arrayContaining([expect.objectContaining({
        property: 'email',
        constraints: expect.objectContaining({ isEmail: expect.any(String) })
      })]),
    );
  });

  it.each([
    {
      scenario: 'a null email',
      email: null,
      constraint: 'isEmail'
    },
    {
      scenario: 'a numeric email',
      email: 42,
      constraint: 'isEmail'
    },
    {
      scenario: 'a boolean email',
      email: true,
      constraint: 'isEmail'
    },
    {
      scenario: 'an array email',
      email: ['alice@example.com'],
      constraint: 'isEmail'
    },
    {
      scenario: 'an object email',
      email: { address: 'alice@example.com' },
      constraint: 'isEmail'
    },
    {
      scenario: 'an empty email',
      email: '',
      constraint: 'isEmail'
    },
    {
      scenario: 'an email without @',
      email: 'alice.example.com',
      constraint: 'isEmail'
    },
    {
      scenario: 'an email without a local part',
      email: '@example.com',
      constraint: 'isEmail'
    },
    {
      scenario: 'an email without a domain',
      email: 'alice@',
      constraint: 'isEmail'
    },
    {
      scenario: 'an email with a 65-character local part',
      email: `${'a'.repeat(65)}@example.com`,
      constraint: 'isEmail'
    },
    {
      scenario: 'a 255-character email',
      email: `${maximumLengthEmail}d`,
      constraint: 'maxLength'
    },
  ])('rejects $scenario', ({ email, constraint }) => {
    const errors = validateSync(plainToInstance(ChangeEmailDto, { email }));

    expect(errors).toEqual(
      expect.arrayContaining([expect.objectContaining({
        property: 'email',
        constraints: expect.objectContaining({ [constraint]: expect.any(String) })
      })]),
    );
  });

  it.each([
    {
      scenario: 'the omitted create-user name field',
      input: { name: 'Alice' },
      property: 'name'
    },
    {
      scenario: 'a status field',
      input: { status: 'disabled' },
      property: 'status'
    },
  ])(
    'rejects $scenario through the validation pipe',
    async ({ input, property }) => {
      const pipe = new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true
      });

      await expect(
        pipe.transform({
          ...createInput(),
          ...input
        }, {
          type: 'body',
          metatype: ChangeEmailDto
        }),
      ).rejects.toMatchObject({
        response: {
          statusCode: 400,
          message: expect.arrayContaining([`property ${property} should not exist`])
        }
      });
    },
  );
});
